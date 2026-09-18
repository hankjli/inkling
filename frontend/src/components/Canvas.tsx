import { useRef, useEffect } from "react"
import type { Position } from "../../../shared/drawing"
import type { ClientMessage } from "../../../shared/message"
import { decodeDrawingMessages } from "../../../shared/protocol"
import styles from "./Canvas.module.css"

type BrushState = {
    color: string;
    size: number;
    mode: "draw" | "erase";
}

type CanvasProps = {
    onStrokeStart: (pos: Position) => void;
    onDraw: (pos: Position) => void;
    socket: WebSocket | null;
    canDraw: boolean;
    brushColor: string;
    brushSize: number;
    toolMode: "draw" | "erase";
}

const DEFAULT_BRUSH: BrushState = { color: "#000000", size: 4, mode: "draw" }

const Canvas = ({ onStrokeStart, onDraw, socket, canDraw, brushColor, brushSize, toolMode }: CanvasProps) => {

    const isDrawing = useRef(false)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const contextRef = useRef<CanvasRenderingContext2D | null>(null)
    const prevPosition = useRef<Position | null>(null)

    const receivedBrush = useRef<BrushState>(DEFAULT_BRUSH)
    const receivedLastPoint = useRef<Position | null>(null)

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

    const applyBrush = (brush: BrushState) => {
        if (contextRef.current) {
            contextRef.current.strokeStyle = brush.color
            contextRef.current.lineWidth = brush.size
            contextRef.current.globalCompositeOperation = brush.mode === "draw" ? "source-over" : "destination-out"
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
            // control messages are JSON text
            if (typeof event.data !== "string") {
                for (const data of decodeDrawingMessages(event.data as ArrayBuffer)) {
                    if (data.type === "brush state") {
                        receivedBrush.current = { color: data.color, size: data.size, mode: data.mode }
                    } else if (data.type === "stroke start") {
                        applyBrush(receivedBrush.current)
                        drawDot(data.x, data.y)
                        receivedLastPoint.current = { x: data.x, y: data.y }
                    } else if (data.type === "draw") {
                        applyBrush(receivedBrush.current)
                        if (receivedLastPoint.current) {
                            drawLine(receivedLastPoint.current, { x: data.x, y: data.y })
                        } else {
                            drawDot(data.x, data.y)
                        }
                        receivedLastPoint.current = { x: data.x, y: data.y }
                    }
                }

                return
            }

            const data = JSON.parse(event.data)

            if (data.type === "round started" || data.type === "start game") {
                if (contextRef.current && canvasRef.current) {
                    contextRef.current.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
                }
                // reset receiver drawing state for the fresh canvas
                receivedBrush.current = DEFAULT_BRUSH
                receivedLastPoint.current = null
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

        return { x: Math.round(x), y: Math.round(y) }
    }

    const handleDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const {x, y} = getCanvasPoint(event)

        if (event.button === 0 && canDraw) {
            isDrawing.current = true
            drawDot(x, y)
            onStrokeStart({x, y})
            prevPosition.current = {x, y}
        }
    }

    const handleMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const {x, y} = getCanvasPoint(event)

        if (isDrawing.current && prevPosition.current && canDraw) {
            drawLine(prevPosition.current, {x, y})
            onDraw({x, y})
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