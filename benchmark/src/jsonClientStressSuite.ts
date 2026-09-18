process.env.RUNS ??= "3"
process.env.DURATION_SECONDS ??= "5"
process.env.CLIENT_MATRIX ??= "8,16,32,64,128,256"
process.env.RATE_MATRIX ??= "60"
process.env.RESULT_FILE ??= "results/binary-client-stress.json"

await import("./jsonBaselineSuite.ts")
