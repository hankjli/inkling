import type {
  BrushStateMessage,
  DrawMessage,
  StrokeStartMessage,
} from "../../shared/message.ts"
import { createDrawingTrace } from "./drawingTrace.ts"

export type DrawingMessage = BrushStateMessage | StrokeStartMessage | DrawMessage

export const createDrawingMessages = (pointCount: number): DrawingMessage[] => {
  const trace = createDrawingTrace(pointCount)

  const messages: DrawingMessage[] = [
    { type: "brush state", color: "#000000", size: 4, mode: "draw" },
    { type: "stroke start", x: trace[0]!.x, y: trace[0]!.y },
  ]

  for (let index = 1; index < trace.length; index++) {
    messages.push({ type: "draw", x: trace[index]!.x, y: trace[index]!.y })
  }

  return messages
}
