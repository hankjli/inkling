import type { DrawMessage } from "../../shared/message.ts"
import { createDrawingMessages } from "./drawingWorkload.ts"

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

const pointCount = readPositiveNumber("POINTS", DEFAULT_POINT_COUNT)
const messageRate = readPositiveNumber("MESSAGE_RATE", DEFAULT_MESSAGE_RATE)

if (!Number.isInteger(pointCount)) {
  throw new Error("POINTS must be an integer")
}

const messages: DrawMessage[] = createDrawingMessages(pointCount)

const messageSizes = messages.map((message) =>
  Buffer.byteLength(JSON.stringify(message), "utf8"),
)

const totalBytes = messageSizes.reduce((sum, size) => sum + size, 0)
const durationSeconds = messages.length / messageRate
const moveMessageSizes = messageSizes.slice(1)

const result = {
  protocol: "json",
  tracePoints: messages.length,
  messageRate,
  durationSeconds,
  messages: messages.length,
  totalBytes,
  averageBytesPerMessage: totalBytes / messages.length,
  startMessageBytes: messageSizes[0]!,
  averageMoveMessageBytes:
    moveMessageSizes.reduce((sum, size) => sum + size, 0) /
    moveMessageSizes.length,
  minimumMessageBytes: Math.min(...messageSizes),
  maximumMessageBytes: Math.max(...messageSizes),
  bytesPerSecond: totalBytes / durationSeconds,
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(result, null, 2))
} else {
  const format = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  })

  console.log("Inkling JSON drawing baseline")
  console.log("--------------------------------")
  console.log(`Trace points:              ${format.format(result.tracePoints)}`)
  console.log(`Assumed message rate:      ${format.format(result.messageRate)} msg/s`)
  console.log(`Trace duration:            ${format.format(result.durationSeconds)} s`)
  console.log(`Drawing messages:          ${format.format(result.messages)}`)
  console.log(`Total application payload: ${format.format(result.totalBytes)} bytes`)
  console.log(
    `Average message size:     ${format.format(result.averageBytesPerMessage)} bytes`,
  )
  console.log(`Stroke-start message:      ${format.format(result.startMessageBytes)} bytes`)
  console.log(
    `Average move message:     ${format.format(result.averageMoveMessageBytes)} bytes`,
  )
  console.log(
    `Message-size range:       ${format.format(result.minimumMessageBytes)}-${format.format(result.maximumMessageBytes)} bytes`,
  )
  console.log(`Estimated payload rate:    ${format.format(result.bytesPerSecond)} B/s`)
}
