import type { Position } from "./drawing"

type DrawMessage = {
    type: "draw";
    prev: Position | null;
    cur: Position;
}

export type ClientMessage = DrawMessage