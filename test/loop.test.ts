import { afterEach, describe, expect, it } from "vitest"
import { HouseLoop, type LoopEvent } from "../src/agent/loop.js"
import { createStatusBoard } from "../src/agent/work-status.js"
import type { Planner } from "../src/agent/planner.js"
import { AgentFrozen, type AgentOutcome, type AgentRun } from "../src/computer/computer.js"
import {
  AGENT_FAILED_PREFIX,
  AGENT_MAX_STEPS,
  AGENT_STUCK_QUESTION,
  MISSION_ABORTED_FOR_NEW,
} from "../src/config.js"
import { createTraceWriter } from "../src/domain/trace.js"
import type { Step } from "../src/domain/types.js"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fakeDeps, sampleStep } from "./helpers/loop-fakes.js"

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

function deps(options: Parameters<typeof fakeDeps>[0] = {}) {
  const made = fakeDeps(options)
  cleanups.push(made.cleanup)
  return made
}

const twoSteps = (): Step[] => [
  sampleStep(),
  { ...sampleStep(), id: "s2", text: "Open the first story", doneWhen: "story text visible" },
]

const agentMessages = (events: LoopEvent[]) =>
  events.filter((event) => event.type === "message" && event.role === "agent").map((event) => (event.type === "message" ? event.text : ""))

describe("mission loop on Stagehand's agent", () => {
  it("plans, opens the step's site, runs the agent, and finishes with its reply", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ message: "Example Domain" }] })
    const order: string[] = []
    const loop = new HouseLoop(made)
    const wake = made.computer.wake.bind(made.computer)
    made.computer.wake = async () => {
      order.push(loop.mission?.end ? "end-then-wake" : "wake-before-end")
      await wake()
    }
    await loop.acceptMission("Read the heading on example.com")
    expect(order[0]).toBe("end-then-wake")
    expect(made.planner.plans).toBe(1)
    expect(made.computer.calls).toEqual(["wake", "wake", "goto", "runAgent"])
    expect(made.computer.currentUrl).toBe("https://example.com")
    expect(loop.mission?.status).toBe("done")
    expect(agentMessages(events)).toContain("Example Domain")
  })

  it("tells the agent the step, the finish line, and the notes", async () => {
    const made = deps()
    const loop = new HouseLoop(made)
    loop.notes.push("Prefer the English page")
    await loop.acceptMission("Read the heading")
    const run = made.computer.runs[0]!
    expect(run.instruction).toContain("Step 1 of 1: Open the site and read the heading")
    expect(run.instruction).toContain("This step is finished when: heading visible")
    expect(run.maxSteps).toBeLessThanOrEqual(AGENT_MAX_STEPS)
  })

  it("passes saved details as variables and keeps the values out of the instruction and chat", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ message: "Signed in with pa55word" }] })
    await made.vault.upsert({
      name: "Site",
      website: "example.com",
      fields: [{ label: "Password", secret: true, value: "pa55word" }],
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Sign in to example.com")
    const run = made.computer.runs[0]!
    expect(run.variables.detail_1_1?.value).toBe("pa55word")
    expect(run.instruction).toContain("%detail_1_1%")
    expect(run.instruction).not.toContain("pa55word")
    expect(agentMessages(events).join("\n")).not.toContain("pa55word")
    expect(agentMessages(events)).toContain("Signed in with [secret]")
  })

  it("runs one agent per plan step and finishes after the last", async () => {
    const made = deps({ steps: twoSteps, agentOutcomes: [{ message: "heading" }, { message: "story" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the first story")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.runs[1]!.instruction).toContain("Step 2 of 2: Open the first story")
    expect(loop.mission?.status).toBe("done")
  })

  it("queues one cloud round per step", async () => {
    let scheduled = 0
    const made = deps({ steps: twoSteps, schedule: () => { scheduled += 1 } })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the first story")
    expect(scheduled).toBe(1)
    expect(made.computer.runs).toHaveLength(0)
    expect(await loop.step()).toBe("again")
    expect(loop.mission?.steps.map((step) => step.status)).toEqual(["done", "pending"])
    expect(await loop.step()).toBe("stop")
    expect(loop.mission?.status).toBe("done")
    expect(made.computer.runs).toHaveLength(2)
  })

  it("asks with the agent's own words when it could not finish", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ success: false, message: "I need the one-time code from your phone." }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Sign in")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.questionReason).toBe("verify")
    expect(loop.mission?.question).toBe("I need the one-time code from your phone.")
  })

  it("asks the stuck question when the agent ran out of steps with nothing to say", async () => {
    const made = deps({ agentOutcomes: [{ completed: false, message: "" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(loop.mission?.question).toBe(AGENT_STUCK_QUESTION)
  })

  it("asks as a machine problem when the agent throws", async () => {
    const made = deps()
    made.computer.runAgent = async () => {
      throw new Error("session lost")
    }
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(loop.mission?.questionReason).toBe("machine")
    expect(loop.mission?.question).toBe(`${AGENT_FAILED_PREFIX}session lost`)
  })

  it("stops quietly when the person takes the screen mid-run", async () => {
    const made = deps()
    const loop = new HouseLoop(made)
    made.computer.runAgent = async () => {
      loop.setDriver("user")
      throw new AgentFrozen()
    }
    await loop.acceptMission("Read the heading")
    expect(loop.driver).toBe("user")
    expect(loop.mission?.status).toBe("running")
    expect(loop.mission?.question).toBeNull()
  })

  it("hands the browser over when a human check is on the page after the run", async () => {
    const events: LoopEvent[] = []
    const status = createStatusBoard()
    const made = deps({ events, status, pageTextAfterGoto: "Performing security verification" })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(loop.driver).toBe("user")
    expect(loop.mission?.status).toBe("running")
    expect(agentMessages(events).some((text) => text.includes("https://live.example/view"))).toBe(true)
    expect(status.get()?.phase).toBe("challenge")
  })

  it("counts each agent step and shows it as thinking", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ steps: 3 }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(loop.mission?.modelCalls).toBe(1 + 3)
    expect(events.filter((event) => event.type === "thinking" && event.text === "Using act…")).toHaveLength(3)
  })

  it("never gives the agent more steps than the mission budget has left", async () => {
    const made = deps()
    const loop = new HouseLoop(made)
    const seen: number[] = []
    made.computer.runAgent = async (run: AgentRun): Promise<AgentOutcome> => {
      seen.push(run.maxSteps)
      return { completed: true, success: true, message: "", steps: 0, url: "" }
    }
    await loop.acceptMission("Read the heading")
    expect(seen[0]).toBe(AGENT_MAX_STEPS)
    expect(loop.mission!.budget - loop.mission!.modelCalls).toBeGreaterThanOrEqual(seen[0]!)
  })

  it("writes agent steps and results to the trace without the secret", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-trace-"))
    const made = deps({ agentOutcomes: [{ steps: 1, message: "done" }] })
    await made.vault.upsert({ name: "Site", website: "example.com", fields: [{ label: "Password", secret: true, value: "pa55word" }] })
    made.computer.runAgent = async (run) => {
      run.onStep({ tool: "type", detail: '{"text":"pa55word"}', reasoning: "typing pa55word" })
      return { completed: true, success: true, message: "done", steps: 1, url: "https://example.com" }
    }
    const loop = new HouseLoop({ ...made, trace: createTraceWriter(dir) })
    await loop.acceptMission("Sign in")
    await new Promise((resolve) => setTimeout(resolve, 20))
    const text = await readFile(join(dir, "traces", `${loop.mission!.id}.jsonl`), "utf8")
    const kinds = text.trim().split("\n").map((line) => JSON.parse(line).kind)
    expect(kinds).toEqual(expect.arrayContaining(["plan", "agent_step", "agent_result", "completion"]))
    expect(text).not.toContain("pa55word")
  })

  it("asks a clarifying question before writing a plan or waking the browser", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events })
    const asking: Planner = {
      async plan() {
        return { type: "ask", question: "Which city should I book?" }
      },
      async converse() {
        return { type: "reply", text: "stub" }
      },
    }
    const loop = new HouseLoop({ ...made, planner: asking })
    await loop.acceptMission("Book a defensive driving course")
    expect(made.computer.calls).not.toContain("wake")
    expect(loop.mission?.question).toBe("Which city should I book?")
  })

  it("sends the saved thread on a clarify follow-up, not only the latest line", async () => {
    const thread: Array<{ role: "user" | "agent"; text: string }> = []
    const plans: Array<{ request: string; thread: Array<{ role: "user" | "agent"; text: string }> }> = []
    const made = deps()
    const loop = new HouseLoop({
      ...made,
      planner: {
        async plan(input) {
          plans.push({ request: input.request, thread: [...(input.thread ?? [])] })
          if (plans.length === 1) return { type: "ask", question: "Which city should I book?" }
          return { type: "plan", end: "appointment booked", outcome: "navigate", steps: [sampleStep()] }
        },
        async converse() {
          return { type: "reply", text: "stub" }
        },
      },
      recentThread: () => [...thread],
      emit: (event) => {
        if (event.type === "message") thread.push({ role: event.role, text: event.text })
        if (event.type === "question") thread.push({ role: "agent", text: event.question })
      },
    })
    await loop.acceptMission("Book a defensive driving course")
    await loop.acceptMission("Tel Aviv")
    expect(plans[1]?.request).toBe("Book a defensive driving course")
    expect(plans[1]?.thread).toEqual([
      { role: "user", text: "Book a defensive driving course" },
      { role: "agent", text: "Which city should I book?" },
      { role: "user", text: "Tel Aviv" },
    ])
  })

  it("starts a newer mission immediately and aborts the previous one", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ success: false, message: "Which account?" }] })
    const requests: string[] = []
    const loop = new HouseLoop({
      ...made,
      planner: {
        async plan({ request }) {
          requests.push(request)
          return { type: "plan", end: "heading visible", outcome: "read", steps: [sampleStep()] }
        },
        async converse() {
          return { type: "start" }
        },
      },
    })
    await loop.acceptMission("first")
    expect(loop.mission?.status).toBe("waiting_on_user")
    await loop.acceptMission("newest")
    expect(requests).toEqual(["first", "newest"])
    expect(agentMessages(events)).toContain(MISSION_ABORTED_FOR_NEW)
    expect(loop.mission?.request).toBe("newest")
  })

  it("blocks when the planner throws so a later mission can start", async () => {
    const made = deps()
    let fail = true
    const loop = new HouseLoop({
      ...made,
      planner: {
        async plan() {
          if (fail) throw new Error("planner offline")
          return { type: "plan", end: "heading visible", outcome: "read", steps: [sampleStep()] }
        },
        async converse() {
          return { type: "reply", text: "stub" }
        },
      },
    })
    await loop.acceptMission("first")
    expect(loop.mission?.status).toBe("blocked")
    fail = false
    await loop.acceptMission("second")
    expect(loop.mission?.request).toBe("second")
    expect(loop.mission?.status).toBe("done")
  })

  it("does not reopen the site when the browser is already on a page", async () => {
    const made = deps()
    made.computer.currentUrl = "https://example.com/already"
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(made.computer.calls).not.toContain("goto")
    expect(made.computer.runs).toHaveLength(1)
  })
})
