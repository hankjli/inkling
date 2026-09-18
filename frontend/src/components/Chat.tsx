import { useEffect, useRef } from "react"
import styles from "./Chat.module.css"

export type ChatEntry = {
    id: number;
    playerId: number | null;
    text: string;
}

type ChatProps = {
    entries: ChatEntry[];
    playerId: number | null;
}

const Chat = ({ entries, playerId }: ChatProps) => {

    const bottomRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ block: "end" })
    }, [entries])

    return (
        <aside className={styles.chat} >
            <h3 className={styles.chatTitle} >Chat</h3>

            <div className={styles.chatList} >
                {entries.map((entry) => (
                    entry.playerId === null ? (
                        <div className={styles.systemRow} key={entry.id} >
                            {entry.text}
                        </div>
                    ) : (
                        <div className={`${styles.chatRow} ${entry.playerId === playerId ? styles.currentPlayer : ""}`} key={entry.id} >
                            <strong>Player {entry.playerId}</strong>
                            <span>{entry.text}</span>
                        </div>
                    )
                ))}
                <div ref={bottomRef} />
            </div>
        </aside>
    )
}

export default Chat
