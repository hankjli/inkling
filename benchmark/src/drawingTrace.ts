import type { Position } from "../../shared/drawing.ts"

const quantizeCoordinate = (value: number) => Math.round(value * 256) / 256

export const createDrawingTrace = (pointCount = 600): Position[] => {
  if (!Number.isInteger(pointCount) || pointCount < 2) {
    throw new Error("pointCount must be an integer greater than 1")
  }

  return Array.from({ length: pointCount }, (_, index) => {
    const progress = index / (pointCount - 1)
    const x = 40 + progress * 420
    const y =
      250 +
      Math.sin(progress * Math.PI * 6) * 140 +
      Math.sin(progress * Math.PI * 17) * 20

    return {
      x: quantizeCoordinate(x),
      y: quantizeCoordinate(y),
    }
  })
}
