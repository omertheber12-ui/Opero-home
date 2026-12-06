import { Stagehand, type AgentResult, type LogLine, type V3Options } from "@browserbasehq/stagehand"
import { loadBrowserbaseKey } from "../boot/secrets.js"
import {
  AGENT_LOG_MESSAGE_LIMIT,
  AGENT_MODE,
  AGENT_RUN_MS,
  AGENT_SYSTEM_PROMPT,
  AGENT_TOOL_TIMEOUT_MS,
  BLANK_URL,
  DOM_SETTLE_MS,
  MISSING_BROWSERBASE_KEY,
  NAV_TIMEOUT_MS,
  SCREENSHOT_QUALITY,
  SCROLL_DELTA,
  STAGEHAND_MODEL_PREFIX,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
} from "../config.js"
import { logCloud } from "../log/cloud-log.js"
import { browserbaseApi, openCloudSession, type SessionCreateApi } from "./browserbase.js"
import { AgentFrozen, type AgentOutcome, type AgentRun, type Computer, type PageView } from "./computer.js"

/** Opens (or finds) a keep-alive Browserbase session. `release` ends the session for good. */
export type SessionPort = {
  open(): Promise<{ sessionId: string; liveView: string; release: () => Promise<void> }>
  /** End the stored session without connecting to it (a close in a call that never woke). */
  releaseStored(): Promise<void>
}

/** The slice of a Stagehand page this computer uses. */
export type StagehandPage = {
  goto(url: string, options?: { waitUntil?: "domcontentloaded"; timeoutMs?: number }): Promise<unknown>
  url(): string
  title(): Promise<string>
  screenshot(options?: { type?: "jpeg"; quality?: number }): Promise<Buffer>
  evaluate<R>(fn: () => R): Promise<R>
  setViewportSize(width: number, height: number): Promise<void>
  click(x: number, y: number): Promise<unknown>
  type(text: string): Promise<void>
  keyPress(key: string): Promise<void>
  scroll(x: number, y: number, deltaX: number, deltaY: number): Promise<unknown>
}

type StepEvent = { text?: string; toolCalls?: Array<{ toolName: string }> }

/** The slice of a Stagehand instance this computer uses. Tests pass a fake through `create`. */
export type StagehandLike = {
  init(): Promise<void>
  close(): Promise<void>
  context: { activePage(): StagehandPage | undefined; pages(): StagehandPage[] }
  agent(config: { model?: V3Options["model"]; systemPrompt?: string; mode?: "dom" | "hybrid" | "cua" }): {
    execute(options: {
      instruction: string
      maxSteps: number
      variables: Record<string, { value: string; description: string }>
      toolTimeout: number
      signal: AbortSignal
      callbacks: { onStepFinish(event: StepEvent): void }
    }): Promise<Pick<AgentResult, "success" | "completed" | "message" | "actions">>
  }
}

export type StagehandDeps = {
  apiKey?: string
  projectId?: string
  api?: SessionCreateApi
  /** When set, wake() opens through this port and never releases a session it can reattach to. */
  session?: SessionPort
  /** Model for Stagehand's agent, without the provider prefix. */
  model?: string
  create?: (options: V3Options) => StagehandLike
  /** Wall clock for one agent run. Defaults to AGENT_RUN_MS. */
  runMs?: number
}

function forwardLog(line: LogLine): void {
  if (line.level !== 0) return
  logCloud({
    level: "warn",
    where: `stagehand.${line.category ?? "core"}`,
    message: line.message.slice(0, AGENT_LOG_MESSAGE_LIMIT),
  })
}

export async function openStagehand(dataDir: string, deps: StagehandDeps = {}): Promise<Computer> {
  const create = deps.create ?? ((options: V3Options) => new Stagehand(options) as unknown as StagehandLike)
  const model: V3Options["model"] = {
    modelName: `${STAGEHAND_MODEL_PREFIX}${deps.model ?? ""}`,
    apiKey: process.env.XAI_API_KEY,
  }
  let stagehand: StagehandLike | null = null
  let page: StagehandPage | null = null
  let release: (() => Promise<void>) | null = null
  let liveViewUrl = ""
  let driver: "agent" | "user" = "agent"
  let running: AbortController | null = null

  const requirePage = (): StagehandPage => {
    if (!page) throw new Error("Browser page is not open")
    return page
  }

  const freeze = () => {
    if (driver === "user") throw new AgentFrozen()
  }

  const attach = async (sessionId: string, apiKey: string) => {
    const next = create({
      env: "BROWSERBASE",
      apiKey,
      projectId: deps.projectId,
      browserbaseSessionID: sessionId,
      keepAlive: true,
      model,
      disableAPI: true,
      // Stagehand 3.7 refuses agent callbacks and abort signals without it.
      experimental: true,
      disablePino: true,
      verbose: 0,
      logger: forwardLog,
      domSettleTimeout: DOM_SETTLE_MS,
    })
    await next.init()
    stagehand = next
    page = next.context.activePage() ?? next.context.pages()[0] ?? null
    await requirePage().setViewportSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT)
  }

  const disconnect = async () => {
    running?.abort()
    const current = stagehand
    stagehand = null
    page = null
    await current?.close().catch((err) => {
      logCloud({ level: "warn", where: "computer.disconnect", message: "stagehand close failed", err })
    })
  }

  const wheel = async (direction: "up" | "down") => {
    const delta = direction === "down" ? SCROLL_DELTA : -SCROLL_DELTA
    await requirePage().scroll(VIEWPORT_WIDTH / 2, VIEWPORT_HEIGHT / 2, 0, delta)
  }

  return {
    async wake() {
      if (stagehand && page) return
      await disconnect()
      const apiKey = deps.apiKey ?? (await loadBrowserbaseKey(dataDir)) ?? ""
      if (!deps.api && !deps.session && !apiKey) throw new Error(MISSING_BROWSERBASE_KEY)
      if (deps.session) {
        // The port decides whether the stored session can be reused; release it only when attaching fails.
        const opened = await deps.session.open()
        release = opened.release
        liveViewUrl = opened.liveView
        try {
          await attach(opened.sessionId, apiKey)
        } catch (error) {
          await opened.release().catch((err) => {
            logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
          })
          release = null
          throw error
        }
        return
      }
      await release?.().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
      })
      const projectId = deps.projectId ?? process.env.BROWSERBASE_PROJECT_ID?.trim() ?? undefined
      const api = deps.api ?? browserbaseApi(apiKey)
      const opened = await openCloudSession(dataDir, api, projectId)
      release = opened.release
      liveViewUrl = opened.liveView
      try {
        await attach(opened.sessionId, apiKey)
      } catch (error) {
        await opened.release().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
        })
        release = null
        throw error
      }
    },
    async close() {
      // A cloud call that never woke has no release closure; end the stored session, never wake for it.
      if (!release && deps.session) {
        await deps.session.releaseStored().catch((err) => {
          logCloud({ level: "warn", where: "computer.release", message: "stored release failed", err })
        })
      }
      await disconnect()
      await release?.().catch((err) => {
        logCloud({ level: "warn", where: "computer.release", message: "release failed", err })
      })
      release = null
      liveViewUrl = ""
    },
    async detach() {
      // End of a cloud round: drop the connection, keep the Browserbase session (and its live view) alive.
      // `release` is kept so close() after detach() still ends the session.
      await disconnect()
    },
    async screenshot() {
      if (!page) return Buffer.from("")
      return page.screenshot({ type: "jpeg", quality: SCREENSHOT_QUALITY }).catch((err) => {
        logCloud({ level: "warn", where: "computer.screenshot", message: "screenshot failed", err })
        return Buffer.from("")
      })
    },
    async page(): Promise<PageView> {
      if (!page) return { url: BLANK_URL, title: "", text: "" }
      const current = page
      const [title, text] = await Promise.all([
        current.title().catch(() => ""),
        current.evaluate(() => document.body?.innerText ?? "").catch(() => ""),
      ])
      return { url: current.url(), title, text }
    },
    async goto(url: string) {
      freeze()
      await requirePage().goto(url, { waitUntil: "domcontentloaded", timeoutMs: NAV_TIMEOUT_MS })
    },
    async runAgent(run: AgentRun): Promise<AgentOutcome> {
      freeze()
      if (!stagehand) throw new Error("Browser page is not open")
      const takeover = new AbortController()
      running = takeover
      const deadline = AbortSignal.timeout(deps.runMs ?? AGENT_RUN_MS)
      let steps = 0
      const timedOut = (): AgentOutcome => ({
        completed: false,
        success: false,
        message: "",
        steps,
        url: page?.url() ?? BLANK_URL,
        timedOut: true,
      })
      try {
        const result = await stagehand.agent({ model, systemPrompt: AGENT_SYSTEM_PROMPT, mode: AGENT_MODE }).execute({
          instruction: run.instruction,
          maxSteps: run.maxSteps,
          variables: run.variables,
          toolTimeout: AGENT_TOOL_TIMEOUT_MS,
          signal: AbortSignal.any([takeover.signal, deadline]),
          callbacks: {
            onStepFinish(event) {
              for (const call of event.toolCalls ?? []) {
                steps += 1
                run.onStep({ tool: call.toolName, reasoning: event.text ?? "" })
              }
            },
          },
        })
        if (takeover.signal.aborted) throw new AgentFrozen()
        if (deadline.aborted && !result.completed) return timedOut()
        return {
          completed: result.completed,
          success: result.success,
          message: result.message,
          steps: steps || result.actions.length,
          url: page?.url() ?? BLANK_URL,
          timedOut: false,
        }
      } catch (error) {
        // Stagehand rejects with AgentAbortError on either signal: which one fired decides.
        if (takeover.signal.aborted) throw new AgentFrozen()
        if (deadline.aborted) {
          logCloud({ level: "info", where: "computer.agent", message: "agent run hit its time limit", fields: { steps } })
          return timedOut()
        }
        logCloud({ level: "warn", where: "computer.agent", message: "agent run failed", err: error, fields: { steps } })
        throw error
      } finally {
        if (running === takeover) running = null
      }
    },
    async pointer(x: number, y: number) {
      await requirePage().click(x, y)
    },
    async userType(text: string) {
      await requirePage().type(text)
    },
    async userPress(key: string) {
      await requirePage().keyPress(key)
    },
    async userScroll(direction: "up" | "down") {
      await wheel(direction)
    },
    liveView() {
      return liveViewUrl
    },
    setDriver(next) {
      driver = next
      if (next === "user") running?.abort()
    },
  }
}
