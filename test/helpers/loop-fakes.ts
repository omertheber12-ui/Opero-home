import { randomBytes } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { LoopEvent } from "../../src/agent/loop.js"
import type { Executor } from "../../src/agent/executor.js"
import type { Planner } from "../../src/agent/planner.js"
import type { StatusBoard } from "../../src/agent/work-status.js"
import { FakeComputer } from "../../src/computer/computer.js"
import type { AgentAction, Step, Verdict } from "../../src/domain/types.js"
import { Vault, loadKey } from "../../src/vault/vault.js"

export const step = (): Step => ({
  id: "s1",
  text: "Open the site and read the heading",
  site: "https://example.com",
  doneWhen: "heading visible",
  commit: false,
  status: "pending",
  pause: false,
  userPause: false,
})

export function planner(reviewQueue: Verdict[]): Planner & { plans: number; reviews: number } {
  return {
    plans: 0,
    reviews: 0,
    async plan() {
      this.plans += 1
      return { type: "plan" as const, end: "heading visible", outcome: "read" as const, steps: [step()] }
    },
    async review() {
      this.reviews += 1
      return reviewQueue.shift() ?? { type: "approve" }
    },
    async converse() {
      return { type: "reply" as const, text: "stub" }
    },
  }
}

export function executor(actions: AgentAction[]): Executor {
  return {
    async next() {
      return actions.shift() ?? { type: "done", evidence: "heading visible" }
    },
  }
}

/**
 * The deps the mission-loop tests build: a fake planner, a fake executor that returns
 * `executorActions` in order, and a FakeComputer whose page text becomes `pageText`
 * after a goto.
 */
export function fakeDeps(
  options: {
    schedule?: (delayMs?: number) => void
    executorActions?: AgentAction[]
    pageText?: string
    reviews?: Verdict[]
    level?: 1 | 2
    events?: LoopEvent[]
    status?: StatusBoard
    onClick?: (computer: FakeComputer) => void
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "opero-loop-"))
  const computer = new FakeComputer(dir)
  computer.text = ""
  computer.controls = [{ ref: 1, role: "button", name: "Go" }]
  const pageText = options.pageText ?? "heading visible"
  const goto = computer.goto.bind(computer)
  computer.goto = async (url: string) => {
    await goto(url)
    computer.text = pageText
  }
  const clickRef = computer.clickRef.bind(computer)
  computer.clickRef = async (ref: number) => {
    await clickRef(ref)
    options.onClick?.(computer)
  }
  return {
    planner: planner(options.reviews ?? []),
    executor: executor(options.executorActions ?? []),
    computer,
    vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
    level: options.level ?? 2,
    language: "en" as const,
    status: options.status,
    emit: (event: LoopEvent) => options.events?.push(event),
    ...(options.schedule ? { schedule: options.schedule } : {}),
  }
}
