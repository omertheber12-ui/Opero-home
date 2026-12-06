import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { LoopEvent } from "../../src/agent/loop.js"
import type { Planner } from "../../src/agent/planner.js"
import type { StatusBoard } from "../../src/agent/work-status.js"
import { FakeComputer, type AgentOutcome } from "../../src/computer/computer.js"
import type { Step } from "../../src/domain/types.js"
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

export function planner(steps: () => Step[] = () => [sampleStep()]): Planner & { plans: number } {
  return {
    plans: 0,
    async plan() {
      this.plans += 1
      return { type: "plan" as const, end: "heading visible", outcome: "read" as const, steps: steps() }
    },
    async converse() {
      return { type: "reply" as const, text: "stub" }
    },
  }
}

export type AgentScript = Partial<AgentOutcome> & { steps?: number }

/**
 * The deps the mission-loop tests build: a fake planner and a FakeComputer whose agent
 * plays `agentOutcomes` in order. Page text becomes `pageTextAfterGoto` after a goto.
 * Call `cleanup()` to remove the temp dir.
 */
export function fakeDeps(
  options: {
    /** Cloud mode: passed to HouseLoop as its `schedule` dep. Omit for the local loop. */
    schedule?: (delayMs?: number) => void
    agentOutcomes?: AgentScript[]
    /** Page text after any goto. Defaults to "heading visible", the plan's end. */
    pageTextAfterGoto?: string
    steps?: () => Step[]
    level?: 1 | 2
    events?: LoopEvent[]
    status?: StatusBoard
    /** The loop's clock. Pass `fixedClock` for deterministic snapshots. Omit for `Date.now`. */
    now?: () => number
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "opero-loop-"))
  const computer = new FakeComputer(dir)
  computer.outcomes = options.agentOutcomes ?? []
  const pageText = options.pageTextAfterGoto ?? "heading visible"
  const goto = computer.goto.bind(computer)
  computer.goto = async (url: string) => {
    await goto(url)
    computer.text = pageText
  }
  return {
    planner: planner(options.steps),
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

/** A planner for the cloud house, from the same fake `fakeDeps` uses. */
export function fakeBrain(steps?: () => Step[]): { planner: Planner } {
  return { planner: planner(steps) }
}
