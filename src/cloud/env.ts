import { createExecutor } from "../agent/executor.js"
import { createPlanner } from "../agent/planner.js"
import { DEFAULT_MODEL } from "../config.js"
import { cloudComputer } from "./computer.js"
import type { HttpEnv } from "./http.js"
import { vercelScheduler } from "./queue.js"
import { redisStore } from "./store.js"

/** The production env, built once per cold start. Keys come from project env vars. */
export function productionEnv(): HttpEnv {
  const store = redisStore()
  return {
    store,
    scheduler: vercelScheduler(),
    makeComputer: () => cloudComputer(store),
    brain: () => ({
      planner: createPlanner(process.env.OPERO_PLANNER_MODEL ?? DEFAULT_MODEL),
      executor: createExecutor(process.env.OPERO_ACTOR_MODEL ?? DEFAULT_MODEL),
    }),
    canThink: Boolean(process.env.XAI_API_KEY?.trim()),
    accessCode: process.env.OPERO_ACCESS_CODE?.trim() || undefined,
  }
}
