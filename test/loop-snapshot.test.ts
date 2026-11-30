import { describe, expect, it } from "vitest"
import { HouseLoop } from "../src/agent/loop.js"
import { emptyLoopSnapshot } from "../src/agent/loop-state.js"
import type { AgentAction } from "../src/domain/types.js"
import { FIXED_NOW, fakeDeps, fixedClock } from "./helpers/loop-fakes.js"

describe("loop snapshot", () => {
  it("round-trips every field through JSON", async () => {
    const depsA = fakeDeps({ now: fixedClock, schedule: () => undefined, executorActions: [{ type: "goto", url: "https://example.com" }] })
    const a = new HouseLoop(depsA)
    await a.acceptMission("open example.com")
    await a.step()
    const saved = JSON.parse(JSON.stringify(a.snapshot()))
    const depsB = fakeDeps({ now: fixedClock, schedule: () => undefined })
    const b = new HouseLoop(depsB)
    b.restore(saved)
    expect(b.snapshot()).toEqual(a.snapshot())
    // The round did real work, so this is not a trivially empty comparison.
    expect(saved.mission?.id).toBe("m1")
    expect(saved.recent.length).toBeGreaterThan(0)
    depsA.cleanup()
    depsB.cleanup()
  })

  it("an empty snapshot restores to a fresh loop", () => {
    const depsFresh = fakeDeps({ now: fixedClock })
    const depsB = fakeDeps({ now: fixedClock })
    const fresh = new HouseLoop(depsFresh)
    const b = new HouseLoop(depsB)
    b.restore(emptyLoopSnapshot("en", 2, FIXED_NOW))
    expect(b.snapshot()).toEqual(fresh.snapshot())
    depsFresh.cleanup()
    depsB.cleanup()
  })

  it("restore tells the computer who drives", () => {
    const deps = fakeDeps({ now: fixedClock })
    const b = new HouseLoop(deps)
    b.restore({ ...emptyLoopSnapshot("en", 2, FIXED_NOW), driver: "user" })
    expect(b.driver).toBe("user")
    expect(deps.computer.driver).toBe("user")
    deps.cleanup()
  })

  it("restored loop continues the same mission on the next step", async () => {
    const goto: AgentAction = { type: "goto", url: "https://example.com" }
    const done: AgentAction = { type: "done", evidence: "Example Domain" }
    const depsA = fakeDeps({ now: fixedClock, schedule: () => undefined, executorActions: [goto, done], pageTextAfterGoto: "Example Domain" })
    const a = new HouseLoop(depsA)
    await a.acceptMission("open example.com")
    await a.step()
    const depsB = fakeDeps({ now: fixedClock, schedule: () => undefined, executorActions: [done], pageTextAfterGoto: "Example Domain" })
    // A new invocation reattaches to the same browser page.
    await depsB.computer.goto("https://example.com")
    const b = new HouseLoop(depsB)
    b.restore(JSON.parse(JSON.stringify(a.snapshot())))
    expect(await b.step()).toBe("stop")
    expect(b.mission?.id).toBe(a.mission?.id)
    expect(b.mission?.status).toBe("done")
    depsA.cleanup()
    depsB.cleanup()
  })

  it("a restored loop with a queued round does not queue a second one on pursue", async () => {
    const scheduledA: number[] = []
    const depsA = fakeDeps({ now: fixedClock, schedule: (d = 0) => scheduledA.push(d) })
    const a = new HouseLoop(depsA)
    await a.acceptMission("open example.com")
    expect(scheduledA).toEqual([0])
    const saved = JSON.parse(JSON.stringify(a.snapshot()))
    expect(saved.roundScheduled).toBe(true)

    const scheduledB: number[] = []
    const depsB = fakeDeps({ now: fixedClock, schedule: (d = 0) => scheduledB.push(d) })
    const b = new HouseLoop(depsB)
    b.restore(saved)
    await b.resume()
    expect(scheduledB).toEqual([])
    depsA.cleanup()
    depsB.cleanup()
  })
})
