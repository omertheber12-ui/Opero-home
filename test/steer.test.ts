import { describe, expect, it } from "vitest"
import { DONE_FROM_LIST_PAGE_RULE, UNREAD_PLAN } from "../src/config.js"
import { buildConverseMessages, buildPlanMessages, buildReviewMessages, parsePlan, parseSteer } from "../src/agents.js"

describe("parsePlan", () => {
  it("keeps a clarifying ask before any steps", () => {
    expect(parsePlan({ type: "ask", question: "Which city should I book?" })).toEqual({
      type: "ask",
      question: "Which city should I book?",
    })
  })

  it("reads a normal plan", () => {
    const plan = parsePlan({
      type: "plan",
      end: "heading visible",
      outcome: "read",
      steps: [{ id: "s1", text: "Open", site: "https://example.com", doneWhen: "heading visible" }],
    })
    expect(plan.type).toBe("plan")
    if (plan.type === "plan") {
      expect(plan.end).toBe("heading visible")
      expect(plan.steps).toHaveLength(1)
    }
  })
})

describe("buildPlanMessages", () => {
  it("sends the thread as separate user and assistant turns", () => {
    const messages = buildPlanMessages({
      request: "Book a transport appointment",
      language: "en",
      thread: [
        { role: "user", text: "Book a transport appointment" },
        { role: "agent", text: "Which city?" },
        { role: "user", text: "Tel Aviv" },
      ],
    })
    expect(messages[0]?.role).toBe("system")
    expect(messages.slice(1)).toEqual([
      { role: "user", content: "Book a transport appointment" },
      { role: "assistant", content: "Which city?" },
      { role: "user", content: "Tel Aviv" },
    ])
    expect(messages.some((message) => typeof message.content === "string" && message.content.includes("User guidance"))).toBe(
      false,
    )
  })

  it("falls back to a single mission message when the thread is empty", () => {
    const messages = buildPlanMessages({ request: "Open example.com", language: "he", thread: [] })
    expect(messages).toHaveLength(2)
    expect(messages[1]?.role).toBe("user")
    expect(String(messages[1]?.content)).toContain("Mission: Open example.com")
  })
})

describe("buildConverseMessages", () => {
  it("sends the thread as turns and omits the pasted Recent thread block", () => {
    const messages = buildConverseMessages({
      request: "Book a transport appointment",
      end: "appointment booked",
      status: "running",
      question: null,
      driver: "agent",
      personCheck: false,
      pageUrl: "https://example.com",
      pageText: "welcome",
      message: "what is happening",
      language: "en",
      thread: [
        { role: "user", text: "Book a transport appointment" },
        { role: "agent", text: "I'm on it." },
        { role: "user", text: "what is happening" },
      ],
    })
    expect(messages.some((message) => message.role === "assistant")).toBe(true)
    expect(messages.filter((message) => message.role === "user").length).toBeGreaterThanOrEqual(2)
    const joined = messages.map((message) => String(message.content)).join("\n")
    expect(joined).not.toContain("Recent thread:")
    expect(joined.match(/what is happening/g)?.length).toBe(1)
  })
})

describe("parseSteer", () => {
  it("keeps a status reply", () => {
    expect(parseSteer({ type: "reply", text: "Still waiting on the person check." })).toEqual({
      type: "reply",
      text: "Still waiting on the person check.",
    })
  })

  it("treats an unknown shape as a reply, not a new mission", () => {
    expect(parseSteer({ type: "browse" })).toEqual({ type: "reply", text: UNREAD_PLAN })
  })

  it("reads guide, replan, resume, stop, and start", () => {
    expect(parseSteer({ type: "guide", note: "use the booking link" })).toEqual({
      type: "guide",
      text: "",
      note: "use the booking link",
    })
    expect(parseSteer({ type: "replan", text: "Updated.", steps: [] }).type).toBe("replan")
    expect(parseSteer({ type: "resume", text: "Continuing." })).toEqual({ type: "resume", text: "Continuing." })
    expect(parseSteer({ type: "stop", question: "Stop here?" })).toEqual({ type: "stop", question: "Stop here?" })
    expect(parseSteer({ type: "start" })).toEqual({ type: "start" })
    expect(parseSteer({ type: "queue" })).toEqual({ type: "start" })
  })
})

describe("vault rule", () => {
  const converse = (vaultItems?: string[]) =>
    buildConverseMessages({
      request: "Check my insurance",
      end: "policies listed",
      status: "waiting_on_user",
      question: null,
      driver: "agent",
      personCheck: false,
      pageUrl: "https://harb.cma.gov.il",
      pageText: "login",
      message: "send me a secure form for my password",
      language: "he",
      thread: [],
      vaultItems,
    })

  it("tells the chat agent to offer the Vault and names saved details only", () => {
    const text = converse(["Har HaBituach ID number"]).map((message) => String(message.content)).join("\n")
    expect(text).toContain('"type":"credentials"')
    expect(text).toContain('"Har HaBituach ID number"')
  })

  it("says the vault is empty when nothing is saved", () => {
    const text = converse().map((message) => String(message.content)).join("\n")
    expect(text).toContain("Saved vault details (names only): none yet.")
  })

  it("puts the vault rule in the plan prompt", () => {
    const system = String(buildPlanMessages({ request: "Log in to my bank", language: "en", vaultItems: [] })[0]?.content)
    expect(system).toContain('"type":"credentials"')
  })
})

describe("credentials reply", () => {
  const record = {
    type: "credentials",
    text: "To read your policies I need to sign in to Har HaBituach. I won't change anything.",
    site: "Har HaBituach",
    domain: "harb.cma.gov.il",
    purpose: "Read your policies on Har HaBituach",
    fields: [{ label: "ID number", secret: false }, { label: "Password", secret: true }],
  }

  it("is read by parsePlan", () => {
    const result = parsePlan(record)
    expect(result.type).toBe("credentials")
    if (result.type === "credentials") {
      expect(result.text).toContain("Har HaBituach")
      expect(result.draft.fields).toHaveLength(2)
    }
  })

  it("is read by parseSteer", () => {
    expect(parseSteer(record).type).toBe("credentials")
  })

  it("falls back to a reply when the purpose is missing", () => {
    expect(parseSteer({ ...record, purpose: "" })).toEqual({ type: "reply", text: record.text })
  })

  it("tells the planner to return credentials instead of asking in chat", () => {
    const system = String(buildPlanMessages({ request: "Check my insurance", language: "he", vaultItems: [] })[0]?.content)
    expect(system).toContain('"type":"credentials"')
  })
})

describe("planner action vocabulary", () => {
  function joined(messages: Array<{ content: string | Array<Record<string, unknown>> }>): string {
    return messages
      .map((message) => (typeof message.content === "string" ? message.content : JSON.stringify(message.content)))
      .join("\n")
  }

  it("names Stagehand tools and omits legacy control actions", () => {
    const texts = [
      joined(buildPlanMessages({ request: "Read the headlines", language: "en", thread: [] })),
      joined(
        buildConverseMessages({
          request: "Read the headlines",
          end: "headlines copied",
          status: "running",
          question: null,
          driver: "agent",
          personCheck: false,
          pageUrl: "https://example.com",
          pageText: "Hello",
          message: "status",
          language: "en",
          thread: [],
        }),
      ),
      joined(
        buildReviewMessages({
          end: "headlines copied",
          action: { type: "stagehand_act", instruction: "Open the front page", commit: false },
          pageText: "Hello",
          recent: [],
          title: "Example",
          headings: ["Hello"],
          stepText: "Open the front page",
        }),
      ),
    ]
    for (const text of texts) {
      expect(text).toContain("stagehand_act")
      expect(text).toContain("stagehand_extract")
      expect(text).toContain("stagehand_observe")
      expect(text).toContain("fill_detail")
      expect(text).toContain("request_review")
      expect(text).not.toMatch(/CONTROLS/)
      expect(text).not.toMatch(/goto/)
      expect(text).not.toMatch(/"type":"click"/)
      expect(text).not.toMatch(/"type":"type"/)
      expect(text).not.toMatch(/pointer_click/)
      expect(text).not.toMatch(/\bclick\b/)
    }
  })

  it("tells the planner a done from a list page is not an opened story", () => {
    const review = (url: string) =>
      joined(
        buildReviewMessages({
          end: "The chat reply contains the newest headline and one key fact, both copied from the page.",
          action: { type: "done", evidence: "Wall St Week Ahead" },
          pageText: "Wall St Week Ahead",
          recent: [],
          url,
        }),
      )
    expect(review("https://www.reuters.com/markets/")).toContain(DONE_FROM_LIST_PAGE_RULE)
    expect(review("https://www.reuters.com/business/bitcoin-down-138-41399-2026-12-05/")).not.toContain(DONE_FROM_LIST_PAGE_RULE)
  })
})
