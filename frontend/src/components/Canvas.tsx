import { useRef, useEffect } from "react"
import styles from "./Canvas.module.css"

const Canvas = () => {

    type Position = {
        x: number
        y: number
    }

    const isDrawing = useRef(false)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const contextRef = useRef<CanvasRenderingContext2D | null>(null)
    const prevPosition = useRef<Position | null>(null)

    useEffect(() => {
        if (canvasRef.current) {
            contextRef.current = canvasRef.current.getContext("2d")
        }
    }, [])

    const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const rect = event.currentTarget.getBoundingClientRect()
        const x = event.clientX - rect.left
        const y = event.clientY - rect.top

        return {x, y}
    }

    const handleDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const {x, y} = getCanvasPoint(event)

        if (event.button === 0) {
            isDrawing.current = true

            if (contextRef.current) {
                contextRef.current.lineWidth = 4

                contextRef.current.beginPath()
                contextRef.current.arc(x, y, 2, 0, Math.PI * 2)
                contextRef.current.fillStyle = contextRef.current.strokeStyle
                contextRef.current.fill()
            }

            prevPosition.current = {x, y}
        }
    }

    const handleUp = () => {
        isDrawing.current = false
        prevPosition.current = null
    }

    const handleMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
        const {x, y} = getCanvasPoint(event)

        if (isDrawing.current) {

            if (contextRef.current && prevPosition.current) {
                contextRef.current.beginPath()
                contextRef.current.moveTo(prevPosition.current.x, prevPosition.current.y)
                contextRef.current.lineTo(x, y)
                contextRef.current.stroke()

                prevPosition.current = {x, y}
            }
        }
    }


    return (
        <div>
            <canvas 
                width={500} 
                height={500} 
                className={styles.canvas} 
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