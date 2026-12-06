import { BLANK_URL, FAKE_LIVE_VIEW_URL } from "../config.js"

export class AgentFrozen extends Error {
  constructor() {
    super("AgentFrozen")
    this.name = "AgentFrozen"
  }
}

export type PageView = {
  url: string
  title: string
  text: string
}

/** A secret the agent may type. The model sees `%name%` and the description, never the value. */
export type AgentVariable = { value: string; description: string }

/** One finished agent step: the tool it called and what it said. Tool inputs are never surfaced. */
export type AgentStep = {
  tool: string
  reasoning: string
}

export type AgentRun = {
  instruction: string
  maxSteps: number
  variables: Record<string, AgentVariable>
  onStep(step: AgentStep): void
}

export type AgentOutcome = {
  completed: boolean
  success: boolean
  message: string
  steps: number
  url: string
  /** The run hit its wall-clock limit; the page may be partly done. */
  timedOut: boolean
}

export type Computer = {
  wake(): Promise<void>
  close(): Promise<void>
  /** Drop the connection but keep the remote browser session alive for the next wake(). */
  detach(): Promise<void>
  screenshot(): Promise<Buffer>
  page(): Promise<PageView>
  goto(url: string): Promise<void>
  /** Stagehand's agent works the page until the instruction is done or maxSteps runs out. */
  runAgent(run: AgentRun): Promise<AgentOutcome>
  pointer(x: number, y: number): Promise<void>
  userType(text: string): Promise<void>
  userPress(key: string): Promise<void>
  userScroll(direction: "up" | "down"): Promise<void>
  liveView(): string
  /** Must be synchronous and side-effect-free; called on restore before wake. Taking over stops a running agent. */
  setDriver(driver: "agent" | "user"): void
}

export class FakeComputer implements Computer {
  driver: "agent" | "user" = "agent"
  calls: string[] = []
  typedChars: string[] = []
  text = ""
  title = ""
  currentUrl = BLANK_URL
  awake = false
  runs: AgentRun[] = []
  /** Played in order by runAgent. When empty, the agent finishes with the page text. `error` makes the run throw. */
  outcomes: Array<Partial<AgentOutcome> & { error?: string }> = []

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

  async page(): Promise<PageView> {
    return { url: this.currentUrl, title: this.title, text: this.text }
  }

  async goto(url: string): Promise<void> {
    this.guard("goto")
    this.currentUrl = url
  }

  async runAgent(run: AgentRun): Promise<AgentOutcome> {
    this.guard("runAgent")
    this.runs.push(run)
    const next = this.outcomes.shift() ?? {}
    const steps = next.steps ?? 1
    for (let i = 0; i < steps; i++) run.onStep({ tool: "act", reasoning: "" })
    if (next.error !== undefined) throw new Error(next.error)
    return {
      completed: next.completed ?? true,
      success: next.success ?? true,
      message: next.message ?? this.text,
      steps,
      url: next.url ?? this.currentUrl,
      timedOut: next.timedOut ?? false,
    }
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

  private guard(call: string): void {
    if (this.driver === "user") throw new AgentFrozen()
    this.calls.push(call)
  }
}
