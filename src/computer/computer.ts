import { BLANK_URL, FAKE_LIVE_VIEW_URL } from "../config.js"

export class AgentFrozen extends Error {
  constructor() {
    super("AgentFrozen")
    this.name = "AgentFrozen"
  }
}

/** A secret the browser may type. The model sees `%name%` and the description, never the value. */
export type AgentVariable = { value: string; description: string }

/** Why the page stopped the task. */
export type BlockerKind = "country" | "captcha" | "bot" | "sign_in" | "other"

/** Why a round ended before the browser called report on its own. */
export type RoundEnd = "budget" | "timeout"

/** What `run()` reports for the round. `message` is never empty. */
export type PageRead = {
  status: "done" | "continue" | "need_person" | "blocked"
  message: string
  blocker?: BlockerKind
  ended?: RoundEnd
}

/** One browser tool call inside `run()`. `text` is already safe to show. */
export type ComputerStep = { tool: string; text: string; success: boolean }

export type Computer = {
  wake(): Promise<void>
  close(): Promise<void>
  /** Drop the connection but keep the remote browser session alive for the next wake(). */
  detach(): Promise<void>
  screenshot(): Promise<Buffer>
  /** One round of browser tool calls. Settles with done, continue, need_person, or blocked. */
  run(
    instruction: string,
    variables: Record<string, AgentVariable>,
    onStep: (step: ComputerStep) => void,
  ): Promise<PageRead>
  pointer(x: number, y: number): Promise<void>
  userType(text: string): Promise<void>
  userPress(key: string): Promise<void>
  userScroll(direction: "up" | "down"): Promise<void>
  liveView(): string
  /** Must be synchronous and side-effect-free; called on restore before wake. */
  setDriver(driver: "agent" | "user"): void
  /** The next wake opens through this proxy country. Empty keeps the session with no proxy. */
  setExit(country: string): void
}

export class FakeComputer implements Computer {
  driver: "agent" | "user" = "agent"
  calls: string[] = []
  typedChars: string[] = []
  text = ""
  currentUrl = BLANK_URL
  awake = false
  runs: Array<{ instruction: string; variables: Record<string, AgentVariable> }> = []
  /**
   * Played in order by run(). `error` throws before a read is returned.
   * `status` is that read. `timedOut` continues. success false or completed false asks the person.
   */
  exit = ""
  outcomes: Array<{
    message?: string
    success?: boolean
    completed?: boolean
    timedOut?: boolean
    error?: string
    status?: PageRead["status"]
    blocker?: PageRead["blocker"]
    ended?: PageRead["ended"]
  }> = []

  constructor(readonly profileDir: string) {}

  async wake(): Promise<void> {
    this.calls.push("wake")
    this.awake = true
  }

  async close(): Promise<void> {
    this.calls.push("close")
    this.awake = false
  }

  async detach(): Promise<void> {
    this.calls.push("detach")
  }

  async screenshot(): Promise<Buffer> {
    this.calls.push("screenshot")
    return Buffer.from("screenshot")
  }

  async run(
    instruction: string,
    variables: Record<string, AgentVariable>,
    _onStep: (step: ComputerStep) => void,
  ): Promise<PageRead> {
    this.guard("run")
    this.runs.push({ instruction, variables })
    const next = this.outcomes.shift()
    if (next?.error) throw new Error(next.error)
    if (!next) return { status: "done", message: this.text }
    if (next.status) {
      return {
        status: next.status,
        message: next.message ?? "",
        ...(next.blocker ? { blocker: next.blocker } : {}),
        ...(next.ended ? { ended: next.ended } : {}),
      }
    }
    if (next.timedOut) return { status: "continue", message: next.message ?? "" }
    if (next.success === false || next.completed === false) return { status: "need_person", message: next.message ?? "" }
    return { status: "done", message: next.message ?? this.text }
  }

  async pointer(x: number, y: number): Promise<void> {
    this.calls.push(`pointer:${x},${y}`)
  }

  async userType(text: string): Promise<void> {
    this.calls.push(`userType:${text}`)
    for (const ch of text) this.typedChars.push(ch)
  }

  async userPress(key: string): Promise<void> {
    this.calls.push(`userPress:${key}`)
  }

  async userScroll(direction: "up" | "down"): Promise<void> {
    this.calls.push(`userScroll:${direction}`)
  }

  liveView(): string {
    return FAKE_LIVE_VIEW_URL
  }

  setDriver(driver: "agent" | "user"): void {
    this.driver = driver
  }

  setExit(country: string): void {
    this.exit = country
    this.calls.push(`exit:${country}`)
  }

  private guard(call: string): void {
    if (this.driver === "user") throw new AgentFrozen()
    this.calls.push(call)
  }
}
