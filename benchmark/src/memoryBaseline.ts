import { encodeDrawingMessage } from "../../shared/protocol.ts"
import { createDrawingMessages } from "./drawingWorkload.ts"
import { createDrawingTrace } from "./drawingTrace.ts"

declare const gc: (() => void) | undefined

if (typeof gc !== "function") {
  throw new Error("run with --expose-gc (see the npm script)")
}

const DEFAULT_POINT_COUNT = 1800

const pointCount = Number(process.env.POINTS ?? DEFAULT_POINT_COUNT)

if (!Number.isInteger(pointCount) || pointCount < 2) {
  throw new Error("POINTS must be an integer greater than 1")
}

const INITIAL_HISTORY_BYTES = Number(process.env.INITIAL_BYTES ?? 64 * 1024)
const MAX_HISTORY_BYTES = 1024 * 1024

const messages = createDrawingMessages(pointCount)
const trace = createDrawingTrace(pointCount)

let keepAlive: unknown = null

const settle = () => {
  gc!()
  gc!()
}

const measure = (label: string, build: () => unknown) => {
  keepAlive = null
  settle()
  const before = process.memoryUsage()

  keepAlive = build()

  settle()
  const after = process.memoryUsage()

  const heap = after.heapUsed - before.heapUsed
  const arrayBuffers = after.arrayBuffers - before.arrayBuffers

  return { label, heap, arrayBuffers, bytes: heap + arrayBuffers }
}

const buildFatObjects = () =>
  trace.map((cur, index) =>
    JSON.parse(
      JSON.stringify({
        type: "draw",
        prev: index === 0 ? null : trace[index - 1],
        cur,
        brushColor: "#000000",
        brushSize: 4,
        toolMode: "source-over",
      }),
    ),
  )

const buildLeanObjects = () => messages.map((m) => JSON.parse(JSON.stringify(m)))

const buildBufferArray = () =>
  messages.map((m) => Buffer.from(new Uint8Array(encodeDrawingMessage(m))))

const buildContiguous = () => {
  let history = Buffer.alloc(INITIAL_HISTORY_BYTES)
  let historyLength = 0

  for (const message of messages) {
    const frame = Buffer.from(new Uint8Array(encodeDrawingMessage(message)))

    while (historyLength + frame.length > history.length) {
      const grown = Math.min(history.length * 2, MAX_HISTORY_BYTES)
      if (grown <= history.length) break
      const bigger = Buffer.alloc(grown)
      history.copy(bigger, 0, 0, historyLength)
      history = bigger
    }

    frame.copy(history, historyLength)
    historyLength += frame.length
  }

  return { history, historyLength }
}

const results = [
  measure("stage 1: fat JSON objects", buildFatObjects),
  measure("stage 2: lean JSON objects", buildLeanObjects),
  measure("stage 3: array of Buffers", buildBufferArray),
  measure("stage 4: contiguous buffer", buildContiguous),
]

keepAlive = null

const payloadBytes = messages.reduce(
  (sum, m) => sum + encodeDrawingMessage(m).byteLength,
  0,
)

const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 })
const baseline = results[0]!.bytes

console.log("Inkling round-history memory benchmark")
console.log("======================================")
console.log(`Messages in history:   ${format.format(messages.length)}`)
console.log(`Actual payload bytes:  ${format.format(payloadBytes)} bytes (what the data really is)`)
console.log("")
console.log("strategy                          heap    arrayBufs      TOTAL   per msg   vs stage 1")

for (const { label, heap, arrayBuffers, bytes } of results) {
  console.log(
    `${label.padEnd(28)} ${(format.format(heap / 1024) + "K").padStart(9)} ` +
      `${(format.format(arrayBuffers / 1024) + "K").padStart(12)} ` +
      `${(format.format(bytes / 1024) + "K").padStart(10)} ` +
      `${(format.format(bytes / messages.length) + "B").padStart(9)} ` +
      `${(format.format((1 - bytes / baseline) * 100) + "%").padStart(11)}`,
  )
}

const stage3 = results[2]!.bytes
const stage4 = results[3]!.bytes
console.log("")
console.log(`storage optimization alone (stage 3 -> 4): ${format.format((1 - stage4 / stage3) * 100)}% less heap`)
console.log(`overhead ratio, stage 3: ${format.format(stage3 / payloadBytes)}x payload`)
console.log(`overhead ratio, stage 4: ${format.format(stage4 / payloadBytes)}x payload`)
