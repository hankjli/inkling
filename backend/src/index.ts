import { WebSocketServer, WebSocket } from "ws";
import config from "./config.ts"
import type { ServerMessage } from "../../shared/message.ts"
import wordBank from "./wordBank.ts";

const wss = new WebSocketServer({ port: config.PORT })

console.log(`websocket server running on port ${config.PORT}`)

let nextId = 1
let selectedDrawer: number | null = null
let roundInProgress = false
let roundPrompt: string | undefined = undefined
let endsAt: number | null = null

const roundDuration = 10_000
const players = new Map<WebSocket, number>()
const guessedCorrectly = new Set<number>()
const playerScores = new Map<number, number>()
const maxPoints = 1000

wss.on("connection", (socket) => {
    console.log("a new client connected")
    const playerId = nextId++

    const connectMsg: ServerMessage = {
        type: "connection",
        playerId
    }

    socket.send(JSON.stringify(connectMsg))
    players.set(socket, playerId)
    playerScores.set(playerId, 0)

    const leaderboard = [...playerScores.entries()].sort(([, scoreA], [, scoreB]) => scoreB - scoreA)

    const leaderboardSnapshot: ServerMessage = {
        type: "leaderboard snapshot",
        leaderboard
    }

    for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(leaderboardSnapshot))
        }
    }

    socket.on("close", () => {
        console.log("a client has disconnected")
        const playerId = players.get(socket)
        if (!playerId) {
            return
        }

        players.delete(socket)
        playerScores.delete(playerId)

        const leaderboardSnapshot: ServerMessage = {
            type: "leaderboard snapshot",
            leaderboard: [...playerScores.entries()].sort(([, scoreA], [, scoreB]) => scoreB - scoreA)
        }

        for (const client of wss.clients) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify(leaderboardSnapshot))
            }
        }
        
    })

    socket.on("message", (message) => {
        const playerId = players.get(socket)
        if (!playerId) {
            return
        }

        const curScore = playerScores.get(playerId)
        if (curScore === undefined) {
            return
        }

        const msg = JSON.parse(message.toString())

        // send positions to render drawing on all connected clients
        if (msg.type === "draw") {
            if (!roundInProgress) {
                console.log("round not started")
                return
            }

            if (playerId !== selectedDrawer) {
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
            roundPrompt = wordBank[Math.floor(Math.random() * wordBank.length)]
            endsAt = Date.now() + roundDuration

            if (randomId && roundPrompt) {
                selectedDrawer = randomId

                const startMsg: ServerMessage = {
                    type: "round started",
                    drawerId: randomId,
                    endsAt
                }

                const promptMsg: ServerMessage = {
                    type: "drawer prompt",
                    prompt: roundPrompt
                }

                roundInProgress = true

                for (const client of wss.clients) {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify(startMsg))
                    }
                    if (players.get(client) === selectedDrawer) {
                        client.send(JSON.stringify(promptMsg))
                    }
                }

                setTimeout(() => {
                    roundInProgress = false
                    selectedDrawer = null

                    guessedCorrectly.clear()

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

        // process player guess for prompt
        if (msg.type === "player guess" && roundInProgress && endsAt) {

            if (playerId === selectedDrawer) {
                return
            }

            if (guessedCorrectly.has(playerId)) {
                return
            }

            if (msg.guess === roundPrompt) {
                guessedCorrectly.add(playerId)
                console.log(`player ${playerId} guessed the prompt!`)

                const remainingTime = Math.max(0, endsAt - Date.now())
                const remainingRatio = remainingTime / roundDuration
                const pointsEarned = 100 * Math.ceil(remainingRatio * 10)
                const newScore = curScore + pointsEarned

                playerScores.set(playerId, newScore)
                const correctMsg: ServerMessage = {
                    type: "correct guess",
                }

                const leaderboard = [...playerScores.entries()].sort(([, scoreA], [, scoreB]) => scoreB - scoreA)
                const leaderboardSnapshot: ServerMessage = {
                    type: "leaderboard snapshot",
                    leaderboard
                }

                for (const client of wss.clients) {
                    if (client.readyState === WebSocket.OPEN) {
                        client.send(JSON.stringify(leaderboardSnapshot))
                    }
                }

                socket.send(JSON.stringify(correctMsg))


            } else {
                console.log(`player ${playerId} guessed incorrectly`)

                const incorrectMsg: ServerMessage = {
                    type: "incorrect guess"
                }

                socket.send(JSON.stringify(incorrectMsg))
            }
        }
    })

})