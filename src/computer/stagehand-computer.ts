import { browserbase, Stagehand, type Action, type StagehandBrowser, type Variables } from "@browserbasehq/stagehand"
import { z } from "zod"
import { loadBrowserbaseKey } from "../boot/secrets.js"
import {
  AGENT_LOG_MESSAGE_LIMIT,
  AGENT_SYSTEM_PROMPT,
  AGENT_TOOL_TIMEOUT_MS,
  DOM_SETTLE_MS,
  EXTRACT_INSTRUCTION,
  BROWSER_PAGE_NOT_OPEN,
  MISSING_BROWSERBASE_KEY,
  SCREENSHOT_QUALITY,
  SCROLL_DELTA,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from "../config.js"
import { logCloud } from "../log/cloud-log.js"
import { browserbaseApi, ensureContext, sessionBody, type BrowserbaseApi } from "./browserbase.js"
import { AgentFrozen, type ActOutcome, type AgentVariable, type Computer, type PageAction, type PageRead } from "./computer.js"

const readSchema = z.object({
  status: z.enum(["done", "continue", "need_person"]),
  message: z.string(),
})

/** Finds a keep-alive Browserbase session. A null sessionId means Stagehand should launch one. */
export type SessionPort = {
  open(): Promise<{ sessionId: string | null; contextId: string; liveView: string; release: () => Promise<void> }>
  /** Remember a session Stagehand just launched. */
  store(sessionId: string): Promise<{ liveView: string; release: () => Promise<void> }>
  /** End the stored session without connecting to it (a close in a call that never woke). */
  releaseStored(): Promise<void>
}

/** The slice of a Stagehand page this computer uses. */
export type StagehandPage = {
  screenshot(options?: { type?: "jpeg"; quality?: number }): Promise<Uint8Array>
  setViewportSize(width: number, height: number): Promise<void>
  click(x: number, y: number): Promise<void>
  type(text: string): Promise<void>
  keyPress(key: string): Promise<void>
  scroll(x: number, y: number, deltaX: number, deltaY: number): Promise<void>
}

/** The slice of a Stagehand browser handle this computer uses. Tests pass a fake. */
export type BrowserHandle = {
  sessionId?: string
  /** False after the Browserbase connection is lost. Missing means still connected. */
  connected?: boolean
  context: { activePage(): Promise<StagehandPage | undefined> }
  disconnect(): Promise<void>
  close(): Promise<void>
}

/** The slice of a Stagehand instance this computer uses. Tests pass a fake through `create`. */
export type StagehandClient = {
  observe(instruction?: string, options?: { variables?: Variables; timeout?: number }): Promise<{ data: Action[] }>
  act(instruction: string | Action, options?: { variables?: Variables; timeout?: number }): Promise<{ data: { success: boolean; message: string; actionDescription: string } }>
  extract<Schema extends z.ZodType>(instruction: string, schema: Schema, options?: { timeout?: number }): Promise<{ data: z.output<Schema> }>
  close(): Promise<void>
}

export type StagehandDeps = {
  apiKey?: string
  projectId?: string
  /** When set, wake() reuses a stored session or launches into its context. */
  session?: SessionPort
  /** Finds or creates a Browserbase context when there is no session port. */
  contexts?: Pick<BrowserbaseApi, "createContext">
  browsers?: {
    launch(options: { apiKey: string; projectId?: string; keepAlive: true; browserSettings: unknown }): Promise<BrowserHandle>
    connect(options: { apiKey: string; sessionId: string }): Promise<BrowserHandle>
  }
  create?: (browser: BrowserHandle) => Promise<StagehandClient>
}

function variablesOf(variables: Record<string, AgentVariable>): Variables {
  return variables
}

export async function openStagehand(dataDir: string, deps: StagehandDeps = {}): Promise<Computer> {
  const launch = deps.browsers?.launch ?? ((options) => browserbase.launch(options as never) as Promise<BrowserHandle>)
  const connect = deps.browsers?.connect ?? ((options) => browserbase.connect(options) as Promise<BrowserHandle>)
  const create = deps.create ?? ((handle) => Stagehand.create({
    browser: handle as StagehandBrowser,
    systemPrompt: AGENT_SYSTEM_PROMPT,
    domSettleTimeoutMs: DOM_SETTLE_MS,
    logging: {
      level: "warn",
      format: "json",
      onLog(line) {
        logCloud({
          level: line.level === "error" ? "error" : "warn",
          where: "stagehand",
          message: line.message.slice(0, AGENT_LOG_MESSAGE_LIMIT),
        })
      },
    },
  }) as Promise<StagehandClient>)

  let browser: BrowserHandle | null = null
  let client: StagehandClient | null = null
  let page: StagehandPage | null = null
  let release: (() => Promise<void>) | null = null
  let liveViewUrl = ""
  let driver: "agent" | "user" = "agent"

  const freeze = () => {
    if (driver === "user") throw new AgentFrozen()
  }

  const requirePage = (): StagehandPage => {
    if (!page) throw new Error(BROWSER_PAGE_NOT_OPEN)
    return page
  }

  const bind = async (handle: BrowserHandle) => {
    const next = await create(handle)
    browser = handle
    client = next
    page = (await handle.context.activePage()) ?? null
    if (page) await page.setViewportSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT)
  }

  const disconnect = async () => {
    const current = browser
    browser = null
    client = null
    page = null
    // disconnect keeps a keepAlive Browserbase session. Stagehand's own connection closes with it.
    await current?.disconnect().catch((err) => {
      logCloud({ level: "warn", where: "computer.disconnect", message: "browser disconnect failed", err })
    })
  }

  const launchInto = async (apiKey: string, contextId: string) => {
    const handle = await launch({ apiKey, ...sessionBody(contextId, deps.projectId) })
    try {
      if (deps.session && handle.sessionId) {
        const stored = await deps.session.store(handle.sessionId)
        liveViewUrl = stored.liveView
        release = stored.release
      } else if (deps.session) {
        logCloud({ level: "warn", where: "computer.wake", message: "launched browser has no session id" })
      }
      return handle
    } catch (error) {
      await handle.close().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "close failed", err })
      })
      throw error
    }
  }

  return {
    async wake() {
      if (browser?.connected !== false && client && page) return
      if (browser?.connected === false) {
        logCloud({ level: "warn", where: "computer.wake", message: "browser session ended, reopening" })
        const dead = browser
        browser = null
        client = null
        page = null
        await dead.close().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "close failed", err })
        })
        await release?.().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
        })
        release = null
      } else {
        await disconnect()
      }
      const apiKey = deps.apiKey ?? (await loadBrowserbaseKey(dataDir)) ?? ""
      if (!deps.session && !apiKey) throw new Error(MISSING_BROWSERBASE_KEY)
      if (deps.session) {
        const opened = await deps.session.open()
        release = opened.release
        liveViewUrl = opened.liveView
        const handle = opened.sessionId
          ? await connect({ apiKey, sessionId: opened.sessionId }).catch(async (error) => {
              logCloud({ level: "warn", where: "computer.wake", message: "reconnect failed", err: error })
              await opened.release().catch((err) => {
                logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
              })
              return launchInto(apiKey, opened.contextId)
            })
          : await launchInto(apiKey, opened.contextId)
        try {
          await bind(handle)
        } catch (error) {
          await handle.close().catch((err) => {
            logCloud({ level: "warn", where: "computer.release", message: "close failed", err })
          })
          await release?.().catch((err) => {
            logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
          })
          release = null
          throw error
        }
        return
      }
      // Launch through Stagehand so the extension is in the session from the start.
      const contextId = await ensureContext(dataDir, deps.contexts ?? browserbaseApi(apiKey), deps.projectId)
      const handle = await launch({ apiKey, ...sessionBody(contextId, deps.projectId) })
      try {
        await bind(handle)
      } catch (error) {
        await handle.close().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "close failed", err })
        })
        throw error
      }
    },
    async close() {
      if (!browser && deps.session) {
        await deps.session.releaseStored().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "stored release failed", err })
        })
      }
      const current = browser
      browser = null
      client = null
      page = null
      await current?.close().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "browser close failed", err })
      })
      await release?.().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
      })
      release = null
      liveViewUrl = ""
    },
    async detach() {
      await disconnect()
    },
    async screenshot() {
      if (!page) return Buffer.from("")
      const bytes = await page.screenshot({ type: "jpeg", quality: SCREENSHOT_QUALITY }).catch((err) => {
        logCloud({ level: "warn", where: "computer.screenshot", message: "screenshot failed", err })
        return new Uint8Array()
      })
      return Buffer.from(bytes)
    },
    async observe(instruction, variables) {
      freeze()
      if (!client) throw new Error(BROWSER_PAGE_NOT_OPEN)
      const result = await client.observe(instruction, { variables: variablesOf(variables), timeout: AGENT_TOOL_TIMEOUT_MS })
      return result.data.map((action) => ({
        selector: action.selector,
        description: action.description,
        ...(action.method !== undefined ? { method: action.method } : {}),
        ...(action.arguments !== undefined ? { arguments: action.arguments } : {}),
      }))
    },
    async act(action, variables): Promise<ActOutcome> {
      freeze()
      if (!client) throw new Error(BROWSER_PAGE_NOT_OPEN)
      const result = await client.act(action, { variables: variablesOf(variables), timeout: AGENT_TOOL_TIMEOUT_MS })
      return { success: result.data.success, message: result.data.message, description: result.data.actionDescription }
    },
    async extract(instruction): Promise<PageRead> {
      freeze()
      if (!client) throw new Error(BROWSER_PAGE_NOT_OPEN)
      const result = await client.extract(instruction || EXTRACT_INSTRUCTION, readSchema, { timeout: AGENT_TOOL_TIMEOUT_MS })
      return result.data
    },
    async pointer(x, y) {
      await requirePage().click(x, y)
    },
    async userType(text) {
      await requirePage().type(text)
    },
    async userPress(key) {
      await requirePage().keyPress(key)
    },
    async userScroll(direction) {
      const delta = direction === "down" ? SCROLL_DELTA : -SCROLL_DELTA
      await requirePage().scroll(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, 0, delta)
    },
    liveView() {
      return liveViewUrl
    },
    setDriver(next) {
      driver = next
    },
  }
}
