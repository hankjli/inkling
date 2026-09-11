import "../../backend/src/index.ts"

const sampleIntervalMs = 100
let previousCpuUsage = process.cpuUsage()
let previousSampleTime = process.hrtime.bigint()

const sendResourceSample = () => {
  const sampledAt = process.hrtime.bigint()
  const elapsedMicroseconds =
    Number(sampledAt - previousSampleTime) / 1_000
  const cpuUsage = process.cpuUsage(previousCpuUsage)
  const cpuMicroseconds = cpuUsage.user + cpuUsage.system

  process.send?.({
    type: "resource sample",
    cpuPercent: (cpuMicroseconds / elapsedMicroseconds) * 100,
    memory: process.memoryUsage(),
  })

  previousCpuUsage = process.cpuUsage()
  previousSampleTime = sampledAt
}

setInterval(sendResourceSample, sampleIntervalMs)
