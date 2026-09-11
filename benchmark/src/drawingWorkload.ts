import type { DrawMessage } from "../../shared/message.ts"
import { createDrawingTrace } from "./drawingTrace.ts"

export const createDrawingMessages = (pointCount: number): DrawMessage[] => {
  const trace = createDrawingTrace(pointCount)

  return trace.map((cur, index) => ({
    type: "draw",
    prev: index === 0 ? null : trace[index - 1]!,
    cur,
    brushColor: "#000000",
    brushSize: 4,
    toolMode: "source-over",
  }))
}
