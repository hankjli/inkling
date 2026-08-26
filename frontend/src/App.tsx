import Canvas from "./components/Canvas"
import styles from "./App.module.css"
import { useEffect, useState } from "react"
import type { Position } from "../../shared/drawing"
import type { ClientMessage } from "../../shared/message"

const App = () => {

  const [socket, setSocket] = useState<WebSocket | null>(null)

  useEffect(() => {
    const newSocket = new WebSocket("ws://localhost:3003")

    newSocket.addEventListener("open", () => {
      setSocket(newSocket)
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

  return (
    <div>
      <div className={styles.app}>
        <Canvas socket={socket} sendPos={sendPos}/>
      </div>
    </div>
  )
}

export default App