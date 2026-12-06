import { afterEach, describe, expect, it } from "vitest"
import { HouseLoop, type LoopEvent } from "../src/agent/loop.js"
import { AgentFrozen } from "../src/computer/computer.js"
import {
  AGENT_CONTINUE_NOTE,
  AGENT_FAILED_PREFIX,
  AGENT_MAX_CONTINUES,
  AGENT_NOTES_CAP,
  AGENT_STUCK_QUESTION,
} from "../src/config.js"
import { fakeDeps, fixedClock, timedOutRun } from "./helpers/loop-fakes.js"

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

function deps(options: Parameters<typeof fakeDeps>[0] = {}) {
  const made = fakeDeps(options)
  cleanups.push(made.cleanup)
  return made
}

const agentMessages = (events: LoopEvent[]) =>
  events.filter((event) => event.type === "message" && event.role === "agent").map((event) => (event.type === "message" ? event.text : ""))

describe("mission loop on Stagehand observe, act, and extract", () => {
  it("hands the person's line to one round and finishes with the extracted reply", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ message: "Example Domain" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading on example.com")
    expect(made.computer.calls).toEqual(["wake", "observe", "act", "extract"])
    const run = made.computer.runs[0]!
    expect(run.instruction).toContain("Task: Read the heading on example.com")
    expect(loop.mission?.status).toBe("done")
    expect(agentMessages(events)).toEqual(["I'm on it.", "Example Domain"])
  })

  it("passes saved details as variables and keeps the values out of the instruction and chat", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ message: "Signed in with pa55word" }] })
    await made.vault.upsert({ name: "Site", website: "example.com", fields: [{ label: "Password", secret: true, value: "pa55word" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Sign in to example.com")
    const run = made.computer.runs[0]!
    expect(run.variables.detail_1_1?.value).toBe("pa55word")
    expect(run.instruction).toContain("%detail_1_1%")
    expect(run.instruction).not.toContain("pa55word")
    expect(agentMessages(events)).toContain("Signed in with [secret]")
    expect(JSON.stringify(events)).not.toContain("pa55word")
  })

  it("asks in the agent's own words when it could not finish", async () => {
    const made = deps({ agentOutcomes: [{ success: false, message: "I need the one-time code from your phone." }, { completed: false, message: "" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Sign in")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.questionReason).toBe("verify")
    expect(loop.mission?.question).toBe("I need the one-time code from your phone.")
    await loop.acceptMission("Try again")
    expect(loop.mission?.question).toBe(AGENT_STUCK_QUESTION)
  })

  it("asks as a machine problem when the agent throws", async () => {
    const made = deps({ agentOutcomes: [{ error: "session lost" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(loop.mission?.questionReason).toBe("machine")
    expect(loop.mission?.question).toBe(`${AGENT_FAILED_PREFIX}session lost`)
  })

  it("stops quietly when the person takes the screen mid-run", async () => {
    const made = deps()
    const loop = new HouseLoop(made)
    made.computer.observe = async () => {
      loop.setDriver("user")
      throw new AgentFrozen()
    }
    await loop.acceptMission("Read the heading")
    expect(loop.driver).toBe("user")
    expect(loop.mission?.status).toBe("running")
    expect(loop.mission?.question).toBeNull()
  })

  it("an answer to a waiting mission starts a new run that carries the question and the answer", async () => {
    const made = deps({ agentOutcomes: [{ success: false, message: "Which account?" }, { message: "Balance 12" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read my balance")
    await loop.acceptMission("The personal one")
    expect(made.computer.runs).toHaveLength(2)
    const second = made.computer.runs[1]!.instruction
    expect(second).toContain("Task: Read my balance")
    expect(second).toContain("You asked: Which account?. The person answered: The personal one")
    expect(loop.mission?.status).toBe("done")
    expect(loop.mission?.id).toBe("m1")
  })

  it("a line that arrives during a run goes into the next run's instruction", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ message: "first" }, { message: "second" }] })
    const loop = new HouseLoop(made)
    const play = made.computer.observe.bind(made.computer)
    made.computer.observe = async (instruction, variables) => {
      if (made.computer.runs.length === 0) await loop.acceptMission("Also check the price")
      return play(instruction, variables)
    }
    await loop.acceptMission("Read the heading")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.runs[1]!.instruction).toContain("The person added: Also check the price")
    expect(agentMessages(events)).not.toContain("first")
    expect(agentMessages(events)).toContain("second")
  })

  it("continues with another round when the page is not finished", async () => {
    const made = deps({ agentOutcomes: [timedOutRun(), { message: "done" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.runs[1]!.instruction).toContain(AGENT_CONTINUE_NOTE)
    expect(loop.mission?.status).toBe("done")
  })

  it("asks the person after too many unfinished rounds in a row", async () => {
    const made = deps({ agentOutcomes: Array.from({ length: 10 }, timedOutRun) })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(made.computer.runs).toHaveLength(AGENT_MAX_CONTINUES + 1)
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.question).toBe(AGENT_STUCK_QUESTION)
    expect(loop.mission?.questionReason).toBe("verify")
  })

  it("queues one cloud round per observe", async () => {
    let scheduled = 0
    const made = deps({ schedule: () => { scheduled += 1 }, agentOutcomes: [timedOutRun(), { message: "done" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(scheduled).toBe(1)
    expect(made.computer.runs).toHaveLength(0)
    expect(await loop.step()).toBe("again")
    expect(loop.roundIsScheduled).toBe(true)
    expect(await loop.step()).toBe("stop")
    expect(made.computer.runs).toHaveLength(2)
    expect(loop.mission?.status).toBe("done")
    expect(scheduled).toBe(1)
  })

  it("keeps only the last few notes", async () => {
    const made = deps({ agentOutcomes: Array.from({ length: 8 }, () => ({ success: false, message: "More?" })) })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    for (let i = 1; i <= 7; i++) await loop.acceptMission(`answer ${i}`)
    expect(loop.notes).toHaveLength(AGENT_NOTES_CAP)
    expect(loop.notes.at(-1)).toContain("answer 7")
    expect(made.computer.runs.at(-1)!.instruction).not.toContain("answer 2")
  })

  it("restores a snapshot saved by an older house, ignoring the fields it no longer has", () => {
    const made = deps({ now: fixedClock })
    const loop = new HouseLoop(made)
    loop.restore({
      v: 1,
      notes: ["kept"],
      pendingCredential: { id: "c1" },
      queue: ["later"],
      carryNotes: ["old"],
    } as never)
    expect(loop.notes).toEqual(["kept"])
    expect(Object.keys(loop.snapshot()).sort()).toEqual(
      ["continues", "driver", "id", "language", "lastActivityMs", "level", "mission", "notes", "pendingLine", "roundScheduled", "v"],
    )
  })
})

describe("mission loop when the computer runs itself", () => {
  it("finishes from run and does not observe, act, or extract", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events })
    made.computer.run = async (instruction, _variables, onStep) => {
      expect(instruction).toContain("Task: Read the heading")
      onStep({ tool: "browser_snapshot", text: "Using browser_snapshot…", success: true })
      return { status: "done", message: "Example Domain" }
    }
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(made.computer.calls).toEqual(["wake"])
    expect(loop.mission?.status).toBe("done")
    expect(agentMessages(events)).toEqual(["I'm on it.", "Example Domain"])
    expect(events.some((event) => event.type === "thinking" && event.text.includes("browser_snapshot"))).toBe(true)
  })
})
