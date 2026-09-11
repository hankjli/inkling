import type {
    BrushStateMessage,
    DrawMessage,
    StrokeStartMessage,
} from "./message"

export type DrawingMessage = BrushStateMessage | StrokeStartMessage | DrawMessage

// one-byte opcode identifying each binary message
export const Opcode = {
    brushState: 0x01,
    strokeStart: 0x02,
    draw: 0x03,
} as const

const MODE_DRAW = 0
const MODE_ERASE = 1
const LITTLE_ENDIAN = true

const clampCoordinate = (value: number) => {
    const rounded = Math.round(value)
    if (rounded < 0) return 0
    if (rounded > 0xffff) return 0xffff
    return rounded
}

const parseHexColor = (color: string): [number, number, number] => {
    return [
        parseInt(color.slice(1, 3), 16),
        parseInt(color.slice(3, 5), 16),
        parseInt(color.slice(5, 7), 16),
    ]
}

const toHexColor = (r: number, g: number, b: number) => {
    const hex = (value: number) => value.toString(16).padStart(2, "0")
    return `#${hex(r)}${hex(g)}${hex(b)}`
}

export const encodeDrawingMessage = (message: DrawingMessage): ArrayBuffer => {
    if (message.type === "brush state") {
        const buffer = new ArrayBuffer(6)
        const view = new DataView(buffer)
        const [r, g, b] = parseHexColor(message.color)

        view.setUint8(0, Opcode.brushState)
        view.setUint8(1, r)
        view.setUint8(2, g)
        view.setUint8(3, b)
        view.setUint8(4, Math.max(0, Math.min(0xff, Math.round(message.size))))
        view.setUint8(5, message.mode === "erase" ? MODE_ERASE : MODE_DRAW)

        return buffer
    }

    const buffer = new ArrayBuffer(5)
    const view = new DataView(buffer)

    view.setUint8(0, message.type === "stroke start" ? Opcode.strokeStart : Opcode.draw)
    view.setUint16(1, clampCoordinate(message.x), LITTLE_ENDIAN)
    view.setUint16(3, clampCoordinate(message.y), LITTLE_ENDIAN)

    return buffer
}

export const decodeDrawingMessage = (data: ArrayBuffer | Uint8Array): DrawingMessage => {
    const view =
        data instanceof Uint8Array
            ? new DataView(data.buffer, data.byteOffset, data.byteLength)
            : new DataView(data)

    const opcode = view.getUint8(0)

    switch (opcode) {
        case Opcode.brushState:
            return {
                type: "brush state",
                color: toHexColor(view.getUint8(1), view.getUint8(2), view.getUint8(3)),
                size: view.getUint8(4),
                mode: view.getUint8(5) === MODE_ERASE ? "erase" : "draw",
            }
        case Opcode.strokeStart:
            return {
                type: "stroke start",
                x: view.getUint16(1, LITTLE_ENDIAN),
                y: view.getUint16(3, LITTLE_ENDIAN),
            }
        case Opcode.draw:
            return {
                type: "draw",
                x: view.getUint16(1, LITTLE_ENDIAN),
                y: view.getUint16(3, LITTLE_ENDIAN),
            }
        default:
            throw new Error(`unknown drawing opcode: ${opcode}`)
    }
}
