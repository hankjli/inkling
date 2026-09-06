import styles from "./GuessForm.module.css"
import { useState } from "react"

type guessFormProps = {
    handleGuess: (guess: string) => void;
}

const GuessForm = ({ handleGuess }: guessFormProps) => {
    const [guess, setGuess] = useState("")

    const handleGuessChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setGuess(event.target.value)
    }

    const handleSubmit = (event: React.SubmitEvent<HTMLFormElement>) => {
        event.preventDefault()
        handleGuess(guess)
        setGuess("")
    }

    return (
        <form onSubmit={handleSubmit} >
            <input 
                className={styles.guessBox}
                placeholder="Enter your guess"
                value={guess}
                onChange={handleGuessChange}
            />
            <button className={styles.primaryButton} type="submit">Guess</button>
        </form>
    )
}

export default GuessForm

/*
    <form 
        style={{visibility: canGuess ? "visible" : "hidden"}} 
        onSubmit={handleGuess}
    >
        <input 
        className={styles.guessBox} 
        placeholder="Guess the prompt..." 
        value={guess} onChange={handleGuessChange}
        />
        <button type="submit">submit</button>
    </form>
*/