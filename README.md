# Inkling

A real-time multiplayer Pictionary game built to explore wire-protocol design and
measured optimization. One player draws a prompt; everyone else races to guess it.

**Live:** https://inkling.hankli3000.workers.dev

> The backend runs on a free instance that sleeps after ~15 minutes idle. The first
> connection may take 30–60s to wake it.

---

## What it does

- Server-authoritative rounds: drawer selection, 30-second timers, scoring by
  remaining time, winner detection across a full game
- Live drawing relayed to every other player, with brush colour, size and eraser
- In-game chat that doubles as the guess input, with answer-leak prevention
- Mid-round join: late players receive the drawing so far in a single replay message

**Stack:** TypeScript end to end — React + Vite on the client, Node + `ws` on the
server, with a shared protocol module and a standalone benchmark harness.

---

## The interesting part: a custom binary protocol

Drawing generates the overwhelming majority of traffic — one message per pointer
move, ~60/second while drawing. Everything else (rounds, scores, chat) is rare by
comparison. So the protocol is **split by traffic profile**: the drawing hot path is
binary, everything else stays JSON, both over the same WebSocket connection.

The original message looked like this:

```json
{"type":"draw","prev":{"x":123,"y":250},"cur":{"x":124,"y":251},
 "brushColor":"#000000","brushSize":4,"toolMode":"source-over"}
```

158 bytes to say "the pen moved one pixel." It was cut down in four measured steps:

| Step | Bytes/msg | Reduction | What changed |
|---|---|---|---|
| Original JSON | 157.6 | — | |
| Restructured | 46.8 | 70.2% | dropped `prev` (derivable from the last point); hoisted brush state to a separate per-stroke message |
| Rounded coords | 30.8 | 80.4% | integer pixels — `250.238…` serialises as 12 characters |
| **Binary** | **5.0** | **96.8%** | 1-byte opcode + two little-endian `uint16` coordinates |

The wire format is deliberately self-describing: the opcode determines each frame's
length, so frames pack back-to-back in a buffer with no separators or length
prefixes.

```
draw          [ 03 ][ x:uint16 ][ y:uint16 ]        5 bytes
stroke start  [ 02 ][ x:uint16 ][ y:uint16 ]        5 bytes
brush state   [ 01 ][ r ][ g ][ b ][ size ][ mode ] 6 bytes
```

### Why not just turn on compression?

`permessage-deflate` was measured rather than assumed, and the results argued
against it:

- With `ws`'s defaults it does **nothing** — the `threshold: 1024` option means
  every message under 1 KB is sent uncompressed, and these are ~150 bytes.
- Forced on with context takeover it reached 87% on the *original* JSON, but that
  depends entirely on a sliding window spanning messages. Compressing each message
  independently gave only 22%, because the redundancy lives *between* messages, not
  inside them.
- Applied to the **binary** protocol it made messages **35% larger** — once the
  redundancy is gone structurally, all that remains is per-message overhead.

Eliminating redundancy by design beat compressing it after the fact, and cost no
CPU or per-connection memory.

---

## Server memory

Round history is kept so late joiners can be sent the drawing so far. Storing one
`Buffer` per frame meant ~100 bytes of object overhead to hold 5 bytes of payload —
20× more bookkeeping than data.

Frames are now copied into a single contiguous buffer with a write offset, grown by
doubling and capped. Clearing a round is `historyLength = 0` — no allocation, no
garbage.

| Storage strategy | Retained heap (1,800 frames) |
|---|---|
| Parsed JSON objects (original) | 339 KB |
| One `Buffer` per frame | 242 KB |
| **Single contiguous buffer** | **46 KB** |

It also collapsed replay from ~1,800 WebSocket sends into one.

---

## Measured results

A benchmark harness replays a deterministic drawing trace so every protocol version
is measured against identical input, with medians over repeated trials.

**Deployed** (2–8 clients × 30–240 msg/s, 5 trials per cell, 60 trials total):
100% delivery in every trial. Median latency stayed within **4.4 ms across a 56×
load range** — dominated by network round-trip, not server work.

**Local capacity** (8 → 256 clients): 100% delivery sustaining **15,299 message
relays/second at 19% CPU** on a single core. No saturation point was found; 256 was
simply the largest count tested.

**Latency**, comparing JSON to binary locally at peak load, improved p99 from
1.69 ms to 0.57 ms — though on real infrastructure this is dwarfed by network RTT.
The bandwidth reduction is the durable win; the latency gain is real but small next
to a 20 ms round trip.

---

## Running locally

```bash
# server
cd backend && npm install && npm start      # ws://localhost:3003

# client
cd frontend && npm install && npm run dev
```

Open two browser windows and hit **Start game** — two players are required.

```bash
# benchmarks and protocol tests
cd benchmark && npm install
npm run test:protocol     # encode/decode round-trip
npm run baseline:binary   # payload size vs JSON
npm run baseline:memory   # history storage strategies
npm run live:json         # live latency against a local server
```

---

## Layout

```
shared/      protocol definitions and the binary codec (used by both sides)
backend/     WebSocket server, game state, round and scoring logic
frontend/    React client, canvas rendering, chat
benchmark/   deterministic trace, payload/latency/memory harnesses
```
