export type StrokeStartMessage = {
    type: "stroke start";
    x: number;
    y: number;
}

export type DrawMessage = {
    type: "draw";
    x: number;
    y: number;
}

export type BrushStateMessage = {
    type: "brush state";
    color: string;
    size: number;
    mode: "draw" | "erase";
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

type ChatMessage = {
    type: "chat message";
    playerId: number;
    text: string;
}

type SystemMessage = {
    type: "system message";
    text: string;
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

export type ClientMessage = StrokeStartMessage | DrawMessage | BrushStateMessage | StartGameMessage | PlayerGuessMessage | RequestRoundHistoryMessage
export type ServerMessage = ChatMessage | SystemMessage | ConnectionMessage | StrokeStartMessage | DrawMessage | BrushStateMessage | RoundStartedMessage | RoundEndedMessage | DrawerPromptMessage | CorrectGuessMessage | IncorrectGuessMessage | LeaderBoardSnapshotMessage | GameEndedMessage | StartGameMessage