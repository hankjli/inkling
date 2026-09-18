# Inkling

A real-time multiplayer Pictionary game. One player draws an assigned prompt while
the other players submit guesses; the drawing is relayed live to every participant.

**Live:** https://inkling.hankli3000.workers.dev

The backend runs on an instance that sleeps after approximately 15 minutes of
inactivity. The first connection may take 30–60 seconds while it restarts.

## Features

- Server-authoritative round lifecycle: drawer selection, 30-second rounds, scoring
  weighted by remaining time, and winner resolution across a full game
- Live drawing relay with configurable brush colour, brush size, and eraser
- Combined guess and chat input, with server-side prevention of answer disclosure
- Mid-round join support: late participants receive the current drawing in a single
  replay message

## Stack

TypeScript throughout. React and Vite on the client, Node and `ws` on the server, a
shared protocol module consumed by both, and a standalone benchmark harness.

## Protocol design

Drawing dominates traffic volume, producing one message per pointer movement at
roughly 60 messages per second. All other traffic — round transitions, scores, chat
— is comparatively infrequent. The protocol is therefore split by traffic profile:
drawing uses a binary encoding, all other messages remain JSON, and both share one
WebSocket connection.

The original drawing message was:

```json
{"type":"draw","prev":{"x":123,"y":250},"cur":{"x":124,"y":251},
 "brushColor":"#000000","brushSize":4,"toolMode":"source-over"}
```

Payload size was reduced across four measured revisions:

| Revision | Bytes per message | Reduction | Change |
|---|---|---|---|
| Original JSON | 157.6 | — | |
| Restructured | 46.8 | 70.2% | removed `prev`, which the receiver derives from the previous point; moved brush state into a separate per-stroke message |
| Integer coordinates | 30.8 | 80.4% | rounded to whole pixels; `250.238…` serialises as twelve characters |
| Binary encoding | 5.0 | 96.8% | one-byte opcode followed by two little-endian `uint16` coordinates |

The wire format is self-describing: each opcode determines its frame length, so
frames are stored and transmitted back-to-back without separators or length
prefixes.

```
draw          [ 03 ][ x:uint16 ][ y:uint16 ]        5 bytes
stroke start  [ 02 ][ x:uint16 ][ y:uint16 ]        5 bytes
brush state   [ 01 ][ r ][ g ][ b ][ size ][ mode ] 6 bytes
```

## Compression evaluation

`permessage-deflate` was measured rather than assumed. The results did not support
enabling it:

- Under the `ws` library defaults it has no effect. The `threshold: 1024` option
  leaves any message below 1 KB uncompressed, and these messages are approximately
  150 bytes.
- Forced on with context takeover, it achieved 87% reduction against the original
  JSON. That result depends on a sliding window spanning multiple messages;
  compressing each message independently achieved only 22%, because the redundancy
  exists between messages rather than within them.
- Applied to the binary protocol, it increased message size by 35%. Once redundancy
  has been removed structurally, only per-message overhead remains.

Eliminating redundancy in the encoding outperformed compressing it afterwards, at no
CPU or per-connection memory cost.

## Server memory

Round history is retained so that late participants can be sent the drawing in
progress. Storing one `Buffer` per frame incurred approximately 100 bytes of object
overhead per 5 bytes of payload.

Frames are now written into a single contiguous buffer tracked by a write offset,
grown by doubling and capped. Clearing a round resets the offset, requiring no
allocation and producing no garbage.

| Storage strategy | Retained heap (1,800 frames) |
|---|---|
| Parsed JSON objects | 339 KB |
| One `Buffer` per frame | 242 KB |
| Single contiguous buffer | 46 KB |

The same change reduced replay from approximately 1,800 WebSocket sends to one.

## Benchmarks

The harness replays a deterministic drawing trace so that each protocol revision is
measured against identical input, reporting medians across repeated trials.

**Deployed**, across 2–8 clients and 30–240 messages per second, five trials per
scenario (60 trials total): 100% delivery in every trial. Median latency remained
within 4.4 ms across a 56× range of load, indicating that latency is dominated by
network round-trip rather than server processing.

**Local capacity**, from 8 to 256 clients: 100% delivery while sustaining 15,299
message relays per second at 19% CPU on a single core. No saturation point was
reached; 256 was the largest client count tested.

**Latency**, comparing JSON to binary locally at peak load, improved p99 from 1.69 ms
to 0.57 ms. On deployed infrastructure this difference is small relative to network
round-trip; the payload reduction is the more significant result.

## Development

```bash
# server
cd backend && npm install && npm start      # ws://localhost:3003

# client
cd frontend && npm install && npm run dev
```

Two connected players are required to start a game.

```bash
cd benchmark && npm install
npm run test:protocol     # encode/decode round-trip
npm run test:replay       # round-history replay
npm run baseline:binary   # payload size, binary against JSON
npm run baseline:memory   # history storage strategies
npm run live:json         # latency against a local server
```

## Project structure

```
shared/      protocol definitions and the binary codec, used by client and server
backend/     WebSocket server, game state, round and scoring logic
frontend/    React client, canvas rendering, chat
benchmark/   deterministic trace and the payload, latency, and memory harnesses
```
