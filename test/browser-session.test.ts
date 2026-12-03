import { afterEach, describe, expect, it, vi } from "vitest"
import { readFileSync } from "node:fs"
import { createCachedOpener } from "../house/browser-session.js"

describe("createCachedOpener", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("surfaces launch failure, logs it, and retries on the next open", async () => {
    const err = new Error("BrowserbaseSessionError: Failed to create a Browserbase session")
    let calls = 0
    const launch = vi.fn(async () => {
      calls += 1
      if (calls === 1) throw err
      return { ok: true as const }
    })
    const log = vi.fn()
    const open = createCachedOpener({ launch, log })

    await expect(open()).rejects.toThrow(/Failed to create a Browserbase session/)
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({
        level: expect.stringMatching(/^(error|warn)$/),
        where: "computer.session",
        message: "Browserbase session create failed",
        err,
      }),
    )

    await expect(open()).resolves.toEqual({ ok: true })
    expect(launch).toHaveBeenCalledTimes(2)
  })
})

describe("server session failure wiring", () => {
  it("catches settled rejections so the process stays up", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    const settleAt = src.indexOf("runtime.settled()")
    expect(settleAt).toBeGreaterThan(-1)
    const afterSettle = src.slice(settleAt, settleAt + 420)
    expect(afterSettle).toContain(".catch")
    expect(afterSettle).toContain("logCloud")
  })
})
