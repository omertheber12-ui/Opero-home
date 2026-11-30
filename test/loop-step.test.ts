import { describe, expect, it } from "vitest"
import { HouseLoop } from "../src/agent/loop.js"
import { fakeDeps } from "./helpers/loop-fakes.js"

describe("HouseLoop.step", () => {
  it("with a schedule dep, acceptMission plans and queues a round instead of looping", async () => {
    const scheduled: number[] = []
    const deps = fakeDeps({ schedule: (delayMs = 0) => scheduled.push(delayMs) })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("check example.com title")
    expect(loop.mission?.status).toBe("running")
    expect(scheduled).toEqual([0])
    expect(deps.computer.lastSnapshotId).toBe("")
    expect(deps.computer.calls.filter((call) => call === "goto")).toHaveLength(0)
  })

  it("step() runs exactly one round and says whether to go again", async () => {
    const deps = fakeDeps({
      schedule: () => undefined,
      executorActions: [
        { type: "goto", url: "https://example.com" },
        { type: "done", evidence: "Example Domain" },
      ],
    })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    expect(await loop.step()).toBe("again")
    expect(deps.computer.calls.filter((call) => call === "goto")).toHaveLength(1)
    expect(await loop.step()).toBe("stop")
    expect(loop.mission?.status).toBe("done")
  })

  it("step() is a no-op stop when the user is driving", async () => {
    const deps = fakeDeps({ schedule: () => undefined })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    loop.setDriver("user")
    expect(await loop.step()).toBe("stop")
    expect(deps.computer.lastSnapshotId).toBe("")
  })

  it("without a schedule dep, behaviour is unchanged (pursue loops to the end)", async () => {
    const deps = fakeDeps({ executorActions: [{ type: "done", evidence: "Example Domain" }] })
    const loop = new HouseLoop(deps)
    await loop.acceptMission("open example.com")
    expect(loop.mission?.status).toBe("done")
  })
})
