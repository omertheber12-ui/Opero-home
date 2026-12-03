import type { FrozenPlan, StepRow } from "../shared/types.js"

const STOP_FOR_PERSON = /\b(pay|payment|purchase|buy|delete|remove|send|book|checkout|place order)\b/i

export type BrowserPort = {
  goto(url: string): Promise<{ url: string; text: string }>
  act(instruction: string): Promise<{ url: string; text: string }>
  extract(instruction: string): Promise<{ url: string; text: string; quote: string }>
}

export function stepNeedsPerson(text: string): boolean {
  return STOP_FOR_PERSON.test(text)
}

function contains(page: string, needle: string): boolean {
  return page.toLowerCase().includes(needle.toLowerCase())
}

export async function runWorker(input: {
  plan: FrozenPlan
  browser: BrowserPort
  log: StepRow[]
  stop: () => boolean
  allowDanger: boolean
}): Promise<{ plan: FrozenPlan; stop: "done" | "needs-person" | "contradict" | "replaced" }> {
  const end = input.plan.end
  for (const step of input.plan.steps) {
    if (input.stop()) return { plan: input.plan, stop: "replaced" }
    if (stepNeedsPerson(step.text) && !input.allowDanger) return { plan: input.plan, stop: "needs-person" }
    const opened = await input.browser.goto(step.site)
    input.log.push({ stepId: step.id, tool: "goto", url: opened.url, result: opened.url, pageText: opened.text })
    const acted = await input.browser.act(step.text)
    input.log.push({ stepId: step.id, tool: "act", url: acted.url, result: step.text, pageText: acted.text })
    const extracted = await input.browser.extract(step.doneWhen)
    input.log.push({
      stepId: step.id,
      tool: "extract",
      url: extracted.url,
      result: extracted.quote,
      pageText: extracted.text || acted.text,
    })
    if (!contains(extracted.text, step.doneWhen)) return { plan: input.plan, stop: "contradict" }
  }
  if (input.plan.end !== end) throw new Error("worker changed the end")
  return { plan: input.plan, stop: "done" }
}
