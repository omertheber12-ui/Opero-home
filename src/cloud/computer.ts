import { browserbaseApi, sessionBody, type BrowserbaseApi } from "../computer/browserbase.js"
import { openPlaywrightMcp } from "../computer/playwright-mcp-computer.js"
import type { Computer } from "../computer/computer.js"
import { MISSING_CDP_URL } from "../config.js"
import { logCloud } from "../log/cloud-log.js"
import type { CloudStore } from "./store.js"

const SESSION_KEY = "bb:session"
const CONTEXT_KEY = "bb:context"
const LIVE_KEY = "bb:live"
const PENDING_POLLS = 3
const PENDING_POLL_MS = 500
const ENDED = new Set(["COMPLETED", "ERROR", "TIMED_OUT"])

/** Release the id Redis still has. A newer id is left in place. The context id stays. */
async function releaseStoredSession(store: CloudStore, api: Pick<BrowserbaseApi, "release">): Promise<void> {
  const id = (await store.get(SESSION_KEY)) || ""
  if (!id) return
  await api.release(id).catch((err) => {
    logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id } })
  })
  if ((await store.get(SESSION_KEY)) !== id) return
  await store.set(SESSION_KEY, "")
  await store.set(LIVE_KEY, "")
}

export async function cloudComputer(store: CloudStore): Promise<Computer> {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() || undefined
  const api = browserbaseApi(apiKey)
  return openPlaywrightMcp("/tmp/opero", {
    apiKey,
    projectId,
    connect: () => playwrightCloudConnect(store, api, projectId),
    releaseStored: () => releaseStoredSession(store, api),
  })
}

/**
 * CDP for the Playwright computer. A running stored session is reused.
 * A missing one is created with the Browserbase SDK and stored.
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
