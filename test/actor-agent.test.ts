import { describe, expect, it } from "vitest"
import { ACTOR_TOOLS_PROMPT, buildActorMessages } from "../src/agents.js"
import { blankMission } from "../src/mission-rules.js"

describe("ActorAgent prompt", () => {
  it("offers Stagehand tools and does not list control refs", () => {
    const mission = blankMission("m1", "Read the headlines", 1, 0)
    mission.end = "headlines copied"
    mission.steps = [
      {
        id: "s1",
        text: "Open the front page",
        site: "https://example.com",
        doneWhen: "headlines copied",
        commit: false,
        status: "pending",
        pause: false,
        userPause: false,
      },
    ]
    const messages = buildActorMessages({
      mission,
      pageText: "Hello from the page",
      url: "https://example.com",
      title: "Example",
      headings: ["Hello"],
      controls: [{ ref: 1, role: "link", name: "More" }],
      notes: ["stay on this site"],
    })
    const content = messages[0]?.content
    const text = Array.isArray(content) ? content.map((part) => String(part.text ?? "")).join("\n") : String(content ?? "")
    expect(text).toContain(ACTOR_TOOLS_PROMPT)
    expect(text).toContain("Use stagehand_act for navigation and clicks. Never invent page facts in done.evidence.")
    expect(text).not.toContain('"type":"click"')
    expect(text).not.toContain('"type":"goto"')
    expect(text).not.toContain("CONTROLS")
    expect(text).not.toContain("[1] link")
  })
})
