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

  it("pushes ViewState to sockets after work settles", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    const settleAt = src.indexOf("runtime.settled()")
    expect(settleAt).toBeGreaterThan(-1)
    const afterSettle = src.slice(settleAt, settleAt + 280)
    expect(afterSettle).toContain("JSON.stringify(runtime.state)")
    expect(afterSettle).toContain("fileSessionLog")
  })

  it("syncs liveUrl and clears signing-in without JPEG screenshots", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    expect(src).toContain("fetchLiveViewUrl")
    expect(src).toContain("browser.liveUrl()")
    expect(src).not.toContain("browser.shot()")
    const pollAt = src.indexOf("browser.ensure()")
    expect(pollAt).toBeGreaterThan(-1)
    const poll = src.slice(pollAt, pollAt + 900)
    expect(poll).toMatch(/phase\s*===\s*"signing-in"/)
    expect(poll).toMatch(/phase\s*=\s*"running"/)
    expect(poll).toContain("liveUrl")
  })


  it("rejects static paths outside cwd", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    const pathAt = src.indexOf("url.replace(/^\\/+/, \"\")")
    expect(pathAt).toBeGreaterThan(-1)
    const serve = src.slice(pathAt, pathAt + 280)
    expect(serve).toMatch(/startsWith\(/)
    expect(serve).toMatch(/404/)
  })

  it("sets Content-Type from extension for static files", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    const pathAt = src.indexOf("url.replace(/^\\/+/, \"\")")
    expect(pathAt).toBeGreaterThan(-1)
    const serve = src.slice(pathAt, pathAt + 520)
    expect(serve).toContain("Content-Type")
    expect(serve).toContain("text/html")
    expect(serve).toContain("text/javascript")
    expect(serve).toContain("text/css")
    expect(serve).toMatch(/extname/)
  })
})
