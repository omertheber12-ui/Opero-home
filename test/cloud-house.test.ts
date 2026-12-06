import { afterEach, describe, expect, it, vi } from "vitest"
import { memoryStore, type CloudStore } from "../src/cloud/store.js"
import { memoryScheduler, type StepMessage } from "../src/cloud/queue.js"
import {
  CONVERSATION_MESSAGES_CAP,
  DETACH_TIMEOUT_MS,
  GRACE_RETRY_MS,
  LOST_ROUND_MS,
  RECOVER_THROTTLE_MS,
  RESET_MESSAGE,
  WORK_STATUS_KEY,
  kick,
  recoverIfStale,
  runStep,
  type CloudEnv,
  type CloudState,
} from "../src/cloud/house.js"
import { openStagehand } from "../src/computer/stagehand-computer.js"
import { GRACE_MS } from "../src/domain/grace.js"
import { MISSION_ABORT_MS, SAVED_LIST_CAP } from "../src/config.js"
import type { Step } from "../src/domain/types.js"
import { CloudFakeComputer, fakeSessionPort, fakeStagehand } from "./helpers/cloud-fakes.js"
import { fakeBrain, sampleStep } from "./helpers/loop-fakes.js"

type Env = CloudEnv & {
  scheduler: ReturnType<typeof memoryScheduler>
  computer: CloudFakeComputer
  /** How many agent runs (one per plan step) happened, across all calls. */
  runs: () => number
}

function env(steps: () => Step[] = () => [sampleStep()], store: CloudStore = memoryStore()): Env {
  const computer = new CloudFakeComputer("/tmp/x")
  computer.text = "plan ready"
  return {
    store,
    scheduler: memoryScheduler(),
    computer,
    makeComputer: async () => computer,
    brain: () => fakeBrain(steps),
    now: () => 1_000,
    runs: () => computer.runs.length,
  }
}

const rounds = (e: Env) => e.scheduler.sent.filter((m) => m.kind === "round")
const lastRound = (e: Env) => rounds(e).at(-1) as StepMessage & { delayMs: number }
const graces = (e: Env) => e.scheduler.sent.filter((m) => m.kind === "grace")
const closed = (e: Env) => e.computer.calls.filter((c) => c.startsWith("close"))

/** Change the stored state as the lock holder would. */
async function editState(store: CloudStore, edit: (state: CloudState) => void): Promise<void> {
  const token = (await store.lock(1_000))!
  const state = (await store.loadState<CloudState>())!
  edit(state)
  expect(await store.saveState(state, token)).toBe(true)
  await store.unlock(token)
}

const twoSteps = (): Step[] => [sampleStep(), { ...sampleStep(), id: "s2", text: "Read the first story" }]

describe("cloud house", () => {
  it("a mission sent through the inbox is planned and a round is queued", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    expect(rounds(e)).toEqual([{ kind: "round", roundId: 1, delayMs: 0 }])
    const { events } = await e.store.eventsAfter(0)
    expect(events.map((x) => x.event.type)).toContain("plan")
    const state = await e.store.loadState<CloudState>()
    expect(state?.roundId).toBe(1)
    expect(state?.lastRoundQueuedAt).toBe(1_000)
    expect(state?.loop.roundScheduled).toBe(true)
    expect(state?.conversation.messages.map((m) => m.text)).toContain("check example")
  })

  it("runStep runs one round at a time, saves state, and finishes the mission", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    // Round 1 opens the step's site and runs the agent; the plan has one step, so it finishes.
    await runStep(e, lastRound(e))
    expect(e.runs()).toBe(1)
    expect(e.computer.calls).toContain("goto")
    const state = await e.store.loadState<CloudState>()
    expect(state?.loop.mission?.status).toBe("done")
    expect(state?.loop.roundScheduled).toBe(false)
    expect(state?.lastRoundQueuedAt).toBeNull()
    expect(e.computer.calls).toContain("detach")
    expect(rounds(e)).toHaveLength(1)
  })

  it("a two-step plan runs one agent per round", async () => {
    const e = env(twoSteps)
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await kick(e)
    await runStep(e, lastRound(e))
    expect(e.runs()).toBe(1)
    expect((await e.store.loadState<CloudState>())?.loop.mission?.status).toBe("running")
    expect(rounds(e)).toHaveLength(2)
    await runStep(e, lastRound(e))
    expect(e.runs()).toBe(2)
    expect((await e.store.loadState<CloudState>())?.loop.mission?.status).toBe("done")
  })

  it("when the lock is held, kick leaves the inbox and runStep re-queues itself", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    expect(e.scheduler.sent).toEqual([{ kind: "kick", attempt: 1, delayMs: 2000 }])
    expect(await e.store.drainInbox()).toEqual([{ type: "mission", text: "x" }])
    await runStep(e, { kind: "round", roundId: 7 })
    expect(e.scheduler.sent.at(-1)).toEqual({ kind: "round", roundId: 7, attempt: 1, delayMs: 2000 })
    await e.store.unlock(token!)
  })

  it("a queued kick processes the inbox once the house is free", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "check example" })
    await runStep(e, { kind: "kick" })
    expect(rounds(e)).toEqual([{ kind: "round", roundId: 1, delayMs: 0 }])
  })

  it("a chat line during a running mission is processed at the next round", async () => {
    const e = env(twoSteps)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await e.store.pushInbox({ type: "steer", text: "also check the price" })
    await runStep(e, lastRound(e))
    const { events } = await e.store.eventsAfter(0)
    expect(events.some((x) => x.event.type === "message" && x.event.text === "also check the price")).toBe(true)
  })

  it("grace check releases the stored cloud session after the quiet period, without waking", async () => {
    const e = env()
    const f = fakeSessionPort()
    const cloud = { ...e, makeComputer: () => openStagehand("/tmp/opero-test-unused", { apiKey: "k", session: f.port, create: fakeStagehand().create }) }
    await kick(cloud) // saves state with lastActivityMs = 1_000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...cloud, now: () => 1_000 + 11 * 60_000 }, { kind: "grace" })
    expect(f.storedReleases()).toBe(1)
    expect(f.opens()).toBe(0)
    // a grace check must not queue another grace check (no endless 10-minute loop)
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBeNull()
  })

  it("a grace check inside the window keeps the browser and queues nothing", async () => {
    const e = env()
    await kick(e)
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => 1_000 + 5 * 60_000 }, { kind: "grace" })
    expect(closed(e)).toEqual([])
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([])
  })

  it("a grace check that finds the house busy re-queues itself once", async () => {
    const e = env()
    const token = await e.store.lock(60_000)
    await runStep(e, { kind: "grace" })
    expect(e.scheduler.sent).toEqual([{ kind: "grace", retry: true, delayMs: GRACE_RETRY_MS }])
    await runStep(e, { kind: "grace", retry: true })
    expect(e.scheduler.sent).toHaveLength(1)
    await e.store.unlock(token!)
  })

  it("a grace check keeps the browser while a mission is running and re-arms past the abort time", async () => {
    const e = env(twoSteps)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    const now = 1_000 + 11 * 60_000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => now }, { kind: "grace" })
    expect(closed(e)).toEqual([])
    const due = 1_000 + MISSION_ABORT_MS + 1000
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "grace", delayMs: due - now }])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBe(due)
  })

  it("sends a grace only when none is pending at or after the new deadline", async () => {
    const e = env()
    await kick(e)
    await kick(e) // no new activity: the pending grace covers it
    expect(graces(e)).toEqual([{ kind: "grace", delayMs: GRACE_MS + 1000 }])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBe(1_000 + GRACE_MS + 1000)
  })

  it("a grace whose deadline moved later re-arms to the real deadline and does not close", async () => {
    const e = env()
    await kick(e)
    await editState(e.store, (state) => {
      state.lastActivityMs = 300_000 // activity after that grace was queued
    })
    const now = 1_000 + GRACE_MS + 1000
    const sentBefore = e.scheduler.sent.length
    await runStep({ ...e, now: () => now }, { kind: "grace" })
    expect(closed(e)).toEqual([])
    const due = 300_000 + GRACE_MS + 1000
    expect(e.scheduler.sent.slice(sentBefore)).toEqual([{ kind: "grace", delayMs: due - now }])
    expect((await e.store.loadState<CloudState>())?.graceDueAt).toBe(due)
  })

  it("a round saves the screenshot", async () => {
    const e = env(twoSteps)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    await runStep(e, lastRound(e))
    expect(await e.store.latestScreen()).not.toBeNull()
  })

  it("a duplicate round delivery runs only one round", async () => {
    const e = env(twoSteps)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    const message = lastRound(e)
    await runStep(e, message) // round 1 runs step 1
    expect(e.runs()).toBe(1)
    expect(rounds(e)).toHaveLength(2)
    const next = lastRound(e)
    expect(next).toMatchObject({ kind: "round", roundId: 2 })
    const { latest } = await e.store.eventsAfter(0)

    await runStep(e, message)
    expect(e.runs()).toBe(1)
    expect(rounds(e)).toHaveLength(2)
    expect((await e.store.eventsAfter(0)).latest).toBe(latest)

    await runStep(e, next)
    expect(e.runs()).toBe(2)
    await runStep(e, next)
    expect(e.runs()).toBe(2)
  })

  it("kick re-queues a round the queue lost", async () => {
    const e = env(twoSteps)
    await e.store.pushInbox({ type: "mission", text: "x" })
    await kick(e)
    expect(rounds(e)).toHaveLength(1)

    // Inside the window: the queued round is still on its way.
    await kick({ ...e, now: () => 1_000 + LOST_ROUND_MS })
    expect(rounds(e)).toHaveLength(1)

    // Past the window: the message is presumed lost; exactly one new round.
    const later = 1_000 + LOST_ROUND_MS + 1
    await kick({ ...e, now: () => later })
    expect(rounds(e)).toEqual([
      { kind: "round", roundId: 1, delayMs: 0 },
      { kind: "round", roundId: 2, delayMs: 0 },
    ])
    const state = await e.store.loadState<CloudState>()
    expect(state?.lastRoundQueuedAt).toBe(later)

    // The old message, if it turns up after all, is stale; the new one runs.
    const { latest } = await e.store.eventsAfter(0)
    await runStep(e, { kind: "round", roundId: 1 })
    expect((await e.store.eventsAfter(0)).latest).toBe(latest)
    expect((await e.store.loadState<CloudState>())?.lastRoundQueuedAt).toBe(later)
    await runStep({ ...e, now: () => later }, { kind: "round", roundId: 2 })
    expect(e.computer.calls).toContain("goto")
    expect(rounds(e)).toHaveLength(3)
  })

})

