import { describe, expect, it } from "vitest"
import { freezePlan } from "../house/plan.js"
import { runWorker, type BrowserPort } from "../house/worker.js"

function port(pageText: string): BrowserPort {
  return {
    async goto(url) { return { url, text: pageText } },
    async act() { return { url: "https://example.com/fare", text: pageText } },
    async extract() { return { url: "https://example.com/fare", text: pageText, quote: pageText } },
  }
}

describe("runWorker", () => {
  it("stops before a pay step and does not browse", async () => {
    let calls = 0
    const browser: BrowserPort = {
      async goto() { calls += 1; return { url: "", text: "" } },
      async act() { calls += 1; return { url: "", text: "" } },
      async extract() { calls += 1; return { url: "", text: "", quote: "" } },
    }
    const plan = freezePlan({
      end: "Ticket bought",
      steps: [{ id: "s1", text: "Pay for the ticket", site: "https://example.com", doneWhen: "paid" }],
    })
    const ran = await runWorker({ plan, browser, log: [], stop: () => false, allowDanger: false })
    expect(ran.stop).toBe("needs-person")
    expect(calls).toBe(0)
  })

  it("exits before the next step when the flag is set", async () => {
    const plan = freezePlan({
      end: "The fare is listed",
      steps: [
        { id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" },
        { id: "s2", text: "Read the fare", site: "https://example.com", doneWhen: "fare" },
      ],
    })
    let stop = false
    const browser = port("The fare is listed")
    const realGoto = browser.goto
    browser.goto = async (url) => {
      stop = true
      return realGoto(url)
    }
    const ran = await runWorker({ plan, browser, log: [], stop: () => stop, allowDanger: false })
    expect(ran.stop).toBe("replaced")
    expect(ran.plan.end).toBe("The fare is listed")
  })
})
