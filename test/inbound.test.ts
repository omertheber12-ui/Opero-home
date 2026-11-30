import { afterEach, describe, expect, it, vi } from "vitest"
import { HouseLoop } from "../src/agent/loop.js"
import { createStatusBoard } from "../src/agent/work-status.js"
import { applyInbound, type InboundCtx } from "../src/house/inbound.js"
import { fakeDeps } from "./helpers/loop-fakes.js"

let cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  cleanups = []
})

function setup(overrides: Partial<InboundCtx> = {}) {
  const deps = fakeDeps()
  cleanups.push(deps.cleanup)
  const loop = new HouseLoop(deps)
  const state = { house: { level: 2 as 1 | 2, language: "en" as "en" | "he" } }
  const reply = vi.fn()
  const broadcast = vi.fn()
  const persist = vi.fn()
  const touchActivity = vi.fn()
  const ctx: InboundCtx = {
    loop,
    computer: deps.computer,
    vault: deps.vault,
    get house() {
      return state.house
    },
    setHouse(next) {
      state.house = next
    },
    canThink: true,
    workStatus: createStatusBoard(),
    reply,
    broadcast,
    touchActivity,
    persist,
    ...overrides,
  }
  return { ctx, loop, deps, state, reply, broadcast, persist, touchActivity }
}

describe("applyInbound", () => {
  it("a mission line starts a mission on the loop", async () => {
    const { ctx, loop, touchActivity } = setup()
    await applyInbound(ctx, { type: "mission", text: "x" })
    expect(loop.mission).not.toBeNull()
    expect(loop.mission?.request).toBe("x")
    expect(touchActivity).toHaveBeenCalled()
  })

  it("a mission line without a key replies with the missing-key line and starts nothing", async () => {
    const { ctx, loop, reply } = setup({ canThink: false })
    await applyInbound(ctx, { type: "mission", text: "x" })
    expect(loop.mission).toBeNull()
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({ type: "message", role: "agent" }))
  })

  it("a level change updates the house and the loop, then persists", async () => {
    const { ctx, loop, state, persist } = setup()
    await applyInbound(ctx, { type: "level", level: 1 })
    expect(state.house).toEqual({ level: 1, language: "en" })
    expect(loop.level).toBe(1)
    expect(persist).toHaveBeenCalled()
  })

  it("ignores a level outside 1 and 2", async () => {
    const { ctx, state, persist } = setup()
    await applyInbound(ctx, { type: "level", level: 3 })
    expect(state.house.level).toBe(2)
    expect(persist).not.toHaveBeenCalled()
  })

  it("a language change updates the house and the loop", async () => {
    const { ctx, loop, state } = setup()
    await applyInbound(ctx, { type: "language", language: "he" })
    expect(state.house).toEqual({ level: 2, language: "he" })
    expect(loop.language).toBe("he")
  })

  it("driver user sets the loop driver and broadcasts it", async () => {
    const { ctx, loop, broadcast } = setup()
    await applyInbound(ctx, { type: "driver", text: "user" })
    expect(loop.driver).toBe("user")
    expect(broadcast).toHaveBeenCalledWith({ type: "driver", driver: "user" })
  })

  it("work_status replies with the board", async () => {
    const { ctx, reply } = setup()
    await applyInbound(ctx, { type: "work_status" })
    expect(reply).toHaveBeenCalledWith({ type: "work_status", status: null })
  })

  it("vault_save with no value replies with the hint", async () => {
    const { ctx, reply, broadcast } = setup()
    await applyInbound(ctx, { type: "vault_save", description: "pin", value: "" })
    expect(reply).toHaveBeenCalledWith({ type: "vault_result", ok: false, message: "Add a description and a value." })
    expect(broadcast).not.toHaveBeenCalled()
  })

  it("save_key without a saveKey port tells the user to set the env var", async () => {
    const { ctx, reply } = setup()
    await applyInbound(ctx, { type: "save_key", key: "xai-123" })
    expect(reply).toHaveBeenCalledWith({
      type: "key_result",
      ok: false,
      message: "Set XAI_API_KEY in the Vercel project settings.",
    })
  })

  it("save_key hands the trimmed key to saveKey when there is one", async () => {
    const saveKey = vi.fn(async () => undefined)
    const { ctx, reply } = setup({ saveKey })
    await applyInbound(ctx, { type: "save_key", key: "  xai-123 " })
    expect(saveKey).toHaveBeenCalledWith("xai-123")
    expect(reply).not.toHaveBeenCalled()
  })

  it("an unknown type does nothing", async () => {
    const { ctx, loop, reply, broadcast, persist, touchActivity } = setup()
    await applyInbound(ctx, { type: "nonsense", text: "x" })
    expect(loop.mission).toBeNull()
    expect(reply).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
    expect(touchActivity).not.toHaveBeenCalled()
  })

  it("user input reaches the computer only while the user drives", async () => {
    const { ctx, deps } = setup()
    const pointer = vi.spyOn(deps.computer, "pointer")
    await applyInbound(ctx, { type: "click", x: 1, y: 2 })
    expect(pointer).not.toHaveBeenCalled()
    await applyInbound(ctx, { type: "driver", text: "user" })
    await applyInbound(ctx, { type: "click", x: 1, y: 2 })
    expect(pointer).toHaveBeenCalledWith(1, 2)
  })
})
