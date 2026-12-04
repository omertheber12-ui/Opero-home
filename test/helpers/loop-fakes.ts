import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { LoopEvent } from "../../src/agent/loop.js"
import type { Executor } from "../../src/agent/executor.js"
import type { Planner } from "../../src/agent/planner.js"
import type { StatusBoard } from "../../src/agent/work-status.js"
import { FakeComputer } from "../../src/computer/computer.js"
import type { AgentAction, Step, Verdict } from "../../src/mission-rules.js"
import { Vault, loadKey } from "../../src/vault/vault.js"

/** A clock that never moves, for snapshot tests. */
export const FIXED_NOW = 1_700_000_000_000
export const fixedClock = () => FIXED_NOW

/** A one-step plan fixture: open example.com and read the heading. */
export const sampleStep = (): Step => ({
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
      return { type: "plan" as const, end: "heading visible", outcome: "read" as const, steps: [sampleStep()] }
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
 * `executorActions` in order, and a FakeComputer whose page text becomes
 * `pageTextAfterGoto` after a goto. Call `cleanup()` to remove the temp dir.
 */
export function fakeDeps(
  options: {
    /** Cloud mode: passed to HouseLoop as its `schedule` dep. Omit for the local loop. */
    schedule?: (delayMs?: number) => void
    executorActions?: AgentAction[]
    /** Page text after any goto. Defaults to "heading visible", the plan's end. */
    pageTextAfterGoto?: string
    reviews?: Verdict[]
    level?: 1 | 2
    events?: LoopEvent[]
    status?: StatusBoard
    /** Runs after every successful clickRef, e.g. to change the page. */
    onClick?: (computer: FakeComputer) => void
    /** The loop's clock. Pass `fixedClock` for deterministic snapshots. Omit for `Date.now`. */
    now?: () => number
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "opero-loop-"))
  const computer = new FakeComputer(dir)
  computer.text = ""
  computer.controls = [{ ref: 1, role: "button", name: "Go" }]
  const pageText = options.pageTextAfterGoto ?? "heading visible"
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
    ...(options.now ? { now: options.now } : {}),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}

/**
 * A planner and executor for the cloud house, from the same fakes `fakeDeps` uses.
 * The executor shifts from `actions` itself, so one array shared across calls plays
 * the actions in order over several rounds (one `brain()` per function call).
 */
export function fakeBrain(actions: AgentAction[]): { planner: Planner; executor: Executor } {
  return { planner: planner([]), executor: executor(actions) }
}
