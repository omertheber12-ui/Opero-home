import { describe, expect, it } from "vitest"
import { HomeAgent } from "../house/home-agent.js"
import type { ProjectFiles } from "../house/files.js"

describe("HomeAgent", () => {
  it("writes conclusions from facts and appends one log line", async () => {
    const store: Record<string, string> = {
      "facts.json": JSON.stringify([{ at: 1, end: "The fare is listed", evidence: "The fare is listed" }]),
    }
    const files: ProjectFiles = {
      async read(name) { return store[name] ?? "" },
      async write(name, body) { store[name] = body },
    }
    const agent = new HomeAgent(files, () => 5)
    await agent.routine()
    expect(JSON.parse(store["conclusions.json"])).toEqual(["The fare is listed"])
    expect(store["logs/home.jsonl"]).toContain("\"tool\":\"routine\"")
  })
})
