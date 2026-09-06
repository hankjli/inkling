import Canvas from "./components/Canvas"
import styles from "./App.module.css"
import { useEffect, useState } from "react"
import type { Position } from "../../shared/drawing"
import type { ClientMessage } from "../../shared/message"

const App = () => {

  const [socket, setSocket] = useState<WebSocket | null>(null)
  const [playerId, setPlayerId] = useState<number | null>(null)
  const [drawerId, setDrawerId] = useState<number | null>(null)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [timeLeft, setTimeLeft] = useState<number | null>(null)
  const [prompt, setPrompt] = useState<string | null>(null)
  const [guess, setGuess] = useState("")
  const [guessedCorrectly, setGuessedCorrectly] = useState(false)
  const [leaderboard, setLeaderboard] = useState<[number, number][] | null>(null)
  const [inProgress, setInProgress] = useState(false)
  const [brushColor, setBrushColor] = useState("#000000")
  const [brushSize, setBrushSize] = useState(4)
  const [toolMode, setToolMode] = useState<"draw" | "erase">("draw")

  useEffect(() => {
    const newSocket = new WebSocket("ws://localhost:3003")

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
        setDrawerId(data.drawerId)
        console.log("round started")
        setEndsAt(data.endsAt)
        setTimeLeft(Math.max(0, Math.ceil((data.endsAt - Date.now()) / 1000)))
      }
      if (data.type === "round ended") {
        setDrawerId(null)
        setEndsAt(null)
        setTimeLeft(0)
        setPrompt(null)
        setGuessedCorrectly(false)
        setGuess("")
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
        setGuess("")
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

  const sendPos = (prev: Position | null, cur: Position) => {
    if (socket && socket.readyState === WebSocket.OPEN) {

      const message: ClientMessage = {
        type: "draw",
        prev,
        cur,
        brushColor,
        brushSize,
        toolMode: toolMode === "draw" ? "source-over" : "destination-out"
      }

      socket.send(JSON.stringify(message))
    }
  }

  const handleGuess = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()

    const guessMsg: ClientMessage = {
      type: "player guess",
      guess
    }

    socket?.send(JSON.stringify(guessMsg))

    setGuess("")
  }

  const handleGuessChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setGuess(event.target.value)
  }

  const handleGameStart = () => {
    socket?.send(JSON.stringify({type: "start game"}))
  }

  const handleColorChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setBrushColor(event.target.value)
  }

  const handleSizeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setBrushSize(Number(event.target.value))
  }

  const handleToolChange = () => {
    setToolMode(toolMode === "draw" ? "erase" : "draw")
  }

  const canDraw = (playerId !== null) && (drawerId !== null) && (playerId === drawerId)
  const canGuess = drawerId !== null && !canDraw && !guessedCorrectly
  // const leaderboard = [...playerScores.entries()].sort(([, scoreA], [, scoreB]) => scoreB - scoreA)

  return (
    <div>
      <h2>player {playerId}</h2>
      <h4>drawer id: {drawerId}</h4>
      <h4>time left in round: {timeLeft}</h4>
      <div>
        {leaderboard?.map((player) => <div key={player[0]}>player {player[0]}: {player[1]} points</div>)}
      </div>
      <div className={styles.game}>

        <h3 style={{visibility: prompt ? "visible" : "hidden"}}>prompt: {prompt}</h3>

        <Canvas canDraw={canDraw} socket={socket} sendPos={sendPos} brushColor={brushColor} brushSize={brushSize} toolMode={toolMode} />

        <form style={{visibility: canGuess ? "visible" : "hidden"}} onSubmit={handleGuess}>
          <input className={styles.guessBox} placeholder="Guess the prompt..." value={guess} onChange={handleGuessChange}></input>
          <button type="submit">submit</button>
        </form>
      </div>

      <div className={styles.toolBox} style={{visibility: canDraw ? "visible" : "hidden"}} >
        <input type="color" value={brushColor} onChange={handleColorChange} ></input>
        <input type="range" min="1" max="20" value={brushSize} onChange={handleSizeChange} ></input>
        <button onClick={handleToolChange}>{toolMode === "draw" ? "erase" : "draw"}</button>
      </div>
      <button style={{visibility: inProgress ? "hidden" : "visible"}} onClick={handleGameStart}>start game</button>
      <div>{brushColor}</div>
      <div>{brushSize}</div>
    </div>
  )
}

export default App