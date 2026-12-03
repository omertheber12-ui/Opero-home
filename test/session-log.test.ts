import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { saveSessionLogs } from "../house/session-log.js"
import type { ProjectFiles } from "../house/files.js"

describe("saveSessionLogs", () => {
  it("writes the response body and the worker does not call it", async () => {
    const store: Record<string, string> = {}
    const files: ProjectFiles = {
      async read() { return "" },
      async write(name, body) { store[name] = body },
    }
    await saveSessionLogs({
      sessionId: "sess-1",
      apiKey: "key",
      files,
      fetchLogs: async (id, key) => {
        expect(id).toBe("sess-1")
        expect(key).toBe("key")
        return "[{\"method\":\"Network.requestWillBeSent\"}]"
      },
    })
    expect(store["logs/browser/sess-1.json"]).toContain("Network.requestWillBeSent")
    const worker = readFileSync(new URL("../house/worker.ts", import.meta.url), "utf8")
    expect(worker).not.toContain("saveSessionLogs")
  })
})
