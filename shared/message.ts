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

export type ClientMessage = DrawMessage
export type ServerMessage = ConnectionMessage | DrawMessage