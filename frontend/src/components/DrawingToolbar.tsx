import styles from "./DrawingToolbar.module.css"

type DrawingToolbarProps = {
    brushColor: string;
    setBrushColor: (color: string) => void;
    brushSize: number;
    setBrushSize: (size: number) => void
    toolMode: "draw" | "erase";
    setToolMode: (mode: "draw" | "erase") => void;
}

const DrawingToolbar = ({ brushColor, setBrushColor, brushSize, setBrushSize, toolMode, setToolMode}: DrawingToolbarProps) => {
    return (
        <div className={styles.toolBox}>
            <label className={styles.colorControl}>
                <span>COLOR</span>
                <input 
                    type="color"
                    value={brushColor}
                    onChange={(event) => setBrushColor(event.target.value)}
                />
            </label>

            <label className={styles.sizeControl}>
                <span>SIZE {brushSize}</span>
                <input 
                    type="range"
                    min="1"
                    max="25"
                    value={brushSize}
                    onChange={(event) => setBrushSize(Number(event.target.value))}
                />
            </label>

            <button 
                className={`${styles.toolButton} ${toolMode === "erase" ? styles.activeTool : ""}`}
                onClick={() => setToolMode(toolMode === "draw" ? "erase" : "draw")}
            >
                {toolMode === "draw" ? "Erase" : "Draw"}
            </button>
        </div>
    )
}

export default DrawingToolbar

/*
    <div 
        className={styles.toolBox} 
        style={{visibility: canDraw ? "visible" : "hidden"}} 
    >
        <input 
        type="color" 
        value={brushColor} 
        onChange={handleColorChange}
        />
        <input 
        type="range" 
        min="1" max="20" 
        value={brushSize} 
        onChange={handleSizeChange}
        />
        <button onClick={handleToolChange}>
        {toolMode === "draw" ? "erase" : "draw"}
        </button>
    </div>
*/