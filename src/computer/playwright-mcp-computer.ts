import { createConnection } from "@playwright/mcp"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { chromium } from "playwright-core"
import { loadBrowserbaseKey, loadXaiKey } from "../boot/secrets.js"
import {
  AGENT_LOG_MESSAGE_LIMIT,
  AGENT_RUN_MS,
  AGENT_STEP_THINKING,
  AGENT_TOOL_TIMEOUT_MS,
  BROWSER_PAGE_NOT_OPEN,
  BROWSER_TOOL_FAILED,
  MISSING_BROWSERBASE_KEY,
  MISSING_CDP_URL,
  MISSING_GROK_KEY_SHORT,
  OBSERVE_ACT_LIMIT,
  OPERO_ACTOR_MODEL,
  PLAYWRIGHT_ACTOR_PROMPT,
  ROUND_NO_PAGE,
  ROUND_UNFINISHED,
  SCREENSHOT_QUALITY,
  SCROLL_DELTA,
  TOOL_ARGUMENTS_NOT_JSON,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from "../config.js"
import { errorText } from "../log/error-text.js"
import { logCloud } from "../log/cloud-log.js"
import { completeWithTools, type ChatMessage, type ModelTurn, type ToolSpec } from "../model/chat-client.js"
import { transcript } from "../vault/vault.js"
import { browserbaseApi, openCloudSession } from "./browserbase.js"
import { AgentFrozen, type AgentVariable, type BlockerKind, type Computer, type PageRead, type RoundEnd } from "./computer.js"

const REPORT_TOOL = "report"
const TYPE_TOOLS = new Set(["browser_type", "browser_fill_form", "browser_press_sequentially"])

const REPORT_PARAMETERS: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    status: { type: "string", enum: ["done", "continue", "need_person", "blocked"] },
    message: { type: "string" },
    blocker: { type: "string", enum: ["country", "captcha", "bot", "sign_in", "other"] },
  },
  required: ["status", "message"],
}

const BLOCKERS = new Set<BlockerKind>(["country", "captcha", "bot", "sign_in", "other"])

export type McpToolInfo = { name: string; description?: string; inputSchema?: Record<string, unknown> }

export type McpHandle = {
  listTools(): Promise<McpToolInfo[]>
  callTool(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }>
  close(): Promise<void>
}

export type CdpPage = {
  screenshot(options?: { type?: "jpeg"; quality?: number }): Promise<Uint8Array>
  setViewportSize(size: { width: number; height: number }): Promise<void>
  mouse: {
    click(x: number, y: number): Promise<void>
    wheel(deltaX: number, deltaY: number): Promise<void>
  }
  keyboard: {
    type(text: string): Promise<void>
    press(key: string): Promise<void>
  }
}

export type CdpContext = {
  pages(): CdpPage[]
  newPage(): Promise<CdpPage>
}

export type CdpBrowser = {
  contexts(): CdpContext[]
  newContext(): Promise<CdpContext>
  isConnected(): boolean
  close(): Promise<void>
  _shouldCloseConnectionOnClose?: boolean
}

export type PlaywrightSession = {
  connectUrl: string
  liveView: string
  release: () => Promise<void>
}

export type PlaywrightMcpDeps = {
  apiKey?: string
  projectId?: string
  connect?: (country?: string) => Promise<PlaywrightSession>
  connectOverCDP?: (url: string) => Promise<CdpBrowser>
  openMcp?: (context: CdpContext) => Promise<McpHandle>
  /** When set, including an empty string, this is the xAI key. Unset loads it from the environment. */
  xaiKey?: string
  /** Frees the stored Browserbase session when wake() never captured one. */
  releaseStored?: () => Promise<void>
  completeTurn?: (input: { model: string; messages: ChatMessage[]; tools: ToolSpec[] }) => Promise<ModelTurn>
  /** Clock for the run deadline. Defaults to `Date.now`. */
  now?: () => number
}

export async function openPlaywrightMcp(dataDir: string, deps: PlaywrightMcpDeps = {}): Promise<Computer> {
  let wantedCountry = ""
  const connectSession = (country?: string) =>
    deps.connect ? deps.connect(country) : openLocalSession(dataDir, deps.apiKey, deps.projectId, country)
  const connectOverCDP = deps.connectOverCDP ?? (async (url: string) => chromium.connectOverCDP(url, { timeout: AGENT_TOOL_TIMEOUT_MS }) as unknown as CdpBrowser)
  const openMcp = deps.openMcp ?? connectMcp
  const completeTurn = deps.completeTurn ?? ((input) => completeWithTools({ ...input, model: input.model }))
  const now = deps.now ?? Date.now

  let browser: CdpBrowser | null = null
  let context: CdpContext | null = null
  let mcp: McpHandle | null = null
  let modelTools: ToolSpec[] = []
  let release: (() => Promise<void>) | null = null
  /** True once wake() owns a session release. close() must not also free whatever Redis names. */
  let capturedRelease = false
  let connectUrl = ""
  let liveViewUrl = ""
  let driver: "agent" | "user" = "agent"
  let shotInFlight = false

  const freeze = () => {
    if (driver === "user") throw new AgentFrozen()
  }

  const hidden = (extra: string[] = []) => [connectUrl, ...extra].filter((secret) => secret.length > 0)

  const scrub = (text: string, extra: string[] = []) => transcript([text], hidden(extra))

  const logged = (err: unknown, extra: string[] = []) => new Error(scrub(errorText(err, BROWSER_TOOL_FAILED), extra).slice(0, AGENT_LOG_MESSAGE_LIMIT))

  const currentPage = (): CdpPage => {
    const page = context?.pages().at(-1)
    if (!page) throw new Error(BROWSER_PAGE_NOT_OPEN)
    return page
  }

  const releaseSession = async () => {
    const current = release
    const url = connectUrl
    release = null
    connectUrl = ""
    await current?.().catch((err) => {
      logCloud({ level: "warn", where: "computer.release", message: "release failed", err: logged(err, [url]) })
    })
  }

  const dropQuiet = async () => {
    const currentMcp = mcp
    const currentBrowser = browser
    const url = connectUrl
    mcp = null
    browser = null
    context = null
    modelTools = []
    await currentMcp?.close().catch((err) => {
      logCloud({ level: "warn", where: "computer.disconnect", message: "mcp close failed", err: logged(err, [url]) })
    })
    if (!currentBrowser) return
    // close() on a connectOverCDP browser drops the DevTools socket and leaves the remote Chrome session up.
    // The _shouldCloseConnectionOnClose flag closes this process's Playwright client instead, so the next connect fails immediately.
    await currentBrowser.close().catch((err) => {
      logCloud({ level: "warn", where: "computer.disconnect", message: "cdp disconnect failed", err: logged(err, [url]) })
    })
  }

  const attach = async (url: string) => {
    const next = await connectOverCDP(url)
    try {
      const nextContext = next.contexts()[0] ?? (await next.newContext())
      const page = nextContext.pages()[0] ?? (await nextContext.newPage())
      await page.setViewportSize({ width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT })
      const handle = await openMcp(nextContext)
      try {
        const listed = await handle.listTools()
        browser = next
        context = nextContext
        mcp = handle
        modelTools = listed
          .filter((tool) => tool.name !== REPORT_TOOL)
          .map((tool) => ({
            name: tool.name,
            description: tool.description ?? tool.name,
            parameters: tool.inputSchema ?? { type: "object", properties: {} },
          }))
      } catch (err) {
        await handle.close().catch((closeErr) => {
          logCloud({ level: "warn", where: "computer.disconnect", message: "mcp close failed", err: logged(closeErr, [url]) })
        })
        throw err
      }
    } catch (err) {
      await next.close().catch((closeErr) => {
        logCloud({ level: "warn", where: "computer.disconnect", message: "cdp disconnect failed", err: logged(closeErr, [url]) })
      })
      throw err
    }
  }

  return {
    async wake() {
      if (browser?.isConnected() && mcp && context) return
      await dropQuiet()
      if (connectUrl) {
        try {
          await attach(connectUrl)
          return
        } catch (err) {
          logCloud({ level: "warn", where: "computer.wake", message: "reconnect failed", err: logged(err) })
          await dropQuiet()
          await releaseSession()
        }
      }
      let opened: PlaywrightSession
      try {
        opened = await connectSession(wantedCountry || undefined)
      } catch (err) {
        logCloud({ level: "error", where: "computer.session", message: "session open failed", err: logged(err) })
        throw logged(err)
      }
      if (!opened.connectUrl) {
        logCloud({ level: "error", where: "computer.session", message: "session has no cdp url" })
        try {
          await opened.release()
          capturedRelease = true
        } catch (err) {
          logCloud({ level: "warn", where: "computer.release", message: "release failed", err: logged(err) })
        }
        throw new Error(MISSING_CDP_URL)
      }
      connectUrl = opened.connectUrl
      liveViewUrl = opened.liveView
      release = opened.release
      capturedRelease = true
      try {
        await attach(connectUrl)
      } catch (err) {
        logCloud({ level: "error", where: "computer.cdp", message: "cdp connect failed", err: logged(err) })
        await dropQuiet()
        await releaseSession()
        throw logged(err)
      }
    },
    async close() {
      await dropQuiet()
      if (release) await releaseSession()
      else if (!capturedRelease) {
        await deps.releaseStored?.().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "stored release failed", err: logged(err) })
        })
      }
      liveViewUrl = ""
    },
    async detach() {
      await dropQuiet()
    },
    async screenshot() {
      if (!context) return Buffer.from("")
      if (shotInFlight) return Buffer.from("")
      shotInFlight = true
      try {
        const bytes = await currentPage().screenshot({ type: "jpeg", quality: SCREENSHOT_QUALITY })
        return Buffer.from(bytes)
      } catch (err) {
        logCloud({ level: "warn", where: "computer.screenshot", message: "screenshot failed", err: logged(err) })
        return Buffer.from("")
      } finally {
        shotInFlight = false
      }
    },
    async run(instruction, variables, onStep) {
      freeze()
      if (!mcp || !context) throw new Error(BROWSER_PAGE_NOT_OPEN)
      const key = deps.xaiKey !== undefined ? deps.xaiKey.trim() : ((await loadXaiKey(dataDir)) ?? "")
      if (!key) {
        logCloud({ level: "warn", where: "model.chat", message: "xAI key missing" })
        throw new Error(MISSING_GROK_KEY_SHORT)
      }
      const secrets = Object.values(variables).map((item) => item.value)
      const reportTool: ToolSpec = { name: REPORT_TOOL, description: "Finish this look at the page.", parameters: REPORT_PARAMETERS }
      const tools: ToolSpec[] = [...modelTools, reportTool]
      const messages: ChatMessage[] = [
        { role: "system", content: PLAYWRIGHT_ACTOR_PROMPT },
        { role: "user", content: instruction },
      ]
      let browserCalls = 0
      let lastText = ""
      const startedAt = now()
      const runTimedOut = () => now() - startedAt >= AGENT_RUN_MS
      const unfinished = (ended: RoundEnd): PageRead => {
        const excerpt = scrub(lastText, secrets).slice(0, AGENT_LOG_MESSAGE_LIMIT).trim()
        return { status: "continue", message: excerpt ? `${ROUND_UNFINISHED} ${excerpt}` : ROUND_UNFINISHED, ended }
      }
      const salvage = async (ended: RoundEnd): Promise<PageRead> => {
        if (browserCalls === 0) return { status: "continue", message: ROUND_NO_PAGE, ended }
        const response = await completeTurn({ model: OPERO_ACTOR_MODEL, messages, tools: [reportTool] })
        const reportCall = response.toolCalls.find((call) => call.name === REPORT_TOOL)
        if (!reportCall) return unfinished(ended)
        return { ...scrubRead(readReport(reportCall.arguments), secrets), ended }
      }
      for (let turn = 0; turn < OBSERVE_ACT_LIMIT && browserCalls < OBSERVE_ACT_LIMIT; turn++) {
        freeze()
        if (runTimedOut()) return browserCalls === 0 ? { status: "continue", message: ROUND_NO_PAGE, ended: "timeout" } : await salvage("timeout")
        const response = await completeTurn({ model: OPERO_ACTOR_MODEL, messages, tools })
        if (response.toolCalls.length === 0) {
          const spoken = scrub(response.content, secrets).trim()
          return { status: "continue", message: spoken || ROUND_UNFINISHED }
        }
        const calls = response.toolCalls.map((call, index) => ({
          ...call,
          id: call.id && call.id !== call.name ? call.id : `${call.name}-${browserCalls}-${index}`,
        }))
        messages.push({
          role: "assistant",
          content: response.content || null,
          tool_calls: calls.map((call) => ({
            id: call.id,
            type: "function",
            function: { name: call.name, arguments: call.arguments },
          })),
        })
        for (const call of calls) {
          freeze()
          if (call.name === REPORT_TOOL) return scrubRead(readReport(call.arguments), secrets)
          if (browserCalls >= OBSERVE_ACT_LIMIT) return await salvage("budget")
          if (runTimedOut()) return await salvage("timeout")
          const parsed = parseArgs(call.arguments)
          let text = parsed ? "" : TOOL_ARGUMENTS_NOT_JSON
          let success = parsed !== null
          if (parsed && mcp) {
            try {
              const result = await mcp.callTool(call.name, substituteTyped(call.name, parsed, variables))
              text = result.text
              success = !result.isError
            } catch (err) {
              if (err instanceof AgentFrozen) throw err
              text = errorText(err, BROWSER_TOOL_FAILED)
              success = false
              logCloud({
                level: "warn",
                where: "computer.tool",
                message: "browser tool failed",
                err: logged(err, secrets),
                fields: { tool: call.name },
              })
            }
          }
          const safe = scrub(text || BROWSER_TOOL_FAILED, secrets)
          lastText = safe
          onStep({ tool: call.name, text: scrub(AGENT_STEP_THINKING(call.name), secrets), success })
          messages.push({ role: "tool", tool_call_id: call.id, content: safe })
          browserCalls += 1
          if (browserCalls >= OBSERVE_ACT_LIMIT) return await salvage("budget")
        }
      }
      return await salvage("budget")
    },
    async pointer(x, y) {
      await currentPage().mouse.click(x, y)
    },
    async userType(text) {
      await currentPage().keyboard.type(text)
    },
    async userPress(key) {
      await currentPage().keyboard.press(key)
    },
    async userScroll(direction) {
      let delta: number
      switch (direction) {
        case "down":
          delta = SCROLL_DELTA
          break
        case "up":
          delta = -SCROLL_DELTA
          break
        default: {
          const unreachable: never = direction
          throw new Error(unreachable)
        }
      }
      await currentPage().mouse.wheel(0, delta)
    },
    liveView() {
      return liveViewUrl
    },
    setDriver(next) {
      driver = next
    },
    setExit(country) {
      wantedCountry = country.trim().toUpperCase()
    },
  }
}

async function openLocalSession(
  dataDir: string,
  apiKey: string | undefined,
  projectId: string | undefined,
  country?: string,
): Promise<PlaywrightSession> {
  const key = apiKey ?? (await loadBrowserbaseKey(dataDir)) ?? ""
  if (!key) throw new Error(MISSING_BROWSERBASE_KEY)
  const session = await openCloudSession(dataDir, browserbaseApi(key), projectId, country)
  return { connectUrl: session.connectUrl, liveView: session.liveView, release: session.release }
}

async function connectMcp(context: CdpContext): Promise<McpHandle> {
  const server = await createConnection(
    {
      imageResponses: "omit",
      webmcp: false,
      timeouts: { action: AGENT_TOOL_TIMEOUT_MS, navigation: AGENT_TOOL_TIMEOUT_MS },
    },
    async () => context as never,
  )
  const client = new Client({ name: "opero-house", version: "1.0.0" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([client.connect(clientTransport), server.connect(serverTransport)])
  return {
    async listTools() {
      const listed = await client.listTools()
      return listed.tools.map((tool) => ({
        name: tool.name,
        ...(tool.description ? { description: tool.description } : {}),
        inputSchema: tool.inputSchema,
      }))
    },
    async callTool(name, args) {
      const result = await client.callTool({ name, arguments: args }, undefined, { timeout: AGENT_TOOL_TIMEOUT_MS })
      return mcpText(result)
    },
    async close() {
      await client.close().catch((err) => {
        logCloud({ level: "warn", where: "computer.disconnect", message: "mcp client close failed", err })
      })
      await server.close().catch((err) => {
        logCloud({ level: "warn", where: "computer.disconnect", message: "mcp server close failed", err })
      })
    },
  }
}

function mcpText(result: { content?: unknown; isError?: boolean; toolResult?: unknown }): { text: string; isError: boolean } {
  const isError = result.isError === true
  if (!Array.isArray(result.content)) {
    return { text: "toolResult" in result ? JSON.stringify(result.toolResult ?? "") : "", isError }
  }
  const lines: string[] = []
  for (const part of result.content) {
    if (!part || typeof part !== "object") continue
    const record = part as { type?: string; text?: string }
    if (record.type === "text" && typeof record.text === "string") lines.push(record.text)
  }
  return { text: lines.join("\n"), isError }
}

function parseArgs(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>
    return {}
  } catch {
    return null
  }
}

function substituteTyped(name: string, args: Record<string, unknown>, variables: Record<string, AgentVariable>): Record<string, unknown> {
  if (!TYPE_TOOLS.has(name)) return args
  return replaceTypedValues(args, variables) as Record<string, unknown>
}

function fillPlaceholder(text: string, variables: Record<string, AgentVariable>): string {
  return text.replace(/%([A-Za-z0-9_]+)%/g, (match, name: string) => variables[name]?.value ?? match)
}

function replaceTypedValues(value: unknown, variables: Record<string, AgentVariable>): unknown {
  if (Array.isArray(value)) return value.map((item) => replaceTypedValues(item, variables))
  if (!value || typeof value !== "object") return value
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if ((key === "text" || key === "value") && typeof item === "string") out[key] = fillPlaceholder(item, variables)
    else out[key] = replaceTypedValues(item, variables)
  }
  return out
}

function blockerOf(value: unknown): BlockerKind | undefined {
  return typeof value === "string" && BLOCKERS.has(value as BlockerKind) ? value as BlockerKind : undefined
}

function readReport(raw: string): PageRead {
  try {
    const parsed = JSON.parse(raw) as { status?: unknown; message?: unknown; blocker?: unknown }
    const rawMessage = typeof parsed.message === "string" ? parsed.message : ""
    const message = rawMessage.trim() ? rawMessage : ROUND_UNFINISHED
    switch (parsed.status) {
      case "done":
      case "continue":
      case "need_person":
        return { status: parsed.status, message }
      case "blocked":
        return { status: "blocked", message, blocker: blockerOf(parsed.blocker) ?? "other" }
      default:
        return { status: "continue", message }
    }
  } catch {
    return { status: "continue", message: ROUND_UNFINISHED }
  }
}

function scrubRead(read: PageRead, secrets: string[]): PageRead {
  const message = transcript([read.message], secrets)
  const ended = read.ended ? { ended: read.ended } : {}
  switch (read.status) {
    case "done":
    case "continue":
    case "need_person":
      return { status: read.status, message, ...ended }
    case "blocked":
      return { status: "blocked", message, blocker: read.blocker ?? "other", ...ended }
    default: {
      const unreachable: never = read.status
      return unreachable
    }
  }
}
