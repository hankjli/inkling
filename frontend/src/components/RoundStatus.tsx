import styles from "./RoundStatus.module.css"

type RoundStatusProps = {
    inProgress: boolean;
    canDraw: boolean;
    drawerId: number | null;
    prompt: string | null;
    timeLeft: number | null;
}

const RoundStatus = ({ inProgress, canDraw, drawerId, prompt, timeLeft}: RoundStatusProps) => {

    const roundActive = drawerId !== null
    let label = "Waiting room"
    let heading = "Ready to play?"

    if (inProgress && !roundActive) {
        label = "Between rounds"
        heading = "Next round starting..."
    } else if (canDraw) {
        label = "Your turn to draw"
        heading = prompt ?? "Choosing your word..."
    } else if (roundActive) {
        label = `Player ${drawerId} is drawing`
        heading = "Guess the drawing"
    }

    const timerIsUrgent = roundActive && timeLeft !== null && timeLeft <= 10

    return (
        <section className={styles.roundStatus}>
            <div>
                <span className={styles.label}>{label}</span>
                <h2 className={styles.heading}>{heading}</h2>
            </div>

            <div className={`${styles.timer} ${timerIsUrgent ? styles.timerUrgent : ""}`}>
                <span>TIME</span>
                <strong>{roundActive ? (timeLeft ?? "-") : "-"}</strong>
            </div>
        </section>
    )
}

export default RoundStatus