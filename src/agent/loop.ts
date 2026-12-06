import { AgentFrozen, type AgentOutcome, type AgentStep, type AgentVariable, type Computer } from "../computer/computer.js"
import type { StatusBoard, WorkPhase } from "./work-status.js"
import { emptyLoopSnapshot, type LoopSnapshot } from "./loop-state.js"
import {
  AGENT_ADDED_NOTE,
  AGENT_ANSWER_NOTE,
  AGENT_CONTINUE_NOTE,
  AGENT_FAILED_PREFIX,
  AGENT_INSTRUCTION,
  AGENT_MAX_CONTINUES,
  AGENT_MAX_STEPS,
  AGENT_NOTES_CAP,
  AGENT_STEP_THINKING,
  AGENT_STUCK_QUESTION,
  AGENT_THINKING_LIMIT,
  COMPUTER_DID_NOT_WAKE,
  MISSION_ABORTED_QUIET,
  MISSION_ABORT_MS,
  MISSION_STOPPED,
  ON_IT_MESSAGE,
  RESTART_QUESTION,
  RESTART_WAKE_FAILED,
  STATUS_MISSION_FINISHED,
  THINKING_PROGRESS,
} from "../config.js"
import { blankMission, canStart, isLiveMission, withAborted } from "../domain/mission.js"
import type { TraceEvent, TraceWriter } from "../domain/trace.js"
import type { AskReason, Language, Level, Mission } from "../domain/types.js"
import { logCloud } from "../log/cloud-log.js"
import { errorText } from "../log/error-text.js"
import { transcript, type Vault } from "../vault/vault.js"

export type LoopEvent =
  | { type: "message"; role: "user" | "agent"; text: string }
  | { type: "plan"; mission: Mission }
  | { type: "question"; question: string; reason: AskReason }
  | { type: "status"; status: Mission["status"] }
  | { type: "driver"; driver: "agent" | "user" }
  | { type: "thinking"; text: string }

type Deps = {
  computer: Computer
  vault: Vault
  level: Level
  language: Language
  emit: (event: LoopEvent) => void
  status?: StatusBoard
  trace?: TraceWriter
  /** Cloud mode: queue the next round instead of looping in-process. The caller later runs `step()`. */
  schedule?: (delayMs?: number) => void
  /** The clock for saved state (activity, mission start, status). Defaults to `Date.now`. */
  now?: () => number
}

export type RoundResult = "again" | "stop"

/** Fields the page still reads from the status board; nothing sets them anymore. */
const UNUSED_STATUS_FLAGS = { challenge: false, stagnantActions: 0, failedOpen: false, siteError: false, budgetUsed: false }

/**
 * The person's chat line is the mission; Stagehand's agent does all of it.
 * One round is one agent run. Answers and time-limit continues become notes for the next run.
 */
export class HouseLoop {
  mission: Mission | null = null
  driver: "agent" | "user" = "agent"
  notes: string[] = []
  level: Level
  language: Language
  private lastActivityMs: number
  private id = 1
  private working = false
  /** A chat line that arrived while a run was in flight or a cloud round was queued. */
  private pendingLine: string | null = null
  /** Cloud mode: a round is queued and its `step()` has not run yet. Saved in the snapshot. */
  private roundScheduled = false
  /** Time-limit continues in a row for this mission. Saved, so cloud rounds count too. */
  private continues = 0

  /** Cloud mode: a round is queued and has not started. Same as `snapshot().roundScheduled`, without the clone. */
  get roundIsScheduled(): boolean {
    return this.roundScheduled
  }

  private readonly now: () => number

  constructor(private readonly deps: Deps) {
    this.level = deps.level
    this.language = deps.language
    this.now = deps.now ?? (() => Date.now())
    this.lastActivityMs = this.now()
  }

  /** Every persistent field, JSON-safe. */
  snapshot(): LoopSnapshot {
    return structuredClone({
      v: 1 as const,
      mission: this.mission,
      driver: this.driver,
      lastActivityMs: this.lastActivityMs,
      notes: this.notes,
      level: this.level,
      language: this.language,
      id: this.id,
      pendingLine: this.pendingLine,
      roundScheduled: this.roundScheduled,
      continues: this.continues,
    })
  }

  /**
   * Load a snapshot. Missing fields take their empty values; fields older versions saved
   * (sign-in card, queue, carried notes) are ignored. Another version is rejected.
   */
  restore(saved: Partial<LoopSnapshot> & { v?: number }): void {
    if (saved.v !== undefined && saved.v !== 1) throw new Error(`unsupported loop snapshot v${saved.v}`)
    const s: LoopSnapshot = { ...emptyLoopSnapshot(this.language, this.level, this.now()), ...structuredClone(saved), v: 1 }
    this.mission = s.mission
      ? { ...blankMission(s.mission.id ?? "", s.mission.request ?? "", s.level, this.now()), ...s.mission }
      : null
    this.setDriver(s.driver)
    this.lastActivityMs = s.lastActivityMs
    this.notes = s.notes.slice(-AGENT_NOTES_CAP)
    this.level = s.level
    this.language = s.language
    this.id = s.id
    this.pendingLine = s.pendingLine
    this.roundScheduled = s.roundScheduled
    this.continues = s.continues
  }

  restoreMission(
    mission: Mission,
    runtime?: { driver?: "agent" | "user"; notes?: string[]; lastActivityMs?: number },
  ): void {
    this.mission = mission
    if (runtime?.driver) this.setDriver(runtime.driver)
    if (runtime?.notes) this.notes = runtime.notes.slice(-AGENT_NOTES_CAP)
    if (runtime?.lastActivityMs !== undefined) this.lastActivityMs = runtime.lastActivityMs
  }

  touchActivity(at = this.now()): void {
    this.lastActivityMs = at
  }

  runtimeState(): { driver: "agent" | "user"; notes: string[]; lastActivityMs: number } {
    return { driver: this.driver, notes: this.notes, lastActivityMs: this.lastActivityMs }
  }

  /** Abort a live mission that has been quiet longer than MISSION_ABORT_MS. */
  abortIfQuiet(nowMs = this.now()): boolean {
    if (!this.mission || !isLiveMission(this.mission)) return false
    if (nowMs - this.lastActivityMs < MISSION_ABORT_MS) return false
    this.mission = withAborted(this.mission)
    this.deps.emit({ type: "message", role: "agent", text: MISSION_ABORTED_QUIET })
    this.deps.emit({ type: "status", status: "aborted" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("blocked", MISSION_ABORTED_QUIET)
    return true
  }

  /** After a process restart: reconnect, and let the person say how to continue. */
  async reconcileAfterRestart(): Promise<void> {
    if (this.mission?.status !== "waiting_on_user" && this.mission?.status !== "running") return
    try {
      await this.deps.computer.wake()
    } catch (error) {
      logCloud({ level: "warn", where: "loop.wake", message: "wake after restart failed", err: error })
      this.ask(`${RESTART_WAKE_FAILED} ${errorText(error)}`.trim(), "machine")
      return
    }
    if (this.mission.status === "running") this.ask(RESTART_QUESTION, "machine")
  }

  /** Every chat line comes here: it starts a mission, or answers the live one. */
  async acceptMission(text: string): Promise<void> {
    this.touchActivity()
    this.abortIfQuiet()
    this.deps.emit({ type: "message", role: "user", text })
    await this.hear(text)
  }

  /** Taking the screen stops a running agent; the computer aborts it. */
  setDriver(driver: "agent" | "user"): void {
    this.driver = driver
    this.deps.computer.setDriver(driver)
  }

  async resume(): Promise<void> {
    if (!this.shouldDrive() || this.working) return
    await this.occupy(() => undefined)
  }

  /** Cloud: run one queued round. `again` means the caller queues another. */
  async step(): Promise<RoundResult> {
    this.roundScheduled = false
    let result: RoundResult = "stop"
    this.working = true
    try {
      result = await this.round()
    } catch (error) {
      this.block(errorText(error, MISSION_STOPPED))
    } finally {
      this.working = false
    }
    if (result === "again") {
      this.roundScheduled = true
      return "again"
    }
    const line = this.takeLine()
    if (line !== null) await this.hear(line)
    return "stop"
  }

  /** A chat line already shown in the thread. Waits while a run is in flight or a round is queued. */
  private async hear(text: string): Promise<void> {
    if (this.working || (this.deps.schedule && this.roundScheduled)) {
      this.pendingLine = this.pendingLine === null ? text : `${this.pendingLine}\n${text}`
      return
    }
    await this.occupy(() => this.take(text))
  }

  /** Run `first`, then drive; lines heard meanwhile are taken in turn. */
  private async occupy(first: () => void): Promise<void> {
    this.working = true
    try {
      first()
      await this.go()
      for (let line = this.takeLine(); line !== null; line = this.takeLine()) {
        this.take(line)
        await this.go()
      }
    } catch (error) {
      this.block(errorText(error, MISSION_STOPPED))
    } finally {
      this.working = false
    }
  }

  private take(text: string): void {
    if (isLiveMission(this.mission)) this.answerWith(text)
    else this.start(text)
  }

  private start(request: string): void {
    this.notes = []
    this.continues = 0
    this.mission = { ...blankMission(`m${this.id++}`, request, this.level, this.now()), status: "running" }
    this.setDriver("agent")
    this.deps.emit({ type: "driver", driver: "agent" })
    this.deps.emit({ type: "message", role: "agent", text: ON_IT_MESSAGE })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.deps.emit({ type: "status", status: "running" })
  }

  private answerWith(text: string): void {
    if (!this.mission) return
    this.continues = 0
    const question = this.mission.question
    this.addNote(question === null ? AGENT_ADDED_NOTE(text) : AGENT_ANSWER_NOTE(question, text))
    if (this.mission.status === "running" && this.mission.question === null) return
    this.mission = { ...this.mission, status: "running", question: null, questionReason: null }
    this.deps.emit({ type: "status", status: "running" })
  }

  private async go(): Promise<void> {
    if (this.deps.schedule) {
      if (this.shouldDrive() && !this.roundScheduled) {
        this.roundScheduled = true
        this.deps.schedule(0)
      }
      return
    }
    while ((await this.round()) === "again") {}
  }

  /** One Stagehand agent run toward the person's request. */
  private async round(): Promise<RoundResult> {
    if (isLiveMission(this.mission)) {
      const waiting = this.takeLine()
      if (waiting !== null) this.answerWith(waiting)
    }
    if (!this.mission || !this.shouldDrive()) return "stop"
    const missionId = this.mission.id
    this.think(THINKING_PROGRESS)
    this.noteStatus("browsing", THINKING_PROGRESS)
    try {
      // The cloud starts each round detached; locally this does nothing once awake.
      await this.deps.computer.wake()
    } catch (error) {
      logCloud({ level: "error", where: "loop.wake", message: "wake failed", err: error })
      this.block(`${COMPUTER_DID_NOT_WAKE} ${errorText(error)}`.trim())
      return "stop"
    }

    const variables = this.deps.vault.agentVariables()
    const secrets = this.deps.vault.values()
    let outcome: AgentOutcome
    try {
      outcome = await this.deps.computer.runAgent({
        instruction: this.instruction(variables),
        maxSteps: AGENT_MAX_STEPS,
        variables,
        onStep: (agentStep) => this.onAgentStep(agentStep, secrets),
      })
    } catch (error) {
      // A hand-back that landed before the abort surfaced keeps the mission going.
      if (error instanceof AgentFrozen) return this.driver === "agent" ? "again" : "stop"
      const message = redact(errorText(error, MISSION_STOPPED), secrets)
      void this.trace("agent_result", { error: message }, secrets)
      this.ask(`${AGENT_FAILED_PREFIX}${message}`, "machine")
      return "stop"
    }
    if (this.mission?.id !== missionId || !this.shouldDrive()) return "stop"
    void this.trace("agent_result", {
      completed: outcome.completed,
      success: outcome.success,
      timedOut: outcome.timedOut,
      steps: outcome.steps,
      url: outcome.url,
    }, secrets)

    const line = this.takeLine()
    if (line !== null) {
      this.answerWith(line)
      return "again"
    }
    if (outcome.timedOut && this.continues < AGENT_MAX_CONTINUES) {
      this.continues += 1
      if (this.continues === 1) this.addNote(AGENT_CONTINUE_NOTE)
      return "again"
    }
    this.continues = 0
    const message = redact(outcome.message, secrets)
    if (outcome.completed && outcome.success) this.finish(message)
    else this.ask(message.trim() || AGENT_STUCK_QUESTION, "verify")
    return "stop"
  }

  private instruction(variables: Record<string, AgentVariable>): string {
    const placeholders = Object.entries(variables).map(([name, item]) => `%${name}%: ${item.description}`)
    return AGENT_INSTRUCTION(this.mission?.request ?? "", this.notes, placeholders)
  }

  private onAgentStep(agentStep: AgentStep, secrets: string[]): void {
    const reasoning = redact(agentStep.reasoning.trim(), secrets).slice(0, AGENT_THINKING_LIMIT)
    this.think(reasoning || AGENT_STEP_THINKING(agentStep.tool))
    this.noteStatus("browsing", reasoning || agentStep.tool, agentStep.tool)
    void this.trace("agent_step", { tool: agentStep.tool }, secrets)
  }

  private finish(message: string): void {
    if (!this.mission) return
    this.mission = { ...this.mission, status: "done", question: null, questionReason: null }
    if (message.trim()) this.deps.emit({ type: "message", role: "agent", text: message })
    this.deps.emit({ type: "status", status: "done" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("done", STATUS_MISSION_FINISHED, "done")
    void this.trace("completion", {})
  }

  private ask(question: string, reason: AskReason): void {
    if (!this.mission) return
    this.mission = { ...this.mission, status: "waiting_on_user", question, questionReason: reason }
    this.deps.emit({ type: "question", question, reason })
    this.deps.emit({ type: "status", status: "waiting_on_user" })
    this.noteStatus("waiting", question)
    void this.trace("ask", { question, reason })
  }

  private block(text: string): void {
    if (!this.mission || canStart(this.mission)) return
    this.mission = { ...this.mission, status: "blocked", questionReason: "machine" }
    this.deps.emit({ type: "message", role: "agent", text })
    this.deps.emit({ type: "status", status: "blocked" })
    this.noteStatus("blocked", text)
  }

  private addNote(note: string): void {
    this.notes = [...this.notes, note].slice(-AGENT_NOTES_CAP)
  }

  private takeLine(): string | null {
    const line = this.pendingLine
    this.pendingLine = null
    return line
  }

  private shouldDrive(): boolean {
    return this.driver === "agent" && this.mission?.status === "running"
  }

  private think(text: string): void {
    this.deps.emit({ type: "thinking", text })
  }

  private noteStatus(phase: WorkPhase, detail: string, lastAction = ""): void {
    if (!this.mission || !this.deps.status) return
    this.deps.status.set({
      missionId: this.mission.id,
      phase,
      stepHint: this.mission.request,
      lastAction,
      updatedAt: this.now(),
      detail,
      ...UNUSED_STATUS_FLAGS,
    })
  }

  private async trace(
    kind: TraceEvent["kind"],
    detail: Record<string, unknown>,
    secrets = this.deps.vault.values(),
  ): Promise<void> {
    if (!this.mission || !this.deps.trace) return
    await this.deps.trace.append({ at: this.now(), missionId: this.mission.id, kind, detail }, secrets)
  }
}

function redact(text: string, secrets: string[]): string {
  return transcript([text], secrets)
}
