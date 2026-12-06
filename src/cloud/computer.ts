import { browserbaseApi, sessionBody, type BrowserbaseApi } from "../computer/browserbase.js"
import { openStagehand, type SessionPort } from "../computer/stagehand-computer.js"
import type { Computer } from "../computer/computer.js"
import { DEFAULT_MODEL } from "../config.js"
import { logCloud } from "../log/cloud-log.js"
import type { CloudStore } from "./store.js"

const SESSION_KEY = "bb:session"
const CONTEXT_KEY = "bb:context"
const LIVE_KEY = "bb:live"
const PENDING_POLLS = 3
const PENDING_POLL_MS = 500
const ENDED = new Set(["COMPLETED", "ERROR", "TIMED_OUT"])

type PortDeps = {
  store: CloudStore
  api: Pick<BrowserbaseApi, "createContext" | "createSession" | "retrieve" | "liveView" | "release">
  projectId?: string
  /** Injected so tests do not sleep. */
  wait?: (ms: number) => Promise<void>
}

/**
 * A SessionPort that keeps one Browserbase session across function calls.
 * Only the session id, context id and live-view url are stored. Stagehand attaches by id.
 *
 * The caller must hold the round lock: two concurrent `open()` calls could
 * each create a session and the loser's id would be overwritten.
 */
export function cloudSessionPort(deps: PortDeps): SessionPort {
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const retrieve = (id: string) =>
    deps.api.retrieve(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.retrieve", message: "retrieve failed", err, fields: { id } })
      return null
    })

  async function releaseAndForget(id: string) {
    await deps.api.release(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id } })
    })
    // A newer session may have replaced this one; only forget our own.
    if ((await deps.store.get(SESSION_KEY)) !== id) return
    await deps.store.set(SESSION_KEY, "")
    await deps.store.set(LIVE_KEY, "")
  }

  async function liveViewFor(id: string): Promise<string> {
    const liveView = await deps.api.liveView(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.liveView", message: "liveView failed", err, fields: { id } })
      return ""
    })
    await deps.store.set(LIVE_KEY, liveView)
    return liveView
  }

  return {
    async releaseStored() {
      const storedId = (await deps.store.get(SESSION_KEY)) || ""
      if (storedId) await releaseAndForget(storedId)
    },
    async open() {
      const storedId = (await deps.store.get(SESSION_KEY)) || ""
      if (storedId) {
        let s = await retrieve(storedId)
        for (let i = 0; i < PENDING_POLLS && s?.status === "PENDING"; i++) {
          await wait(PENDING_POLL_MS)
          s = await retrieve(storedId)
        }
        if (s?.status === "RUNNING") {
          const liveView = (await deps.store.get(LIVE_KEY)) || (await liveViewFor(storedId))
          return { sessionId: storedId, liveView, release: () => releaseAndForget(storedId) }
        }
        // Not reusable. Unless it has clearly ended, release it so it is not orphaned.
        if (!s || !ENDED.has(s.status))
          await deps.api.release(storedId).catch((err) => {
            logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id: storedId } })
          })
      }
      let contextId = (await deps.store.get(CONTEXT_KEY)) || ""
      if (!contextId) {
        contextId = (await deps.api.createContext(deps.projectId)).id
        await deps.store.set(CONTEXT_KEY, contextId)
      }
      const created = await deps.api.createSession(sessionBody(contextId, deps.projectId))
      await deps.store.set(SESSION_KEY, created.id)
      const liveView = await liveViewFor(created.id)
      return { sessionId: created.id, liveView, release: () => releaseAndForget(created.id) }
    },
  }
}

export async function cloudComputer(store: CloudStore): Promise<Computer> {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() || undefined
  const api = browserbaseApi(apiKey)
  return openStagehand("/tmp/opero", {
    apiKey,
    projectId,
    api,
    model: process.env.OPERO_ACTOR_MODEL ?? DEFAULT_MODEL,
    session: cloudSessionPort({ store, api, projectId }),
  })
}
