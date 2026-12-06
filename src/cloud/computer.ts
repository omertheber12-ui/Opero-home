import { browserbaseApi, sessionBody, type BrowserbaseApi } from "../computer/browserbase.js"
import { openPlaywrightMcp } from "../computer/playwright-mcp-computer.js"
import { openStagehand, type SessionPort } from "../computer/stagehand-computer.js"
import type { Computer } from "../computer/computer.js"
import { liveComputerKind, MISSING_CDP_URL } from "../config.js"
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
  api: Pick<BrowserbaseApi, "createContext" | "retrieve" | "liveView" | "release">
  projectId?: string
  /** Injected so tests do not sleep. */
  wait?: (ms: number) => Promise<void>
}

/**
 * A SessionPort that keeps one Browserbase session across function calls.
 * Stagehand launches the session so its extension is there from the start.
 * Only the session id, context id and live-view url are stored.
 *
 * The caller must hold the round lock: two concurrent `open()` calls could
 * each launch a session and the loser's id would be overwritten.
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

  async function contextId(): Promise<string> {
    let id = (await deps.store.get(CONTEXT_KEY)) || ""
    if (id) return id
    id = (await deps.api.createContext(deps.projectId)).id
    await deps.store.set(CONTEXT_KEY, id)
    return id
  }

  return {
    async releaseStored() {
      const storedId = (await deps.store.get(SESSION_KEY)) || ""
      if (storedId) await releaseAndForget(storedId)
    },
    async store(sessionId) {
      await deps.store.set(SESSION_KEY, sessionId)
      return { liveView: await liveViewFor(sessionId), release: () => releaseAndForget(sessionId) }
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
          const context = (await deps.store.get(CONTEXT_KEY)) || ""
          return { sessionId: storedId, contextId: context, liveView, release: () => releaseAndForget(storedId) }
        }
        // Not reusable. Unless it has clearly ended, release it so it is not orphaned.
        if (!s || !ENDED.has(s.status))
          await deps.api.release(storedId).catch((err) => {
            logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id: storedId } })
          })
        if ((await deps.store.get(SESSION_KEY)) === storedId) {
          await deps.store.set(SESSION_KEY, "")
          await deps.store.set(LIVE_KEY, "")
        }
      }
      // No session yet. Stagehand launches one into this context.
      return { sessionId: null, contextId: await contextId(), liveView: "", release: async () => {} }
    },
  }
}

export async function cloudComputer(store: CloudStore): Promise<Computer> {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() || undefined
  const api = browserbaseApi(apiKey)
  const kind = liveComputerKind()
  switch (kind) {
    case "playwright":
      return openPlaywrightMcp("/tmp/opero", {
        apiKey,
        projectId,
        connect: () => playwrightCloudConnect(store, api, projectId),
      })
    case "stagehand":
      return openStagehand("/tmp/opero", {
        apiKey,
        projectId,
        session: cloudSessionPort({ store, api, projectId }),
      })
    default: {
      const unreachable: never = kind
      return unreachable
    }
  }
}

/**
 * CDP for the Playwright computer. A running stored session is reused.
 * A missing one is created with the Browserbase SDK and stored. No Stagehand launch.
 */
export async function playwrightCloudConnect(
  store: CloudStore,
  api: BrowserbaseApi,
  projectId?: string,
  wait?: (ms: number) => Promise<void>,
): Promise<{ connectUrl: string; liveView: string; release: () => Promise<void> }> {
  const pause = wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const releaseAndForget = async (id: string) => {
    await api.release(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id } })
    })
    if ((await store.get(SESSION_KEY)) !== id) return
    await store.set(SESSION_KEY, "")
    await store.set(LIVE_KEY, "")
  }
  const liveViewFor = async (id: string): Promise<string> => {
    const liveView = await api.liveView(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.liveView", message: "liveView failed", err, fields: { id } })
      return ""
    })
    await store.set(LIVE_KEY, liveView)
    return liveView
  }
  const contextId = async (): Promise<string> => {
    let id = (await store.get(CONTEXT_KEY)) || ""
    if (id) return id
    try {
      id = (await api.createContext(projectId)).id
    } catch (err) {
      logCloud({ level: "error", where: "computer.session", message: "context create failed", err })
      throw err
    }
    await store.set(CONTEXT_KEY, id)
    return id
  }

  const storedId = (await store.get(SESSION_KEY)) || ""
  if (storedId) {
    let s = await api.retrieve(storedId).catch((err) => {
      logCloud({ level: "warn", where: "computer.retrieve", message: "retrieve failed", err, fields: { id: storedId } })
      return null
    })
    for (let i = 0; i < PENDING_POLLS && s?.status === "PENDING"; i++) {
      await pause(PENDING_POLL_MS)
      s = await api.retrieve(storedId).catch((err) => {
        logCloud({ level: "warn", where: "computer.retrieve", message: "retrieve failed", err, fields: { id: storedId } })
        return null
      })
    }
    if (s?.status === "RUNNING" && s.connectUrl) {
      const liveView = (await store.get(LIVE_KEY)) || (await liveViewFor(storedId))
      return { connectUrl: s.connectUrl, liveView, release: () => releaseAndForget(storedId) }
    }
    if (!s || !ENDED.has(s.status))
      await api.release(storedId).catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id: storedId } })
      })
    if ((await store.get(SESSION_KEY)) === storedId) {
      await store.set(SESSION_KEY, "")
      await store.set(LIVE_KEY, "")
    }
  }

  const context = await contextId()
  let session: { id: string; connectUrl: string }
  try {
    session = await api.createSession(sessionBody(context, projectId))
  } catch (err) {
    logCloud({ level: "error", where: "computer.session", message: "session create failed", err })
    throw err
  }
  if (!session.connectUrl) {
    logCloud({ level: "error", where: "computer.session", message: "session has no cdp url", fields: { id: session.id } })
    await releaseAndForget(session.id)
    throw new Error(MISSING_CDP_URL)
  }
  await store.set(SESSION_KEY, session.id)
  return { connectUrl: session.connectUrl, liveView: await liveViewFor(session.id), release: () => releaseAndForget(session.id) }
}
