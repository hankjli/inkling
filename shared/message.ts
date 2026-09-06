import type { Position } from "./drawing"

export type DrawMessage = {
    type: "draw";
    prev: Position | null;
    cur: Position;
    brushColor: string;
    brushSize: number;
    toolMode: "source-over" | "destination-out";
}

type ConnectionMessage = {
    type: "connection";
    playerId: number;
}

type StartGameMessage = {
    type: "start game"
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
}

type IncorrectGuessMessage = {
    type: "incorrect guess";
}

type LeaderBoardSnapshotMessage = {
    type: "leaderboard snapshot",
    leaderboard: [number, number][]
}

type GameEndedMessage = {
    type: "game ended";
    winners: number[]
    winnerScore: number;
}

type RequestRoundHistoryMessage = {
    type: "request round history"
}

export type ClientMessage = DrawMessage | StartGameMessage | PlayerGuessMessage | RequestRoundHistoryMessage
export type ServerMessage = ConnectionMessage | DrawMessage | RoundStartedMessage | RoundEndedMessage | DrawerPromptMessage | CorrectGuessMessage | IncorrectGuessMessage | LeaderBoardSnapshotMessage | GameEndedMessage | StartGameMessage