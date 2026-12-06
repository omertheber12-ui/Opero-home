import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import Browserbase from "@browserbasehq/sdk"
import { MISSING_CDP_URL } from "../config.js"
import { logCloud } from "../log/cloud-log.js"

export type BrowserbaseSessionBody = {
  keepAlive: true
  projectId?: string
  proxies?: Array<{ type: "browserbase"; geolocation: { country: string } }>
  browserSettings: {
    solveCaptchas: false
    verified: false
    context: { id: string; persist: true }
  }
}

export type BrowserbaseApi = {
  createContext(projectId?: string): Promise<{ id: string }>
  createSession(body: BrowserbaseSessionBody): Promise<{ id: string; connectUrl: string }>
  retrieve(sessionId: string): Promise<{ id: string; status: string; connectUrl: string }>
  liveView(sessionId: string): Promise<string>
  release(sessionId: string): Promise<void>
}

export function sessionBody(contextId: string, projectId?: string, country?: string): BrowserbaseSessionBody {
  const body: BrowserbaseSessionBody = {
    keepAlive: true,
    browserSettings: {
      solveCaptchas: false,
      verified: false,
      context: { id: contextId, persist: true },
    },
  }
  if (projectId) body.projectId = projectId
  if (country) body.proxies = [{ type: "browserbase", geolocation: { country } }]
  return body
}

export function browserbaseApi(apiKey: string, fetchImpl?: typeof fetch): BrowserbaseApi {
  const client = new Browserbase({ apiKey, fetch: fetchImpl as never, maxRetries: 0, timeout: 20000 })
  return {
    async createContext(projectId) {
      const context = await client.contexts.create(projectId ? { projectId } : {})
      return { id: context.id }
    },
    async createSession(body) {
      const session = await client.sessions.create(body)
      return { id: session.id, connectUrl: session.connectUrl }
    },
    async retrieve(sessionId) {
      const s = await client.sessions.retrieve(sessionId)
      return { id: s.id, status: String(s.status), connectUrl: s.connectUrl ?? "" }
    },
    async liveView(sessionId) {
      const urls = await client.sessions.debug(sessionId)
      return urls.debuggerFullscreenUrl || urls.debuggerUrl
    },
    async release(sessionId) {
      await client.sessions.update(sessionId, { status: "REQUEST_RELEASE" })
    },
  }
}

/** The calls a fresh-session open needs; `retrieve` is only for reattaching. */
export type SessionCreateApi = Pick<BrowserbaseApi, "createContext" | "createSession" | "liveView" | "release">

export async function ensureContext(dataDir: string, api: Pick<BrowserbaseApi, "createContext">, projectId?: string): Promise<string> {
  await mkdir(dataDir, { recursive: true })
  const path = join(dataDir, "browserbase-context.id")
  try {
    const existing = (await readFile(path, "utf8")).trim()
    if (existing) return existing
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  const created = await api.createContext(projectId)
  await writeFile(path, created.id, { mode: 0o600 })
  return created.id
}

/** A fresh keep-alive session on the saved context. `connectUrl` is the CDP address. */
export async function openCloudSession(
  dataDir: string,
  api: SessionCreateApi,
  projectId?: string,
  country?: string,
): Promise<{ sessionId: string; connectUrl: string; liveView: string; release: () => Promise<void> }> {
  const contextId = await ensureContext(dataDir, api, projectId)
  let session: { id: string; connectUrl: string }
  try {
    session = await api.createSession(sessionBody(contextId, projectId, country))
  } catch (err) {
    logCloud({ level: "error", where: "computer.session", message: "session create failed", err })
    throw err
  }
  if (!session.connectUrl) {
    logCloud({ level: "error", where: "computer.session", message: "session has no cdp url", fields: { id: session.id } })
    await api.release(session.id).catch((err) => {
      logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id: session.id } })
    })
    throw new Error(MISSING_CDP_URL)
  }
  const liveView = await api.liveView(session.id).catch((err) => {
    logCloud({ level: "warn", where: "computer.liveView", message: "liveView failed", err, fields: { id: session.id } })
    return ""
  })
  return { sessionId: session.id, connectUrl: session.connectUrl, liveView, release: () => api.release(session.id) }
}
