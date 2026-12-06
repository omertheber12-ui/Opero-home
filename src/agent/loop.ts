import { AgentFrozen, type AgentVariable, type Computer, type ComputerStep, type PageRead } from "../computer/computer.js"
import {
  scriptedChat,
  type ChatDecision,
  type ChatReport,
  type Consult,
  type ThreadLine,
} from "./chat-turn.js"
import { emptyLoopSnapshot, type LoopSnapshot } from "./loop-state.js"
import type { StatusBoard, WorkPhase } from "./work-status.js"
import {
  AGENT_INSTRUCTION,
  AGENT_MAX_CONTINUES,
  AGENT_NOTES_CAP,
  AGENT_STEP_THINKING,
  AGENT_THINKING_LIMIT,
  BROWSE_CAP,
  LOOK_FIRST_NOTICE,
  EXIT_ALREADY_CHANGED,
  COMPUTER_DID_NOT_WAKE,
  HAND_BACK_NOTICE,
  MISSION_ABORT_MS,
  MISSION_ABORTED_QUIET,
  MISSION_STOPPED,
  MODEL_REQUEST_FAILED,
  PERSON_IS_DRIVING,
  PERSON_TOOK_SCREEN,
  RESTART_QUESTION,
  SAME_TASK_REFUSED,
  STATUS_MISSION_FINISHED,
  THINKING_PROGRESS,
  WALL_NEEDS_PERSON,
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
  /** One chat decision. Defaults to the scripted chat, which does not call xAI. */
  chat?: Consult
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
  private pendingTask: string | null = null
  private report: ChatReport | null = null
  private reportFresh = false
  private notice: string | null = null
  private continues = 0
  private exitCountry = ""
  private exitChanged = false
  private lastTask = ""
  private repeatRefused = false
  private holdForPerson = false
  private signInBrowse = false
  private usedSignIn = false
  private pendingCountry: string | null = null
  private thread: ThreadLine[] = []
  private readonly now: () => number
  private readonly chat: Consult
  constructor(private readonly deps: Deps) {
    this.level = deps.level
    this.language = deps.language
    this.now = deps.now ?? (() => Date.now())
    this.chat = deps.chat ?? scriptedChat
    this.lastActivityMs = this.now()
  }
  snapshot(): LoopSnapshot {
    return structuredClone({
      v: 1 as const, mission: this.mission, driver: this.driver, lastActivityMs: this.lastActivityMs,
      notes: this.notes, level: this.level, language: this.language, id: this.id,
      pendingLine: this.pendingLine, pendingTask: this.pendingTask, pendingCountry: this.pendingCountry,
      report: this.report, reportFresh: this.reportFresh,
      notice: this.notice,
      roundScheduled: this.roundIsScheduled, continues: this.continues,
      exitCountry: this.exitCountry, exitChanged: this.exitChanged, lastTask: this.lastTask,
      repeatRefused: this.repeatRefused, holdForPerson: this.holdForPerson, signInBrowse: this.signInBrowse,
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
    this.pendingTask = s.pendingTask
    this.pendingCountry = s.pendingCountry
    this.report = s.report
    this.reportFresh = s.reportFresh
    this.notice = s.notice
    this.roundIsScheduled = s.roundScheduled
    this.continues = s.continues
    this.exitCountry = s.exitCountry
    this.exitChanged = s.exitChanged
    this.lastTask = s.lastTask
    this.repeatRefused = s.repeatRefused
    this.holdForPerson = s.holdForPerson
    this.signInBrowse = s.signInBrowse
  }
  restoreMission(mission: Mission, runtime?: { driver?: "agent" | "user"; notes?: string[]; lastActivityMs?: number }): void {
    this.mission = mission
    if (runtime?.driver) this.setDriver(runtime.driver)
    if (runtime?.notes) this.notes = runtime.notes.slice(-AGENT_NOTES_CAP)
    if (runtime?.lastActivityMs !== undefined) this.lastActivityMs = runtime.lastActivityMs
  }
  loadThread(lines: ThreadLine[]): void {
    this.thread = lines.map((line) => ({ role: line.role, text: line.text }))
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
    if (error) {
      this.noteReport({ status: "error", message: `${COMPUTER_DID_NOT_WAKE} ${errorText(error)}`.trim() })
      await this.hear()
      return
    }
    if (this.mission.status === "running") {
      this.notice = RESTART_QUESTION
      await this.hear()
    }
  }
  async acceptMission(text: string): Promise<void> {
    this.holdForPerson = false
    this.touchActivity()
    this.deps.emit({ type: "message", role: "user", text })
    if (this.working || (this.deps.schedule && this.roundIsScheduled)) {
      this.pendingLine = this.pendingLine === null ? text : `${this.pendingLine}\n${text}`
      return
    }
    this.thread.push({ role: "user", text })
    await this.hear()
  }
  setDriver(driver: "agent" | "user"): void {
    this.driver = driver
    this.deps.computer.setDriver(driver)
  }
  async resume(): Promise<void> {
    if (this.driver !== "agent") return
    this.holdForPerson = false
    this.notice = HAND_BACK_NOTICE
    await this.hear()
  }
  async step(): Promise<RoundResult> {
    this.roundIsScheduled = false
    const result = await this.guard(() => this.progress(true), "stop")
    if (result === "again") {
      this.roundIsScheduled = true
      return "again"
    }
    return "stop"
  }
  private async hear(): Promise<void> {
    if (this.working || (this.deps.schedule && this.roundIsScheduled)) return
    if (this.deps.schedule) {
      this.roundIsScheduled = true
      this.deps.schedule(0)
      return
    }
    await this.occupy()
  }
  private async guard<T>(run: () => Promise<T>, fallback: T): Promise<T> {
    this.working = true
    try { return await run() }
    catch (error) { this.block(errorText(error, MISSION_STOPPED)); return fallback }
    finally { this.working = false }
  }
  private async occupy(): Promise<void> {
    await this.guard(async () => {
      let result: RoundResult = "again"
      while (result === "again") result = await this.progress(false)
      while (this.pendingLine !== null) {
        this.flushPending()
        result = "again"
        while (result === "again") result = await this.progress(false)
      }
    }, undefined)
  }
  private async progress(defer: boolean): Promise<RoundResult> {
    if (this.pendingTask) {
      const task = this.pendingTask
      const country = this.pendingCountry
      this.pendingTask = null
      this.pendingCountry = null
      await this.openExit(country ?? undefined)
      await this.executeBrowse(task)
    }
    let browsed = false
    let askedToLook = false
    for (;;) {
      this.flushPending()
      let decision: ChatDecision
      try {
        decision = await this.chat({
          thread: this.thread,
          report: this.reportFresh ? this.report : null,
          notice: this.notice,
        })
      } catch (error) {
        logCloud({ level: "error", where: "loop.chat", message: "chat call failed", err: error })
        this.deps.emit({ type: "message", role: "agent", text: MODEL_REQUEST_FAILED })
        return "stop"
      }
      const hadReport = this.reportFresh
      this.reportFresh = false
      this.notice = null
      switch (decision.action) {
        case "speak": {
          const heardBefore = this.thread.some((line) => line.role === "agent")
          if (!hadReport && !browsed && heardBefore && !askedToLook) {
            askedToLook = true
            this.notice = LOOK_FIRST_NOTICE
            continue
          }
          this.speak(decision.text, decision.finish)
          return "stop"
        }
        case "browse": {
          if (decision.text.trim()) this.say(decision.text)
          const refusal = this.refusal(decision)
          if (refusal) {
            if (this.repeatRefused) {
              this.noteReport({ status: "error", message: BROWSE_CAP })
              continue
            }
            this.repeatRefused = true
            this.noteReport({ status: "error", message: refusal })
            continue
          }
          this.repeatRefused = false
          if (browsed && defer) {
            this.pendingTask = decision.task
            this.pendingCountry = decision.country ?? null
            return "again"
          }
          if (this.continues >= AGENT_MAX_CONTINUES) {
            if (this.report?.message === BROWSE_CAP) {
              this.speak(BROWSE_CAP, false)
              return "stop"
            }
            this.noteReport({ status: "error", message: BROWSE_CAP })
            continue
          }
          if (this.signInBrowse) {
            this.signInBrowse = false
            this.usedSignIn = true
          }
          await this.openExit(decision.country)
          await this.executeBrowse(decision.task)
          browsed = true
          break
        }
        default: {
          const unreachable: never = decision
          return unreachable
        }
      }
    }
  }
  private flushPending(): void {
    const line = this.pendingLine
    if (line === null) return
    this.pendingLine = null
    this.thread.push({ role: "user", text: line })
  }
  private say(text: string): void {
    this.thread.push({ role: "agent", text })
    this.deps.emit({ type: "message", role: "agent", text })
  }
  private speak(text: string, finish: boolean): void {
    if (text.trim()) this.say(text)
    if (finish) {
      this.finish()
      return
    }
    if (!this.mission || !isLiveMission(this.mission)) return
    this.mission = { ...this.mission, status: "waiting_on_user", question: null, questionReason: null }
    this.deps.emit({ type: "status", status: "waiting_on_user" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("waiting", text)
  }
  private finish(): void {
    if (!this.mission) return
    this.continues = 0
    this.mission = { ...this.mission, status: "done", question: null, questionReason: null }
    this.deps.emit({ type: "status", status: "done" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("done", STATUS_MISSION_FINISHED, "done")
    this.trace("completion", {})
  }
  private async executeBrowse(task: string): Promise<void> {
    if (this.driver !== "agent") {
      this.noteReport({ status: "error", message: PERSON_IS_DRIVING })
      return
    }
    const live = Boolean(this.mission && isLiveMission(this.mission))
    this.ensureMission(task)
    this.lastTask = task
    this.continues += 1
    this.deps.emit({ type: "thinking", text: THINKING_PROGRESS })
    this.noteStatus("browsing", THINKING_PROGRESS)
    const woke = await this.wake("error", "wake failed")
    if (woke) {
      this.noteReport({ status: "error", message: `${COMPUTER_DID_NOT_WAKE} ${errorText(woke)}`.trim() })
      return
    }
    const variables = this.deps.vault.agentVariables()
    const secrets = this.deps.vault.values()
    const previous = live && !this.reportFresh ? this.report : null
    let read: PageRead
    try {
      read = await this.deps.computer.run(this.instruction(task, previous, variables), variables, (step) => this.noteStep(step, secrets))
    } catch (error) {
      if (error instanceof AgentFrozen) {
        this.noteReport({ status: "error", message: PERSON_TOOK_SCREEN })
        return
      }
      const message = transcript([errorText(error, MISSION_STOPPED)], secrets)
      this.trace("extract", { error: message }, secrets)
      this.noteReport({ status: "error", message })
      return
    }
    const message = transcript([read.message], secrets)
    this.trace("extract", {
      status: read.status,
      ...(read.blocker ? { blocker: read.blocker } : {}),
      ...(read.ended ? { ended: read.ended } : {}),
    }, secrets)
    this.noteReport({
      status: read.status,
      message,
      ...(read.blocker ? { blocker: read.blocker } : {}),
      ...(read.ended ? { ended: read.ended } : {}),
    })
  }
  private refusal(decision: { task: string; country?: string }): string | null {
    if (decision.country && this.exitChanged) return EXIT_ALREADY_CHANGED
    if (decision.country && this.report?.blocker === "country") return null
    if (this.holdForPerson) return WALL_NEEDS_PERSON
    const blocker = this.report?.status === "blocked" ? this.report.blocker : undefined
    if (blocker === "captcha" || blocker === "bot") return WALL_NEEDS_PERSON
    if (blocker === "sign_in") return this.signInBrowse ? null : WALL_NEEDS_PERSON
    const sameExit = blocker === "country" || blocker === "other" || Boolean(this.report?.ended)
    if (sameExit && decision.task === this.lastTask) return SAME_TASK_REFUSED
    return null
  }
  private async openExit(country?: string): Promise<void> {
    if (!country || this.exitChanged || this.report?.blocker !== "country") return
    this.deps.computer.setExit(country)
    await this.deps.computer.close()
    this.exitCountry = country
    this.exitChanged = true
  }
  private noteReport(report: ChatReport): void {
    this.report = report
    this.reportFresh = true
    if (report.blocker === "captcha" || report.blocker === "bot") this.holdForPerson = true
    if (report.blocker === "sign_in" && !this.usedSignIn) this.signInBrowse = true
  }
  private ensureMission(task: string): void {
    if (this.mission && isLiveMission(this.mission)) {
      if (this.mission.status === "running") return
      this.mission = { ...this.mission, status: "running", question: null, questionReason: null }
      this.deps.emit({ type: "status", status: "running" })
      this.deps.emit({ type: "plan", mission: this.mission })
      return
    }
    const request = [...this.thread].reverse().find((line) => line.role === "user")?.text || task
    this.continues = 0
    this.exitChanged = false
    this.exitCountry = ""
    this.lastTask = ""
    this.repeatRefused = false
    this.holdForPerson = false
    this.signInBrowse = false
    this.usedSignIn = false
    this.mission = { ...blankMission(`m${this.id++}`, request, this.level, this.now()), status: "running" }
    this.setDriver("agent")
    this.deps.emit({ type: "driver", driver: "agent" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.deps.emit({ type: "status", status: "running" })
  }
  private instruction(task: string, previous: ChatReport | null, variables: Record<string, AgentVariable>): string {
    const placeholders = Object.entries(variables).map(([name, item]) => `%${name}%: ${item.description}`)
    const notes = previous ? [`Last report (${previous.status}): ${previous.message}`] : []
    return AGENT_INSTRUCTION(task, notes, placeholders)
  }
  private async wake(level: "warn" | "error", message: string): Promise<unknown> {
    try { await this.deps.computer.wake(); return null }
    catch (error) {
      logCloud({ level, where: "loop.wake", message, err: error })
      return error
    }
  }
  private noteStep(step: ComputerStep, secrets: string[]): void {
    const seen = transcript([step.text], secrets).slice(0, AGENT_THINKING_LIMIT)
    this.deps.emit({ type: "thinking", text: seen || AGENT_STEP_THINKING(step.tool) })
    this.noteStatus("browsing", seen || step.tool, step.tool)
    this.trace("act", { success: step.success, tool: step.tool }, secrets)
  }
  private block(text: string): void {
    if (!this.mission || canStart(this.mission)) return
    this.mission = { ...this.mission, status: "blocked", questionReason: "machine" }
    this.deps.emit({ type: "message", role: "agent", text })
    this.deps.emit({ type: "status", status: "blocked" })
    this.noteStatus("blocked", text)
  }
  private trace(kind: TraceEvent["kind"], detail: Record<string, unknown>, secrets = this.deps.vault.values()): void {
    if (!this.mission || !this.deps.trace) return
    void this.deps.trace.append({ at: this.now(), missionId: this.mission.id, kind, detail }, secrets)
  }
  private noteStatus(phase: WorkPhase, detail: string, lastAction = ""): void {
    if (!this.mission || !this.deps.status) return
    this.deps.status.set({
      missionId: this.mission.id, phase, stepHint: this.mission.request, lastAction,
      updatedAt: this.now(), detail, challenge: false,
    })
  }
}
