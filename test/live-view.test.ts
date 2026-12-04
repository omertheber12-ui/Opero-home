import { describe, expect, it, vi } from "vitest"

vi.mock("@browserbasehq/sdk", () => {
  class Browserbase {
    sessions = {
      debug: vi.fn(async () => ({
        debuggerFullscreenUrl: "https://www.browserbase.com/devtools/inspector.html?live=full",
        debuggerUrl: "https://www.browserbase.com/devtools/inspector.html?live=basic",
        pages: [],
        wsUrl: "wss://example.test",
      })),
    }
    constructor(_opts: { apiKey: string }) {}
  }
  return { default: Browserbase }
})

describe("fetchLiveViewUrl", () => {
  it("returns the fullscreen debugger URL", async () => {
    const { fetchLiveViewUrl } = await import("../house/live-view.js")
    await expect(fetchLiveViewUrl("sess_1", "key")).resolves.toBe(
      "https://www.browserbase.com/devtools/inspector.html?live=full",
    )
  })

  it("returns null when session or key is missing", async () => {
    const { fetchLiveViewUrl } = await import("../house/live-view.js")
    await expect(fetchLiveViewUrl("", "key")).resolves.toBeNull()
    await expect(fetchLiveViewUrl("sess_1", "")).resolves.toBeNull()
  })
})
