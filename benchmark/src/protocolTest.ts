import assert from "node:assert/strict"

import {
  decodeDrawingMessage,
  decodeDrawingMessages,
  encodeDrawingMessage,
  type DrawingMessage,
} from "../../shared/protocol.ts"

const cases: DrawingMessage[] = [
  { type: "brush state", color: "#000000", size: 4, mode: "draw" },
  { type: "brush state", color: "#ff8800", size: 25, mode: "erase" },
  { type: "brush state", color: "#1a2b3c", size: 1, mode: "draw" },
  { type: "stroke start", x: 0, y: 0 },
  { type: "stroke start", x: 499, y: 251 },
  { type: "draw", x: 124, y: 251 },
  { type: "draw", x: 500, y: 500 },
]

const expectedBytes: Record<DrawingMessage["type"], number> = {
  "brush state": 6,
  "stroke start": 5,
  draw: 5,
}

for (const message of cases) {
  const encoded = encodeDrawingMessage(message)

  assert.equal(
    encoded.byteLength,
    expectedBytes[message.type],
    `unexpected byte length for ${message.type}`,
  )

  const decoded = decodeDrawingMessage(encoded)
  assert.deepEqual(decoded, message, `round trip failed for ${JSON.stringify(message)}`)
}

const buffer = Buffer.from(new Uint8Array(encodeDrawingMessage({ type: "draw", x: 300, y: 200 })))
assert.deepEqual(decodeDrawingMessage(buffer), { type: "draw", x: 300, y: 200 })

const packed = Buffer.concat(
  cases.map((message) => Buffer.from(new Uint8Array(encodeDrawingMessage(message)))),
)
assert.deepEqual(decodeDrawingMessages(packed), cases, "packed multi-frame decode failed")

const single = encodeDrawingMessage({ type: "draw", x: 7, y: 9 })
assert.deepEqual(decodeDrawingMessages(single), [{ type: "draw", x: 7, y: 9 }])

assert.deepEqual(decodeDrawingMessages(Buffer.alloc(0)), [])

assert.throws(() => decodeDrawingMessages(packed.subarray(0, packed.length - 2)), /truncated/)

console.log(`protocol round-trip: all ${cases.length} cases passed`)
console.log(`multi-frame decode: ${cases.length} packed frames + edge cases passed`)
