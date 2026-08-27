import Canvas from "./components/Canvas"
import styles from "./App.module.css"
import { useEffect, useState } from "react"
import type { Position } from "../../shared/drawing"
import type { ClientMessage } from "../../shared/message"

const App = () => {

  const [socket, setSocket] = useState<WebSocket | null>(null)
  const [playerId, setPlayerId] = useState<number | null>(null)
  const [drawerId, setDrawerId] = useState<number | null>(null)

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
        console.log(`drawer id set to ${data.drawerId}`)
      }
    })

    return () => {
      newSocket.close()
      setSocket(null)
    }
  }, [])

  const sendPos = (prev: Position | null, cur: Position) => {
    if (socket && socket.readyState === WebSocket.OPEN) {

      const message: ClientMessage = {
        type: "draw",
        prev,
        cur
      }

      socket.send(JSON.stringify(message))
    }
  }

  const canDraw = (playerId !== null) && (drawerId !== null) && (playerId === drawerId)

  return (
    <div>
      <h2>player {playerId}</h2>
      <h4>drawer id: {drawerId}</h4>
      <div className={styles.app}>
        <Canvas canDraw={canDraw} socket={socket} sendPos={sendPos}/>
      </div>
      <button onClick={() => socket?.send(JSON.stringify({type: "start round"}))}>start round</button>
    </div>
  )
}

export default App