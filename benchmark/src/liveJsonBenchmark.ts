import { spawn, type ChildProcess } from "node:child_process"
import { fileURLToPath } from "node:url"
import { performance } from "node:perf_hooks"
import WebSocket, { type RawData } from "ws"

import type { ClientMessage, ServerMessage } from "../../shared/message.ts"
import { createDrawingMessages } from "./drawingWorkload.ts"

const DEFAULT_CLIENT_COUNT = 4
const DEFAULT_POINT_COUNT = 600
const DEFAULT_MESSAGE_RATE = 60
const DEFAULT_SERVER_URL = "ws://127.0.0.1:3101"
const CONNECTION_TIMEOUT_MS = 5_000
const DELIVERY_GRACE_MS = 5_000

type BenchmarkClient = {
  playerId: number
  socket: WebSocket
}

type ObserverResult = {
  latenciesMs: number[]
  receivedBytes: number
  receivedMessages: number
}

type ResourcePhase =
  | "startup"
  | "serverIdle"
  | "clientsConnected"
  | "drawing"
  | "historyStored"

type ResourceSample = {
  phase: ResourcePhase
  cpuPercent: number
  memory: {
    rss: number
    heapTotal: number
    heapUsed: number
    external: number
    arrayBuffers: number
  }
}

type BackendController = {
  child: ChildProcess
  samples: ResourceSample[]
  setPhase: (phase: ResourcePhase) => void
}

type ResourceSummary = {
  samples: number
  averageCpuPercent: number
  peakCpuPercent: number
  averageRssBytes: number
  peakRssBytes: number
  averageHeapUsedBytes: number
  peakHeapUsedBytes: number
}

const readPositiveNumber = (name: string, fallback: number) => {
  const value = process.env[name]

  if (value === undefined) {
    return fallback
  }

  const parsed = Number(value)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive number`)
  }

  return parsed
}

const readPositiveInteger = (name: string, fallback: number) => {
  const value = readPositiveNumber(name, fallback)

  if (!Number.isInteger(value)) {
    throw new Error(`${name} must be an integer`)
  }

  return value
}

const parseMessage = (data: RawData): ServerMessage =>
  JSON.parse(data.toString()) as ServerMessage

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

const withTimeout = <T>(
  promise: Promise<T>,
  timeoutMs: number,
  description: string,
) =>
  new Promise<T>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(`Timed out while ${description}`))
    }, timeoutMs)

    promise.then(
      (value) => {
        clearTimeout(timeoutId)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timeoutId)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })

const connectClient = (serverUrl: string) =>
  withTimeout(
    new Promise<BenchmarkClient>((resolve, reject) => {
      const socket = new WebSocket(serverUrl)

      const handleError = (error: Error) => {
        cleanup()
        reject(error)
      }

      const handleClose = () => {
        cleanup()
        reject(new Error("Socket closed before the server assigned a player ID"))
      }

      const handleMessage = (data: RawData) => {
        const message = parseMessage(data)

        if (message.type === "connection") {
          cleanup()
          resolve({ playerId: message.playerId, socket })
        }
      }

      const cleanup = () => {
        socket.off("error", handleError)
        socket.off("close", handleClose)
        socket.off("message", handleMessage)
      }

      socket.on("error", handleError)
      socket.on("close", handleClose)
      socket.on("message", handleMessage)
    }),
    CONNECTION_TIMEOUT_MS,
    `connecting to ${serverUrl}`,
  )

const waitForRoundStart = (client: BenchmarkClient) =>
  withTimeout(
    new Promise<Extract<ServerMessage, { type: "round started" }>>(
      (resolve, reject) => {
        const handleError = (error: Error) => {
          cleanup()
          reject(error)
        }

        const handleClose = () => {
          cleanup()
          reject(new Error(`Player ${client.playerId} disconnected before the round started`))
        }

        const handleMessage = (data: RawData) => {
          const message = parseMessage(data)

          if (message.type === "round started") {
            cleanup()
            resolve(message)
          }
        }

        const cleanup = () => {
          client.socket.off("error", handleError)
          client.socket.off("close", handleClose)
          client.socket.off("message", handleMessage)
        }

        client.socket.on("error", handleError)
        client.socket.on("close", handleClose)
        client.socket.on("message", handleMessage)
      },
    ),
    CONNECTION_TIMEOUT_MS,
    "waiting for the round to start",
  )

const observeDrawingMessages = (
  client: BenchmarkClient,
  expectedMessages: number,
  sentAt: number[],
  timeoutMs: number,
) =>
  withTimeout(
    new Promise<ObserverResult>((resolve, reject) => {
      const latenciesMs: number[] = []
      let receivedBytes = 0
      let receivedMessages = 0

      const handleError = (error: Error) => {
        cleanup()
        reject(error)
      }

      const handleClose = () => {
        cleanup()
        reject(
          new Error(
            `Player ${client.playerId} disconnected after receiving ${receivedMessages}/${expectedMessages} drawing messages`,
          ),
        )
      }

      const handleMessage = (data: RawData) => {
        const arrivedAt = performance.now()
        const serialized = data.toString()
        const message = JSON.parse(serialized) as ServerMessage

        if (message.type !== "draw") {
          return
        }

        const messageSentAt = sentAt[receivedMessages]

        if (messageSentAt === undefined) {
          cleanup()
          reject(new Error("A drawing message arrived before its send time was recorded"))
          return
        }

        latenciesMs.push(arrivedAt - messageSentAt)
        receivedBytes += Buffer.byteLength(serialized, "utf8")
        receivedMessages += 1

        if (receivedMessages === expectedMessages) {
          cleanup()
          resolve({ latenciesMs, receivedBytes, receivedMessages })
        }
      }

      const cleanup = () => {
        client.socket.off("error", handleError)
        client.socket.off("close", handleClose)
        client.socket.off("message", handleMessage)
      }

      client.socket.on("error", handleError)
      client.socket.on("close", handleClose)
      client.socket.on("message", handleMessage)
    }),
    timeoutMs,
    `waiting for player ${client.playerId} to receive drawing messages`,
  )

const percentile = (sortedValues: number[], fraction: number) => {
  const index = Math.max(0, Math.ceil(sortedValues.length * fraction) - 1)
  return sortedValues[index]!
}

const average = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

const summarizeResources = (
  samples: ResourceSample[],
  phase: ResourcePhase,
): ResourceSummary | null => {
  const phaseSamples = samples.filter((sample) => sample.phase === phase)

  if (phaseSamples.length === 0) {
    return null
  }

  return {
    samples: phaseSamples.length,
    averageCpuPercent: average(
      phaseSamples.map((sample) => sample.cpuPercent),
    ),
    peakCpuPercent: Math.max(
      ...phaseSamples.map((sample) => sample.cpuPercent),
    ),
    averageRssBytes: average(
      phaseSamples.map((sample) => sample.memory.rss),
    ),
    peakRssBytes: Math.max(...phaseSamples.map((sample) => sample.memory.rss)),
    averageHeapUsedBytes: average(
      phaseSamples.map((sample) => sample.memory.heapUsed),
    ),
    peakHeapUsedBytes: Math.max(
      ...phaseSamples.map((sample) => sample.memory.heapUsed),
    ),
  }
}

const startBackend = async (serverUrl: URL) => {
  if (serverUrl.protocol !== "ws:") {
    throw new Error("The automatic local server only supports ws:// URLs")
  }

  const port = serverUrl.port || "80"
  const benchmarkDirectory = fileURLToPath(new URL("../", import.meta.url))
  const serverEntry = fileURLToPath(
    new URL("./instrumentedServer.ts", import.meta.url),
  )
  const child = spawn(
    process.execPath,
    ["--import", "tsx", serverEntry],
    {
      cwd: benchmarkDirectory,
      env: { ...process.env, PORT: port },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    },
  )

  const samples: ResourceSample[] = []
  let phase: ResourcePhase = "startup"

  child.on("message", (message: unknown) => {
    if (
      typeof message !== "object" ||
      message === null ||
      !("type" in message) ||
      message.type !== "resource sample" ||
      !("cpuPercent" in message) ||
      typeof message.cpuPercent !== "number" ||
      !("memory" in message) ||
      typeof message.memory !== "object" ||
      message.memory === null
    ) {
      return
    }

    const memory = message.memory as ResourceSample["memory"]
    samples.push({ phase, cpuPercent: message.cpuPercent, memory })
  })

  await withTimeout(
    new Promise<void>((resolve, reject) => {
      let stderr = ""

      child.stderr!.on("data", (chunk: Buffer) => {
        stderr += chunk.toString()
      })

      child.stdout!.on("data", (chunk: Buffer) => {
        if (chunk.toString().includes("websocket server running")) {
          resolve()
        }
      })

      child.once("error", reject)
      child.once("exit", (code) => {
        reject(
          new Error(
            `Backend exited before startup with code ${code ?? "unknown"}${stderr ? `\n${stderr}` : ""}`,
          ),
        )
      })
    }),
    CONNECTION_TIMEOUT_MS,
    "starting the local backend",
  )

  return {
    child,
    samples,
    setPhase: (nextPhase: ResourcePhase) => {
      phase = nextPhase
    },
  } satisfies BackendController
}

const stopBackend = async (child: ChildProcess | null) => {
  if (child === null || child.exitCode !== null) {
    return
  }

  child.kill("SIGTERM")

  await Promise.race([
    new Promise<void>((resolve) => child.once("exit", () => resolve())),
    wait(1_000),
  ])

  if (child.exitCode === null) {
    child.kill("SIGKILL")
  }
}

const closeClients = async (clients: BenchmarkClient[]) => {
  for (const client of clients) {
    if (client.socket.readyState === WebSocket.OPEN) {
      client.socket.close()
    }
  }

  await wait(100)

  for (const client of clients) {
    if (client.socket.readyState !== WebSocket.CLOSED) {
      client.socket.terminate()
    }
  }
}

const clientCount = readPositiveInteger("CLIENTS", DEFAULT_CLIENT_COUNT)
const pointCount = readPositiveInteger("POINTS", DEFAULT_POINT_COUNT)
const messageRate = readPositiveNumber("MESSAGE_RATE", DEFAULT_MESSAGE_RATE)
const serverUrl = new URL(process.env.SERVER_URL ?? DEFAULT_SERVER_URL)
const shouldStartServer = process.env.START_SERVER !== "false"

if (clientCount < 2) {
  throw new Error("CLIENTS must be at least 2 because Inkling requires two players")
}

const messages = createDrawingMessages(pointCount)
const serializedMessages = messages.map((message) => JSON.stringify(message))
const totalSentBytes = serializedMessages.reduce(
  (sum, message) => sum + Buffer.byteLength(message, "utf8"),
  0,
)
const targetDurationMs = (messages.length / messageRate) * 1_000
const sentAt: number[] = []
const clients: BenchmarkClient[] = []
let backendController: BackendController | null = null

try {
  if (shouldStartServer) {
    backendController = await startBackend(serverUrl)
    backendController.setPhase("serverIdle")
    await wait(400)
  }

  clients.push(
    ...(await Promise.all(
      Array.from({ length: clientCount }, () => connectClient(serverUrl.href)),
    )),
  )

  backendController?.setPhase("clientsConnected")
  await wait(400)

  const roundStartPromises = clients.map((client) => waitForRoundStart(client))
  const startGameMessage: ClientMessage = { type: "start game" }
  clients[0]!.socket.send(JSON.stringify(startGameMessage))

  const roundStartMessages = await Promise.all(roundStartPromises)
  const drawerId = roundStartMessages[0]!.drawerId

  if (roundStartMessages.some((message) => message.drawerId !== drawerId)) {
    throw new Error("Clients received inconsistent drawer IDs")
  }

  const drawer = clients.find((client) => client.playerId === drawerId)

  if (drawer === undefined) {
    throw new Error(`The selected drawer, player ${drawerId}, was not found`)
  }

  const observers = clients.filter((client) => client !== drawer)
  const observerPromises = observers.map((observer) =>
    observeDrawingMessages(
      observer,
      messages.length,
      sentAt,
      targetDurationMs + DELIVERY_GRACE_MS,
    ),
  )

  backendController?.setPhase("drawing")

  const intervalMs = 1_000 / messageRate
  const sendStartedAt = performance.now()

  for (const [index, serializedMessage] of serializedMessages.entries()) {
    const targetSendTime = sendStartedAt + index * intervalMs
    const remainingDelay = targetSendTime - performance.now()

    if (remainingDelay > 0) {
      await wait(remainingDelay)
    }

    sentAt[index] = performance.now()
    drawer.socket.send(serializedMessage)
  }

  const targetEndTime = sendStartedAt + targetDurationMs
  const remainingDuration = targetEndTime - performance.now()

  if (remainingDuration > 0) {
    await wait(remainingDuration)
  }

  const observerResults = await Promise.all(observerPromises)
  const completedAt = performance.now()
  backendController?.setPhase("historyStored")
  await wait(400)
  const actualDurationSeconds = (completedAt - sendStartedAt) / 1_000
  const latencies = observerResults
    .flatMap((result) => result.latenciesMs)
    .sort((a, b) => a - b)
  const receivedMessages = observerResults.reduce(
    (sum, result) => sum + result.receivedMessages,
    0,
  )
  const receivedBytes = observerResults.reduce(
    (sum, result) => sum + result.receivedBytes,
    0,
  )
  const expectedDeliveries = messages.length * observers.length

  const result = {
    protocol: "json",
    serverUrl: serverUrl.href,
    clients: clients.length,
    observers: observers.length,
    drawerId,
    targetMessageRate: messageRate,
    achievedSourceMessageRate: messages.length / actualDurationSeconds,
    targetDurationSeconds: targetDurationMs / 1_000,
    actualDurationSeconds,
    sentMessages: messages.length,
    sentApplicationBytes: totalSentBytes,
    expectedDeliveries,
    receivedMessages,
    receivedApplicationBytes: receivedBytes,
    deliveryCompletionPercent: (receivedMessages / expectedDeliveries) * 100,
    aggregateDeliveryRate: receivedMessages / actualDurationSeconds,
    latencyMs: {
      minimum: latencies[0]!,
      average:
        latencies.reduce((sum, latency) => sum + latency, 0) /
        latencies.length,
      p50: percentile(latencies, 0.5),
      p95: percentile(latencies, 0.95),
      p99: percentile(latencies, 0.99),
      maximum: latencies.at(-1)!,
    },
    serverResources:
      backendController === null
        ? null
        : {
            serverIdle: summarizeResources(
              backendController.samples,
              "serverIdle",
            ),
            clientsConnected: summarizeResources(
              backendController.samples,
              "clientsConnected",
            ),
            drawing: summarizeResources(
              backendController.samples,
              "drawing",
            ),
            historyStored: summarizeResources(
              backendController.samples,
              "historyStored",
            ),
          },
  }

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    const format = new Intl.NumberFormat("en-US", {
      maximumFractionDigits: 2,
    })

    console.log("Inkling live JSON WebSocket benchmark")
    console.log("--------------------------------------")
    console.log(`Server:                       ${result.serverUrl}`)
    console.log(`Clients:                      ${result.clients}`)
    console.log(`Receiving clients:            ${result.observers}`)
    console.log(`Trace duration:               ${format.format(result.actualDurationSeconds)} s`)
    console.log(`Drawing messages sent:        ${format.format(result.sentMessages)}`)
    console.log(`Drawing deliveries expected:  ${format.format(result.expectedDeliveries)}`)
    console.log(`Drawing deliveries received:  ${format.format(result.receivedMessages)}`)
    console.log(`Delivery completion:          ${format.format(result.deliveryCompletionPercent)}%`)
    console.log(`Source throughput:            ${format.format(result.achievedSourceMessageRate)} msg/s`)
    console.log(`Aggregate delivery throughput: ${format.format(result.aggregateDeliveryRate)} msg/s`)
    console.log(`Application bytes sent:       ${format.format(result.sentApplicationBytes)} bytes`)
    console.log(`Application bytes received:   ${format.format(result.receivedApplicationBytes)} bytes`)
    console.log(`Latency minimum:              ${format.format(result.latencyMs.minimum)} ms`)
    console.log(`Latency average:              ${format.format(result.latencyMs.average)} ms`)
    console.log(`Latency p50:                  ${format.format(result.latencyMs.p50)} ms`)
    console.log(`Latency p95:                  ${format.format(result.latencyMs.p95)} ms`)
    console.log(`Latency p99:                  ${format.format(result.latencyMs.p99)} ms`)
    console.log(`Latency maximum:              ${format.format(result.latencyMs.maximum)} ms`)

    if (result.serverResources !== null) {
      const idle = result.serverResources.serverIdle
      const drawing = result.serverResources.drawing
      const history = result.serverResources.historyStored

      if (idle !== null && drawing !== null && history !== null) {
        console.log(`Idle server RSS:              ${format.format(idle.averageRssBytes / 1_048_576)} MiB`)
        console.log(`Peak drawing RSS:             ${format.format(drawing.peakRssBytes / 1_048_576)} MiB`)
        console.log(`Peak drawing heap used:       ${format.format(drawing.peakHeapUsedBytes / 1_048_576)} MiB`)
        console.log(`Average drawing CPU:          ${format.format(drawing.averageCpuPercent)}%`)
        console.log(`Peak drawing CPU:             ${format.format(drawing.peakCpuPercent)}%`)
        console.log(`Stored-history heap used:     ${format.format(history.averageHeapUsedBytes / 1_048_576)} MiB`)
      }
    }
  }
} finally {
  await closeClients(clients)
  await stopBackend(backendController?.child ?? null)
}
