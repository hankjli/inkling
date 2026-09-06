import { useRef, useEffect } from "react"
import type { Position } from "../../../shared/drawing"
import type { ClientMessage } from "../../../shared/message"
import styles from "./Canvas.module.css"

type CanvasProps = {
    sendPos: (prev: Position | null, cur: Position) => void;
    socket: WebSocket | null;
    canDraw: boolean;
    brushColor: string;
    brushSize: number;
    toolMode: "draw" | "erase";
}

const Canvas = ({ sendPos, socket, canDraw, brushColor, brushSize, toolMode }: CanvasProps) => {

    const isDrawing = useRef(false)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const contextRef = useRef<CanvasRenderingContext2D | null>(null)
    const prevPosition = useRef<Position | null>(null)

    const drawDot = (x: number, y:number) => {
        if (contextRef.current) {
            const radius = contextRef.current.lineWidth / 2
            contextRef.current.beginPath()
            contextRef.current.arc(x, y, radius, 0, Math.PI * 2)
            contextRef.current.fillStyle = contextRef.current.strokeStyle
            contextRef.current.fill()
        }
    }

    const drawLine = (prev: Position, cur: Position) => {
        if (contextRef.current) {
            contextRef.current.beginPath()
            contextRef.current.moveTo(prev.x, prev.y)
            contextRef.current.lineTo(cur.x, cur.y)
            contextRef.current.stroke()
        }
    }

    const handleUp = () => {
        isDrawing.current = false
        prevPosition.current = null
    }

    useEffect(() => {
        if (canvasRef.current) {
            contextRef.current = canvasRef.current.getContext("2d")
            if (contextRef.current) {
                contextRef.current.lineCap = "round"
                contextRef.current.lineJoin = "round"
                contextRef.current.lineWidth = brushSize
                contextRef.current.strokeStyle = brushColor
                contextRef.current.globalCompositeOperation = toolMode === "draw" ? "source-over" : "destination-out"
            }
        }

        window.addEventListener("blur", handleUp)

        return () => {
            window.removeEventListener("blur", handleUp)
        }

    }, [brushColor, brushSize, canDraw, toolMode])

    useEffect(() => {
        const handleDrawingAndClear = (event: MessageEvent) => {
            const data = JSON.parse(event.data)

            if (data.type === "draw") {
                console.log("position received")
                if (contextRef.current) {
                    contextRef.current.strokeStyle = data.brushColor
                    contextRef.current.lineWidth = data.brushSize
                    contextRef.current.globalCompositeOperation = data.toolMode
                }
                if (!data.prev) {
                    drawDot(data.cur.x, data.cur.y)
                } else {
                    drawLine(data.prev, data.cur)
                }
            } else if (data.type === "round started") {
                if (contextRef.current && canvasRef.current) {
                    contextRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
                }
            } else if (data.type === "start game") {
                if (contextRef.current && canvasRef.current) {
                    contextRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
                }
            }
        }

        if (socket) {
            socket.addEventListener("message", handleDrawingAndClear)

            const getRoundHistoryMsg: ClientMessage = {
                type: "request round history"
            }
            socket.send(JSON.stringify(getRoundHistoryMsg))
        }

        return () => {
            if (socket) {
                socket.removeEventListener("message", handleDrawingAndClear)
            }
        }
    }, [socket])

    const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const rect = event.currentTarget.getBoundingClientRect()
        const x = event.clientX - rect.left
        const y = event.clientY - rect.top

        return {x, y}
    }

    const handleDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const {x, y} = getCanvasPoint(event)

        if (event.button === 0 && canDraw) {
            isDrawing.current = true
            drawDot(x, y)
            sendPos(null, {x, y})
            prevPosition.current = {x, y}
        }
    }

    const handleMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const {x, y} = getCanvasPoint(event)

        if (isDrawing.current && prevPosition.current && canDraw) {
            drawLine(prevPosition.current, {x, y})
            sendPos(prevPosition.current, {x, y})
            prevPosition.current = {x, y}
        }
    }


    return (
        <div>
            <canvas 
                width={500} 
                height={500} 
                className={`${styles.canvas} ${canDraw ? styles.canDraw : styles.cannotDraw}`} 
                onPointerDown={handleDown}
                onPointerUp={handleUp}
                onPointerLeave={handleUp}
                onPointerCancel={handleUp}
                onPointerMove={handleMove}
                ref={canvasRef}
            />
        </div>
    )
}

export default Canvas