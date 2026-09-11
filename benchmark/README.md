# Inkling Benchmarks

This directory contains repeatable performance benchmarks for Inkling's drawing
protocol. Benchmarks use a deterministic drawing trace so every protocol version
is measured against the same positions and drawing settings.

## JSON baseline

Run the current JSON payload-size benchmark:

```bash
npm run baseline:json
```

The default workload contains 600 drawing points sent at an assumed rate of 60
messages per second, representing ten seconds of continuous drawing.

The benchmark reports:

- number of drawing messages
- total application-payload bytes
- average, minimum, and maximum message size
- estimated payload bytes per second

To change the workload:

```bash
POINTS=1200 MESSAGE_RATE=120 npm run baseline:json
```

To produce machine-readable output for later comparisons:

```bash
npm run baseline:json -- --json
```

This benchmark does not open sockets. It measures only the serialized drawing
payload produced by the current JSON protocol.

## Live JSON WebSocket benchmark

Run the live benchmark:

```bash
npm run live:json
```

By default, this command:

1. starts the real Inkling backend on `ws://127.0.0.1:3101`
2. connects four synthetic WebSocket clients
3. starts a game and identifies the server-selected drawer
4. sends the same 600-message trace at 60 messages per second
5. verifies that all three receiving clients receive all drawing messages
6. reports throughput and p50, p95, and p99 propagation latency
7. disconnects the clients and stops the temporary backend

Change the workload with environment variables:

```bash
CLIENTS=8 POINTS=600 MESSAGE_RATE=60 npm run live:json
```

To benchmark an already-running local or deployed server instead:

```bash
START_SERVER=false SERVER_URL=ws://127.0.0.1:3003 npm run live:json
```

Use `wss://` for a deployed server. Automatic server startup supports only a
local `ws://` URL.

Machine-readable live results are also available:

```bash
npm run live:json -- --json
```

The live latency measurement starts immediately before the drawer calls
`WebSocket.send()` and ends when a receiving client's WebSocket message handler
runs. Because WebSocket preserves message order, each receiver's first drawing
message is matched with the first send time, the second with the second, and so
on. These local results measure application and server processing over the
loopback interface; they do not represent public-internet latency.

## Repeated JSON baseline suite

Run the complete pre-optimization baseline suite:

```bash
npm run baseline:suite
```

The default suite runs five trials for every combination of:

```text
clients:      2, 4, 8
message rate: 30, 60, 120, 240 messages/second
duration:     10 seconds per trial
```

This takes approximately ten minutes. Each trial starts a fresh backend process
so server state and drawing history cannot leak between trials. The suite records
the environment, Git revision, raw trial results, median latency/throughput, worst
latency, delivery completion, and server CPU/RSS/heap measurements in:

```text
results/json-baseline.json
```

Override the matrix or run a shorter smoke test with:

```bash
RUNS=1 CLIENT_MATRIX=2 RATE_MATRIX=30 DURATION_SECONDS=2 npm run baseline:suite
```

Set `RESULT_FILE` to write the report somewhere else.

## Client-scaling stress suite

After the main matrix, run a separate client-count sweep:

```bash
npm run baseline:clients
```

This runs three five-second trials at 60 drawing messages per second with:

```text
8, 16, 32, 64, 128, and 256 connected clients
```

The report is written to:

```text
results/json-client-stress.json
```

This establishes the largest client count actually exercised by this suite. It
does not prove that count is the server's universal maximum, and local results
must not be presented as deployed capacity.
