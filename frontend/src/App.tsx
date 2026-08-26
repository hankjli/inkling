import Canvas from "./components/Canvas"
import styles from "./App.module.css"
import { useEffect, useState } from "react"
import type { Position } from "./types/drawing"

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
    if (socket && socket.readyState === 1) {
      socket.send(JSON.stringify({prev, cur}))
      console.log("position sent")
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