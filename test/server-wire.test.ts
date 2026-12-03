import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

describe("server wire", () => {
  it("replies through the runtime, polls the screen, and files the session log", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    expect(src).toContain("createRuntime")
    expect(src).toContain("saveSessionLogs")
    expect(src).toContain("SCREEN_INTERVAL_MS")
    expect(src).toContain("sessionId")
    expect(src).toContain("parseClientFrame")
    const worker = readFileSync(new URL("../house/worker.ts", import.meta.url), "utf8")
    expect(worker).not.toContain("saveSessionLogs")
  })
})
