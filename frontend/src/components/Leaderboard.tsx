import styles from "./Leaderboard.module.css"

type leaderboardProps = {
    leaderboard: [number, number][] | null;
    playerId: number | null;
}

const Leaderboard = ({ leaderboard, playerId }: leaderboardProps) => {

    return (
        <aside className={styles.leaderboard} >
            <h3 className={styles.leaderboardTitle} >Leaderboard</h3>

            <div className={styles.leaderboardList} >
                {leaderboard?.map(([id, score], index) => (
                    <div className={`${styles.playerRow} ${id === playerId ? styles.currentPlayer : ""}`} key={id} >
                        <span>
                            <strong>#{index + 1}</strong> Player {id}
                        </span>
                        <span>{score} pts</span>
                    </div>
                ))}
            </div>
        </aside>
    )
}

export default Leaderboard


/*
<aside className={styles.leaderboard}>
          <h3 className={styles.leaderboardTitle}>Leaderboard</h3>

          <div className={styles.leaderboardList}>
            {leaderboard?.map(([id, score], index) => (
              <div className={`${styles.playerRow} ${id === playerId ? styles.currentPlayer : ""}`} key={id}>
                <span>
                  <strong>#{index + 1}</strong> Player {id}
                </span>
                <span>{score} pts</span>
              </div>
            ))}
          </div>
        </aside>

*/