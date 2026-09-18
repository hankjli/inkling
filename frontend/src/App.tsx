import Canvas from "./components/Canvas"
import Leaderboard from "./components/Leaderboard"
import GuessForm from "./components/GuessForm"
import DrawingToolbar from "./components/DrawingToolbar"
import RoundStatus from "./components/RoundStatus"
import Chat from "./components/Chat"
import type { ChatEntry } from "./components/Chat"

import styles from "./App.module.css"
import { useEffect, useRef, useState } from "react"
import type { Position } from "../../shared/drawing"
import type { ClientMessage } from "../../shared/message"
import { encodeDrawingMessage } from "../../shared/protocol"

// falls back to the local backend so dev works with no env setup.
// must be wss:// in production or browsers block it as mixed content.
const WS_URL = import.meta.env.VITE_WS_URL ?? "ws://localhost:3003"

const App = () => {

  const [socket, setSocket] = useState<WebSocket | null>(null)
  const [playerId, setPlayerId] = useState<number | null>(null)
  const [drawerId, setDrawerId] = useState<number | null>(null)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [prompt, setPrompt] = useState<string | null>(null)
  const [guessedCorrectly, setGuessedCorrectly] = useState(false)
  const [leaderboard, setLeaderboard] = useState<[number, number][]>([])
  const [inProgress, setInProgress] = useState(false)
  const [brushColor, setBrushColor] = useState("#000000")
  const [brushSize, setBrushSize] = useState(4)
  const [toolMode, setToolMode] = useState<"draw" | "erase">("draw")
  const [chatEntries, setChatEntries] = useState<ChatEntry[]>([])

  const nextChatId = useRef(0)

  const lastSentBrush = useRef<{ color: string; size: number; mode: "draw" | "erase" } | null>(null)

  const appendChat = (playerId: number | null, text: string) => {
    setChatEntries((entries) => [...entries, { id: nextChatId.current++, playerId, text }])
  }

  useEffect(() => {
    const newSocket = new WebSocket(WS_URL)
    // drawing frames arrive as binary
    newSocket.binaryType = "arraybuffer"

    newSocket.addEventListener("open", () => {
      setSocket(newSocket)
    })

    newSocket.addEventListener("message", (event) => {
      const data = JSON.parse(event.data)

      if (data.type === "connection") {
        setPlayerId(data.playerId)
        console.log(`player id set to ${data.playerId}`)
      }
      if (data.type === "round started") {
        setChatEntries([])
        setDrawerId(data.drawerId)
        console.log("round started")
        setEndsAt(data.endsAt)
        setTimeLeft(Math.max(0, Math.ceil((data.endsAt - Date.now()) / 1000)))
        // receivers reset to the default brush each round
        lastSentBrush.current = null
      }
      if (data.type === "round ended") {
        setDrawerId(null)
        setEndsAt(null)
        setTimeLeft(0)
        setPrompt(null)
        setGuessedCorrectly(false)
        setToolMode("draw")
        console.log("round over")
      }
      if (data.type === "game ended") {
        setInProgress(false)
        setDrawerId(null)
        setEndsAt(null)
        setTimeLeft(0)
        setPrompt(null)
        setGuessedCorrectly(false)
        setBrushColor("#000000")
        setBrushSize(4)
        setToolMode("draw")
        console.log("game over")
        if (data.winners.length === 1) {
          console.log(`winner: player ${data.winners[0]} with a score of ${data.winnerScore}`)
        } else {
          for (const id of data.winners) {
            console.log(`player ${id} tied with a score of ${data.winnerScore}`)
          }
        }
      }
      if (data.type === "drawer prompt") {
        setPrompt(data.prompt)
      }
      if (data.type === "correct guess") {
        setGuessedCorrectly(true)
      }
      if (data.type === "chat message") {
        appendChat(data.playerId, data.text)
      }
      if (data.type === "system message") {
        appendChat(null, data.text)
      }
      if (data.type === "leaderboard snapshot") {
        setLeaderboard(data.leaderboard)
      }
      if (data.type === "start game") {
        setInProgress(true)
      }
    })

    return () => {
      newSocket.close()
      setSocket(null)
    }
  }, [])

  useEffect(() => {
    if (endsAt) {
      const intervalId = setInterval(() => {
        setTimeLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
      }, 1000)

      return () => {
        clearInterval(intervalId)
      }
    }
  }, [endsAt])

  const handleStrokeStart = (pos: Position) => {
    if (socket && socket.readyState === WebSocket.OPEN) {

      // only send brush state when it differs from what was last sent
      const last = lastSentBrush.current
      if (!last || last.color !== brushColor || last.size !== brushSize || last.mode !== toolMode) {
        socket.send(encodeDrawingMessage({
          type: "brush state",
          color: brushColor,
          size: brushSize,
          mode: toolMode
        }))
        lastSentBrush.current = { color: brushColor, size: brushSize, mode: toolMode }
      }

      socket.send(encodeDrawingMessage({
        type: "stroke start",
        x: pos.x,
        y: pos.y
      }))
    }
  }

  const handleDraw = (pos: Position) => {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(encodeDrawingMessage({
        type: "draw",
        x: pos.x,
        y: pos.y
      }))
    }
  }

  const handleGuess = (guess: string) => {
    const guessMsg: ClientMessage = {
      type: "player guess",
      guess
    }

    socket?.send(JSON.stringify(guessMsg))
  }

  const handleGameStart = () => {
    socket?.send(JSON.stringify({type: "start game"}))
  }

  const canDraw = (playerId !== null) && (drawerId !== null) && (playerId === drawerId)
  const canGuess = drawerId !== null && !canDraw && !guessedCorrectly
  // const leaderboard = [...playerScores.entries()].sort(([, scoreA], [, scoreB]) => scoreB - scoreA)

  return (
    <div className={styles.page}>
      <h2 className={styles.playerId}>Player {playerId ?? "-"}</h2>

      <div className={styles.contentLayout}>
        <main className={styles.gameArea}>
          <div className={styles.game}>

            <RoundStatus 
              inProgress={inProgress}
              canDraw={canDraw}
              drawerId={drawerId}
              prompt={prompt}
              timeLeft={timeLeft}
            />

            <div className={styles.canvasFrame}>
              <Canvas
                canDraw={canDraw}
                socket={socket}
                onStrokeStart={handleStrokeStart}
                onDraw={handleDraw}
                brushColor={brushColor}
                brushSize={brushSize}
                toolMode={toolMode}
              />
            </div>

            <div className={styles.controlDock}>
              {!inProgress && <button 
                className={styles.startButton}
                onClick={handleGameStart}
                disabled={socket === null}
              >
                Start game
              </button>}

              {canDraw && <DrawingToolbar 
                brushColor={brushColor} 
                setBrushColor={setBrushColor} 
                brushSize={brushSize}
                setBrushSize={setBrushSize}
                toolMode={toolMode}
                setToolMode={setToolMode}
              />}

              {canGuess && <GuessForm handleGuess={handleGuess} />}

            </div>

          </div>

        </main>

        <div className={styles.sidebar}>
          <Leaderboard leaderboard={leaderboard} playerId={playerId} />
          <Chat entries={chatEntries} playerId={playerId} />
        </div>

      </div>
    </div>
  )
}

export default App