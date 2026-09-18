import { execFileSync, spawn } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { arch, cpus, platform, release, totalmem } from "node:os"
import { dirname, isAbsolute, resolve } from "node:path"
import { fileURLToPath } from "node:url"

type ResourceSummary = {
  samples: number
  averageCpuPercent: number
  peakCpuPercent: number
  averageRssBytes: number
  peakRssBytes: number
  averageHeapUsedBytes: number
  peakHeapUsedBytes: number
}

type LiveBenchmarkResult = {
  protocol: "binary"
  serverUrl: string
  clients: number
  observers: number
  drawerId: number
  targetMessageRate: number
  achievedSourceMessageRate: number
  targetDurationSeconds: number
  actualDurationSeconds: number
  sentMessages: number
  sentApplicationBytes: number
  expectedDeliveries: number
  receivedMessages: number
  receivedApplicationBytes: number
  deliveryCompletionPercent: number
  aggregateDeliveryRate: number
  latencyMs: {
    minimum: number
    average: number
    p50: number
    p95: number
    p99: number
    maximum: number
  }
  serverResources: {
    serverIdle: ResourceSummary | null
    clientsConnected: ResourceSummary | null
    drawing: ResourceSummary | null
    historyStored: ResourceSummary | null
  } | null
}

const DEFAULT_RUNS = 5
const DEFAULT_DURATION_SECONDS = 10
const DEFAULT_CLIENT_MATRIX = [2, 4, 8]
const DEFAULT_RATE_MATRIX = [30, 60, 120, 240]

const benchmarkDirectory = fileURLToPath(new URL("../", import.meta.url))
const repositoryDirectory = fileURLToPath(new URL("../../", import.meta.url))
const liveBenchmarkEntry = fileURLToPath(
  new URL("./liveJsonBenchmark.ts", import.meta.url),
)

const readPositiveNumber = (name: string, fallback: number) => {
  const rawValue = process.env[name]

  if (rawValue === undefined) {
    return fallback
  }

  const value = Number(rawValue)

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`)
  }

  return value
}

const readPositiveInteger = (name: string, fallback: number) => {
  const value = readPositiveNumber(name, fallback)

  if (!Number.isInteger(value)) {
    throw new Error(`${name} must be an integer`)
  }

  return value
}

const readNumberMatrix = (name: string, fallback: number[]) => {
  const rawValue = process.env[name]

  if (rawValue === undefined) {
    return fallback
  }

  const values = rawValue.split(",").map((value) => Number(value.trim()))

  if (
    values.length === 0 ||
    values.some((value) => !Number.isFinite(value) || value <= 0)
  ) {
    throw new Error(`${name} must be a comma-separated list of positive numbers`)
  }

  return values
}

const median = (values: number[]) => {
  const sortedValues = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sortedValues.length / 2)

  if (sortedValues.length % 2 === 0) {
    return (sortedValues[middle - 1]! + sortedValues[middle]!) / 2
  }

  return sortedValues[middle]!
}

const git = (args: string[]) =>
  execFileSync("git", args, {
    cwd: repositoryDirectory,
    encoding: "utf8",
  }).trim()

const runTrial = (
  clients: number,
  messageRate: number,
  durationSeconds: number,
) =>
  new Promise<LiveBenchmarkResult>((resolveTrial, rejectTrial) => {
    const pointCount = Math.round(messageRate * durationSeconds)
    const child = spawn(
      process.execPath,
      ["--import", "tsx", liveBenchmarkEntry, "--json"],
      {
        cwd: benchmarkDirectory,
        env: {
          ...process.env,
          CLIENTS: String(clients),
          MESSAGE_RATE: String(messageRate),
          POINTS: String(pointCount),
          START_SERVER: process.env.START_SERVER ?? "true",
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    )

    let stdout = ""
    let stderr = ""

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString()
    })

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString()
    })

    child.once("error", rejectTrial)
    child.once("exit", (code) => {
      if (code !== 0) {
        rejectTrial(
          new Error(
            `Live benchmark exited with code ${code ?? "unknown"}${stderr ? `\n${stderr}` : ""}`,
          ),
        )
        return
      }

      try {
        resolveTrial(JSON.parse(stdout) as LiveBenchmarkResult)
      } catch (error) {
        rejectTrial(
          new Error(
            `Could not parse live benchmark output${error instanceof Error ? `: ${error.message}` : ""}\n${stdout}`,
          ),
        )
      }
    })
  })

const summarizeTrials = (trials: LiveBenchmarkResult[]) => {
  const drawingResources = trials.map(
    (trial) => trial.serverResources?.drawing ?? null,
  )
  const idleResources = trials.map(
    (trial) => trial.serverResources?.serverIdle ?? null,
  )
  const historyResources = trials.map(
    (trial) => trial.serverResources?.historyStored ?? null,
  )

  const connectedResources = trials.map(
    (trial) => trial.serverResources?.clientsConnected ?? null,
  )

  const hasResources =
    drawingResources.every((resource) => resource !== null) &&
    idleResources.every((resource) => resource !== null) &&
    historyResources.every((resource) => resource !== null) &&
    connectedResources.every((resource) => resource !== null)

  const drawing = drawingResources as ResourceSummary[]
  const idle = idleResources as ResourceSummary[]
  const history = historyResources as ResourceSummary[]
  const connected = connectedResources as ResourceSummary[]

  return {
    trials: trials.length,
    minimumDeliveryCompletionPercent: Math.min(
      ...trials.map((trial) => trial.deliveryCompletionPercent),
    ),
    medianSourceMessageRate: median(
      trials.map((trial) => trial.achievedSourceMessageRate),
    ),
    medianAggregateDeliveryRate: median(
      trials.map((trial) => trial.aggregateDeliveryRate),
    ),
    medianLatencyMs: {
      average: median(trials.map((trial) => trial.latencyMs.average)),
      p50: median(trials.map((trial) => trial.latencyMs.p50)),
      p95: median(trials.map((trial) => trial.latencyMs.p95)),
      p99: median(trials.map((trial) => trial.latencyMs.p99)),
      maximum: median(trials.map((trial) => trial.latencyMs.maximum)),
    },
    worstTrialP99LatencyMs: Math.max(
      ...trials.map((trial) => trial.latencyMs.p99),
    ),
    worstObservedLatencyMs: Math.max(
      ...trials.map((trial) => trial.latencyMs.maximum),
    ),
    medianServerResources: hasResources
      ? {
          idleRssBytes: median(idle.map((resource) => resource.averageRssBytes)),
          connectedRssBytes: median(
            connected.map((resource) => resource.averageRssBytes),
          ),
          peakDrawingRssBytes: median(
            drawing.map((resource) => resource.peakRssBytes),
          ),
          averageDrawingCpuPercent: median(
            drawing.map((resource) => resource.averageCpuPercent),
          ),
          peakDrawingCpuPercent: median(
            drawing.map((resource) => resource.peakCpuPercent),
          ),
          idleHeapUsedBytes: median(
            idle.map((resource) => resource.averageHeapUsedBytes),
          ),
          storedHistoryHeapUsedBytes: median(
            history.map((resource) => resource.averageHeapUsedBytes),
          ),
        }
      : null,
  }
}

const runs = readPositiveInteger("RUNS", DEFAULT_RUNS)
const durationSeconds = readPositiveNumber(
  "DURATION_SECONDS",
  DEFAULT_DURATION_SECONDS,
)
const clientMatrix = readNumberMatrix("CLIENT_MATRIX", DEFAULT_CLIENT_MATRIX)
const rateMatrix = readNumberMatrix("RATE_MATRIX", DEFAULT_RATE_MATRIX)

if (clientMatrix.some((clients) => !Number.isInteger(clients) || clients < 2)) {
  throw new Error("Every CLIENT_MATRIX value must be an integer of at least 2")
}

const scenarios: Array<{
  clients: number
  messageRate: number
  pointCount: number
  trials: LiveBenchmarkResult[]
  summary: ReturnType<typeof summarizeTrials>
}> = []
const scenarioCount = clientMatrix.length * rateMatrix.length
let scenarioIndex = 0

for (const clients of clientMatrix) {
  for (const messageRate of rateMatrix) {
    scenarioIndex += 1
    const trials: LiveBenchmarkResult[] = []

    for (let run = 1; run <= runs; run += 1) {
      process.stdout.write(
        `Scenario ${scenarioIndex}/${scenarioCount}: ${clients} clients at ${messageRate} msg/s, trial ${run}/${runs}... `,
      )
      const trial = await runTrial(clients, messageRate, durationSeconds)
      trials.push(trial)
      console.log(
        `${trial.deliveryCompletionPercent.toFixed(0)}% delivered, p99 ${trial.latencyMs.p99.toFixed(2)} ms`,
      )
    }

    scenarios.push({
      clients,
      messageRate,
      pointCount: Math.round(messageRate * durationSeconds),
      trials,
      summary: summarizeTrials(trials),
    })
  }
}

const gitStatus = git(["status", "--porcelain"])
const report = {
  schemaVersion: 1,
  benchmark: "inkling-binary-websocket-baseline",
  generatedAt: new Date().toISOString(),
  repository: {
    commit: git(["rev-parse", "HEAD"]),
    branch: git(["branch", "--show-current"]),
    dirty: gitStatus.length > 0,
  },
  environment: {
    platform: platform(),
    release: release(),
    architecture: arch(),
    nodeVersion: process.version,
    cpuModel: cpus()[0]?.model ?? "unknown",
    logicalCpuCount: cpus().length,
    totalMemoryBytes: totalmem(),
  },
  configuration: {
    runsPerScenario: runs,
    durationSeconds,
    clientMatrix,
    messageRateMatrix: rateMatrix,
  },
  scenarios,
}

const configuredResultFile =
  process.env.RESULT_FILE ?? "results/binary-suite.json"
const resultFile = isAbsolute(configuredResultFile)
  ? configuredResultFile
  : resolve(benchmarkDirectory, configuredResultFile)

await mkdir(dirname(resultFile), { recursive: true })
await writeFile(resultFile, `${JSON.stringify(report, null, 2)}\n`, "utf8")

console.log("\nBinary baseline suite complete")
console.log(`Results: ${resultFile}`)
console.log("\nclients  rate   delivery  median p50  median p95  median p99  avg CPU")

for (const scenario of scenarios) {
  const { summary } = scenario
  console.log(
    `${String(scenario.clients).padEnd(8)} ${String(scenario.messageRate).padEnd(6)} ${summary.minimumDeliveryCompletionPercent.toFixed(0).padStart(7)}% ${summary.medianLatencyMs.p50.toFixed(2).padStart(10)} ms ${summary.medianLatencyMs.p95.toFixed(2).padStart(10)} ms ${summary.medianLatencyMs.p99.toFixed(2).padStart(10)} ms ${(summary.medianServerResources ? `${summary.medianServerResources.averageDrawingCpuPercent.toFixed(2)}%` : "n/a").padStart(8)}`,
  )
}
