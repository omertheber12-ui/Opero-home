import { handleCallback } from "@vercel/queue"
import { productionEnv } from "../src/cloud/env.js"
import { runStep } from "../src/cloud/house.js"
import type { StepMessage } from "../src/cloud/queue.js"

const env = productionEnv()

// The payload goes to runStep as is: it reads attempt and retry itself.
export const POST = handleCallback<StepMessage>(async (message) => {
  await runStep(env, message)
})
