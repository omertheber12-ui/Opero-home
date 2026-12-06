import { AgentFrozen, type AgentVariable, type Computer, type ComputerStep, type PageRead } from "../computer/computer.js"
import { emptyLoopSnapshot, type LoopSnapshot } from "./loop-state.js"
import type { StatusBoard, WorkPhase } from "./work-status.js"
import {
  AGENT_ADDED_NOTE, AGENT_ANSWER_NOTE, AGENT_CONTINUE_NOTE, AGENT_FAILED_PREFIX, AGENT_INSTRUCTION,
  AGENT_MAX_CONTINUES, AGENT_NOTES_CAP, AGENT_STEP_THINKING, AGENT_STUCK_QUESTION, AGENT_THINKING_LIMIT,
  COMPUTER_DID_NOT_WAKE, EXTRACT_INSTRUCTION, MISSION_ABORT_MS, MISSION_ABORTED_QUIET, MISSION_STOPPED,
  OBSERVE_ACT_LIMIT, ON_IT_MESSAGE, RESTART_QUESTION, RESTART_WAKE_FAILED, STATUS_MISSION_FINISHED, THINKING_PROGRESS,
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
  schedule?: (delayMs?: number) => void
  now?: () => number
}
export type RoundResult = "again" | "stop"

export class HouseLoop {
  mission: Mission | null = null
  driver: "agent" | "user" = "agent"
  notes: string[] = []
  level: Level
  language: Language
  roundIsScheduled = false
  private lastActivityMs: number
  private id = 1
  private working = false
  private pendingLine: string | null = null
  private continues = 0
  private readonly now: () => number
  constructor(private readonly deps: Deps) {
    this.level = deps.level
    this.language = deps.language
    this.now = deps.now ?? (() => Date.now())
    this.lastActivityMs = this.now()
  }
  snapshot(): LoopSnapshot {
    return structuredClone({
      v: 1 as const, mission: this.mission, driver: this.driver, lastActivityMs: this.lastActivityMs,
      notes: this.notes, level: this.level, language: this.language, id: this.id,
      pendingLine: this.pendingLine, roundScheduled: this.roundIsScheduled, continues: this.continues,
    })
  }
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
    this.roundIsScheduled = s.roundScheduled
    this.continues = s.continues
  }
  restoreMission(mission: Mission, runtime?: { driver?: "agent" | "user"; notes?: string[]; lastActivityMs?: number }): void {
    this.mission = mission
    if (runtime?.driver) this.setDriver(runtime.driver)
    if (runtime?.notes) this.notes = runtime.notes.slice(-AGENT_NOTES_CAP)
    if (runtime?.lastActivityMs !== undefined) this.lastActivityMs = runtime.lastActivityMs
  }
  touchActivity(at = this.now()): void { this.lastActivityMs = at }
  runtimeState(): { driver: "agent" | "user"; notes: string[]; lastActivityMs: number } {
    return { driver: this.driver, notes: this.notes, lastActivityMs: this.lastActivityMs }
  }
  abortIfQuiet(nowMs = this.now()): boolean {
    if (!this.mission || !isLiveMission(this.mission) || nowMs - this.lastActivityMs < MISSION_ABORT_MS) return false
    this.mission = withAborted(this.mission)
    this.deps.emit({ type: "message", role: "agent", text: MISSION_ABORTED_QUIET })
    this.deps.emit({ type: "status", status: "aborted" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("blocked", MISSION_ABORTED_QUIET)
    return true
  }
  async reconcileAfterRestart(): Promise<void> {
    if (this.mission?.status !== "waiting_on_user" && this.mission?.status !== "running") return
    const error = await this.wake("warn", "wake after restart failed")
    if (error) return this.ask(`${RESTART_WAKE_FAILED} ${errorText(error)}`.trim(), "machine")
    if (this.mission.status === "running") this.ask(RESTART_QUESTION, "machine")
  }
  async acceptMission(text: string): Promise<void> {
    this.touchActivity()
    this.deps.emit({ type: "message", role: "user", text })
    await this.hear(text)
  }
  setDriver(driver: "agent" | "user"): void {
    this.driver = driver
    this.deps.computer.setDriver(driver)
  }
  async resume(): Promise<void> {
    if (this.shouldDrive() && !this.working) await this.occupy(() => undefined)
  }
  async step(): Promise<RoundResult> {
    this.roundIsScheduled = false
    const result = await this.guard(() => this.round(), "stop")
    if (result === "again") {
      this.roundIsScheduled = true
      return "again"
    }
    const line = this.takeLine()
    if (line !== null) await this.hear(line)
    return "stop"
  }
  private async hear(text: string): Promise<void> {
    if (this.working || (this.deps.schedule && this.roundIsScheduled)) {
      this.pendingLine = this.pendingLine === null ? text : `${this.pendingLine}\n${text}`
      return
    }
    await this.occupy(() => this.take(text))
  }
  private async guard<T>(run: () => Promise<T>, fallback: T): Promise<T> {
    this.working = true
    try { return await run() }
    catch (error) { this.block(errorText(error, MISSION_STOPPED)); return fallback }
    finally { this.working = false }
  }
  private async occupy(first: () => void): Promise<void> {
    await this.guard(async () => {
      first()
      await this.go()
      for (let line = this.takeLine(); line !== null; line = this.takeLine()) {
        this.take(line)
        await this.go()
      }
    }, undefined)
  }
  private take(text: string): void {
    if (isLiveMission(this.mission)) this.answer(text)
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
  private answer(text: string): void {
    if (!this.mission) return
    this.continues = 0
    const question = this.mission.question
    this.addNote(question === null ? AGENT_ADDED_NOTE(text) : AGENT_ANSWER_NOTE(question, text))
    if (this.mission.status === "running" && question === null) return
    this.mission = { ...this.mission, status: "running", question: null, questionReason: null }
    this.deps.emit({ type: "status", status: "running" })
  }
  private async go(): Promise<void> {
    if (!this.deps.schedule) {
      while ((await this.round()) === "again") {}
      return
    }
    if (this.shouldDrive() && !this.roundIsScheduled) {
      this.roundIsScheduled = true
      this.deps.schedule(0)
    }
  }
  private async wake(level: "warn" | "error", message: string): Promise<unknown> {
    try { await this.deps.computer.wake(); return null }
    catch (error) {
      logCloud({ level, where: "loop.wake", message, err: error })
      return error
    }
  }

  private async round(): Promise<RoundResult> {
    if (isLiveMission(this.mission)) {
      const waiting = this.takeLine()
      if (waiting !== null) this.answer(waiting)
    }
    if (!this.mission || !this.shouldDrive()) return "stop"
    this.deps.emit({ type: "thinking", text: THINKING_PROGRESS })
    this.noteStatus("browsing", THINKING_PROGRESS)
    const woke = await this.wake("error", "wake failed")
    if (woke) {
      this.block(`${COMPUTER_DID_NOT_WAKE} ${errorText(woke)}`.trim())
      return "stop"
    }
    const variables = this.deps.vault.agentVariables()
    const secrets = this.deps.vault.values()
    if (this.deps.computer.run) return this.runRound(variables, secrets)
    let actions
    try { actions = await this.deps.computer.observe(this.instruction(variables), variables) }
    catch (error) { return this.stopped(error, secrets) }
    if (!this.shouldDrive()) return "stop"
    this.trace("observe", { actions: actions.length }, secrets)
    for (const action of actions.slice(0, OBSERVE_ACT_LIMIT)) {
      if (!this.shouldDrive()) return "stop"
      let acted
      try { acted = await this.deps.computer.act(action, variables) }
      catch (error) { return this.stopped(error, secrets) }
      const seen = transcript([acted.description || action.description], secrets).slice(0, AGENT_THINKING_LIMIT)
      this.deps.emit({ type: "thinking", text: seen || AGENT_STEP_THINKING("act") })
      this.noteStatus("browsing", seen || "act", "act")
      this.trace("act", { success: acted.success }, secrets)
      if (!acted.success) {
        this.ask(transcript([acted.message], secrets).trim() || AGENT_STUCK_QUESTION, "verify")
        return "stop"
      }
    }
    let read: PageRead
    try { read = await this.deps.computer.extract(EXTRACT_INSTRUCTION) }
    catch (error) { return this.stopped(error, secrets) }
    return this.finishRead(read, secrets)
  }
  private async runRound(variables: Record<string, AgentVariable>, secrets: string[]): Promise<RoundResult> {
    const run = this.deps.computer.run
    if (!run) return "stop"
    let read: PageRead
    try {
      read = await run(this.instruction(variables), variables, (step) => this.noteStep(step, secrets))
    } catch (error) {
      return this.stopped(error, secrets)
    }
    return this.finishRead(read, secrets)
  }
  private noteStep(step: ComputerStep, secrets: string[]): void {
    const seen = transcript([step.text], secrets).slice(0, AGENT_THINKING_LIMIT)
    this.deps.emit({ type: "thinking", text: seen || AGENT_STEP_THINKING(step.tool) })
    this.noteStatus("browsing", seen || step.tool, step.tool)
    this.trace("act", { success: step.success, tool: step.tool }, secrets)
  }
  private finishRead(read: PageRead, secrets: string[]): RoundResult {
    if (!this.shouldDrive()) return "stop"
    this.trace("extract", { status: read.status }, secrets)
    const line = this.takeLine()
    if (line !== null) { this.answer(line); return "again" }
    return this.settle(read, secrets)
  }
  private stopped(error: unknown, secrets: string[]): RoundResult {
    if (error instanceof AgentFrozen) return this.driver === "agent" ? "again" : "stop"
    const message = transcript([errorText(error, MISSION_STOPPED)], secrets)
    this.trace("extract", { error: message }, secrets)
    this.ask(`${AGENT_FAILED_PREFIX}${message}`, "machine")
    return "stop"
  }
  private settle(read: PageRead, secrets: string[]): RoundResult {
    if (read.status === "continue" && this.continues < AGENT_MAX_CONTINUES) {
      this.continues += 1
      if (this.continues === 1) this.addNote(AGENT_CONTINUE_NOTE)
      return "again"
    }
    this.continues = 0
    const message = transcript([read.message], secrets)
    if (read.status === "done") { this.finish(message); return "stop" }
    if (read.status === "continue" || read.status === "need_person") {
      this.ask(message.trim() || AGENT_STUCK_QUESTION, "verify")
      return "stop"
    }
    const unreachable: never = read.status
    return unreachable
  }
  private instruction(variables: Record<string, AgentVariable>): string {
    const placeholders = Object.entries(variables).map(([name, item]) => `%${name}%: ${item.description}`)
    return AGENT_INSTRUCTION(this.mission?.request ?? "", this.notes, placeholders)
  }
  private finish(message: string): void {
    if (!this.mission) return
    this.mission = { ...this.mission, status: "done", question: null, questionReason: null }
    if (message.trim()) this.deps.emit({ type: "message", role: "agent", text: message })
    this.deps.emit({ type: "status", status: "done" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("done", STATUS_MISSION_FINISHED, "done")
    this.trace("completion", {})
  }
  private ask(question: string, reason: AskReason): void {
    if (!this.mission) return
    this.mission = { ...this.mission, status: "waiting_on_user", question, questionReason: reason }
    this.deps.emit({ type: "question", question, reason })
    this.deps.emit({ type: "status", status: "waiting_on_user" })
    this.noteStatus("waiting", question)
    this.trace("ask", { question, reason })
  }
  private block(text: string): void {
    if (!this.mission || canStart(this.mission)) return
    this.mission = { ...this.mission, status: "blocked", questionReason: "machine" }
    this.deps.emit({ type: "message", role: "agent", text })
    this.deps.emit({ type: "status", status: "blocked" })
    this.noteStatus("blocked", text)
  }
  private addNote(note: string): void { this.notes = [...this.notes, note].slice(-AGENT_NOTES_CAP) }
  private takeLine(): string | null { const line = this.pendingLine; this.pendingLine = null; return line }
  private shouldDrive(): boolean { return this.driver === "agent" && this.mission?.status === "running" }
  private noteStatus(phase: WorkPhase, detail: string, lastAction = ""): void {
    if (!this.mission || !this.deps.status) return
    this.deps.status.set({
      missionId: this.mission.id, phase, stepHint: this.mission.request, lastAction,
      updatedAt: this.now(), detail, challenge: false,
    })
  }
  private trace(kind: TraceEvent["kind"], detail: Record<string, unknown>, secrets = this.deps.vault.values()): void {
    if (!this.mission || !this.deps.trace) return
    void this.deps.trace.append({ at: this.now(), missionId: this.mission.id, kind, detail }, secrets)
  }
}
