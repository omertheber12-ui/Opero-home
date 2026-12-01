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

function setup(overrides: Partial<InboundCtx> = {}, depOptions: Parameters<typeof fakeDeps>[0] = {}) {
  const deps = fakeDeps(depOptions)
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
      message: "Set XAI_API_KEY in the deployment's environment.",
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

  it("ignores a frame that is not an object with a string type", async () => {
    const { ctx, reply, broadcast, persist, touchActivity } = setup()
    await applyInbound(ctx, null)
    await applyInbound(ctx, [])
    await applyInbound(ctx, { type: 3 })
    expect(reply).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
    expect(touchActivity).not.toHaveBeenCalled()
  })

  it("awaits a persist that returns a promise", async () => {
    let done = false
    const { ctx } = setup({
      persist: async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
        done = true
      },
    })
    await applyInbound(ctx, { type: "level", level: 1 })
    expect(done).toBe(true)
  })

  it("with a schedule dep, a mission returns without running rounds inline and schedules once", async () => {
    const schedule = vi.fn()
    const { ctx, loop, deps } = setup({}, { schedule })
    const goto = vi.spyOn(deps.computer, "goto")
    await applyInbound(ctx, { type: "mission", text: "x" })
    expect(loop.mission).not.toBeNull()
    expect(loop.mission?.status).not.toBe("done")
    expect(goto).not.toHaveBeenCalled()
    expect(schedule).toHaveBeenCalledTimes(1)
  })

  it("edit_end changes the end of the live mission", async () => {
    const schedule = vi.fn()
    const { ctx, loop } = setup({}, { schedule })
    await applyInbound(ctx, { type: "mission", text: "x" })
    await applyInbound(ctx, { type: "edit_end", end: "a new end" })
    expect(loop.mission?.end).toBe("a new end")
  })

  it("driver agent hands control back and resumes the loop", async () => {
    const { ctx, loop, broadcast } = setup()
    const resume = vi.spyOn(loop, "resume")
    await applyInbound(ctx, { type: "driver", text: "user" })
    await applyInbound(ctx, { type: "driver", text: "agent" })
    expect(loop.driver).toBe("agent")
    expect(broadcast).toHaveBeenLastCalledWith({ type: "driver", driver: "agent" })
    expect(resume).toHaveBeenCalledTimes(1)
  })

  describe("in the cloud", () => {
    it("vault_list answers an empty vault", async () => {
      const { ctx, reply, deps } = setup({ cloud: true })
      await deps.vault.save("Kept locally", "secret")
      await applyInbound(ctx, { type: "vault_list" })
      expect(reply).toHaveBeenCalledWith({ type: "vault", items: [] })
    })

    it("vault writes keep nothing and answer an empty vault", async () => {
      const { ctx, reply, broadcast, deps } = setup({ cloud: true })
      await applyInbound(ctx, { type: "vault_save", description: "pin", value: "1234" })
      await applyInbound(ctx, {
        type: "vault_upsert",
        name: "Site",
        website: "site.example",
        fields: [{ label: "Password", secret: true, value: "pa55" }],
      })
      await applyInbound(ctx, { type: "vault_remove", description: "pin" })
      await applyInbound(ctx, { type: "vault_delete", id: "x" })
      expect(deps.vault.list()).toEqual([])
      expect(reply).toHaveBeenCalledWith({ type: "vault", items: [] })
      expect(reply).toHaveBeenCalledWith(expect.objectContaining({ type: "vault_result", ok: false }))
      for (const [event] of [...reply.mock.calls, ...broadcast.mock.calls]) {
        if ((event as { type: string }).type === "vault") expect(event).toEqual({ type: "vault", items: [] })
      }
    })

    it("vault_reveal answers nothing, as for a missing id", async () => {
      const { ctx, reply, deps } = setup({ cloud: true })
      await deps.vault.upsert({ name: "Site", website: "site.example", fields: [{ label: "Password", secret: true, value: "pa55" }] })
      const [item] = deps.vault.list()
      await applyInbound(ctx, { type: "vault_reveal", id: item.id, fieldId: item.fields[0].id })
      expect(reply).not.toHaveBeenCalled()
    })

    it("credential_save and credential_skip do nothing", async () => {
      const { ctx, loop, reply, broadcast } = setup({ cloud: true })
      const save = vi.spyOn(loop, "saveCredentials")
      const skip = vi.spyOn(loop, "skipCredentials")
      await applyInbound(ctx, { type: "credential_save", requestId: "r", fields: [{ label: "Password", value: "x" }] })
      await applyInbound(ctx, { type: "credential_skip", requestId: "r" })
      expect(save).not.toHaveBeenCalled()
      expect(skip).not.toHaveBeenCalled()
      expect(reply).not.toHaveBeenCalled()
      expect(broadcast).not.toHaveBeenCalled()
    })
  })
})
