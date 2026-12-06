import { describe, expect, it } from "vitest"
import { isListOrHomePage, needsPlannerReview, pageContradictsPlan } from "../src/mission-rules.js"

describe("planner review", () => {
  it("calls the planner when the same action repeats on the same page", () => {
    const act = { type: "stagehand_act" as const, instruction: "Click Go", commit: false }
    expect(needsPlannerReview({ action: act, url: "https://a.example", previousUrl: "https://a.example", previousAction: act })).toBe(true)
  })

  it("calls the planner on request_review or a stall", () => {
    expect(
      needsPlannerReview({
        action: { type: "request_review", reason: "stuck" },
        url: "https://a.example",
        previousUrl: "https://a.example",
        previousAction: null,
      }),
    ).toBe(true)
    expect(
      needsPlannerReview({
        action: { type: "stagehand_act", instruction: "Click Go", commit: false },
        url: "https://a.example",
        previousUrl: "https://a.example",
        previousAction: null,
        stagnantActions: 3,
      }),
    ).toBe(true)
  })

  it("leaves ordinary first actions, an article done, and ask with the actor", () => {
    expect(
      needsPlannerReview({
        action: { type: "done", evidence: "ok" },
        url: "https://www.reuters.com/business/bitcoin-down-138-41399-2026-12-05/",
        previousUrl: "",
        previousAction: null,
        openSteps: 1,
      }),
    ).toBe(false)
    expect(needsPlannerReview({ action: { type: "ask", question: "?", reason: "fact" }, url: "https://a.example", previousUrl: "", previousAction: null })).toBe(false)
    expect(needsPlannerReview({ action: { type: "stagehand_act", instruction: "Submit the form", commit: true }, url: "https://a.example", previousUrl: "", previousAction: null })).toBe(false)
    expect(needsPlannerReview({ action: { type: "stagehand_act", instruction: "Go to https://a.example" }, url: "https://start.example", previousUrl: "", previousAction: null, step: undefined })).toBe(false)
  })

  it("sends done to the planner while later plan steps are still open", () => {
    const done = { type: "done" as const, evidence: "S&P 500 snaps 3-day skid" }
    const base = { action: done, url: "https://www.cnbc.com/2026/12/04/stocks-today.html", previousUrl: "", previousAction: null }
    expect(needsPlannerReview({ ...base, openSteps: 3 })).toBe(true)
    expect(needsPlannerReview({ ...base, openSteps: 1 })).toBe(false)
  })

  it("sends done from a home or section page to the planner even on the last step", () => {
    const done = { type: "done" as const, evidence: "Wall St Week Ahead" }
    for (const url of ["https://www.reuters.com/markets/", "https://www.cnbc.com/world-markets/", "https://a.example", "https://a.example/"]) {
      expect(needsPlannerReview({ action: done, url, previousUrl: "", previousAction: null, openSteps: 1 })).toBe(true)
    }
  })

  it("tells a home or section page from an article", () => {
    expect(isListOrHomePage("https://www.reuters.com/markets/")).toBe(true)
    expect(isListOrHomePage("https://example.com/")).toBe(true)
    expect(isListOrHomePage("https://www.reuters.com/business/bitcoin-down-138-41399-2026-12-05/")).toBe(false)
    expect(isListOrHomePage("https://news.example/fed-holds-rates-steady-again")).toBe(false)
    expect(isListOrHomePage("about:blank")).toBe(false)
  })

  it("detects a host contradiction against the current step", () => {
    expect(
      pageContradictsPlan("https://other.example/x", "welcome", {
        id: "s1",
        text: "Open",
        site: "https://shop.example",
        doneWhen: "done",
        commit: false,
        status: "pending",
        pause: false,
        userPause: false,
      }),
    ).toBe(true)
  })
})
