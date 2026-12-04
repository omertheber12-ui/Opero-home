import { HOME_NEEDS_LINE, GREETING, MISMATCH_TEXT, NEEDS_PERSON_TEXT, OPENCLAW_OFFLINE_TEXT } from "./config.js"
import type { OpenClawProjection } from "./openclaw-host.js"
import { checkRun, factFromPass } from "./checker.js"
import { HomeAgent } from "./home-agent.js"
import type { ProjectFiles } from "./files.js"
import { freezePlan } from "./plan.js"
import { runWorker, type BrowserPort } from "./worker.js"
import type { ClientFrame, Fact, FrozenPlan, StepRow, ViewState } from "../shared/types.js"

export type OpenClawHost = {
  ready: () => boolean
  handleUserText: (text: string) => Promise<void>
  onProjection: (handler: (projection: OpenClawProjection) => void) => void
}

type Deps = {
  files: ProjectFiles
  browser: BrowserPort
  now: () => number
  talk: (text: string, log: StepRow[]) => Promise<string>
  plan: (text: string, log: StepRow[], current: FrozenPlan | null) => Promise<FrozenPlan | null>
  openclaw?: OpenClawHost | null
}

function blank(): ViewState {
  return {
    type: "state",
    greeting: GREETING,
    homeLine: "",
    needs: null,
    now: null,
    today: [],
    next: "",
    thread: [],
    plan: null,
    phase: "idle",
    driver: "agent",
    screen: { hidden: false, image: null },
    activity: [],
  }
}

export function createRuntime(deps: Deps) {
  const state = blank()
  const log: StepRow[] = []
  let stopCurrent = false
  let allowDanger = false
  let current: FrozenPlan | null = null
  let work: Promise<void> = Promise.resolve()
  const home = new HomeAgent(deps.files, deps.now)
  let publishState: (state: ViewState) => void = () => undefined

  function applyProjection(projection: OpenClawProjection): void {
    state.thread = projection.thread.map((line) => ({ ...line }))
    state.activity = [...projection.activity]
    state.phase = projection.phase
    publishState(state)
  }

  deps.openclaw?.onProjection(applyProjection)

  async function refreshToday(): Promise<void> {
    state.today = await home.routine()
    state.next = state.today.find((line) => /\b\d{1,2}:\d{2}\b/.test(line)) ?? ""
  }

  function showPlan(plan: FrozenPlan, stepIndex: number): void {
    state.plan = {
      end: plan.end,
      current: stepIndex,
      steps: plan.steps.map((step, index) => ({ id: step.id, text: step.text, done: index < stepIndex })),
    }
    state.now = {
      step: Math.min(stepIndex + 1, plan.steps.length),
      total: plan.steps.length,
      line: plan.steps[Math.min(stepIndex, plan.steps.length - 1)]?.text ?? plan.end,
      site: plan.steps[Math.min(stepIndex, plan.steps.length - 1)]?.site ?? "",
    }
  }

  async function run(plan: FrozenPlan): Promise<void> {
    current = plan
    state.phase = "running"
    state.homeLine = ""
    showPlan(plan, 0)
    const start = log.length
    const ran = await runWorker({
      plan,
      browser: deps.browser,
      log,
      stop: () => stopCurrent,
      allowDanger,
    })
    allowDanger = false
    if (ran.stop === "needs-person") {
      state.phase = "waiting"
      state.homeLine = HOME_NEEDS_LINE
      state.needs = { title: NEEDS_PERSON_TEXT, body: plan.end, actions: ["approve", "not-now"] }
      return
    }
    if (ran.stop === "replaced") return
    if (ran.stop === "contradict") {
      state.phase = "idle"
      state.thread.push({ role: "agent", text: MISMATCH_TEXT })
      return
    }
    const check = checkRun(plan, log.slice(start))
    if (!check.ok) {
      state.phase = "idle"
      state.thread.push({ role: "agent", text: MISMATCH_TEXT })
      return
    }
    const raw = await deps.files.read("facts.json").catch(() => "[]")
    const prior = JSON.parse(raw || "[]") as Fact[]
    prior.push(factFromPass(plan, check.evidence, deps.now()))
    await deps.files.write("facts.json", JSON.stringify(prior))
    await refreshToday()
    state.phase = "idle"
    state.now = null
    state.thread.push({ role: "agent", text: check.evidence })
  }

  return {
    state,
    settled: () => work,
    async handle(frame: ClientFrame, publish: (state: ViewState) => void = () => undefined): Promise<ViewState> {
      publishState = publish
      if (frame.type === "mission" || frame.type === "steer") {
        const host = deps.openclaw
        if (host) {
          if (host.ready()) {
            await host.handleUserText(frame.text)
            return state
          }
          state.thread.push({ role: "user", text: frame.text })
          state.thread.push({ role: "agent", text: OPENCLAW_OFFLINE_TEXT })
          publish(state)
          return state
        }
        state.thread.push({ role: "user", text: frame.text })
        const spoken = await deps.talk(frame.text, log)
        state.thread.push({ role: "agent", text: spoken })
        publish(state)
        const next = freezePlanOrNull(await deps.plan(frame.text, log, current))
        if (!next) return state
        stopCurrent = true
        await work
        stopCurrent = false
        work = run(next)
        return state
      }
      if (frame.type === "answer" && frame.action === "approve" && current) {
        state.needs = null
        state.homeLine = ""
        allowDanger = true
        stopCurrent = false
        work = run(current)
        return state
      }
      if (frame.type === "answer" && frame.action === "not-now") {
        stopCurrent = true
        state.needs = null
        state.homeLine = ""
        state.phase = "idle"
        state.now = null
        return state
      }
      if (frame.type === "driver") {
        state.driver = frame.who
        if (frame.who === "user") stopCurrent = true
        return state
      }
      return state
    },
  }
}

function freezePlanOrNull(plan: FrozenPlan | null): FrozenPlan | null {
  if (!plan) return null
  return freezePlan(plan)
}
