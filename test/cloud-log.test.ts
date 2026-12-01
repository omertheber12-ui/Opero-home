import { afterEach, describe, expect, it, vi } from "vitest"
import { logCloud, redactForCloudLog } from "../src/log/cloud-log.js"

describe("logCloud", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("writes one JSON line to console.error for error level", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logCloud({ level: "error", where: "http.kick", message: "kick failed" })
    expect(spy).toHaveBeenCalledOnce()
    expect(JSON.parse(String(spy.mock.calls[0][0]))).toEqual({
      level: "error",
      where: "http.kick",
      message: "kick failed",
    })
  })

  it("uses console.warn and console.info for other levels", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const info = vi.spyOn(console, "info").mockImplementation(() => {})
    logCloud({ level: "warn", where: "house.vault", message: "cleanup failed" })
    logCloud({ level: "info", where: "http.env", message: "cold start" })
    expect(warn).toHaveBeenCalledOnce()
    expect(info).toHaveBeenCalledOnce()
    expect(JSON.parse(String(warn.mock.calls[0][0])).level).toBe("warn")
    expect(JSON.parse(String(info.mock.calls[0][0])).level).toBe("info")
  })

  it("includes err message from an Error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logCloud({
      level: "error",
      where: "house.wake",
      message: "wake failed",
      err: new Error("redis down"),
    })
    const line = JSON.parse(String(spy.mock.calls[0][0]))
    expect(line.err).toBe("redis down")
    expect(line.message).toBe("wake failed")
  })

  it("merges redacted optional fields into the log line", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logCloud({
      level: "error",
      where: "house.inbound",
      message: "apply failed",
      fields: { type: "mission", password: "hunter2", token: "abc" },
    })
    const line = JSON.parse(String(spy.mock.calls[0][0]))
    expect(line.type).toBe("mission")
    expect(line.password).toBeUndefined()
    expect(line.token).toBeUndefined()
  })

  it("does not let fields overwrite core keys", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logCloud({
      level: "error",
      where: "house.inbound",
      message: "apply failed",
      err: new Error("real"),
      fields: {
        level: "info",
        where: "spoof",
        message: "fake",
        err: "fake err",
        type: "mission",
      },
    })
    const line = JSON.parse(String(spy.mock.calls[0][0]))
    expect(line.level).toBe("error")
    expect(line.where).toBe("house.inbound")
    expect(line.message).toBe("apply failed")
    expect(line.err).toBe("real")
    expect(line.type).toBe("mission")
  })
})

describe("redactForCloudLog", () => {
  const sensitive = {
    password: "x",
    value: "vault-secret",
    token: "t",
    apiKey: "k",
    authorization: "Bearer x",
    image: "data:image/jpeg;base64,AAAA",
    vault: { entry: "nope" },
    credential: "c",
    secret: "s",
    xaiApiKey: "xai-123",
    browserbaseApiKey: "bb-123",
    signingKey: "sign",
    connectUrl: "wss://with-key",
    safeType: "mission",
  }

  it("drops known secret-shaped keys", () => {
    const out = redactForCloudLog(sensitive) as Record<string, unknown>
    expect(out.safeType).toBe("mission")
    expect(out.password).toBeUndefined()
    expect(out.value).toBeUndefined()
    expect(out.token).toBeUndefined()
    expect(out.apiKey).toBeUndefined()
    expect(out.authorization).toBeUndefined()
    expect(out.image).toBeUndefined()
    expect(out.vault).toBeUndefined()
    expect(out.credential).toBeUndefined()
    expect(out.secret).toBeUndefined()
    expect(out.xaiApiKey).toBeUndefined()
    expect(out.browserbaseApiKey).toBeUndefined()
    expect(out.signingKey).toBeUndefined()
    expect(out.connectUrl).toBeUndefined()
  })

  it("omits arbitrary event bodies", () => {
    const out = redactForCloudLog({
      type: "send",
      event: { mission: "do taxes", body: { text: "secret mission" } },
      mission: { goal: "hidden" },
      body: "full payload",
      screen: "frame",
      screenshot: "bytes",
    }) as Record<string, unknown>
    expect(out.type).toBe("send")
    expect(out.event).toBeUndefined()
    expect(out.mission).toBeUndefined()
    expect(out.body).toBeUndefined()
    expect(out.screen).toBeUndefined()
    expect(out.screenshot).toBeUndefined()
  })

  it("redacts nested objects", () => {
    const out = redactForCloudLog({
      meta: { type: "ok", nested: { password: "p", count: 1 } },
    }) as { meta: Record<string, unknown> }
    expect(out.meta.type).toBe("ok")
    expect((out.meta.nested as Record<string, unknown>).count).toBe(1)
    expect((out.meta.nested as Record<string, unknown>).password).toBeUndefined()
  })

  it("strips long base64-looking strings in values", () => {
    const jpeg = "A".repeat(200)
    const out = redactForCloudLog({ label: "shot", detail: jpeg }) as Record<string, unknown>
    expect(out.label).toBe("shot")
    expect(out.detail).toBe("[redacted]")
  })
})