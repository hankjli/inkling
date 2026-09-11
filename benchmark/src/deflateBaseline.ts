import zlib from "node:zlib"

import type { DrawMessage } from "../../shared/message.ts"
import { createDrawingMessages } from "./drawingWorkload.ts"

/**
 * Models the RFC 7692 `permessage-deflate` WebSocket extension the way the `ws`
 * library implements it, so we can measure how many bytes the *built-in*
 * compression would actually put on the wire for our drawing trace.
 *
 * Key fidelity details, all matching ws 8.x defaults:
 *   - raw DEFLATE (no zlib header), which is what the extension uses
 *   - each message is flushed with Z_SYNC_FLUSH and the trailing empty
 *     block marker (00 00 FF FF) is stripped, exactly as ws does
 *   - messages smaller than `threshold` bytes are sent UNCOMPRESSED
 *     (ws default threshold is 1024)
 *   - context takeover: when enabled, one deflate stream (and therefore one
 *     sliding window) is reused across every message, so repeated substrings
 *     from earlier messages keep compressing later ones. When disabled, the
 *     window is reset per message.
 */

const SYNC_FLUSH_TAIL = 4 // bytes: 0x00 0x00 0xff 0xff appended by Z_SYNC_FLUSH

const DEFAULT_POINT_COUNT = 600
const DEFAULT_MESSAGE_RATE = 60
const WS_DEFAULT_THRESHOLD = 1024

const readPositiveNumber = (name: string, fallback: number) => {
  const value = process.env[name]

  if (value === undefined) {
    return fallback
  }

  const parsed = Number(value)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`)
  }

  return parsed
}

type FlushFn = (payload: Buffer) => Promise<number>

const makeStreamCompressor = () => {
  const stream = zlib.createDeflateRaw()
  let chunks: Buffer[] = []
  stream.on("data", (chunk: Buffer) => chunks.push(chunk))

  const compress: FlushFn = (payload) =>
    new Promise<number>((resolve) => {
      stream.write(payload, () => {
        stream.flush(zlib.constants.Z_SYNC_FLUSH, () => {
          const out = Buffer.concat(chunks)
          chunks = []
          // ws strips the trailing 00 00 FF FF that sync-flush appends.
          resolve(Math.max(0, out.length - SYNC_FLUSH_TAIL))
        })
      })
    })

  const close = () =>
    new Promise<void>((resolve) => {
      stream.end(() => resolve())
    })

  return { compress, close }
}

/**
 * Returns the on-wire byte size of every message under a given
 * permessage-deflate configuration.
 */
const measure = async (
  payloads: Buffer[],
  { threshold, contextTakeover }: { threshold: number; contextTakeover: boolean },
): Promise<number[]> => {
  const sizes: number[] = []

  // With context takeover, one compressor spans the whole session.
  const shared = contextTakeover ? makeStreamCompressor() : null

  for (const payload of payloads) {
    if (payload.length < threshold) {
      // Below threshold: ws sends the frame uncompressed.
      sizes.push(payload.length)
      continue
    }

    if (shared) {
      sizes.push(await shared.compress(payload))
    } else {
      // No context takeover: fresh window per message.
      const solo = makeStreamCompressor()
      sizes.push(await solo.compress(payload))
      await solo.close()
    }
  }

  if (shared) {
    await shared.close()
  }

  return sizes
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

const pointCount = readPositiveNumber("POINTS", DEFAULT_POINT_COUNT)
const messageRate = readPositiveNumber("MESSAGE_RATE", DEFAULT_MESSAGE_RATE)

if (!Number.isInteger(pointCount)) {
  throw new Error("POINTS must be an integer")
}

const messages: DrawMessage[] = createDrawingMessages(pointCount)
const payloads = messages.map((message) => Buffer.from(JSON.stringify(message), "utf8"))
const rawSizes = payloads.map((payload) => payload.length)
const rawTotal = sum(rawSizes)
const durationSeconds = messages.length / messageRate

const configurations = [
  {
    key: "ws-default",
    label: "permessage-deflate (ws defaults: threshold 1024, context takeover)",
    threshold: WS_DEFAULT_THRESHOLD,
    contextTakeover: true,
  },
  {
    key: "deflate-context",
    label: "permessage-deflate (threshold 0, context takeover)",
    threshold: 0,
    contextTakeover: true,
  },
  {
    key: "deflate-no-context",
    label: "permessage-deflate (threshold 0, NO context takeover)",
    threshold: 0,
    contextTakeover: false,
  },
] as const

const variants = []

for (const configuration of configurations) {
  const sizes = await measure(payloads, {
    threshold: configuration.threshold,
    contextTakeover: configuration.contextTakeover,
  })
  const totalBytes = sum(sizes)

  variants.push({
    key: configuration.key,
    label: configuration.label,
    threshold: configuration.threshold,
    contextTakeover: configuration.contextTakeover,
    messagesCompressed: payloads.filter(
      (payload) => payload.length >= configuration.threshold,
    ).length,
    totalBytes,
    averageBytesPerMessage: totalBytes / sizes.length,
    minimumMessageBytes: Math.min(...sizes),
    maximumMessageBytes: Math.max(...sizes),
    bytesPerSecond: totalBytes / durationSeconds,
    reductionVsJsonPercent: (1 - totalBytes / rawTotal) * 100,
  })
}

const result = {
  protocol: "json+permessage-deflate",
  tracePoints: messages.length,
  messageRate,
  durationSeconds,
  messages: messages.length,
  jsonBaseline: {
    totalBytes: rawTotal,
    averageBytesPerMessage: rawTotal / messages.length,
    bytesPerSecond: rawTotal / durationSeconds,
  },
  variants,
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2))
} else {
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

  console.log("Inkling permessage-deflate size benchmark")
  console.log("=========================================")
  console.log(`Trace points:              ${format.format(result.tracePoints)}`)
  console.log(`Assumed message rate:      ${format.format(result.messageRate)} msg/s`)
  console.log(`Trace duration:            ${format.format(result.durationSeconds)} s`)
  console.log("")
  console.log("JSON baseline (no compression)")
  console.log(`  Total payload:           ${format.format(result.jsonBaseline.totalBytes)} bytes`)
  console.log(`  Average message:         ${format.format(result.jsonBaseline.averageBytesPerMessage)} bytes`)
  console.log(`  Payload rate:            ${format.format(result.jsonBaseline.bytesPerSecond)} B/s`)

  for (const variant of result.variants) {
    console.log("")
    console.log(variant.label)
    console.log(
      `  Messages compressed:     ${format.format(variant.messagesCompressed)} / ${format.format(result.messages)}`,
    )
    console.log(`  Total payload:           ${format.format(variant.totalBytes)} bytes`)
    console.log(`  Average message:         ${format.format(variant.averageBytesPerMessage)} bytes`)
    console.log(
      `  Message-size range:      ${format.format(variant.minimumMessageBytes)}-${format.format(variant.maximumMessageBytes)} bytes`,
    )
    console.log(`  Payload rate:            ${format.format(variant.bytesPerSecond)} B/s`)
    console.log(`  Reduction vs JSON:       ${format.format(variant.reductionVsJsonPercent)}%`)
  }
}
