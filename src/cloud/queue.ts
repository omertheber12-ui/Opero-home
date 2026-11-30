import { send } from "@vercel/queue"

/**
 * - `round`: run one mission round. Only the round whose `roundId` is the house's current one runs.
 * - `kick`: process the inbox (sent when a kick found the house busy).
 * - `grace`: close the browser if the house has been quiet for the grace period.
 */
export type StepMessage = { kind: "round"; roundId: number } | { kind: "kick" } | { kind: "grace" }

export type Scheduler = { send(message: StepMessage, delayMs: number): Promise<void> }

export const STEP_TOPIC = "opero-step"

export function vercelScheduler(): Scheduler {
  return {
    async send(message, delayMs) {
      await send(STEP_TOPIC, message, { delaySeconds: Math.ceil(delayMs / 1000) })
    },
  }
}

export function memoryScheduler(): Scheduler & { sent: Array<StepMessage & { delayMs: number }> } {
  const sent: Array<StepMessage & { delayMs: number }> = []
  return {
    sent,
    async send(message, delayMs) {
      sent.push({ ...message, delayMs })
    },
  }
}
