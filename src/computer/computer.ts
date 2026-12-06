import { BLANK_URL, FAKE_LIVE_VIEW_URL } from "../config.js"

export class AgentFrozen extends Error {
  constructor() {
    super("AgentFrozen")
    this.name = "AgentFrozen"
  }
}

/** A secret Stagehand may type. The model sees `%name%` and the description, never the value. */
export type AgentVariable = { value: string; description: string }

/** One action `observe()` found. `act()` replays it without another model call. */
export type PageAction = {
  selector: string
  description: string
  method?: string
  arguments?: string[]
}

/** What `extract()` decided after the observed actions, or what `run()` reports. */
export type PageRead = {
  status: "done" | "continue" | "need_person"
  message: string
}

/** One browser tool call inside `run()`. `text` is already safe to show. */
export type ComputerStep = { tool: string; text: string; success: boolean }

export type ActOutcome = { success: boolean; message: string; description: string }

export type Computer = {
  wake(): Promise<void>
  close(): Promise<void>
  /** Drop the connection but keep the remote browser session alive for the next wake(). */
  detach(): Promise<void>
  screenshot(): Promise<Buffer>
  /** One model call that lists the next actions for the instruction. */
  observe(instruction: string, variables: Record<string, AgentVariable>): Promise<PageAction[]>
  /** Replay one observed action. No extra model call. */
  act(action: PageAction, variables: Record<string, AgentVariable>): Promise<ActOutcome>
  /** Read the page and decide whether the task is done, needs the person, or should continue. */
  extract(instruction: string): Promise<PageRead>
  /**
   * One Grok round of browser tool calls that settles with the same read as `extract()`.
   * When this is present, the loop calls it instead of observe, act, and extract.
   */
  run?(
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
}

export class FakeComputer implements Computer {
  driver: "agent" | "user" = "agent"
  calls: string[] = []
  typedChars: string[] = []
  text = ""
  currentUrl = BLANK_URL
  awake = false
  runs: Array<{ instruction: string; variables: Record<string, AgentVariable> }> = []
  /** What observe() returns. One action by default, so a round has something to replay. */
  actions: PageAction[] = [{ selector: "h1", description: "Read the heading" }]
  /**
   * Played in order by extract(). `error` makes observe() throw first.
   * `timedOut` or status continue means another round. success false or completed false asks the person.
   */
  outcomes: Array<{ message?: string; success?: boolean; completed?: boolean; timedOut?: boolean; error?: string; status?: PageRead["status"] }> = []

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

  async observe(instruction: string, variables: Record<string, AgentVariable>): Promise<PageAction[]> {
    this.guard("observe")
    this.runs.push({ instruction, variables })
    const next = this.outcomes[0]
    if (next?.error) {
      this.outcomes.shift()
      throw new Error(next.error)
    }
    return this.actions
  }

  async act(action: PageAction): Promise<ActOutcome> {
    this.guard("act")
    return { success: true, message: "", description: action.description }
  }

  async extract(): Promise<PageRead> {
    this.guard("extract")
    const next = this.outcomes.shift()
    if (!next) return { status: "done", message: this.text }
    if (next.status) return { status: next.status, message: next.message ?? "" }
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

  /** Left unset so the loop keeps observe, act, and extract. A test may assign it. */
  run?: Computer["run"]

  private guard(call: string): void {
    if (this.driver === "user") throw new AgentFrozen()
    this.calls.push(call)
  }
}
