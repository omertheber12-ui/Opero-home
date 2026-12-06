import { AgentFrozen, type AgentOutcome, type AgentStep, type Computer } from "../computer/computer.js"
import { isBotChallenge } from "../computer/challenge.js"
import { isBlankUrl, toHttpUrl } from "../computer/url.js"
import type { StatusBoard, WorkPhase } from "./work-status.js"
import { emptyLoopSnapshot, type LoopSnapshot } from "./loop-state.js"
import {
  AGENT_FAILED_PREFIX,
  AGENT_MAX_STEPS,
  AGENT_STEP_THINKING,
  AGENT_STUCK_QUESTION,
  AGENT_THINKING_LIMIT,
  BOT_CHECK_NO_VIEW,
  BOT_CHECK_STATUS,
  BOT_CHECK_THINKING,
  BOT_CHECK_WITH_VIEW,
  BUDGET_STOP_QUESTION,
  CLEAR_PLAN_ASK,
  COMPUTER_DID_NOT_WAKE,
  COULD_NOT_OPEN,
  MISSION_ABORTED_FOR_NEW,
  MISSION_ABORTED_QUIET,
  MISSION_ABORT_MS,
  MISSION_STOPPED,
  NAVIGATION_FAILED,
  NEED_VAULT_DETAIL,
  ON_IT_MESSAGE,
  OPENING_PREFIX,
  PAUSE_QUESTION,
  PLAN_NEEDS_FIELDS,
  PLANNER_FAILED,
  REPLAN_INCOMPLETE,
  RESTART_QUESTION,
  RESTART_WAKE_FAILED,
  SAVED_LIST_CAP,
  SIGN_IN_SAVED,
  SIGN_IN_SAVED_NOTE,
  SIGN_IN_SAVED_ROW,
  SIGN_IN_SKIPPED,
  SIGN_IN_SKIPPED_NOTE,
  STATUS_MISSION_FINISHED,
  STATUS_OPENING_COMPUTER,
  STATUS_PLANNING,
  STEER_FAILED,
  STEER_STILL,
  THINKING_OPENING_COMPUTER,
  THINKING_PLANNING,
  THINKING_PROGRESS,
  THINKING_READING,
} from "../config.js"
import { inferOutcome } from "../domain/completion.js"
import {
  blankMission,
  canStart,
  isLiveMission,
  stepsAreClear,
  userEditsEnd,
  withAborted,
  withPlan,
} from "../domain/mission.js"
import { failureClass, type TraceEvent, type TraceWriter } from "../domain/trace.js"
import type { AskReason, Language, Level, Mission, Step } from "../domain/types.js"
import type { Planner, Steer } from "./planner.js"
import { withRequestId, type CredentialRequest } from "../vault/credential-request.js"
import { transcript } from "../vault/vault.js"
import type { Vault } from "../vault/vault.js"

export type LoopEvent =
  | { type: "message"; role: "user" | "agent"; text: string }
  | { type: "plan"; mission: Mission }
  | { type: "question"; question: string; reason: AskReason }
  | { type: "status"; status: Mission["status"] }
  | { type: "driver"; driver: "agent" | "user" }
  | { type: "thinking"; text: string }
  | { type: "credential_request"; request: CredentialRequest | null }

type Deps = {
  planner: Planner
  computer: Computer
  vault: Vault
  level: Level
  language: Language
  emit: (event: LoopEvent) => void
  status?: StatusBoard
  trace?: TraceWriter
  recentThread?: () => Array<{ role: "user" | "agent"; text: string }>
  /**
   * Cloud mode: queue the next round instead of looping in-process. The caller later runs
   * `step()`. Every round is queued with no delay.
   */
  schedule?: (delayMs?: number) => void
  /** The clock for saved state (activity, mission start, status). Defaults to `Date.now`. */
  now?: () => number
  /**
   * Show the sign-in card when a detail is missing. Defaults to true. The cloud house has no
   * vault yet, so it passes false and the loop asks for the detail in chat instead.
   */
  credentialCards?: boolean
}

export type RoundResult = "again" | "stop"

/**
 * Opero plans and talks with the person; Stagehand's agent does the browsing.
 * One round runs one plan step as one agent run.
 */
export class HouseLoop {
  mission: Mission | null = null
  pendingCredential: CredentialRequest | null = null
  queue: string[] = []
  driver: "agent" | "user" = "agent"
  notes: string[] = []
  level: Level
  language: Language
  private lastActivityMs: number
  private carryNotes: string[] = []
  private id = 1
  private working = false
  private pendingLine: string | null = null
  /**
   * Cloud mode: a round is queued and its `step()` has not run yet. Chat lines wait in
   * `pendingLine` for that round instead of starting their own work. Saved in the snapshot.
   */
  private roundScheduled = false

  /** Cloud mode: a round is queued and has not started. Same as `snapshot().roundScheduled`, without the clone. */
  get roundIsScheduled(): boolean {
    return this.roundScheduled
  }

  constructor(private readonly deps: Deps) {
    this.level = deps.level
    this.language = deps.language
    this.lastActivityMs = this.now()
  }

  private now(): number {
    return this.deps.now ? this.deps.now() : Date.now()
  }

  /** Every persistent field, JSON-safe. `notes` keeps only the last SAVED_LIST_CAP entries. */
  snapshot(): LoopSnapshot {
    return structuredClone({
      v: 1 as const,
      mission: this.mission,
      pendingCredential: this.pendingCredential,
      queue: this.queue,
      driver: this.driver,
      lastActivityMs: this.lastActivityMs,
      notes: this.notes.slice(-SAVED_LIST_CAP),
      carryNotes: this.carryNotes,
      level: this.level,
      language: this.language,
      id: this.id,
      pendingLine: this.pendingLine,
      roundScheduled: this.roundScheduled,
    })
  }

  /**
   * Load a snapshot into this loop. Missing fields take their empty values, and a mission's
   * missing fields come from a blank mission. A snapshot of another version is rejected.
   * The driver goes through `setDriver` so the computer follows.
   */
  restore(saved: Partial<LoopSnapshot> & { v?: number }): void {
    if (saved.v !== undefined && saved.v !== 1) throw new Error(`unsupported loop snapshot v${saved.v}`)
    const s: LoopSnapshot = {
      ...emptyLoopSnapshot(this.language, this.level, this.now()),
      ...structuredClone(saved),
      v: 1,
    }
    this.mission = s.mission
      ? { ...blankMission(s.mission.id ?? "", s.mission.request ?? "", s.level, this.now()), ...s.mission }
      : null
    this.pendingCredential = s.pendingCredential
    this.queue = s.queue
    this.setDriver(s.driver)
    this.lastActivityMs = s.lastActivityMs
    this.notes = s.notes
    this.carryNotes = s.carryNotes
    this.level = s.level
    this.language = s.language
    this.id = s.id
    this.pendingLine = s.pendingLine
    this.roundScheduled = s.roundScheduled
  }

  restoreMission(
    mission: Mission,
    runtime?: { driver?: "agent" | "user"; notes?: string[]; lastActivityMs?: number },
  ): void {
    this.mission = mission
    if (runtime?.driver) this.setDriver(runtime.driver)
    if (runtime?.notes) this.notes = runtime.notes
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
    if (!isLiveMission(this.mission)) return false
    if (nowMs - this.lastActivityMs < MISSION_ABORT_MS) return false
    this.abortCurrent(MISSION_ABORTED_QUIET)
    return true
  }

  /** After a process restart: reconnect, and let the person say how to continue. */
  async reconcileAfterRestart(): Promise<void> {
    if (!this.mission) return
    if (this.mission.status !== "waiting_on_user" && this.mission.status !== "running") return
    try {
      await this.deps.computer.wake()
    } catch (error) {
      this.ask(`${RESTART_WAKE_FAILED} ${error instanceof Error ? error.message : ""}`.trim(), "machine")
      return
    }
    if (this.mission.status === "running") this.ask(RESTART_QUESTION, "machine")
  }

  async acceptMission(request: string): Promise<void> {
    this.touchActivity()
    this.abortIfQuiet()
    this.deps.emit({ type: "message", role: "user", text: request })
    if (this.mission && !canStart(this.mission)) {
      if (stepsAreClear(this.mission.steps)) {
        await this.hear(request)
        return
      }
      await this.occupy(() => this.reviseUnclearPlan())
      return
    }
    await this.occupy(() => this.startBody(request))
  }

  /** A chat line while a mission is live. Same path as acceptMission. */
  async steer(text: string): Promise<void> {
    await this.acceptMission(text)
  }

  async answer(text: string): Promise<void> {
    await this.acceptMission(text)
  }

  editEnd(end: string): void {
    if (!this.mission) return
    this.mission = userEditsEnd(this.mission, end)
    this.deps.emit({ type: "plan", mission: this.mission })
  }

  /** Taking the screen stops a running agent; the computer aborts it. */
  setDriver(driver: "agent" | "user"): void {
    this.driver = driver
    this.deps.computer.setDriver(driver)
  }

  async resume(): Promise<void> {
    if (this.mission?.status !== "running" || this.driver !== "agent") return
    try {
      await this.occupy(async () => {
        await this.pursue()
        await this.drain()
      })
    } catch (error) {
      this.block(error instanceof Error ? error.message : MISSION_STOPPED)
    }
  }

  /**
   * Run one queued round of the mission (cloud).
   * Returns `again` when the caller should queue another step. Never calls `schedule` itself
   * for the current mission. `drain()` may start, and schedule, the next queued mission.
   */
  async step(): Promise<RoundResult> {
    // This call consumes the queued round. Anything the round starts may queue a new one.
    this.roundScheduled = false
    let result: RoundResult
    this.working = true
    try {
      result = await this.stepBody()
    } catch (error) {
      this.block(error instanceof Error ? error.message : MISSION_STOPPED)
      result = "stop"
    } finally {
      this.working = false
    }
    if (result === "again") {
      // Something inside the round already queued its own step: keep only that chain.
      if (this.roundScheduled) return "stop"
      this.roundScheduled = true
      return "again"
    }
    await this.drain()
    // A chat line that arrived during this step has no round left to read it. Answer it now,
    // as occupy() does locally. A "drive" answer reaches pursue(), which queues one round.
    if (this.pendingLine) await this.occupy(async () => {})
    return "stop"
  }

  async saveCredentials(requestId: string, fields: Array<{ label: string; secret: boolean; value: string }>): Promise<void> {
    const request = this.pendingCredential
    if (!request || request.id !== requestId || !this.mission) return
    const kept = fields.filter((field) => field.label.trim() && field.value !== "")
    if (kept.length === 0) return
    this.pendingCredential = null
    try {
      await this.deps.vault.upsert({
        name: request.site,
        website: request.domain,
        purpose: request.purpose,
        usedBy: this.mission.request.slice(0, 60),
        fields: kept,
      })
    } catch (error) {
      this.pendingCredential = request
      throw error
    }
    this.deps.emit({ type: "credential_request", request: null })
    this.deps.emit({ type: "message", role: "agent", text: SIGN_IN_SAVED_ROW(request.site, kept.length) })
    this.notes.push(SIGN_IN_SAVED_NOTE(request.site))
    this.say(SIGN_IN_SAVED(request.site))
    await this.continueAfterCard()
  }

  async skipCredentials(requestId: string): Promise<void> {
    const request = this.pendingCredential
    if (!request || request.id !== requestId || !this.mission) return
    this.pendingCredential = null
    this.deps.emit({ type: "credential_request", request: null })
    this.notes.push(SIGN_IN_SKIPPED_NOTE(request.site))
    this.say(SIGN_IN_SKIPPED)
    await this.continueAfterCard()
  }

  private async hear(text: string): Promise<void> {
    if (this.working || (this.deps.schedule && this.roundScheduled)) {
      this.pendingLine = text
      return
    }
    this.pendingLine = text
    await this.occupy(async () => {})
  }

  private async occupy(task: () => Promise<void>): Promise<void> {
    if (this.working) {
      await task()
      return
    }
    this.working = true
    try {
      await task()
      while (this.pendingLine) {
        const next = this.pendingLine
        this.pendingLine = null
        const effect = await this.discuss(next)
        if (effect === "drive") {
          await this.pursue()
          await this.drain()
        }
      }
    } finally {
      this.working = false
    }
  }

  private async discuss(text: string): Promise<"drive" | "idle"> {
    if (!this.mission || canStart(this.mission)) {
      await this.startBody(text)
      return "idle"
    }
    if (!stepsAreClear(this.mission.steps)) {
      await this.reviseUnclearPlan()
      return "idle"
    }

    await this.ensureAwake()
    let pageUrl = ""
    let pageText = ""
    let personCheck = false
    try {
      const view = await this.deps.computer.page()
      pageUrl = view.url
      pageText = view.text
      personCheck = isBotChallenge(pageUrl, pageText)
    } catch {
      personCheck = this.deps.status?.get()?.challenge === true
    }

    this.think(THINKING_READING)
    let steer: Steer
    try {
      steer = await this.deps.planner.converse({
        request: this.mission.request,
        end: this.mission.end,
        status: this.mission.status,
        question: this.mission.question,
        driver: this.driver,
        personCheck,
        pageUrl,
        pageText: pageText.slice(0, 2000),
        message: text,
        language: this.language,
        thread: this.deps.recentThread?.() ?? [],
        vaultItems: this.deps.vault.descriptions(),
      })
      this.bumpModelCalls()
    } catch (error) {
      this.deps.emit({
        type: "message",
        role: "agent",
        text: `${STEER_FAILED} ${error instanceof Error ? error.message : ""}`.trim(),
      })
      return this.shouldDrive() ? "drive" : "idle"
    }
    void this.trace("verdict", { steer: steer.type })
    return this.applySteer(steer, text, personCheck)
  }

  private async applySteer(steer: Steer, text: string, personCheck: boolean): Promise<"drive" | "idle"> {
    if (!this.mission) return "idle"
    switch (steer.type) {
      case "start": {
        this.abortCurrent(MISSION_ABORTED_FOR_NEW)
        await this.startBody(text)
        return "idle"
      }
      case "stop": {
        this.ask(steer.question, "verify")
        return "idle"
      }
      case "reply": {
        this.say(steer.text)
        return this.shouldDrive() ? "drive" : "idle"
      }
      case "guide": {
        this.notes.push(steer.note.trim() || text)
        this.say(steer.text)
        if (personCheck || this.driver === "user" || this.budgetSpent()) return "idle"
        this.setRunning()
        return this.shouldDrive() ? "drive" : "idle"
      }
      case "replan": {
        if (!stepsAreClear(steer.steps)) {
          this.ask(REPLAN_INCOMPLETE, "fact")
          return "idle"
        }
        const spent = this.budgetSpent()
        this.mission = {
          ...withPlan(this.mission, this.mission.end, steer.steps),
          question: null,
          questionReason: null,
        }
        if (spent) {
          this.mission = { ...this.mission, status: "waiting_on_user" }
          this.deps.emit({ type: "plan", mission: this.mission })
          this.deps.emit({ type: "status", status: "waiting_on_user" })
          this.say(steer.text)
          return "idle"
        }
        this.deps.emit({ type: "plan", mission: this.mission })
        this.say(steer.text)
        if (personCheck || this.driver === "user") return "idle"
        return this.shouldDrive() ? "drive" : "idle"
      }
      case "resume": {
        this.say(steer.text)
        if (this.driver === "user") {
          this.setDriver("agent")
          this.deps.emit({ type: "driver", driver: "agent" })
        }
        if (this.budgetSpent()) return "idle"
        this.setRunning()
        return "drive"
      }
      case "credentials": {
        this.requestCredentials(steer.text, withRequestId(steer.draft))
        return "idle"
      }
      default: {
        const _exhaustive: never = steer
        return _exhaustive
      }
    }
  }

  private async startBody(request: string): Promise<void> {
    this.notes = this.carryNotes
    this.carryNotes = []
    this.setDriver("agent")
    this.deps.emit({ type: "driver", driver: "agent" })
    this.mission = blankMission(`m${this.id++}`, request, this.level, this.now())
    await this.planAndGo(PLAN_NEEDS_FIELDS)
  }

  /** A live mission still has no usable plan. Ask the planner again. Do not wake first. */
  private async reviseUnclearPlan(): Promise<void> {
    await this.planAndGo(CLEAR_PLAN_ASK)
  }

  private async planAndGo(unclearAsk: string): Promise<void> {
    if (!this.mission) return
    const request = this.mission.request
    this.think(THINKING_PLANNING)
    this.noteStatus("planning", STATUS_PLANNING)
    let planned: Awaited<ReturnType<Planner["plan"]>>
    try {
      planned = await this.deps.planner.plan({
        request,
        language: this.language,
        thread: this.deps.recentThread?.() ?? [],
        vaultItems: this.deps.vault.descriptions(),
      })
      this.bumpModelCalls()
    } catch (error) {
      this.block(error instanceof Error ? error.message : PLANNER_FAILED)
      return
    }
    if (planned.type === "credentials") {
      this.requestCredentials(planned.text, withRequestId(planned.draft))
      return
    }
    if (planned.type === "ask") {
      this.ask(planned.question, "fact")
      return
    }
    if (!planned.end.trim() || !stepsAreClear(planned.steps)) {
      this.ask(unclearAsk, "fact")
      return
    }
    const outcome = inferOutcome(request, planned.steps, planned.outcome)
    this.say(ON_IT_MESSAGE)
    this.mission = withPlan(this.mission, this.mission.end || planned.end, planned.steps, outcome)
    this.deps.emit({ type: "plan", mission: this.mission })
    void this.trace("plan", { end: this.mission.end, outcome, steps: this.mission.steps.length })
    this.think(THINKING_OPENING_COMPUTER)
    this.noteStatus("browsing", STATUS_OPENING_COMPUTER)
    try {
      await this.deps.computer.wake()
    } catch (error) {
      this.block(error instanceof Error ? error.message : COMPUTER_DID_NOT_WAKE)
      return
    }
    try {
      await this.pursue()
    } catch (error) {
      this.block(error instanceof Error ? error.message : MISSION_STOPPED)
      return
    }
    await this.drain()
  }

  private async ensureAwake(): Promise<void> {
    if (!this.mission || !stepsAreClear(this.mission.steps)) return
    try {
      await this.deps.computer.wake()
    } catch (error) {
      this.say(`${COMPUTER_DID_NOT_WAKE} ${error instanceof Error ? error.message : ""}`.trim())
    }
  }

  private async stepBody(): Promise<RoundResult> {
    if (!this.mission) return "stop"
    if (this.budgetSpent()) {
      this.budgetExhausted()
      return "stop"
    }
    if (!this.shouldDrive() && !this.pendingLine) return "stop"
    return this.round()
  }

  private async pursue(): Promise<void> {
    if (!this.mission || this.budgetSpent()) return
    if (this.deps.schedule) {
      if (this.shouldDrive() && !this.roundScheduled) {
        this.roundScheduled = true
        this.deps.schedule(0)
      }
      return
    }
    while (this.mission && !this.budgetSpent()) {
      if ((await this.round()) === "stop") return
    }
    this.budgetExhausted()
  }

  /** One round: answer a waiting chat line, then let Stagehand's agent work the current step. */
  private async round(): Promise<RoundResult> {
    this.think(THINKING_PROGRESS)
    if (this.pendingLine) {
      const next = this.pendingLine
      this.pendingLine = null
      const effect = await this.discuss(next)
      if (effect === "idle") return "stop"
    }
    if (!this.mission || this.driver === "user" || this.mission.status !== "running") return "stop"

    // In the cloud each round runs in a fresh function with a detached browser, so connect
    // before working. Locally the browser is already awake and this does nothing.
    try {
      await this.deps.computer.wake()
    } catch (error) {
      this.block(`${COMPUTER_DID_NOT_WAKE} ${error instanceof Error ? error.message : ""}`.trim())
      return "stop"
    }

    const index = this.mission.steps.findIndex((item) => item.status !== "done")
    const step = this.mission.steps[index]
    if (!step) {
      this.finish("")
      return "stop"
    }
    if (step.pause) {
      this.ask(PAUSE_QUESTION, "fact")
      return "stop"
    }
    const maxSteps = Math.min(AGENT_MAX_STEPS, this.mission.budget - this.mission.modelCalls)
    if (maxSteps <= 0) {
      this.budgetExhausted()
      return "stop"
    }
    this.markStepRunning(step.id)
    await this.openStepSite(step)

    this.noteStatus("browsing", step.text, false, "agent")
    let outcome: AgentOutcome
    try {
      outcome = await this.deps.computer.runAgent({
        instruction: this.instructionFor(step, index),
        maxSteps,
        variables: this.deps.vault.agentVariables(),
        onStep: (agentStep) => this.onAgentStep(agentStep),
      })
    } catch (error) {
      if (error instanceof AgentFrozen) return "stop"
      const message = error instanceof Error ? error.message : MISSION_STOPPED
      void this.trace("agent_result", { step: step.id, error: message })
      this.ask(`${AGENT_FAILED_PREFIX}${message}`, "machine")
      return "stop"
    }
    // The person may have taken the screen while the agent ran.
    if (!this.mission || this.userDriving()) return "stop"
    const message = transcript([outcome.message], this.deps.vault.values())
    void this.trace("agent_result", {
      step: step.id,
      completed: outcome.completed,
      success: outcome.success,
      steps: outcome.steps,
      url: outcome.url,
    })

    const after = await this.deps.computer.page()
    if (isBotChallenge(after.url, after.text)) {
      this.handBrowserToUser()
      return "stop"
    }
    if (!outcome.completed || !outcome.success) {
      this.ask(message.trim() || AGENT_STUCK_QUESTION, "verify")
      return "stop"
    }

    this.mission = {
      ...this.mission,
      steps: this.mission.steps.map((item) => (item.id === step.id ? { ...item, status: "done" as const } : item)),
    }
    this.deps.emit({ type: "plan", mission: this.mission })
    if (this.mission.steps.some((item) => item.status !== "done")) return "again"
    this.finish(message)
    return "stop"
  }

  /** Start the agent on the step's site when the browser has nothing open yet. */
  private async openStepSite(step: Step): Promise<void> {
    const target = toHttpUrl(step.site)
    if (!target) return
    const view = await this.deps.computer.page()
    if (!isBlankUrl(view.url)) return
    this.think(`${OPENING_PREFIX}${target}`)
    try {
      await this.deps.computer.goto(target)
    } catch (error) {
      // The agent can still navigate on its own; leave a note instead of stopping.
      this.notes.push(COULD_NOT_OPEN(target, error instanceof Error ? error.message : NAVIGATION_FAILED))
    }
  }

  private instructionFor(step: Step, index: number): string {
    const mission = this.mission!
    const variables = Object.entries(this.deps.vault.agentVariables())
      .map(([name, item]) => `%${name}%: ${item.description}`)
      .join("\n")
    return [
      `Mission: ${mission.request}`,
      `The person needs: ${mission.end}`,
      `Step ${index + 1} of ${mission.steps.length}: ${step.text}`,
      `Site: ${step.site}`,
      `This step is finished when: ${step.doneWhen}`,
      this.notes.length ? `Notes from the person:\n${this.notes.join("\n")}` : "",
      variables ? `Saved sign-in details (type the placeholder, the value is filled in for you):\n${variables}` : "",
      "When the step is finished, reply with the facts copied exactly from the page.",
    ]
      .filter(Boolean)
      .join("\n")
  }

  private onAgentStep(agentStep: AgentStep): void {
    this.bumpModelCalls()
    const secrets = this.deps.vault.values()
    const reasoning = transcript([agentStep.reasoning.trim()], secrets).slice(0, AGENT_THINKING_LIMIT)
    this.think(reasoning || AGENT_STEP_THINKING(agentStep.tool))
    this.noteStatus("browsing", reasoning || agentStep.tool, false, agentStep.tool)
    void this.trace("agent_step", { tool: agentStep.tool, detail: agentStep.detail, reasoning: agentStep.reasoning })
  }

  private finish(message: string): void {
    if (!this.mission) return
    this.mission = {
      ...this.mission,
      status: "done",
      question: null,
      questionReason: null,
      steps: this.mission.steps.map((item) => ({ ...item, status: "done" as const })),
    }
    if (message.trim()) this.deps.emit({ type: "message", role: "agent", text: message })
    this.deps.emit({ type: "status", status: "done" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("done", STATUS_MISSION_FINISHED, false, "done")
    void this.trace("completion", { evidence: message })
  }

  private budgetExhausted(): void {
    if (this.mission?.status === "running") this.ask(BUDGET_STOP_QUESTION, "verify")
  }

  private abortCurrent(note: string): void {
    if (!this.mission || canStart(this.mission)) return
    this.mission = withAborted(this.mission)
    this.deps.emit({ type: "message", role: "agent", text: note })
    this.deps.emit({ type: "status", status: "aborted" })
    this.deps.emit({ type: "plan", mission: this.mission })
    this.noteStatus("blocked", note)
    void this.trace("verdict", { steer: "abort", note })
  }

  private setRunning(): void {
    if (!this.mission || this.mission.status === "running") return
    this.mission = { ...this.mission, status: "running", question: null, questionReason: null }
    this.deps.emit({ type: "status", status: "running" })
  }

  private say(text: string): void {
    this.deps.emit({ type: "message", role: "agent", text: text.trim() || STEER_STILL })
  }

  private userDriving(): boolean {
    return this.driver === "user"
  }

  private shouldDrive(): boolean {
    return this.driver === "agent" && this.mission?.status === "running"
  }

  private budgetSpent(): boolean {
    return Boolean(this.mission && this.mission.modelCalls >= this.mission.budget)
  }

  private markStepRunning(stepId: string): void {
    if (!this.mission) return
    this.mission = {
      ...this.mission,
      steps: this.mission.steps.map((item) =>
        item.id === stepId && item.status !== "running" ? { ...item, status: "running" as const } : item,
      ),
    }
    this.deps.emit({ type: "plan", mission: this.mission })
  }

  private handBrowserToUser(): void {
    const view = this.deps.computer.liveView()
    this.setDriver("user")
    this.think(BOT_CHECK_THINKING)
    this.noteStatus("challenge", BOT_CHECK_STATUS, true)
    this.deps.emit({ type: "driver", driver: "user" })
    this.say(view ? `${BOT_CHECK_WITH_VIEW}\n${view}` : BOT_CHECK_NO_VIEW)
  }

  private think(text: string): void {
    this.deps.emit({ type: "thinking", text })
  }

  private noteStatus(phase: WorkPhase, detail: string, challenge = false, lastAction = ""): void {
    if (!this.mission || !this.deps.status) return
    const step = this.mission.steps.find((item) => item.status !== "done")
    this.deps.status.set({
      missionId: this.mission.id,
      phase,
      stepHint: step?.text ?? "",
      lastAction,
      challenge,
      updatedAt: this.now(),
      detail,
      stagnantActions: 0,
      failedOpen: false,
      siteError: false,
      budgetUsed: this.budgetSpent(),
    })
  }

  private block(text: string): void {
    if (!this.mission) return
    this.mission = { ...this.mission, status: "blocked", questionReason: "machine" }
    this.deps.emit({ type: "message", role: "agent", text })
    this.deps.emit({ type: "status", status: "blocked" })
    this.noteStatus("blocked", text)
  }

  private requestCredentials(text: string, request: CredentialRequest): void {
    if (!this.mission) return
    if (text.trim()) this.say(text)
    if (this.deps.credentialCards === false) {
      this.ask(NEED_VAULT_DETAIL, "secret")
      return
    }
    this.pendingCredential = request
    this.mission = { ...this.mission, status: "waiting_on_user", question: request.purpose, questionReason: "secret" }
    this.deps.emit({ type: "credential_request", request })
    this.deps.emit({ type: "status", status: "waiting_on_user" })
    void this.trace("ask", { question: "credentials", reason: "secret", site: request.domain, fields: request.fields.map((field) => field.label) })
  }

  private async continueAfterCard(): Promise<void> {
    if (!this.mission) return
    if (this.mission.steps.length === 0) {
      this.carryNotes = [...this.notes]
      await this.occupy(() => this.startBody(this.mission!.request))
      return
    }
    this.setRunning()
    await this.resume()
  }

  private ask(question: string, reason: AskReason): void {
    if (!this.mission) return
    this.mission = { ...this.mission, status: "waiting_on_user", question, questionReason: reason }
    this.deps.emit({ type: "question", question, reason })
    this.deps.emit({ type: "status", status: "waiting_on_user" })
    this.noteStatus("waiting", question)
    void this.trace("ask", { question, reason })
  }

  private async drain(): Promise<void> {
    if (!canStart(this.mission)) return
    const next = this.queue.shift()
    if (next) await this.startBody(next)
  }

  private bumpModelCalls(): void {
    if (!this.mission) return
    this.mission = { ...this.mission, modelCalls: this.mission.modelCalls + 1 }
  }

  private async trace(kind: TraceEvent["kind"], detail: Record<string, unknown>): Promise<void> {
    if (!this.mission || !this.deps.trace) return
    const failure = failureClass(kind, detail)
    await this.deps.trace.append(
      {
        at: this.now(),
        missionId: this.mission.id,
        kind,
        ...(failure ? { class: failure } : {}),
        detail,
      },
      this.deps.vault.values(),
    )
  }
}

export type { Step }
