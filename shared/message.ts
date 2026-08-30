import type { Position } from "./drawing"

type DrawMessage = {
    type: "draw";
    prev: Position | null;
    cur: Position;
}

type ConnectionMessage = {
    type: "connection";
    playerId: number;
}

type StartRoundMessage = {
    type: "start round"
}

type RoundStartedMessage = {
    type: "round started";
    drawerId: number;
    endsAt: number;
}

type RoundEndedMessage = {
    type: "round ended";
}

type DrawerPromptMessage = {
    type: "drawer prompt";
    prompt: string;
}

type PlayerGuessMessage = {
    type: "player guess";
    guess: string;
}

type CorrectGuessMessage = {
    type: "correct guess";
    playerId: number;
    score: number;
}

type IncorrectGuessMessage = {
    type: "incorrect guess";
}

type LeaderBoardSnapshotMessage = {
    type: "leaderboard snapshot",
    leaderboard: [number, number][]
}

export type ClientMessage = DrawMessage | StartRoundMessage | PlayerGuessMessage
export type ServerMessage = ConnectionMessage | DrawMessage | RoundStartedMessage | RoundEndedMessage | DrawerPromptMessage | CorrectGuessMessage | IncorrectGuessMessage | LeaderBoardSnapshotMessage