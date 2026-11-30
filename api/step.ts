import { handleCallback } from "@vercel/queue"
import { productionEnv } from "../src/cloud/env.js"
import { runStep, type CloudEnv } from "../src/cloud/house.js"
import type { StepMessage } from "../src/cloud/queue.js"

let env: CloudEnv | undefined
// Built on the first message, not at module load: a missing env var fails that delivery
// (which the queue retries), not the whole module.
const getEnv = () => (env ??= productionEnv())

// The payload goes to runStep as is: it reads attempt and retry itself.
export const POST = handleCallback<StepMessage>(async (message) => {
  await runStep(getEnv(), message)
})
