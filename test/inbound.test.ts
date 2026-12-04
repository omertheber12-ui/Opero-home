import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { Executor } from "../src/agent/executor.js"
import { HouseLoop } from "../src/agent/loop.js"
import type { Planner } from "../src/agent/planner.js"
import { createStatusBoard } from "../src/agent/work-status.js"
import type { Computer, PageSnapshot } from "../src/computer/computer.js"
import { BLANK_URL } from "../src/config.js"
import { applyInbound, type InboundCtx } from "../src/house/inbound.js"
import type { Step } from "../src/mission-rules.js"
import { Vault, loadKey } from "../src/vault/vault.js"

const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups) cleanup()
  cleanups.length = 0
})

/** A computer that never opens a browser. Inbound tests only check that calls happen. */
function closedComputer(): Computer {
  const snap = (): PageSnapshot => ({
    id: "snap",
    url: BLANK_URL,
    text: "",
    title: "",
    headings: [],
    controls: [],
  })
  return {
    async wake() {},
    async close() {},
    async detach() {},
    async screenshot() {
      return Buffer.alloc(0)
    },
    async screenshotForModel() {
      return Buffer.alloc(0)
    },
    async pageText() {
      return ""
    },
    async url() {
      return BLANK_URL
    },
    async snapshot() {
      return snap()
    },
    async act() {},
    async extract() {
      return ""
    },
    async observe() {
      return ""
    },
    async fillSecret() {},
    async goto() {},
    async click() {},
    async clickRef() {},
    async pointer() {},
    async type() {},
    async typeRef() {},
    async press() {},
    async scroll() {},
    async userType() {},
    async userPress() {},
    async userScroll() {},
    async fill() {},
    async cookies() {
      return []
    },
    liveView() {
      return ""
    },
    setDriver() {},
  }
}

const step = (): Step => ({
  id: "s1",
  text: "Open the site and read the heading",
  site: "https://example.com",
  doneWhen: "heading visible",
  commit: false,
  status: "pending",
  pause: false,
  userPause: false,
})

function askingPlanner(): Planner {
  return {
    async plan() {
      return { type: "ask", question: "Which site?" }
    },
    async review() {
      return { type: "approve" }
    },
    async converse() {
      return { type: "reply", text: "ok" }
    },
  }
}

function planningPlanner(): Planner {
  return {
    async plan() {
      return { type: "plan", end: "heading visible", outcome: "read", steps: [step()] }
    },
    async review() {
      return { type: "approve" }
    },
    async converse() {
      return { type: "reply", text: "ok" }
    },
  }
}

function doneExecutor(): Executor {
  return {
    async next() {
      return { type: "done", evidence: "heading visible" }
    },
  }
}

function setup(overrides: Partial<InboundCtx> = {}, options: { schedule?: (delayMs?: number) => void } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "opero-inbound-"))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  const computer = closedComputer()
  const vault = new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64")))
  const loop = new HouseLoop({
    planner: options.schedule ? planningPlanner() : askingPlanner(),
    executor: doneExecutor(),
    computer,
    vault,
    level: 2,
    language: "en",
    emit: () => undefined,
    ...(options.schedule ? { schedule: options.schedule } : {}),
  })
  const state = { house: { level: 2 as 1 | 2, language: "en" as "en" | "he" } }
  const reply = vi.fn()
  const broadcast = vi.fn()
  const persist = vi.fn()
  const touchActivity = vi.fn()
  const ctx: InboundCtx = {
    loop,
    computer,
    vault,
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
  return { ctx, loop, computer, vault, state, reply, broadcast, persist, touchActivity }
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

  it("save_key does nothing", async () => {
    const { ctx, reply, broadcast, persist, touchActivity } = setup()
    await applyInbound(ctx, { type: "save_key", key: "xai-123" })
    expect(reply).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
    expect(persist).not.toHaveBeenCalled()
    expect(touchActivity).not.toHaveBeenCalled()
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
    const { ctx, computer } = setup()
    const pointer = vi.spyOn(computer, "pointer")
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
    const { ctx, loop, computer } = setup({}, { schedule })
    const goto = vi.spyOn(computer, "goto")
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
      const { ctx, reply, vault } = setup({ cloud: true })
      await vault.save("Kept locally", "secret")
      await applyInbound(ctx, { type: "vault_list" })
      expect(reply).toHaveBeenCalledWith({ type: "vault", items: [] })
    })

    it("vault writes keep nothing and answer an empty vault", async () => {
      const { ctx, reply, broadcast, vault } = setup({ cloud: true })
      await applyInbound(ctx, { type: "vault_save", description: "pin", value: "1234" })
      await applyInbound(ctx, {
        type: "vault_upsert",
        name: "Site",
        website: "site.example",
        fields: [{ label: "Password", secret: true, value: "pa55" }],
      })
      await applyInbound(ctx, { type: "vault_remove", description: "pin" })
      await applyInbound(ctx, { type: "vault_delete", id: "x" })
      expect(vault.list()).toEqual([])
      expect(reply).toHaveBeenCalledWith({ type: "vault", items: [] })
      expect(reply).toHaveBeenCalledWith(expect.objectContaining({ type: "vault_result", ok: false }))
      for (const [event] of [...reply.mock.calls, ...broadcast.mock.calls]) {
        if ((event as { type: string }).type === "vault") expect(event).toEqual({ type: "vault", items: [] })
      }
    })

    it("vault_reveal answers nothing, as for a missing id", async () => {
      const { ctx, reply, vault } = setup({ cloud: true })
      await vault.upsert({ name: "Site", website: "site.example", fields: [{ label: "Password", secret: true, value: "pa55" }] })
      const [item] = vault.list()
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
