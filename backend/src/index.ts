import { WebSocketServer, WebSocket } from "ws";
import config from "./config.ts"
import type { ServerMessage } from "../../shared/message.ts"

const wss = new WebSocketServer({ port: config.PORT })

console.log(`websocket server running on port ${config.PORT}`)

let nextId = 1
let selectedDrawer: number | null = null
let roundInProgress = false

const roundDuration = 5_000
const players = new Map<WebSocket, number>()

wss.on("connection", (socket) => {
    console.log("a new client connected")
    const playerId = nextId++

    const connectMsg: ServerMessage = {
        type: "connection",
        playerId
    }

    socket.send(JSON.stringify(connectMsg))
    players.set(socket, playerId)

    socket.on("close", () => {
        console.log("a client has disconnected")
        players.delete(socket)
    })

    socket.on("message", (message) => {
        const msg = JSON.parse(message.toString())

        // send positions to render drawing on all connected clients
        if (msg.type === "draw") {
            if (!roundInProgress) {
                console.log("round not started")
                return
            }
            const senderId = players.get(socket)
            if (senderId !== selectedDrawer) {
                return
            }
            for (const client of wss.clients) {
                if (client.readyState === WebSocket.OPEN && socket !== client) {
                    client.send(message.toString())
                }
            }
        }

        // select random id for drawer, send drawerId to all connected clients
        // set end time for round
        if (msg.type === "start round") {
            if (roundInProgress) {
                console.log("round already in progress")
                return
            }

            console.log("starting round...")
            const randomId = [...players.values()][Math.floor(Math.random() * [...players.values()].length)]
            console.log(`random id selected: ${randomId}`)

            if (randomId) {
                selectedDrawer = randomId

                const startMsg: ServerMessage = {
                    type: "round started",
                    drawerId: randomId,
                    endsAt: Date.now() + roundDuration
                }

                roundInProgress = true

                for (const client of wss.clients) {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify(startMsg))
                    }
                }

                setTimeout(() => {
                    roundInProgress = false
                    selectedDrawer = null

                    const endMsg: ServerMessage = {
                        type: "round ended"
                    }

                    for (const client of wss.clients) {
                        if (client.readyState === WebSocket.OPEN) {
                            client.send(JSON.stringify(endMsg))
                        }
                    }

                    console.log("round over")

                }, roundDuration)

            }
        }
    })

})