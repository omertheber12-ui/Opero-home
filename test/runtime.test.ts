import { describe, expect, it } from "vitest"
import { createRuntime, type OpenClawHost } from "../house/runtime.js"
import type { ProjectFiles } from "../house/files.js"
import type { BrowserPort } from "../house/worker.js"
import type { OpenClawProjection } from "../house/openclaw-host.js"

describe("createRuntime", () => {
  it("routes mission text through OpenClaw when the host is ready", async () => {
    const order: string[] = []
    let projectionHandler: ((projection: OpenClawProjection) => void) | undefined
    const fakeHost: OpenClawHost = {
      ready: () => true,
      onProjection(handler) {
        projectionHandler = handler
      },
      async handleUserText(text) {
        order.push(`host:${text}`)
        projectionHandler?.({
          thread: [
            { role: "user", text },
            { role: "agent", text: "Handled in OpenClaw." },
          ],
          activity: [],
          phase: "idle",
        })
      },
    }
    const files: ProjectFiles = {
      async read() { return "" },
      async write() {},
    }
    const browser: BrowserPort = {
      async goto(url) { return { url, text: "" } },
      async act() { return { url: "", text: "" } },
      async extract() { return { url: "", text: "", quote: "" } },
    }
    const runtime = createRuntime({
      files,
      browser,
      now: () => 0,
      openclaw: fakeHost,
      talk: async (text) => {
        order.push(`talk:${text}`)
        return "should not talk"
      },
      plan: async (text) => {
        order.push(`plan:${text}`)
        return null
      },
    })
    const state = await runtime.handle({ type: "mission", text: "Check calendar" })
    expect(order).toEqual(["host:Check calendar"])
    expect(state.thread.map((line) => line.text)).toEqual(["Check calendar", "Handled in OpenClaw."])
  })

  it("replies before the planner runs", async () => {
    const order: string[] = []
    const store: Record<string, string> = {}
    const files: ProjectFiles = {
      async read(name) { return store[name] ?? "" },
      async write(name, body) { store[name] = body },
    }
    const browser: BrowserPort = {
      async goto(url) { return { url, text: "The fare is listed" } },
      async act() { return { url: "https://example.com/fare", text: "The fare is listed" } },
      async extract() { return { url: "https://example.com/fare", text: "The fare is listed", quote: "The fare is listed" } },
    }
    const runtime = createRuntime({
      files,
      browser,
      now: () => 5,
      talk: async (text) => {
        order.push(`talk:${text}`)
        return "On it. I'll compare the fare."
      },
      plan: async (text) => {
        order.push(`plan:${text}`)
        return { end: "The fare is listed", steps: [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }] }
      },
    })
    const seen: string[] = []
    const state = await runtime.handle({ type: "mission", text: "Find the fare" }, () => {
      seen.push("sent")
      order.push("sent")
    })
    expect(state.thread[0].text).toBe("Find the fare")
    expect(state.thread[1].text).toBe("On it. I'll compare the fare.")
    expect(order).toEqual(["talk:Find the fare", "sent", "plan:Find the fare"])
    await runtime.settled()
    expect(store["facts.json"]).toContain("The fare is listed")
  })
})
