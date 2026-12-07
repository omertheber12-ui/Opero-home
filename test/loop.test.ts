import { afterEach, describe, expect, it } from "vitest"
import type { ChatDecision, ConsultInput } from "../src/agent/chat-turn.js"
import { HouseLoop, type LoopEvent } from "../src/agent/loop.js"
import { AgentFrozen } from "../src/computer/computer.js"
import {
  LOOK_FIRST_NOTICE,
  HAND_BACK_NOTICE,
  MODEL_REQUEST_FAILED,
  PERSON_TOOK_SCREEN,
  STATUS_WAITING,
} from "../src/config.js"
import { createStatusBoard } from "../src/agent/work-status.js"
import { fakeDeps, fixedClock } from "./helpers/loop-fakes.js"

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

const questions = (events: LoopEvent[]) => events.filter((event) => event.type === "question")

describe("chat grok", () => {
  it("speaks without waking the browser when the chat does not browse", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      chat: async () => ({ action: "speak", text: "Hello", finish: false }),
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Hi")
    expect(made.computer.runs).toHaveLength(0)
    expect(made.computer.calls).not.toContain("wake")
    expect(loop.mission).toBeNull()
    expect(agentMessages(events)).toEqual(["Hello"])
    expect(questions(events)).toHaveLength(0)
  })

  it("does not post a refusal copied from the thread before a browse", async () => {
    const events: LoopEvent[] = []
    const notices: Array<string | null> = []
    const made = deps({
      events,
      agentOutcomes: [{ message: "Shufersal Deal, 2.1 km" }],
      chat: async (input) => {
        notices.push(input.notice)
        if (input.report) return { action: "speak", text: input.report.message, finish: true }
        if (input.notice) return { action: "browse", task: "Find the nearest supermarkets", text: "Looking." }
        return { action: "speak", text: "I still could not check.", finish: false }
      },
    })
    const loop = new HouseLoop(made)
    loop.loadThread([
      { role: "user", text: "earlier" },
      { role: "agent", text: "I still could not check." },
    ])
    await loop.acceptMission("Check the stores near me")
    expect(notices[0]).toBeNull()
    expect(notices[1]).toBe(LOOK_FIRST_NOTICE)
    expect(made.computer.runs).toHaveLength(1)
    expect(agentMessages(events)).toEqual(["Looking.", "Shufersal Deal, 2.1 km"])
  })

  it("browses once and the chat speaks the report, not a canned line", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events, agentOutcomes: [{ message: "Example Domain" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading on example.com")
    expect(made.computer.runs).toHaveLength(1)
    expect(made.computer.runs[0]!.instruction).toContain("Task: Read the heading on example.com")
    expect(loop.mission?.status).toBe("done")
    expect(agentMessages(events)).toEqual(["Example Domain"])
    expect(questions(events)).toHaveLength(0)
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
    expect(agentMessages(events)).toEqual(["Signed in with [secret]"])
    expect(JSON.stringify(events)).not.toContain("pa55word")
  })

  it("a question is a chat line and the mission waits", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      agentOutcomes: [{ success: false, message: "I need the one-time code from your phone." }],
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Sign in")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.question).toBeNull()
    expect(agentMessages(events)).toEqual(["I need the one-time code from your phone."])
    expect(questions(events)).toHaveLength(0)
  })

  it("keeps the spoken reply out of the computer status", async () => {
    const events: LoopEvent[] = []
    const status = createStatusBoard()
    const reply = "האתר של רמי לוי עצמו נחסם, אז המחירים הם מ־pricez.co.il"
    const made = deps({
      events,
      status,
      agentOutcomes: [{ message: "partial prices" }],
      chat: async (input) => input.report
        ? { action: "speak", text: reply, finish: false }
        : { action: "browse", task: "Compare the basket", text: "" },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Compare prices")
    expect(agentMessages(events)).toContain(reply)
    expect(status.get()).toMatchObject({ phase: "waiting", detail: STATUS_WAITING })
    expect(status.get()?.detail).not.toBe(reply)
  })

  it("a thrown browser comes back as a report and the chat speaks", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      agentOutcomes: [{ error: "session lost" }],
      chat: async (input) => input.report
        ? { action: "speak", text: "The browser stopped.", finish: false }
        : { action: "browse", task: "Read the heading", text: "" },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(agentMessages(events)).toEqual(["The browser stopped."])
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.question).toBeNull()
  })

  it("stops the browse when the person takes the screen and the chat hears it", async () => {
    const events: LoopEvent[] = []
    const made = deps({ events })
    const loop = new HouseLoop(made)
    made.computer.run = async () => {
      loop.setDriver("user")
      throw new AgentFrozen()
    }
    await loop.acceptMission("Read the heading")
    expect(loop.driver).toBe("user")
    expect(agentMessages(events)).toEqual([PERSON_TOOK_SCREEN])
    expect(questions(events)).toHaveLength(0)
  })

  it("rejects a done report by browsing again", async () => {
    const made = deps({
      agentOutcomes: [{ message: "a heading" }, { message: "the date too" }],
      chat: async (input) => {
        if (!input.report) return { action: "browse", task: "Read the heading", text: "" }
        if (input.report.message === "a heading") return { action: "browse", task: "Also read the date", text: "" }
        return { action: "speak", text: input.report.message, finish: true }
      },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading and the date")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.runs[1]!.instruction).toContain("Task: Also read the date")
    expect(made.computer.runs[1]!.instruction).toContain("Last report (done): a heading")
    expect(loop.mission?.status).toBe("done")
  })

  it("a line that arrives during a browse is on the thread for the next decision", async () => {
    const made = deps({
      agentOutcomes: [{ message: "first" }, { message: "second" }],
      chat: async (input) => {
        if (!input.report) return { action: "browse", task: "Read the heading", text: "" }
        const added = input.thread.some((line) => line.text === "Also check the price")
        if (added && input.report.message === "first") return { action: "browse", task: "Also check the price", text: "" }
        return { action: "speak", text: input.report.message, finish: true }
      },
    })
    const loop = new HouseLoop(made)
    const play = made.computer.run.bind(made.computer)
    made.computer.run = async (instruction, variables, onStep) => {
      if (made.computer.runs.length === 0) await loop.acceptMission("Also check the price")
      return play(instruction, variables, onStep)
    }
    await loop.acceptMission("Read the heading")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.runs[1]!.instruction).toContain("Task: Also check the price")
  })

  it("keeps browsing when the chat asks again", async () => {
    const events: LoopEvent[] = []
    let browses = 0
    const made = deps({
      events,
      agentOutcomes: Array.from({ length: 4 }, () => ({ timedOut: true, message: "" })),
      chat: async (input): Promise<ChatDecision> => {
        if (!input.report || input.report.status === "continue") {
          browses += 1
          if (browses <= 4) return { action: "browse", task: "Read the heading", text: "" }
        }
        return { action: "speak", text: "still going", finish: false }
      },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(made.computer.runs).toHaveLength(4)
    expect(browses).toBe(5)
    expect(agentMessages(events)).toEqual(["still going"])
    expect(loop.mission?.status).toBe("waiting_on_user")
  })

  it("finish writes no line of its own", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      chat: async (input) => input.report
        ? { action: "speak", text: "", finish: true }
        : { action: "browse", task: "Read the heading", text: "" },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(loop.mission?.status).toBe("done")
    expect(agentMessages(events)).toEqual([])
  })

  it("says the model failed when the chat call throws and does not finish the mission", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      chat: async () => { throw new Error("down") },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Hi")
    expect(agentMessages(events)).toEqual([MODEL_REQUEST_FAILED])
    expect(loop.mission?.status).not.toBe("done")
  })

  it("hand-back is a notice on the next chat decision", async () => {
    const notices: Array<string | null> = []
    const made = deps({
      chat: async (input: ConsultInput) => {
        notices.push(input.notice)
        if (!input.report) return { action: "browse", task: "Read the heading", text: "" }
        return { action: "speak", text: "paused", finish: false }
      },
    })
    const loop = new HouseLoop(made)
    made.computer.run = async () => {
      loop.setDriver("user")
      throw new AgentFrozen()
    }
    await loop.acceptMission("Read the heading")
    loop.setDriver("agent")
    await loop.resume()
    expect(notices).toContain(HAND_BACK_NOTICE)
  })

  it("queues one cloud round and finishes on the step that gets a done report", async () => {
    let scheduled = 0
    const made = deps({ schedule: () => { scheduled += 1 }, agentOutcomes: [{ message: "done" }] })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(scheduled).toBe(1)
    expect(made.computer.runs).toHaveLength(0)
    expect(await loop.step()).toBe("stop")
    expect(made.computer.runs).toHaveLength(1)
    expect(loop.mission?.status).toBe("done")
    expect(loop.roundIsScheduled).toBe(false)
  })

  it("defers a second browse to the next cloud step", async () => {
    const made = deps({
      schedule: () => undefined,
      agentOutcomes: [{ timedOut: true, message: "" }, { message: "done" }],
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Read the heading")
    expect(await loop.step()).toBe("again")
    expect(made.computer.runs).toHaveLength(1)
    expect(loop.mission?.status).toBe("running")
    expect(await loop.step()).toBe("stop")
    expect(made.computer.runs).toHaveLength(2)
    expect(loop.mission?.status).toBe("done")
  })

  it("runs the same task again after a country wall", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      agentOutcomes: [{ status: "blocked", blocker: "country", message: "open in selected countries only" }],
      chat: async (input) => {
        if (!input.report) return { action: "browse", task: "Check Shufersal", text: "" }
        if (input.report.status === "blocked") return { action: "browse", task: "Check Shufersal", text: "" }
        return { action: "speak", text: input.report.message, finish: false }
      },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Check Shufersal")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.calls).not.toContain("close")
    expect(agentMessages(events)).toEqual(["heading visible"])
  })

  it("reopens once through a new country and ignores a second country", async () => {
    const events: LoopEvent[] = []
    const made = deps({
      events,
      agentOutcomes: [
        { status: "blocked", blocker: "country", message: "open in selected countries only" },
        { status: "done", message: "delivery is 20" },
      ],
      chat: async (input) => {
        if (!input.report) return { action: "browse", task: "Check Shufersal", text: "" }
        if (input.report.status === "blocked") return { action: "browse", task: "Check Shufersal", text: "", country: "IL" }
        if (input.report.message === "delivery is 20") return { action: "browse", task: "Check Shufersal", text: "", country: "US" }
        return { action: "speak", text: input.report?.message ?? "", finish: false }
      },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Which supermarkets deliver")
    expect(made.computer.runs).toHaveLength(3)
    expect(made.computer.calls.filter((call) => call === "close")).toEqual(["close"])
    expect(made.computer.calls).toContain("exit:IL")
    expect(made.computer.calls).not.toContain("exit:US")
    expect(agentMessages(events)).toEqual(["heading visible"])
    expect(loop.mission?.status).toBe("waiting_on_user")
  })

  it("runs the same task again after a cut-off look", async () => {
    const made = deps({
      agentOutcomes: [
        { status: "continue", ended: "budget", message: "partial" },
        { status: "done", message: "fees" },
      ],
      chat: async (input) => {
        if (!input.report) return { action: "browse", task: "Check Shufersal", text: "" }
        if (input.report.status === "continue" && input.report.ended) return { action: "browse", task: "Check Shufersal", text: "" }
        return { action: "speak", text: input.report.message, finish: true }
      },
    })
    const loop = new HouseLoop(made)
    await loop.acceptMission("Check delivery fees")
    expect(made.computer.runs).toHaveLength(2)
    expect(made.computer.runs[1]!.instruction).toContain("Task: Check Shufersal")
    expect(loop.mission?.status).toBe("done")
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
      ["continues", "driver", "exitChanged", "exitCountry", "holdForPerson", "id", "language", "lastActivityMs", "lastTask", "level", "mission", "notes", "notice", "pendingCountry", "pendingLine", "pendingTask", "repeatRefused", "report", "reportFresh", "roundScheduled", "signInBrowse", "v"],
    )
  })
})
