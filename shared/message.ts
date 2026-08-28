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

export type ClientMessage = DrawMessage | StartRoundMessage
export type ServerMessage = ConnectionMessage | DrawMessage | RoundStartedMessage | RoundEndedMessage