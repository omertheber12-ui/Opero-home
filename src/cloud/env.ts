import { cloudComputer } from "./computer.js"
import type { HttpEnv } from "./http.js"
import { vercelScheduler } from "./queue.js"
import { redisStore } from "./store.js"

/** The production env, built once per cold start. Keys come from Vercel project env vars. */
export function productionEnv(): HttpEnv {
  const store = redisStore()
  return {
    store,
    scheduler: vercelScheduler(),
    makeComputer: () => cloudComputer(store),
    // Vercel always supplies XAI_API_KEY. A missing key fails at the model call, not a soft gate.
  }
}
