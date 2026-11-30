import { chromium, type Browser } from "playwright-core"
import { browserbaseApi, sessionBody, type BrowserbaseApi } from "../computer/browserbase.js"
import { openChrome, type SessionPort } from "../computer/playwright-computer.js"
import type { Computer } from "../computer/computer.js"
import type { CloudStore } from "./store.js"

const SESSION_KEY = "bb:session"
const CONTEXT_KEY = "bb:context"
const LIVE_KEY = "bb:live"

type PortDeps = {
  store: CloudStore
  api: Pick<BrowserbaseApi, "createContext" | "createSession" | "retrieve" | "liveView" | "release">
  connect?: (url: string) => Promise<Browser>
  projectId?: string
}

/**
 * A SessionPort that keeps one Browserbase session across function calls.
 * Only the session id, context id and live-view url are stored; the connect
 * url carries a signing key, so it is fetched fresh with `retrieve` each time.
 */
export function cloudSessionPort(deps: PortDeps): SessionPort {
  const connect = deps.connect ?? ((url: string) => chromium.connectOverCDP(url))

  async function releaseAndForget(id: string) {
    await deps.api.release(id).catch(() => undefined)
    await deps.store.set(SESSION_KEY, "")
    await deps.store.set(LIVE_KEY, "")
  }

  return {
    async open() {
      const storedId = (await deps.store.get(SESSION_KEY)) || ""
      if (storedId) {
        const s = await deps.api.retrieve(storedId)
        if (s.status === "RUNNING" && s.connectUrl) {
          const browser = await connect(s.connectUrl)
          const liveView = (await deps.store.get(LIVE_KEY)) || ""
          return { browser, liveView, release: () => releaseAndForget(storedId) }
        }
      }
      let contextId = (await deps.store.get(CONTEXT_KEY)) || ""
      if (!contextId) {
        contextId = (await deps.api.createContext(deps.projectId)).id
        await deps.store.set(CONTEXT_KEY, contextId)
      }
      const created = await deps.api.createSession(sessionBody(contextId, deps.projectId))
      await deps.store.set(SESSION_KEY, created.id)
      let browser: Browser
      try {
        browser = await connect(created.connectUrl)
      } catch (error) {
        await releaseAndForget(created.id)
        throw error
      }
      const liveView = await deps.api.liveView(created.id).catch(() => "")
      await deps.store.set(LIVE_KEY, liveView)
      return { browser, liveView, release: () => releaseAndForget(created.id) }
    },
  }
}

export async function cloudComputer(store: CloudStore): Promise<Computer> {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() || undefined
  const api = browserbaseApi(apiKey)
  return openChrome("/tmp/opero", { apiKey, projectId, api, session: cloudSessionPort({ store, api, projectId }) })
}
