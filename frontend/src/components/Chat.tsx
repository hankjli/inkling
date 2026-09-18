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

// spreads player colours around the wheel so neighbouring ids look distinct
const authorColor = (id: number) => `hsl(${(id * 137.5) % 360} 62% 38%)`

const Chat = ({ entries, playerId }: ChatProps) => {

    const bottomRef = useRef<HTMLDivElement | null>(null)

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ block: "end" })
    }, [entries])

    return (
        <aside className={styles.chat} >
            <h3 className={styles.chatTitle} >Chat</h3>

            <div className={styles.chatList} >
                {entries.length === 0 && (
                    <p className={styles.emptyState} >No messages yet</p>
                )}

                {entries.map((entry) => (
                    entry.playerId === null ? (
                        <p className={styles.systemLine} key={entry.id} >{entry.text}</p>
                    ) : (
                        <p className={styles.chatLine} key={entry.id} >
                            <span
                                className={styles.author}
                                style={{ color: authorColor(entry.playerId) }}
                            >
                                Player {entry.playerId}{entry.playerId === playerId ? " (you)" : ""}:
                            </span>
                            {" "}{entry.text}
                        </p>
                    )
                ))}

                <div ref={bottomRef} />
            </div>
        </aside>
    )
}

export default Chat
