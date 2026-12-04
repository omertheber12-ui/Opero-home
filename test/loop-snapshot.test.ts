import { afterEach, describe, expect, it } from "vitest"
import { HouseLoop } from "../src/agent/loop.js"
import { emptyLoopSnapshot, type LoopSnapshot } from "../src/agent/loop-state.js"
import { SAVED_LIST_CAP } from "../src/config.js"
import type { AgentAction } from "../src/mission-rules.js"
import { FIXED_NOW, fakeDeps, fixedClock } from "./helpers/loop-fakes.js"

const cleanups: Array<() => void> = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

function deps(options: Parameters<typeof fakeDeps>[0] = {}) {
  const made = fakeDeps({ now: fixedClock, ...options })
  cleanups.push(made.cleanup)
  return made
}

async function midMission(): Promise<HouseLoop> {
  const a = new HouseLoop(deps({ schedule: () => undefined, executorActions: [{ type: "goto", url: "https://example.com" }] }))
  await a.acceptMission("open example.com")
  await a.step()
  return a
}

describe("loop snapshot", () => {
  it("round-trips every field through JSON", async () => {
    const a = await midMission()
    const saved = JSON.parse(JSON.stringify(a.snapshot()))
    const b = new HouseLoop(deps({ schedule: () => undefined }))
    b.restore(saved)
    expect(b.snapshot()).toEqual(saved)
    expect(b.snapshot()).toEqual(a.snapshot())
    // The round did real work, so this is not a trivially empty comparison.
    expect(saved.mission?.id).toBe("m1")
    expect(saved.recent.length).toBeGreaterThan(0)
  })

  it("round-trips a waiting chat line and a credential card", async () => {
    const a = new HouseLoop(deps({ schedule: () => undefined }))
    const pendingCredential = {
      id: "c1", site: "Example", domain: "example.com", portal: "https://example.com/login", purpose: "sign in",
      fields: [{ label: "Username", secret: false }, { label: "Password", secret: true }],
    }
    a.restore({ ...emptyLoopSnapshot("en", 2, FIXED_NOW), pendingLine: "also check the price", pendingCredential })
    const saved = JSON.parse(JSON.stringify(a.snapshot()))
    expect(saved.pendingLine).toBe("also check the price")
    expect(saved.pendingCredential).toEqual(pendingCredential)
    const b = new HouseLoop(deps({ schedule: () => undefined }))
    b.restore(saved)
    expect(b.snapshot()).toEqual(saved)
  })

  it("an empty snapshot restores to a fresh loop", () => {
    const fresh = new HouseLoop(deps())
    const b = new HouseLoop(deps())
    b.restore(emptyLoopSnapshot("en", 2, FIXED_NOW))
    expect(b.snapshot()).toEqual(fresh.snapshot())
  })

  it("restore tells the computer who drives", () => {
    const d = deps()
    const b = new HouseLoop(d)
    b.restore({ ...emptyLoopSnapshot("en", 2, FIXED_NOW), driver: "user" })
    expect(b.driver).toBe("user")
    expect(d.computer.driver).toBe("user")
  })

  it("fills fields missing from an older snapshot, then steps without throwing", async () => {
    const a = await midMission()
    const saved = JSON.parse(JSON.stringify(a.snapshot())) as Partial<LoopSnapshot>
    delete saved.recentResults
    delete saved.roundScheduled
    delete (saved.mission as Partial<NonNullable<LoopSnapshot["mission"]>>).strategyId
    const b = new HouseLoop(deps({ schedule: () => undefined, executorActions: [{ type: "done", evidence: "heading visible" }] }))
    b.restore(saved)
    expect(b.snapshot().recentResults).toEqual([])
    expect(b.snapshot().roundScheduled).toBe(false)
    expect(b.snapshot().mission?.strategyId).toBe("s0")
    await expect(b.step()).resolves.toBeDefined()
  })

  it("rejects a snapshot of another version", () => {
    const b = new HouseLoop(deps())
    expect(() => b.restore({ ...emptyLoopSnapshot("en", 2, FIXED_NOW), v: 2 } as unknown as LoopSnapshot)).toThrow(
      "unsupported loop snapshot v2",
    )
  })

  it("keeps only the last notes and failed details", async () => {
    const a = await midMission()
    const many = Array.from({ length: SAVED_LIST_CAP + 10 }, (_, i) => `n${i}`)
    const saved = a.snapshot()
    a.restore({ ...saved, notes: many, mission: { ...saved.mission!, failedDetails: many } })
    const capped = a.snapshot()
    expect(capped.notes).toHaveLength(50)
    expect(capped.notes).toEqual(many.slice(-SAVED_LIST_CAP))
    expect(capped.mission?.failedDetails).toEqual(many.slice(-SAVED_LIST_CAP))
  })

  it("restored loop continues the same mission on the next step", async () => {
    const goto: AgentAction = { type: "goto", url: "https://example.com" }
    const done: AgentAction = { type: "done", evidence: "Example Domain" }
    const a = new HouseLoop(deps({ schedule: () => undefined, executorActions: [goto, done], pageTextAfterGoto: "Example Domain" }))
    await a.acceptMission("open example.com")
    await a.step()
    const depsB = deps({ schedule: () => undefined, executorActions: [done], pageTextAfterGoto: "Example Domain" })
    // A new invocation reattaches to the same browser page.
    await depsB.computer.goto("https://example.com")
    const b = new HouseLoop(depsB)
    b.restore(JSON.parse(JSON.stringify(a.snapshot())))
    expect(await b.step()).toBe("stop")
    expect(b.mission?.id).toBe(a.mission?.id)
    expect(b.mission?.status).toBe("done")
  })

  it("a restored loop with a queued round does not queue a second one on pursue", async () => {
    const scheduledA: number[] = []
    const a = new HouseLoop(deps({ schedule: (d = 0) => scheduledA.push(d) }))
    await a.acceptMission("open example.com")
    expect(scheduledA).toEqual([0])
    const saved = JSON.parse(JSON.stringify(a.snapshot()))
    expect(saved.roundScheduled).toBe(true)

    const scheduledB: number[] = []
    const b = new HouseLoop(deps({ schedule: (d = 0) => scheduledB.push(d) }))
    b.restore(saved)
    await b.resume()
    expect(scheduledB).toEqual([])
  })
})
