import { WebSocketServer, WebSocket } from "ws";
import { createServer } from "node:http";
import config from "./config.ts"
import type { ServerMessage } from "../../shared/message.ts"
import wordBank from "./wordBank.ts";

// a plain HTTP server so hosting platforms can health-check the service.
// the WebSocket server shares the same port by upgrading requests on it
const httpServer = createServer((request, response) => {
    if (request.url === "/healthz") {
        response.writeHead(200, { "Content-Type": "application/json" })
        response.end(JSON.stringify({ status: "ok" }))
        return
    }

    response.writeHead(404)
    response.end()
})

const wss = new WebSocketServer({ server: httpServer })

httpServer.listen(config.PORT, () => {
    console.log(`websocket server running on port ${config.PORT}`)
})

let nextId = 1
let selectedDrawer: number | null = null
let gameInProgress = false
let roundPrompt: string | undefined = undefined
let endsAt: number | null = null
let roundTimeoutId: ReturnType<typeof setTimeout> | null = null
let nextRoundTimeoutId: ReturnType<typeof setTimeout> | null = null

const roundDuration = 30_000
const players = new Map<WebSocket, number>()
const guessedCorrectly = new Set<number>()
const playerScores = new Map<number, number>() // id to score
const alreadyDrawn = new Set<number>()
const INITIAL_HISTORY_BYTES = 16 * 1024
const MAX_HISTORY_BYTES = 1024 * 1024

let roundDrawingHistory = Buffer.alloc(INITIAL_HISTORY_BYTES)
let historyLength = 0
let historyOverflowed = false

const appendToHistory = (frame: Buffer) => {
    while (historyLength + frame.length > roundDrawingHistory.length) {
        const grown = Math.min(roundDrawingHistory.length * 2, MAX_HISTORY_BYTES)

        if (grown <= roundDrawingHistory.length) {
            if (!historyOverflowed) {
                console.log("round history is full, stopped recording for replay")
                historyOverflowed = true
            }
            return
        }

        const bigger = Buffer.alloc(grown)
        roundDrawingHistory.copy(bigger, 0, 0, historyLength)
        roundDrawingHistory = bigger
    }

    frame.copy(roundDrawingHistory, historyLength)
    historyLength += frame.length
}

const broadcast = (message: ServerMessage) => {
    for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(message))
        }
    }
}

const maxPoints = 1000

const endRound = () => {
    roundTimeoutId = null
    selectedDrawer = null
    endsAt = null

    const remainingDrawers = [...players.values()].filter((id) => !alreadyDrawn.has(id))
    const isFinalRound = remainingDrawers.length === 0
    const haveEnoughPlayers = players.size >= 2

    guessedCorrectly.clear()
    let endMsg: ServerMessage | null = null

    if (!isFinalRound && haveEnoughPlayers) {
        endMsg = {
            type: "round ended"
        }
    } else {
        let largestScore = -1
        let winners = new Set<number>()
        for (const [id, score] of playerScores) {
            if (score > largestScore) {
                largestScore = score

                winners.clear()
                winners.add(id)
            } else if (score === largestScore) {
                winners.add(id)
            }
        }

        endMsg = {
            type: "game ended",
            winners: [...winners],
            winnerScore: largestScore,
        }
    }

    console.log(endMsg)

    for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(endMsg))
        }
    }
    if (isFinalRound || !haveEnoughPlayers) {
        console.log("game is over")
        endsAt = null
        gameInProgress = false
        alreadyDrawn.clear()
        return
    }

    console.log("round is over")

    nextRoundTimeoutId = setTimeout(() => {
        startNextRound()
    }, 3000)
}

const startNextRound = () => {
    historyLength = 0
    historyOverflowed = false
    nextRoundTimeoutId = null
    const potentialDrawers = [...players.values()].filter((id) => !alreadyDrawn.has(id))

    if (potentialDrawers.length === 0) {
        console.log("game is over")
        endsAt = null
        gameInProgress = false
        alreadyDrawn.clear()
        return
    }

    console.log("starting round...")
    const randomId = potentialDrawers[Math.floor(Math.random() * potentialDrawers.length)]
    roundPrompt = wordBank[Math.floor(Math.random() * wordBank.length)]
    endsAt = Date.now() + roundDuration
    
    if (randomId && roundPrompt) {
        alreadyDrawn.add(randomId)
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

        for (const client of wss.clients) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify(startMsg))
            }
            if (players.get(client) === selectedDrawer) {
                client.send(JSON.stringify(promptMsg))
            }
        }

        roundTimeoutId = setTimeout(endRound, roundDuration)
    }
}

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

    if (gameInProgress) {
        const startGameMsg: ServerMessage = {
            type: "start game"
        }

        socket.send(JSON.stringify(startGameMsg))

        if (selectedDrawer && endsAt) {
            const startRoundMsg: ServerMessage = {
                type: "round started",
                drawerId: selectedDrawer,
                endsAt
            }

            socket.send(JSON.stringify(startRoundMsg))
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
        guessedCorrectly.delete(playerId)
        

        if (gameInProgress) {
            if (players.size < 2) {
                if (nextRoundTimeoutId) {
                    clearTimeout(nextRoundTimeoutId)
                    nextRoundTimeoutId = null
                }
                if (roundTimeoutId) {
                    clearTimeout(roundTimeoutId)
                    roundTimeoutId = null
                }
                endRound()
            } else if (playerId === selectedDrawer || guessedCorrectly.size === players.size - 1) {
                if (roundTimeoutId) {
                    clearTimeout(roundTimeoutId)
                    roundTimeoutId = null
                    endRound()
                }
            }

        }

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

    socket.on("message", (message, isBinary) => {
        const playerId = players.get(socket)
        if (!playerId) {
            return
        }

        const curScore = playerScores.get(playerId)
        if (curScore === undefined) {
            return
        }

        if (isBinary) {
            if (!gameInProgress) {
                console.log("round not started")
                return
            }

            if (playerId !== selectedDrawer) {
                return
            }

            const frame = message as Buffer
            appendToHistory(frame)
            for (const client of wss.clients) {
                if (client.readyState === WebSocket.OPEN && socket !== client) {
                    client.send(frame, { binary: true })
                }
            }
            return
        }

        const msg = JSON.parse(message.toString())

        // handle game start
        if (msg.type === "start game") {
            if (gameInProgress) {
                console.log("game already in progress")
                return
            }

            if (players.size < 2) {
                console.log("need at least 2 players to start game")
                return
            }

            // reset leaderboard for new game
            playerScores.forEach((_, key) => playerScores.set(key, 0))
            const leaderboard = [...playerScores.entries()]

            const leaderboardSnapshot: ServerMessage = {
                type: "leaderboard snapshot",
                leaderboard
            }
            const startMsg: ServerMessage = {
                type: "start game"
            }

            for (const client of wss.clients) {
                if (client.readyState === WebSocket.OPEN) {
                    client.send(JSON.stringify(startMsg))
                    client.send(JSON.stringify(leaderboardSnapshot))
                }
            }

            gameInProgress = true

            startNextRound()
        }

        // process player guess for prompt
        if (msg.type === "player guess" && gameInProgress && endsAt) {

            if (playerId === selectedDrawer) {
                return
            }

            if (guessedCorrectly.has(playerId)) {
                return
            }

            const text = String(msg.guess ?? "").trim().slice(0, 200)
            const normalizedGuess = text.toLowerCase()
            const normalizedPrompt = (roundPrompt ?? "").toLowerCase()

            if (normalizedPrompt.length > 0 && normalizedGuess === normalizedPrompt) {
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

                broadcast({
                    type: "system message",
                    text: `Player ${playerId} guessed the word!`
                })

                if (guessedCorrectly.size === players.size - 1) {
                    // subtract 1 to disregard the selected drawer
                    console.log("all players already guessed")
                    if (roundTimeoutId) {
                        clearTimeout(roundTimeoutId)
                        roundTimeoutId = null
                        endRound()
                    }
                }
            } else {
                console.log(`player ${playerId} guessed incorrectly`)

                const incorrectMsg: ServerMessage = {
                    type: "incorrect guess"
                }

                socket.send(JSON.stringify(incorrectMsg))

                const leaksPrompt = normalizedPrompt.length > 0
                    && normalizedGuess.includes(normalizedPrompt)

                if (text.length > 0 && !leaksPrompt) {
                    broadcast({ type: "chat message", playerId, text })
                }
            }
        }
        if (msg.type === "request round history") {
            if (historyLength > 0) {
                socket.send(
                    Buffer.from(roundDrawingHistory.subarray(0, historyLength)),
                    { binary: true },
                )
            }
        }
    })

})