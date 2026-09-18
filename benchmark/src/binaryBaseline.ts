import zlib from "node:zlib"

import { encodeDrawingMessage } from "../../shared/protocol.ts"
import { createDrawingMessages } from "./drawingWorkload.ts"

const SYNC_FLUSH_TAIL = 4

const DEFAULT_POINT_COUNT = 600
const DEFAULT_MESSAGE_RATE = 60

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

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

const deflateContextTakeoverTotal = async (payloads: Buffer[]): Promise<number> => {
  const stream = zlib.createDeflateRaw()
  let chunks: Buffer[] = []
  stream.on("data", (chunk: Buffer) => chunks.push(chunk))

  const compress = (payload: Buffer) =>
    new Promise<number>((resolve) => {
      stream.write(payload, () => {
        stream.flush(zlib.constants.Z_SYNC_FLUSH, () => {
          const out = Buffer.concat(chunks)
          chunks = []
          resolve(Math.max(0, out.length - SYNC_FLUSH_TAIL))
        })
      })
    })

  let total = 0
  for (const payload of payloads) {
    total += await compress(payload)
  }

  await new Promise<void>((resolve) => stream.end(() => resolve()))
  return total
}

const pointCount = readPositiveNumber("POINTS", DEFAULT_POINT_COUNT)
const messageRate = readPositiveNumber("MESSAGE_RATE", DEFAULT_MESSAGE_RATE)

if (!Number.isInteger(pointCount)) {
  throw new Error("POINTS must be an integer")
}

const messages = createDrawingMessages(pointCount)
const durationSeconds = messages.length / messageRate

const jsonSizes = messages.map((message) => Buffer.byteLength(JSON.stringify(message), "utf8"))
const jsonTotal = sum(jsonSizes)

const frames = messages.map((message) => Buffer.from(new Uint8Array(encodeDrawingMessage(message))))
const binarySizes = frames.map((frame) => frame.length)
const binaryTotal = sum(binarySizes)

const binaryDeflateTotal = await deflateContextTakeoverTotal(frames)

const result = {
  protocol: "binary",
  tracePoints: pointCount,
  messageRate,
  durationSeconds,
  messages: messages.length,
  json: {
    totalBytes: jsonTotal,
    averageBytesPerMessage: jsonTotal / messages.length,
    bytesPerSecond: jsonTotal / durationSeconds,
  },
  binary: {
    totalBytes: binaryTotal,
    averageBytesPerMessage: binaryTotal / messages.length,
    minimumMessageBytes: Math.min(...binarySizes),
    maximumMessageBytes: Math.max(...binarySizes),
    bytesPerSecond: binaryTotal / durationSeconds,
    reductionVsJsonPercent: (1 - binaryTotal / jsonTotal) * 100,
  },
  binaryDeflate: {
    totalBytes: binaryDeflateTotal,
    averageBytesPerMessage: binaryDeflateTotal / messages.length,
    bytesPerSecond: binaryDeflateTotal / durationSeconds,
    reductionVsJsonPercent: (1 - binaryDeflateTotal / jsonTotal) * 100,
    reductionVsBinaryPercent: (1 - binaryDeflateTotal / binaryTotal) * 100,
  },
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2))
} else {
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

  console.log("Inkling binary drawing protocol benchmark")
  console.log("=========================================")
  console.log(`Trace points:              ${format.format(result.tracePoints)}`)
  console.log(`Assumed message rate:      ${format.format(result.messageRate)} msg/s`)
  console.log(`Trace duration:            ${format.format(result.durationSeconds)} s`)
  console.log(`Drawing messages:          ${format.format(result.messages)}`)
  console.log("")
  console.log("JSON restructure (current text protocol)")
  console.log(`  Total payload:           ${format.format(result.json.totalBytes)} bytes`)
  console.log(`  Average message:         ${format.format(result.json.averageBytesPerMessage)} bytes`)
  console.log(`  Payload rate:            ${format.format(result.json.bytesPerSecond)} B/s`)
  console.log("")
  console.log("Binary protocol")
  console.log(`  Total payload:           ${format.format(result.binary.totalBytes)} bytes`)
  console.log(`  Average message:         ${format.format(result.binary.averageBytesPerMessage)} bytes`)
  console.log(
    `  Message-size range:      ${format.format(result.binary.minimumMessageBytes)}-${format.format(result.binary.maximumMessageBytes)} bytes`,
  )
  console.log(`  Payload rate:            ${format.format(result.binary.bytesPerSecond)} B/s`)
  console.log(`  Reduction vs JSON:       ${format.format(result.binary.reductionVsJsonPercent)}%`)
  console.log("")
  console.log("Binary + permessage-deflate (context takeover)")
  console.log(`  Total payload:           ${format.format(result.binaryDeflate.totalBytes)} bytes`)
  console.log(`  Average message:         ${format.format(result.binaryDeflate.averageBytesPerMessage)} bytes`)
  console.log(`  Payload rate:            ${format.format(result.binaryDeflate.bytesPerSecond)} B/s`)
  console.log(`  Reduction vs JSON:       ${format.format(result.binaryDeflate.reductionVsJsonPercent)}%`)
  console.log(`  Reduction vs binary:     ${format.format(result.binaryDeflate.reductionVsBinaryPercent)}%`)
}
