import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import WebSocket, { type RawData } from "ws"

import type { ClientMessage, ServerMessage } from "../../shared/message.ts"
import {
  decodeDrawingMessages,
  encodeDrawingMessage,
  type DrawingMessage,
} from "../../shared/protocol.ts"

const PORT = 3994
const serverEntry = fileURLToPath(new URL("../../backend/src/index.ts", import.meta.url))

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const toBuffer = (m: DrawingMessage) => Buffer.from(new Uint8Array(encodeDrawingMessage(m)))

const server = spawn(process.execPath, [serverEntry], {
  env: { ...process.env, PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
})

await new Promise<void>((resolve, reject) => {
  server.stdout.on("data", (c: Buffer) => {
    if (c.toString().includes("websocket server running")) resolve()
  })
  server.stderr.on("data", (c: Buffer) => process.stderr.write(c))
  server.once("exit", (code) => reject(new Error(`server exited early: ${code}`)))
  setTimeout(() => reject(new Error("server start timed out")), 5000)
})

const connect = (): Promise<{ socket: WebSocket; playerId: number }> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PORT}`)
    socket.on("error", reject)
    socket.on("message", (data: RawData, isBinary: boolean) => {
      if (isBinary) return
      const msg = JSON.parse(data.toString()) as ServerMessage
      if (msg.type === "connection") resolve({ socket, playerId: msg.playerId })
    })
  })

try {
  const a = await connect()
  const b = await connect()

  const roundStarted = new Promise<number>((resolve) => {
    a.socket.on("message", (data: RawData, isBinary: boolean) => {
      if (isBinary) return
      const msg = JSON.parse(data.toString()) as ServerMessage
      if (msg.type === "round started") resolve(msg.drawerId)
    })
  })

  const startGame: ClientMessage = { type: "start game" }
  a.socket.send(JSON.stringify(startGame))
  const drawerId = await roundStarted

  const drawer = a.playerId === drawerId ? a : b

  const sent: DrawingMessage[] = [
    { type: "brush state", color: "#ff0000", size: 7, mode: "draw" },
    { type: "stroke start", x: 100, y: 150 },
    { type: "draw", x: 101, y: 152 },
    { type: "draw", x: 103, y: 155 },
    { type: "brush state", color: "#00ff00", size: 2, mode: "erase" },
    { type: "draw", x: 110, y: 160 },
  ]

  for (const message of sent) {
    drawer.socket.send(toBuffer(message))
    await wait(10)
  }

  await wait(200)

  const c = await connect()
  const replay = new Promise<Buffer[]>((resolve) => {
    const frames: Buffer[] = []
    c.socket.on("message", (data: RawData, isBinary: boolean) => {
      if (isBinary) frames.push(data as Buffer)
    })
    setTimeout(() => resolve(frames), 600)
  })

  const request: ClientMessage = { type: "request round history" }
  c.socket.send(JSON.stringify(request))

  const frames = await replay

  assert.equal(frames.length, 1, `expected history in ONE message, got ${frames.length}`)
  assert.deepEqual(decodeDrawingMessages(frames[0]!), sent, "replayed history did not match")

  const expectedBytes = sent.reduce((n, m) => n + toBuffer(m).length, 0)
  assert.equal(frames[0]!.length, expectedBytes)

  console.log(`replay: ${sent.length} frames returned in 1 message (${frames[0]!.length} bytes) ✓`)
  console.log("replay: decoded sequence matches exactly ✓")

  for (const client of [a, b, c]) client.socket.close()
} finally {
  server.kill("SIGTERM")
}
