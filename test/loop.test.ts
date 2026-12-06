import { afterEach, describe, expect, it } from "vitest"
import { HouseLoop, type LoopEvent } from "../src/agent/loop.js"
import { createStatusBoard, type StatusBoard } from "../src/agent/work-status.js"
import type { Planner, PlanResult, Steer } from "../src/agent/planner.js"
import { FakeComputer } from "../src/computer/computer.js"
import {
  CHALLENGE_ATTEMPT_LIMIT,
  COMPUTER_DID_NOT_WAKE,
  MISSION_ABORTED_FOR_NEW,
  MISSION_ABORTED_QUIET,
  MISSION_ABORT_MS,
  ON_IT_MESSAGE,
  STALL_ACTIONS,
  THINKING_PROGRESS,
  THINKING_READING,
  THINKING_REVIEWING,
} from "../src/config.js"
import { createTraceWriter } from "../src/domain/trace.js"
import { blankMission } from "../src/domain/mission.js"
import type { AgentAction, Mission, Step, Verdict } from "../src/domain/types.js"
import { Vault, loadKey, type VaultEntryInput } from "../src/vault/vault.js"
import { randomBytes } from "node:crypto"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { executor, fakeDeps, planner, sampleStep } from "./helpers/loop-fakes.js"

const cleanups: Array<() => void> = []

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

function blankMissionLike(): Mission {
  return {
    ...blankMission("m1", "Open the site and stop when the heading is visible", 2),
    end: "heading visible",
    status: "running",
    steps: [sampleStep()],
  }
}

async function run(
  level: 1 | 2,
  actions: AgentAction[],
  reviews: Verdict[] = [],
  options: {
    pageTextAfterGoto?: string
    events?: LoopEvent[]
    status?: StatusBoard
    onClick?: (computer: FakeComputer) => void
  } = {},
) {
  const deps = fakeDeps({
    level,
    executorActions: actions,
    reviews,
    pageTextAfterGoto: options.pageTextAfterGoto,
    events: options.events,
    status: options.status,
    onClick: options.onClick,
  })
  cleanups.push(deps.cleanup)
  const { computer, planner: plan } = deps
  const order: string[] = []
  const loop = new HouseLoop(deps)
  const wake = computer.wake.bind(computer)
  computer.wake = async () => {
    order.push(loop.mission?.end ? "end-then-wake" : "wake-before-end")
    await wake()
  }
  await loop.acceptMission("Open the site and stop when the heading is visible")
  return { loop, computer, plan, order }
}

async function loopWithVaultLogin(input: {
  login: VaultEntryInput
  pageUrl: string
  actions: AgentAction[]
}) {
  const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
  const computer = new FakeComputer(dir)
  computer.text = "login form"
  computer.currentUrl = input.pageUrl
  const typed: string[] = []
  const typeText = computer.type.bind(computer)
  computer.type = async (text: string) => {
    typed.push(text)
    await typeText(text)
  }
  const events: LoopEvent[] = []
  const vault = new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64")))
  await vault.upsert(input.login)
  const actions = [...input.actions]
  const loop = new HouseLoop({
    planner: planner([]),
    executor: {
      async next() {
        return actions.shift() ?? { type: "done", evidence: "" }
      },
    },
    computer,
    vault,
    level: 2,
    language: "en",
    emit: (event) => events.push(event),
  })
  return { loop, events, typed }
}

async function loopWithPlanner(results: Array<PlanResult | Steer>) {
  const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
  const computer = new FakeComputer(dir)
  computer.text = "login form"
  const events: LoopEvent[] = []
  const vault = new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64")))
  const queue = [...results]
  const loop = new HouseLoop({
    planner: {
      async plan() {
        const result = queue.shift()
        if (result && (result.type === "plan" || result.type === "ask" || result.type === "credentials")) return result
        return { type: "ask", question: "I need a decision." }
      },
      async review() {
        return { type: "approve" }
      },
      async converse() {
        const result = queue.shift()
        if (result && result.type !== "plan" && result.type !== "ask") return result
        return { type: "reply", text: "stub" }
      },
    },
    executor: executor([]),
    computer,
    vault,
    level: 2,
    language: "en",
    emit: (event) => events.push(event),
  })
  return { loop, events, vault }
}

describe("mission loop", () => {
  it("does not fill a saved login on a different site", async () => {
    const { loop, events, typed } = await loopWithVaultLogin({
      login: { name: "Site", website: "other.example", fields: [{ label: "Password", secret: true, value: "pa55" }] },
      pageUrl: "https://example.com/login",
      actions: [{ type: "fill_detail", description: "Site Password" }],
    })
    await loop.acceptMission("Sign in to example.com")
    expect(typed.join("")).not.toContain("pa55")
    expect(events.some((event) => event.type === "credential_request" && event.request !== null)).toBe(true)
  })

  it("saves the end before Chrome wakes, then finishes when the heading is visible", async () => {
    const { loop, computer, plan, order } = await run(2, [
      { type: "goto", url: "https://example.com" },
      { type: "done", evidence: "heading visible" },
    ])
    expect(order[0]).toBe("end-then-wake")
    expect(plan.plans).toBe(1)
    expect(computer.calls).toContain("goto")
    expect(loop.mission?.status).toBe("done")
  })

  it("asks on a level 1 commit and does not click", async () => {
    const { loop, computer, plan } = await run(
      1,
      [{ type: "click", ref: 1, commit: true }],
      [],
      { pageTextAfterGoto: "welcome" },
    )
    expect(plan.reviews).toBe(0)
    expect(computer.calls.filter((call) => call.startsWith("clickRef"))).toEqual([])
    expect(loop.mission?.status).toBe("waiting_on_user")
  })

  it("does not click a second commit", async () => {
    const { computer } = await run(
      2,
      [
        { type: "click", ref: 1, commit: true },
        { type: "click", ref: 1, commit: true },
      ],
      [],
      { pageTextAfterGoto: "welcome" },
    )
    expect(computer.calls.filter((call) => call.startsWith("clickRef"))).toEqual(["clickRef:1"])
  })

  it("clicks a named control and types one character at a time", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const computer = new FakeComputer(dir)
    computer.text = "search page"
    computer.currentUrl = "https://news.example/search"
    computer.controls = [
      { ref: 4, role: "textbox", name: "Search" },
      { ref: 12, role: "link", name: "Israel Iran latest" },
    ]
    const events: LoopEvent[] = []
    const newsPlan: Planner = {
      async plan() {
        return {
          type: "plan",
          end: "dated headlines copied from the page",
          outcome: "read",
          steps: [{ ...sampleStep(), site: "https://news.example/search", doneWhen: "Israel Iran latest" }],
        }
      },
      async review() {
        return { type: "approve" }
      },
      async converse() {
        return { type: "reply" as const, text: "stub" }
      },
    }
    const loop = new HouseLoop({
      planner: newsPlan,
      executor: executor([
        { type: "type", ref: 4, text: "war", commit: false },
        { type: "click", ref: 12, commit: false },
        { type: "done", evidence: "Israel Iran latest" },
      ]),
      computer,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: (event) => events.push(event),
    })
    computer.goto = async () => undefined
    const clickRef = computer.clickRef.bind(computer)
    computer.clickRef = async (ref: number) => {
      await clickRef(ref)
      computer.text = "Israel Iran latest"
    }
    await loop.acceptMission("Fetch latest Israel Iran news")
    expect(computer.calls).toContain("typeRef:4")
    expect(computer.calls).toContain("clickRef:12")
    expect(computer.typedChars).toEqual(["w", "a", "r"])
    expect(loop.mission?.status).toBe("done")
    expect(events.some((event) => event.type === "message" && event.role === "agent" && event.text === "Israel Iran latest")).toBe(true)
  })

  it("retries a paraphrased done once instead of asking the user", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const computer = new FakeComputer(dir)
    computer.text = "Israel and Iran ceasefire talks resume today"
    computer.currentUrl = "https://news.example"
    computer.controls = [{ ref: 1, role: "link", name: "Story" }]
    const loop = new HouseLoop({
      planner: {
        async plan() {
          return {
            type: "plan",
            end: "dated headlines copied from the page",
            outcome: "read",
            steps: [{ ...sampleStep(), doneWhen: "facts copied into chat", site: "https://news.example" }],
          }
        },
        async review() {
          return { type: "approve" }
        },
        async converse() {
          return { type: "reply" as const, text: "stub" }
        },
      },
      executor: executor([
        { type: "done", evidence: "Talks between the countries are underway" },
        { type: "done", evidence: "Israel and Iran ceasefire talks resume today" },
      ]),
      computer,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: () => undefined,
    })
    await loop.acceptMission("news")
    expect(loop.mission?.status).toBe("done")
    expect(loop.mission?.questionReason).toBeNull()
  })

  it("finishes a paraphrased done with page-grounded headlines and does not ask", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const computer = new FakeComputer(dir)
    computer.text =
      "Skip to main content\nIsrael and Iran tensions rise after overnight strikes\nQatar hosts talks on Iran nuclear file\nSubscribe now"
    computer.currentUrl = "https://news.example"
    computer.controls = [{ ref: 3, role: "link", name: "Middle East" }]
    const events: LoopEvent[] = []
    const loop = new HouseLoop({
      planner: {
        async plan() {
          return {
            type: "plan",
            end: "dated headlines about the Israel-Iran war copied from the page",
            outcome: "read",
            steps: [{ ...sampleStep(), doneWhen: "facts in chat", site: "https://news.example" }],
          }
        },
        async review() {
          return { type: "approve" }
        },
        async converse() {
          return { type: "reply" as const, text: "stub" }
        },
      },
      executor: executor([
        {
          type: "done",
          evidence: "Latest Israel-Iran war headlines from Reuters Middle East coverage today.",
        },
      ]),
      computer,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: (event) => events.push(event),
    })
    await loop.acceptMission("Fetch the latest Israel Iran war news")
    expect(loop.mission?.status).toBe("done")
    expect(loop.mission?.questionReason).toBeNull()
    const agent = events.find(
      (event) => event.type === "message" && event.role === "agent" && event.text.includes("Israel and Iran tensions"),
    )
    expect(agent && agent.type === "message" ? agent.text : "").toContain("Israel and Iran tensions")
    expect(agent && agent.type === "message" ? agent.text : "").not.toContain("Latest Israel-Iran")
  })

  it("nudges browse then copy before asking when done stays ungrounded with controls", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const computer = new FakeComputer(dir)
    computer.text = "Recipes for summer pasta\nHow to bake sourdough bread at home this weekend"
    computer.currentUrl = "https://food.example"
    computer.controls = [{ ref: 2, role: "link", name: "More recipes" }]
    const notesSeen: string[] = []
    const loop = new HouseLoop({
      planner: {
        async plan() {
          return {
            type: "plan",
            end: "dated war headlines copied from the page",
            outcome: "read",
            steps: [{ ...sampleStep(), doneWhen: "facts in chat", site: "https://food.example" }],
          }
        },
        async review() {
          return { type: "approve" }
        },
        async converse() {
          return { type: "reply" as const, text: "stub" }
        },
      },
      executor: {
        async next(input) {
          notesSeen.push(...input.notes)
          return {
            type: "done",
            evidence: "Latest Israel-Iran war headlines rewritten from memory.",
          }
        },
      },
      computer,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: () => undefined,
    })
    await loop.acceptMission("Fetch the latest Israel Iran war news")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.questionReason).toBe("verify")
    expect(notesSeen.some((note) => note.includes("Click or scroll"))).toBe(true)
    expect(notesSeen.some((note) => note.includes("Copy headline lines"))).toBe(true)
  })

  it("puts a newer mission at the front while the current one keeps running", async () => {
    const events: LoopEvent[] = []
    const { loop } = await run(2, [{ type: "ask", question: "Which account?", reason: "fact" }], [], {
      pageTextAfterGoto: "welcome",
      events,
    })
    expect(loop.mission?.status).toBe("waiting_on_user")
    let heard = ""
    loop.setBrain(
      {
        async plan() {
          return { type: "plan", end: "heading visible", outcome: "read", steps: [sampleStep()] }
        },
        async review() {
          return { type: "approve" }
        },
        async converse(input) {
          heard = input.message
          return { type: "reply", text: "Use the second account." }
        },
      },
      executor([]),
    )
    await loop.acceptMission("the second account")
    expect(heard).toBe("the second account")
    expect(loop.queue).toEqual([])
    expect(loop.mission?.end).toBe("heading visible")
  })

  it("starts a newer mission immediately and aborts the previous one", async () => {
    const events: LoopEvent[] = []
    const { loop } = await run(2, [{ type: "click", ref: 1 }], [], {
      pageTextAfterGoto: "Performing security verification",
      events,
    })
    const requests: string[] = []
    loop.setBrain(
      {
        async plan({ request }) {
          requests.push(request)
          return {
            type: "plan",
            end: "heading visible",
            outcome: "read",
            steps: [sampleStep()],
          }
        },
        async review() {
          return { type: "approve" }
        },
        async converse() {
          return { type: "start" }
        },
      },
      executor([{ type: "done", evidence: "heading visible" }]),
    )
    await loop.acceptMission("newest waiting")
    expect(requests[0]).toBe("newest waiting")
    expect(loop.queue).toEqual([])
    expect(events.some((event) => event.type === "message" && event.text === MISSION_ABORTED_FOR_NEW)).toBe(true)
    expect(loop.mission?.request).toBe("newest waiting")
  })

  it("asks a clarifying question before writing a plan or waking the browser", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const computer = new FakeComputer(dir)
    const events: LoopEvent[] = []
    const loop = new HouseLoop({
      planner: {
        async plan() {
          return { type: "ask", question: "Which city should I book?" }
        },
        async review() {
          return { type: "approve" }
        },
        async converse() {
          return { type: "reply", text: "stub" }
        },
      },
      executor: executor([]),
      computer,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: (event) => events.push(event),
    })
    await loop.acceptMission("Book a defensive driving course")
    expect(computer.calls).not.toContain("wake")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.question).toBe("Which city should I book?")
    expect(events.some((event) => event.type === "question" && event.question === "Which city should I book?")).toBe(true)
  })

  it("sends the saved thread on a clarify follow-up, not only the latest line", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const thread: Array<{ role: "user" | "agent"; text: string }> = []
    const plans: Array<{ request: string; thread: Array<{ role: "user" | "agent"; text: string }> }> = []
    const loop = new HouseLoop({
      planner: {
        async plan(input) {
          plans.push({ request: input.request, thread: [...(input.thread ?? [])] })
          if (plans.length === 1) return { type: "ask", question: "Which city should I book?" }
          return {
            type: "plan",
            end: "appointment booked",
            outcome: "navigate",
            steps: [sampleStep()],
          }
        },
        async review() {
          return { type: "approve" }
        },
        async converse() {
          return { type: "reply", text: "stub" }
        },
      },
      executor: executor([{ type: "done", evidence: "heading visible" }]),
      computer: new FakeComputer(dir),
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      recentThread: () => [...thread],
      emit: (event) => {
        if (event.type === "message") thread.push({ role: event.role, text: event.text })
        if (event.type === "question") thread.push({ role: "agent", text: event.question })
      },
    })
    await loop.acceptMission("Book a defensive driving course")
    await loop.acceptMission("Tel Aviv")
    expect(plans).toHaveLength(2)
    expect(plans[0]?.request).toBe("Book a defensive driving course")
    expect(plans[1]?.request).toBe("Book a defensive driving course")
    expect(plans[1]?.thread).toEqual([
      { role: "user", text: "Book a defensive driving course" },
      { role: "agent", text: "Which city should I book?" },
      { role: "user", text: "Tel Aviv" },
    ])
    expect(plans[1]?.request.includes("User guidance")).toBe(false)
  })

  it("asks the user after too many replans", async () => {
    const same = { type: "click" as const, ref: 1, commit: false }
    const { loop } = await run(
      2,
      [same, same, same, same, same],
      [
        { type: "replan", steps: [sampleStep()] },
        { type: "replan", steps: [sampleStep()] },
        { type: "replan", steps: [sampleStep()] },
        { type: "replan", steps: [sampleStep()] },
      ],
      { pageTextAfterGoto: "welcome" },
    )
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.questionReason).toBe("verify")
  })

  it("finishes when the end text is already on the page after goto", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const page = new FakeComputer(dir)
    page.text = ""
    page.currentUrl = "about:blank"
    page.controls = [{ ref: 1, role: "button", name: "Go" }]
    const plan = planner([])
    const events: string[] = []
    const auto = new HouseLoop({
      planner: plan,
      executor: executor([{ type: "ask", question: "stuck?", reason: "verify" }]),
      computer: page,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: (event) => {
        if (event.type === "status") events.push(event.status)
      },
    })
    const goto = page.goto.bind(page)
    page.goto = async (url: string) => {
      await goto(url)
      page.text = "heading visible"
    }
    await auto.acceptMission("Open the site and stop when the heading is visible")
    expect(auto.mission?.status).toBe("done")
    expect(events).toContain("done")
  })

  it("rejects an empty replan and keeps the original steps", async () => {
    const empty: Step = {
      id: "bad",
      text: "",
      site: "",
      doneWhen: "",
      commit: false,
      status: "pending",
      pause: false,
      userPause: false,
    }
    const same = { type: "click" as const, ref: 1, commit: false }
    const { loop } = await run(2, [same, same], [{ type: "replan", steps: [empty] }], {
      pageTextAfterGoto: "welcome",
    })
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.mission?.questionReason).toBe("fact")
    expect(loop.mission?.steps[0]?.site).toBe("https://example.com")
    expect(loop.mission?.steps[0]?.text).toBe("Open the site and read the heading")
  })

  it("blocks when the planner throws so a later mission can start", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-loop-"))
    const computer = new FakeComputer(dir)
    computer.text = ""
    const failing: Planner = {
      async plan() {
        throw new Error("planner offline")
      },
      async review() {
        return { type: "approve" }
      },
      async converse() {
        return { type: "reply" as const, text: "stub" }
      },
    }
    const loop = new HouseLoop({
      planner: failing,
      executor: executor([]),
      computer,
      vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: () => undefined,
    })
    await loop.acceptMission("first")
    expect(loop.mission?.status).toBe("blocked")
    const page = new FakeComputer(dir)
    page.text = ""
    page.controls = [{ ref: 1, role: "button", name: "Go" }]
    const goto = page.goto.bind(page)
    page.goto = async (url: string) => {
      await goto(url)
      page.text = "heading visible"
    }
    const second = new HouseLoop({
      planner: planner([]),
      executor: executor([{ type: "ask", question: "no", reason: "verify" }]),
      computer: page,
      vault: new Vault(join(dir, "vault2.json"), loadKey(randomBytes(32).toString("base64"))),
      level: 2,
      language: "en",
      emit: () => undefined,
    })
    await second.acceptMission("second")
    expect(second.mission?.request).toBe("second")
    expect(second.mission?.status).toBe("done")
  })

  it("clicks a Google human check while the agent is still driving", async () => {
    const events: LoopEvent[] = []
    const { loop, computer } = await run(
      2,
      Array.from({ length: CHALLENGE_ATTEMPT_LIMIT }, () => ({ type: "click" as const, ref: 1, commit: false })),
      [],
      {
        pageTextAfterGoto: "Our systems have detected unusual traffic from your computer network",
        events,
      },
    )
    const clicks = computer.calls.filter((call) => call.startsWith("clickRef"))
    expect(clicks).toHaveLength(CHALLENGE_ATTEMPT_LIMIT)
    expect(loop.driver).toBe("user")
    expect(loop.mission?.status).toBe("running")
    expect(events.some((event) => event.type === "thinking" && event.text.includes("Trying"))).toBe(true)
    expect(events.some((event) => event.type === "message" && event.text.includes("https://live.example/view"))).toBe(true)
    expect(events.some((event) => event.type === "driver" && event.driver === "user")).toBe(true)
    const trying = events.findIndex((event) => event.type === "thinking" && event.text.includes("Trying"))
    const handoff = events.findIndex((event) => event.type === "message" && event.text.includes("live view"))
    expect(trying).toBeGreaterThanOrEqual(0)
    expect(handoff).toBeGreaterThan(trying)
  })

  it("hands the browser over only after the security check is still there", async () => {
    const events: LoopEvent[] = []
    const status = createStatusBoard()
    const { loop, computer } = await run(
      2,
      Array.from({ length: CHALLENGE_ATTEMPT_LIMIT + 1 }, () => ({ type: "click" as const, ref: 1, commit: false })),
      [],
      {
        pageTextAfterGoto: "Performing security verification",
        events,
        status,
      },
    )
    expect(loop.driver).toBe("user")
    expect(computer.calls.filter((call) => call.startsWith("clickRef"))).toHaveLength(CHALLENGE_ATTEMPT_LIMIT)
    expect(events.some((event) => event.type === "message" && event.text.includes("https://live.example/view"))).toBe(true)
    expect(status.get()?.challenge).toBe(true)
    expect(status.get()?.phase).toBe("challenge")
  })

})

