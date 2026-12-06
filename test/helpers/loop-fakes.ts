import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Consult } from "../../src/agent/chat-turn.js"
import type { LoopEvent } from "../../src/agent/loop.js"
import type { StatusBoard } from "../../src/agent/work-status.js"
import { FakeComputer } from "../../src/computer/computer.js"
import { Vault, loadKey } from "../../src/vault/vault.js"

/** A clock that never moves, for snapshot tests. */
export const FIXED_NOW = 1_700_000_000_000
export const fixedClock = () => FIXED_NOW

export type AgentScript = FakeComputer["outcomes"][number]

/** An agent run stopped by its wall clock. */
export const timedOutRun = (): AgentScript => ({ timedOut: true, completed: false, success: false, message: "" })

/**
 * The deps the mission-loop tests build: a FakeComputer whose agent plays `agentOutcomes`
 * in order, and an empty vault. Call `cleanup()` to remove the temp dir.
 */
export function fakeDeps(
  options: {
    /** Cloud mode: passed to HouseLoop as its `schedule` dep. Omit for the local loop. */
    schedule?: (delayMs?: number) => void
    agentOutcomes?: AgentScript[]
    level?: 1 | 2
    events?: LoopEvent[]
    chat?: Consult
    status?: StatusBoard
    /** The loop's clock. Pass `fixedClock` for deterministic snapshots. Omit for `Date.now`. */
    now?: () => number
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "opero-loop-"))
  const computer = new FakeComputer(dir)
  computer.outcomes = options.agentOutcomes ?? []
  computer.text = "heading visible"
  return {
    computer,
    vault: new Vault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64"))),
    level: options.level ?? 2,
    language: "en" as const,
    status: options.status,
    emit: (event: LoopEvent) => options.events?.push(event),
    ...(options.chat ? { chat: options.chat } : {}),
    ...(options.schedule ? { schedule: options.schedule } : {}),
    ...(options.now ? { now: options.now } : {}),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  }
}
