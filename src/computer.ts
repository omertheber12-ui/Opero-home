import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import Browserbase from "@browserbasehq/sdk"
import { browserbase, Stagehand, type BrowserbaseLaunchOptions, type StagehandBrowser } from "@browserbasehq/stagehand"
import type { CloudStore } from "./cloud-house.js"
import {
  ACT_FAILED,
  BLANK_URL,
  BROWSER_PAGE_NOT_OPEN,
  BROWSERBASE_CLIENT_TIMEOUT_MS,
  BROWSERBASE_SESSION_MISSING,
  CHAR_DELAY_MS,
  CHROME_NEW_TAB_PREFIX,
  CHROME_NEW_TAB_URL,
  MISSING_BROWSERBASE_KEY,
  SCREENSHOT_MASK_ATTR,
  SCREENSHOT_MASK_ID_PREFIX,
  SCREENSHOT_MASK_VALUE,
  SCREENSHOT_QUALITY,
  SCROLL_DELTA,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from "./config.js"
import { logCloud } from "./log/cloud-log.js"

const SESSION_KEY = "bb:session"
const CONTEXT_KEY = "bb:context"
const LIVE_KEY = "bb:live"
const PENDING_POLLS = 3
const PENDING_POLL_MS = 500
const ENDED = new Set(["COMPLETED", "ERROR", "TIMED_OUT"])

export class AgentFrozen extends Error {
  constructor() {
    super("AgentFrozen")
    this.name = "AgentFrozen"
  }
}

export type PageSnapshot = {
  id: string
  url: string
  text: string
  title: string
  headings: string[]
}

export type Computer = {
  wake(): Promise<void>
  close(): Promise<void>
  /** Drop the connection but keep the remote browser session alive for the next wake(). */
  detach(): Promise<void>
  screenshot(): Promise<Buffer>
  screenshotForModel(secrets?: string[]): Promise<Buffer>
  url(): Promise<string>
  snapshot(): Promise<PageSnapshot>
  act(instruction: string): Promise<void>
  extract(instruction: string): Promise<string>
  observe(instruction?: string): Promise<string>
  fillSecret(description: string, value: string): Promise<void>
  userType(text: string): Promise<void>
  userPress(key: string): Promise<void>
  userScroll(direction: "up" | "down"): Promise<void>
  liveView(): string
  /** Must be synchronous and side-effect-free; called on restore before wake. */
  setDriver(driver: "agent" | "user"): void
}

export type BrowserbaseSessionBody = {
  keepAlive: true
  projectId?: string
  browserSettings: {
    solveCaptchas: false
    verified: false
    viewport: { width: number; height: number }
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

export type OpenedSession = {
  sessionId: string
  liveView: string
  /** True when this call created the Browserbase session. */
  fresh: boolean
  release: () => Promise<void>
}

/** Redis (or any CloudStore) session ids. The computer connects with the id, not a stored connect url. */
export type SessionSource = {
  open(): Promise<OpenedSession>
  releaseStored(): Promise<void>
}

type AttachedPage = {
  url(): Promise<string>
  title(): Promise<string>
  screenshot(options?: { type?: "png" | "jpeg"; quality?: number }): Promise<Uint8Array>
  evaluate<R = unknown, Arg = unknown>(expression: string | ((arg: Arg) => R | Promise<R>), arg?: Arg): Promise<R>
  setViewportSize(width: number, height: number): Promise<void>
  type(text: string, options?: { delay?: number }): Promise<void>
  keyPress(key: string): Promise<void>
  click(x: number, y: number): Promise<void>
  scroll(x: number, y: number, deltaX: number, deltaY: number): Promise<void>
  goto(url: string): Promise<unknown>
}

// Stagehand act only acts on elements in the page, so it cannot open a URL.
const NAVIGATE_INSTRUCTION = /^\s*(?:go to|open|navigate to|visit)\s+(https?:\/\/\S+?)[.,]?\s*$/i

type AttachedContext = {
  activePage(): Promise<AttachedPage | undefined>
  pages(): Promise<AttachedPage[]>
  newPage(url?: string): Promise<AttachedPage>
}

type AttachedBrowser = {
  sessionId?: string
  readonly connected: boolean
  readonly closed: boolean
  readonly context: AttachedContext
  close(): Promise<void>
  disconnect(): Promise<void>
}

type AttachedStagehand = {
  act(instruction: string): Promise<{ data: { success: boolean; message: string } }>
  extract(instruction: string): Promise<{ data: unknown }>
  observe(instruction?: string): Promise<{ data: Array<{ description: string; selector: string }> }>
  close(): Promise<void>
}

export type StagehandComputerOptions = {
  dataDir: string
  apiKey?: string
  projectId?: string
  api?: BrowserbaseApi
  fetch?: typeof fetch
  session?: SessionSource
  launch?: (options: BrowserbaseLaunchOptions) => Promise<AttachedBrowser>
  connect?: (options: { apiKey: string; sessionId: string }) => Promise<AttachedBrowser>
  createStagehand?: (browser: AttachedBrowser, apiKey: string) => Promise<AttachedStagehand>
}

type MaskArg = {
  secretList: string[]
  maskAttr: string
  maskPrefix: string
  maskValue: string
}

type PageShape = { title: string; headings: string[]; text: string }

export function sessionBody(contextId: string, projectId?: string): BrowserbaseSessionBody {
  const body: BrowserbaseSessionBody = {
    keepAlive: true,
    browserSettings: {
      solveCaptchas: false,
      verified: false,
      viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
      context: { id: contextId, persist: true },
    },
  }
  if (projectId) body.projectId = projectId
  return body
}

export function browserbaseApi(apiKey: string, fetchImpl?: typeof fetch): BrowserbaseApi {
  const client = new Browserbase({ apiKey, fetch: fetchImpl as never, maxRetries: 0, timeout: BROWSERBASE_CLIENT_TIMEOUT_MS })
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
      const session = await client.sessions.retrieve(sessionId)
      return { id: session.id, status: String(session.status), connectUrl: session.connectUrl ?? "" }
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

async function ensureContext(dataDir: string, api: Pick<BrowserbaseApi, "createContext">, projectId?: string): Promise<string> {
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

function defaultLaunch(options: BrowserbaseLaunchOptions): Promise<AttachedBrowser> {
  return browserbase.launch(options)
}

function defaultConnect(options: { apiKey: string; sessionId: string }): Promise<AttachedBrowser> {
  return browserbase.connect(options)
}

async function defaultCreateStagehand(browser: AttachedBrowser, apiKey: string): Promise<AttachedStagehand> {
  const stagehand = await Stagehand.create({
    browser: browser as StagehandBrowser,
    apiKey,
    logging: { level: "warn" },
  })
  return {
    async act(instruction) {
      const result = await stagehand.act(instruction)
      return { data: { success: result.data.success, message: result.data.message } }
    },
    async extract(instruction) {
      const result = await stagehand.extract(instruction)
      return { data: result.data }
    },
    async observe(instruction) {
      const result = instruction === undefined ? await stagehand.observe() : await stagehand.observe(instruction)
      return {
        data: result.data.map((item) => ({ description: item.description, selector: item.selector })),
      }
    },
    close: () => stagehand.close(),
  }
}

function scrollDelta(direction: "up" | "down"): number {
  switch (direction) {
    case "down":
      return SCROLL_DELTA
    case "up":
      return -SCROLL_DELTA
    default: {
      const exhaustive: never = direction
      return exhaustive
    }
  }
}

/** Label only. The vault value is typed later and must not be interpolated here. */
function focusFieldInstruction(description: string): string {
  return `Focus the field described as ${JSON.stringify(description)}. Do not type a value.`
}

function extractionText(data: unknown): string {
  if (typeof data === "string") return data
  if (data && typeof data === "object" && "extraction" in data) {
    const value = (data as { extraction?: unknown }).extraction
    if (typeof value === "string") return value
  }
  try {
    return JSON.stringify(data ?? "")
  } catch (err) {
    logCloud({ level: "warn", where: "computer.extract", message: "extract text failed", err })
    return ""
  }
}

function observeText(data: Array<{ description: string; selector: string }>): string {
  return data
    .map((item) => item.description || item.selector)
    .filter((line) => line.length > 0)
    .join("\n")
}

function readPageShape(): PageShape {
  const title = (document.title || "").replace(/\s+/g, " ").trim().slice(0, 180)
  const headings = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"))
    .map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())
    .filter((value) => value.length > 0)
    .slice(0, 8)
  return { title, headings, text: document.body?.innerText ?? "" }
}

function focusDescribedField(description: string): boolean {
  const needle = description.trim().toLowerCase()
  if (!needle) return false
  const nodes = Array.from(document.querySelectorAll("input, textarea"))
  for (const node of nodes) {
    if (!(node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement)) continue
    if (node instanceof HTMLInputElement) {
      const type = node.type
      if (type === "hidden" || type === "submit" || type === "button" || type === "checkbox" || type === "radio") continue
    }
    const id = node.getAttribute("id")
    const label = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null
    const wrapped = node.closest("label")
    const hay = [
      node.getAttribute("aria-label"),
      node.getAttribute("placeholder"),
      node.getAttribute("name"),
      node.getAttribute("autocomplete"),
      label?.textContent,
      wrapped?.textContent,
    ]
      .filter((part): part is string => Boolean(part))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
    const matches = hay.includes(needle) || (hay.length >= 3 && needle.includes(hay))
    if (!matches) continue
    node.focus()
    return true
  }
  return false
}

function maskSecrets(arg: MaskArg): void {
  const w = window as unknown as { __operoMask?: Array<{ id: string; value: string; type: string }> }
  const restores: Array<{ id: string; value: string; type: string }> = []
  const nodes = Array.from(document.querySelectorAll("input, textarea")) as Array<HTMLInputElement | HTMLTextAreaElement>
  nodes.forEach((el, index) => {
    const value = el.value
    const type = el instanceof HTMLInputElement ? el.type : "textarea"
    const hide = type === "password" || arg.secretList.some((secret) => secret.length > 0 && value.includes(secret))
    if (!hide) return
    const id = `${arg.maskPrefix}${index}`
    el.setAttribute(arg.maskAttr, id)
    restores.push({ id, value, type })
    if (el instanceof HTMLInputElement && type !== "password") el.type = "password"
    el.value = arg.maskValue
  })
  w.__operoMask = restores
}

function restoreSecrets(maskAttr: string): void {
  const w = window as unknown as { __operoMask?: Array<{ id: string; value: string; type: string }> }
  for (const item of w.__operoMask ?? []) {
    const el = document.querySelector(`[${maskAttr}="${item.id}"]`) as HTMLInputElement | HTMLTextAreaElement | null
    if (!el) continue
    if (el instanceof HTMLInputElement) el.type = item.type === "textarea" ? "text" : item.type
    el.value = item.value
    el.removeAttribute(maskAttr)
  }
  w.__operoMask = []
}

/**
 * One Browserbase session id kept across cloud calls.
 * Only the session id, context id, and live-view url are stored. The connect url carries a signing key.
 * The caller must hold the round lock: two concurrent open() calls could each create a session.
 */
export class CloudSession implements SessionSource {
  constructor(
    private readonly deps: {
      store: CloudStore
      api: Pick<BrowserbaseApi, "createContext" | "createSession" | "retrieve" | "liveView" | "release">
      projectId?: string
      /** Injected so tests do not sleep. */
      wait?: (ms: number) => Promise<void>
    },
  ) {}

  async releaseStored(): Promise<void> {
    const storedId = (await this.deps.store.get(SESSION_KEY)) || ""
    if (storedId) await this.releaseAndForget(storedId)
  }

  async open(): Promise<OpenedSession> {
    const storedId = (await this.deps.store.get(SESSION_KEY)) || ""
    if (storedId) {
      let found = await this.retrieve(storedId)
      for (let i = 0; i < PENDING_POLLS && found?.status === "PENDING"; i++) {
        await this.pause(PENDING_POLL_MS)
        found = await this.retrieve(storedId)
      }
      if (found?.status === "RUNNING") {
        return {
          sessionId: storedId,
          liveView: await this.liveViewFor(storedId),
          fresh: false,
          release: () => this.releaseAndForget(storedId),
        }
      }
      if (!found || !ENDED.has(found.status)) {
        await this.deps.api.release(storedId).catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id: storedId } })
        })
      }
    }
    let contextId = (await this.deps.store.get(CONTEXT_KEY)) || ""
    if (!contextId) {
      contextId = (await this.deps.api.createContext(this.deps.projectId)).id
      await this.deps.store.set(CONTEXT_KEY, contextId)
    }
    const created = await this.deps.api.createSession(sessionBody(contextId, this.deps.projectId))
    await this.deps.store.set(SESSION_KEY, created.id)
    const liveView = await this.deps.api.liveView(created.id).catch((err) => {
      logCloud({ level: "warn", where: "computer.liveView", message: "liveView failed", err, fields: { id: created.id } })
      return ""
    })
    await this.deps.store.set(LIVE_KEY, liveView)
    return {
      sessionId: created.id,
      liveView,
      fresh: true,
      release: () => this.releaseAndForget(created.id),
    }
  }

  private async pause(ms: number): Promise<void> {
    const wait = this.deps.wait ?? ((delay: number) => new Promise<void>((resolve) => setTimeout(resolve, delay)))
    await wait(ms)
  }

  private async retrieve(id: string): Promise<{ id: string; status: string; connectUrl: string } | null> {
    return this.deps.api.retrieve(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.retrieve", message: "retrieve failed", err, fields: { id } })
      return null
    })
  }

  private async liveViewFor(id: string): Promise<string> {
    let liveView = (await this.deps.store.get(LIVE_KEY)) || ""
    if (liveView) return liveView
    liveView = await this.deps.api.liveView(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.liveView", message: "liveView failed", err, fields: { id } })
      return ""
    })
    await this.deps.store.set(LIVE_KEY, liveView)
    return liveView
  }

  private async releaseAndForget(id: string): Promise<void> {
    await this.deps.api.release(id).catch((err) => {
      logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id } })
    })
    if ((await this.deps.store.get(SESSION_KEY)) !== id) return
    await this.deps.store.set(SESSION_KEY, "")
    await this.deps.store.set(LIVE_KEY, "")
  }
}

export class StagehandComputer implements Computer {
  private browser: AttachedBrowser | null = null
  private stagehand: AttachedStagehand | null = null
  private release: (() => Promise<void>) | null = null
  private liveViewUrl = ""
  private driver: "agent" | "user" = "agent"
  private snapSeq = 0
  private apiKey = ""
  private readonly launch: (options: BrowserbaseLaunchOptions) => Promise<AttachedBrowser>
  private readonly connect: (options: { apiKey: string; sessionId: string }) => Promise<AttachedBrowser>
  private readonly createStagehand: (browser: AttachedBrowser, apiKey: string) => Promise<AttachedStagehand>

  constructor(private readonly deps: StagehandComputerOptions) {
    this.launch = deps.launch ?? defaultLaunch
    this.connect = deps.connect ?? defaultConnect
    this.createStagehand = deps.createStagehand ?? defaultCreateStagehand
  }

  /** Person clicks on the computer picture. Not an agent action, so it does not freeze. */
  async clickAt(x: number, y: number): Promise<void> {
    const page = await this.requirePage()
    await page.click(x, y)
  }

  async wake(): Promise<void> {
    if (await this.ready()) return
    const apiKey = await this.resolveKey()
    this.apiKey = apiKey
    if (this.deps.session) {
      await this.dropConnection()
      this.release = null
      const opened = await this.deps.session.open()
      this.release = opened.release
      this.liveViewUrl = opened.liveView
      try {
        const browser = await this.connect({ apiKey, sessionId: opened.sessionId })
        await this.attach(browser, apiKey)
      } catch (err) {
        logCloud({ level: "error", where: "computer.wake", message: "session connect failed", err, fields: { id: opened.sessionId } })
        if (opened.fresh) {
          await opened.release()
          this.release = null
          this.liveViewUrl = ""
        }
        throw err
      }
      return
    }
    await this.dropSession()
    await this.launchLocal(apiKey)
  }

  async close(): Promise<void> {
    if (!this.release && this.deps.session) {
      await this.deps.session.releaseStored().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
      })
    }
    await this.dropSession()
  }

  async detach(): Promise<void> {
    // End of a cloud round: drop the connection, keep the Browserbase session alive.
    // liveViewUrl and release stay so close() after detach() still ends the session.
    await this.dropConnection()
  }

  async screenshot(): Promise<Buffer> {
    const page = await this.currentPage()
    if (!page) return Buffer.alloc(0)
    try {
      const bytes = await page.screenshot({ type: "jpeg", quality: SCREENSHOT_QUALITY })
      return Buffer.from(bytes)
    } catch (err) {
      logCloud({ level: "warn", where: "computer.screenshot", message: "screenshot failed", err })
      return Buffer.alloc(0)
    }
  }

  async screenshotForModel(secrets: string[] = []): Promise<Buffer> {
    const page = await this.currentPage()
    if (!page) return Buffer.alloc(0)
    await page
      .evaluate(maskSecrets, {
        secretList: secrets,
        maskAttr: SCREENSHOT_MASK_ATTR,
        maskPrefix: SCREENSHOT_MASK_ID_PREFIX,
        maskValue: SCREENSHOT_MASK_VALUE,
      })
      .catch((err) => {
        logCloud({ level: "warn", where: "computer.screenshot", message: "mask failed", err })
      })
    try {
      const bytes = await page.screenshot({ type: "jpeg", quality: SCREENSHOT_QUALITY })
      return Buffer.from(bytes)
    } catch (err) {
      logCloud({ level: "warn", where: "computer.screenshot", message: "screenshot failed", err })
      return Buffer.alloc(0)
    } finally {
      await page.evaluate(restoreSecrets, SCREENSHOT_MASK_ATTR).catch((err) => {
        logCloud({ level: "warn", where: "computer.screenshot", message: "unmask failed", err })
      })
    }
  }

  async url(): Promise<string> {
    const page = await this.currentPage()
    if (!page) return BLANK_URL
    try {
      return await page.url()
    } catch (err) {
      logCloud({ level: "warn", where: "computer.page", message: "url failed", err })
      return BLANK_URL
    }
  }

  async snapshot(): Promise<PageSnapshot> {
    this.snapSeq += 1
    const id = `snap${this.snapSeq}`
    const empty: PageSnapshot = { id, url: BLANK_URL, text: "", title: "", headings: [] }
    const page = await this.currentPage()
    if (!page) return empty
    try {
      const [url, shape] = await Promise.all([page.url(), page.evaluate(readPageShape)])
      return { id, url, text: shape.text, title: shape.title, headings: shape.headings }
    } catch (err) {
      logCloud({ level: "warn", where: "computer.snapshot", message: "snapshot failed", err })
      return empty
    }
  }

  async act(instruction: string): Promise<void> {
    const target = NAVIGATE_INSTRUCTION.exec(instruction)?.[1]
    if (!target) {
      await this.stagehandAct(instruction)
      return
    }
    this.freeze()
    const page = await this.requirePage()
    await page.goto(target)
  }

  async extract(instruction: string): Promise<string> {
    this.freeze()
    const stagehand = this.requireStagehand()
    const result = await stagehand.extract(instruction)
    return extractionText(result.data)
  }

  async observe(instruction?: string): Promise<string> {
    this.freeze()
    const stagehand = this.requireStagehand()
    const result = instruction === undefined ? await stagehand.observe() : await stagehand.observe(instruction)
    return observeText(result.data)
  }

  async fillSecret(description: string, value: string): Promise<void> {
    this.freeze()
    const page = await this.requirePage()
    const focused = await page.evaluate(focusDescribedField, description).catch((err) => {
      logCloud({ level: "warn", where: "computer.fill", message: "field focus failed", err })
      return false
    })
    if (!focused) {
      // Instruction is built here from the description only. The vault value is typed next.
      await this.stagehandAct(focusFieldInstruction(description))
    }
    const target = await this.requirePage()
    await target.type(value, { delay: CHAR_DELAY_MS })
  }

  async userType(text: string): Promise<void> {
    const page = await this.requirePage()
    await page.type(text, { delay: CHAR_DELAY_MS })
  }

  async userPress(key: string): Promise<void> {
    const page = await this.requirePage()
    await page.keyPress(key)
  }

  async userScroll(direction: "up" | "down"): Promise<void> {
    const page = await this.requirePage()
    await page.scroll(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, 0, scrollDelta(direction))
  }

  liveView(): string {
    return this.liveViewUrl
  }

  setDriver(next: "agent" | "user"): void {
    this.driver = next
  }

  private freeze(): void {
    if (this.driver === "user") throw new AgentFrozen()
  }

  private requireStagehand(): AttachedStagehand {
    if (!this.stagehand) throw new Error(BROWSER_PAGE_NOT_OPEN)
    return this.stagehand
  }

  private async stagehandAct(instruction: string): Promise<void> {
    this.freeze()
    const result = await this.requireStagehand().act(instruction)
    if (!result.data.success) throw new Error(result.data.message || ACT_FAILED)
  }

  private async resolveKey(): Promise<string> {
    const fromDeps = this.deps.apiKey?.trim()
    if (fromDeps) return fromDeps
    const fromEnv = process.env.BROWSERBASE_API_KEY?.trim()
    if (fromEnv) return fromEnv
    const loaded = await loadKeyFile(this.deps.dataDir, "browserbase.key", "BROWSERBASE_API_KEY")
    if (!loaded) throw new Error(MISSING_BROWSERBASE_KEY)
    return loaded
  }

  private client(): BrowserbaseApi {
    if (this.deps.api) return this.deps.api
    return browserbaseApi(this.apiKey, this.deps.fetch)
  }

  private async ready(): Promise<boolean> {
    if (!this.browser || !this.stagehand || !this.browser.connected || this.browser.closed) return false
    try {
      const page = await this.browser.context.activePage()
      if (!page) return false
      await page.url()
      return true
    } catch (err) {
      logCloud({ level: "warn", where: "computer.wake", message: "page check failed", err })
      return false
    }
  }

  private async currentPage(): Promise<AttachedPage | null> {
    if (!this.browser || !this.browser.connected || this.browser.closed) return null
    try {
      return (await this.browser.context.activePage()) ?? null
    } catch (err) {
      logCloud({ level: "warn", where: "computer.page", message: "active page failed", err })
      return null
    }
  }

  private async requirePage(): Promise<AttachedPage> {
    const page = await this.currentPage()
    if (!page) throw new Error(BROWSER_PAGE_NOT_OPEN)
    return page
  }

  private async attach(browser: AttachedBrowser, apiKey: string): Promise<void> {
    this.browser = browser
    try {
      this.stagehand = await this.createStagehand(browser, apiKey)
      const page = (await browser.context.activePage()) ?? (await browser.context.newPage())
      await page.setViewportSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT)
    } catch (err) {
      await this.dropConnection()
      throw err
    }
  }

  private async launchLocal(apiKey: string): Promise<void> {
    const api = this.client()
    const projectId = this.deps.projectId
    const contextId = await ensureContext(this.deps.dataDir, api, projectId)
    let browser: AttachedBrowser
    try {
      browser = await this.launch({
        apiKey,
        ...sessionBody(contextId, projectId),
        clientOptions: { timeout: BROWSERBASE_CLIENT_TIMEOUT_MS, maxRetries: 0 },
      })
    } catch (err) {
      logCloud({ level: "error", where: "computer.wake", message: "session launch failed", err })
      throw err
    }
    const sessionId = browser.sessionId
    if (!sessionId) {
      logCloud({ level: "error", where: "computer.wake", message: "session id missing" })
      await browser.close().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "browser close failed", err })
      })
      throw new Error(BROWSERBASE_SESSION_MISSING)
    }
    try {
      this.liveViewUrl = await api.liveView(sessionId)
    } catch (err) {
      logCloud({ level: "warn", where: "computer.liveView", message: "liveView failed", err, fields: { id: sessionId } })
      this.liveViewUrl = ""
    }
    this.release = async () => {
      await api.release(sessionId).catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "release failed", err, fields: { id: sessionId } })
      })
    }
    try {
      await this.attach(browser, apiKey)
    } catch (err) {
      await this.release()
      this.release = null
      this.liveViewUrl = ""
      throw err
    }
  }

  private async dropConnection(): Promise<void> {
    const stagehand = this.stagehand
    const browser = this.browser
    this.stagehand = null
    this.browser = null
    if (stagehand) {
      await stagehand.close().catch((err) => {
        logCloud({ level: "warn", where: "computer.detach", message: "stagehand close failed", err })
      })
    }
    if (browser) {
      await browser.disconnect().catch((err) => {
        logCloud({ level: "warn", where: "computer.detach", message: "browser disconnect failed", err })
      })
    }
  }

  private async dropSession(): Promise<void> {
    await this.dropConnection()
    const release = this.release
    this.release = null
    this.liveViewUrl = ""
    if (release) await release()
  }
}

export async function cloudComputer(store: CloudStore): Promise<Computer> {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() || undefined
  const api = browserbaseApi(apiKey)
  return new StagehandComputer({
    dataDir: "/tmp/opero",
    apiKey,
    projectId,
    api,
    session: new CloudSession({ store, api, projectId }),
  })
}

/** Read a secret from the environment, or from a file under the data dir when the env var is unset. */
export async function loadKeyFile(dataDir: string, file: string, envName: string): Promise<string | null> {
  const current = process.env[envName]?.trim()
  if (current) return current
  try {
    const key = (await readFile(join(dataDir, file), "utf8")).trim()
    if (!key) return null
    process.env[envName] = key
    return key
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
    throw error
  }
}

/** Read width and height from a JPEG buffer. Returns null when the buffer is not a JPEG. */
export function jpegSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null
  let offset = 2
  while (offset + 8 < buffer.length) {
    if (buffer[offset] !== 0xff) return null
    const marker = buffer[offset + 1] ?? 0
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      offset += 2
      continue
    }
    const length = buffer.readUInt16BE(offset + 2)
    if (length < 2 || offset + 2 + length > buffer.length) return null
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: buffer.readUInt16BE(offset + 5),
        width: buffer.readUInt16BE(offset + 7),
      }
    }
    offset += 2 + length
  }
  return null
}

/** Turn a site field into a navigable http(s) URL, or null if it cannot. */
export function toHttpUrl(site: string): string | null {
  const raw = site.trim()
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) return raw
  if (/^[\w.-]+\.[a-z]{2,}([/:].*)?$/i.test(raw)) return `https://${raw}`
  return null
}

export function isBlankUrl(url: string): boolean {
  const value = url.trim().toLowerCase()
  return value === "" || value === BLANK_URL || value === CHROME_NEW_TAB_URL || value.startsWith(CHROME_NEW_TAB_PREFIX)
}

/** Body text plus the page name, so a title that is not a heading element still counts as on the page. */
export function pageReading(input: { title?: string; headings?: string[]; text: string }): string {
  const seen = new Set<string>()
  const parts: string[] = []
  for (const part of [input.title ?? "", ...(input.headings ?? []), input.text]) {
    const trimmed = part.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    parts.push(trimmed)
  }
  return parts.join("\n")
}

export function formatOutline(title: string, headings: string[]): string {
  const lines = headings.length
    ? headings.map((text, index) => `${index + 1}. ${text}`).join("\n")
    : "(no heading element in the page body)"
  return `PAGE_TITLE: ${title || "(none)"}\nHEADINGS:\n${lines}`
}

/** Google's "unusual traffic" sorry page, or the Chrome bar that advertises an automated launch. */
export function isGoogleChallenge(url: string, text: string): boolean {
  const haystack = `${url}\n${text}`
  return (
    /google\.[^/\s]+\/sorry/i.test(url) ||
    /unusual traffic from your computer network/i.test(haystack) ||
    /unsupported command-line flag/i.test(haystack)
  )
}

/** Strong bot-check signals. A lone "just a moment" is not enough. */
export function isBotChallenge(url: string, text: string): boolean {
  if (isGoogleChallenge(url, text)) return true
  const haystack = `${url}\n${text}`
  return (
    /challenges\.cloudflare\.com/i.test(haystack) ||
    /cf-turnstile/i.test(haystack) ||
    /cdn-cgi\/challenge-platform/i.test(haystack) ||
    /performing security verification/i.test(haystack) ||
    /verify you are human/i.test(haystack)
  )
}
