import type { LoopEvent, MissionRunner, StatusBoard } from "./mission-runner.js"
import { StagehandComputer, type Computer } from "./computer.js"
import { MISSING_GROK_KEY_SHORT } from "./config.js"
import type { Language, Level, Mission } from "./mission-rules.js"
import type { ConversationStore } from "./stores.js"
import type { CredentialRequest, Vault, VaultEntryView, VaultFieldInput } from "./vault.js"

export function readSocketFrame(raw: string): Record<string, unknown> | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const type = (value as { type?: unknown }).type
  if (typeof type !== "string" || type.length === 0) return null
  return value as Record<string, unknown>
}

export type HelloInput = {
  level: Level
  language: Language
  workStatusPollMs: number
  ready: boolean
  mode: string
  vaultItems: VaultEntryView[]
  messages: Array<{ role: "user" | "agent"; text: string }>
  /** The loop's live mission, if any. */
  mission: Mission | null
  /** The last mission in the conversation, sent when there is no live one. */
  lastMission: Mission | null
  pendingCredential: CredentialRequest | null
}

export type HelloEvent =
  | { type: "settings"; level: Level; language: Language; workStatusPollMs: number }
  | { type: "ready"; ready: boolean; mode: string }
  | { type: "vault"; items: VaultEntryView[] }
  | { type: "thread"; messages: Array<{ role: "user" | "agent"; text: string }> }
  | { type: "plan"; mission: Mission }
  | { type: "credential_request"; request: CredentialRequest }

/** The events a page gets when it connects, in the order the socket sends them. */
export function helloEvents(input: HelloInput): HelloEvent[] {
  const events: HelloEvent[] = [
    { type: "settings", level: input.level, language: input.language, workStatusPollMs: input.workStatusPollMs },
    { type: "ready", ready: input.ready, mode: input.mode },
    { type: "vault", items: input.vaultItems },
    {
      type: "thread",
      messages: input.messages.map((message) => ({ role: message.role, text: message.text })),
    },
  ]
  if (input.mission) events.push({ type: "plan", mission: input.mission })
  else if (input.lastMission) events.push({ type: "plan", mission: input.lastMission })
  if (input.pendingCredential) events.push({ type: "credential_request", request: input.pendingCredential })
  return events
}

export type HouseSettings = { level: Level; language: Language }

/** What one inbound page message may touch. Shared by the socket and the HTTP house. */
export type InboundCtx = {
  loop: Pick<
    MissionRunner,
    | "level"
    | "language"
    | "driver"
    | "acceptMission"
    | "editEnd"
    | "setDriver"
    | "resume"
    | "saveCredentials"
    | "skipCredentials"
  >
  /** Must be the loop's own computer: user input goes to the page the loop is driving. */
  computer: Pick<Computer, "userScroll" | "userType" | "userPress">
  /** Must be the loop's own vault: credential saves go through the loop and are listed from here. */
  vault: Pick<Vault, "list" | "save" | "remove" | "upsert" | "delete" | "reveal">
  /** The current settings. Read again after `setHouse`. */
  readonly house: HouseSettings
  setHouse(next: HouseSettings): void
  /** False when the house has no model key, so a mission cannot start. */
  canThink: boolean
  workStatus: Pick<StatusBoard, "get">
  /** Send to the page that sent this message. */
  reply(event: unknown): void
  /** Send to every connected page. */
  broadcast(event: unknown): void
  touchActivity(): void
  persist(): void | Promise<void>
  /**
   * The cloud house has no vault yet: vault messages answer an empty vault and change
   * nothing, and sign-in card answers are ignored (the cloud loop shows no card).
   */
  cloud?: boolean
}

export type InboundEvent = {
  type: string
  text?: string
  end?: string
  level?: Level
  language?: Language
  x?: number
  y?: number
  key?: string
  direction?: "up" | "down"
  description?: string
  value?: string
  id?: string
  fieldId?: string
  name?: string
  website?: string
  fields?: unknown
  requestId?: string
}

export const CLOUD_VAULT_MESSAGE = "The vault is not available in the cloud yet."

const VAULT_WRITES = new Set(["vault_save", "vault_remove", "vault_upsert", "vault_delete"])

/** Clicks on the computer picture. StagehandComputer handles them; tests can supply clickAt. */
async function clickAt(computer: Pick<Computer, "userType">, x: number, y: number): Promise<void> {
  if (computer instanceof StagehandComputer) {
    await computer.clickAt(x, y)
    return
  }
  const fallback = computer as { clickAt?: (px: number, py: number) => Promise<void> }
  if (typeof fallback.clickAt === "function") await fallback.clickAt(x, y)
}

export function vaultState(vault: Pick<Vault, "list">): { type: "vault"; items: VaultEntryView[] } {
  return { type: "vault", items: vault.list() }
}

export function readFields(raw: unknown[]): VaultFieldInput[] {
  return raw
    .map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>) : {}))
    .map((item) => ({
      id: typeof item.id === "string" ? item.id : undefined,
      label: typeof item.label === "string" ? item.label : "",
      secret: item.secret === true,
      value: typeof item.value === "string" ? item.value : undefined,
    }))
    .filter((field) => field.label.trim())
    .slice(0, 12)
}

/** Apply one parsed page message to the house. */
export async function applyInbound(ctx: InboundCtx, parsed: unknown): Promise<void> {
  const { loop, computer, vault, workStatus } = ctx
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return
  if (typeof (parsed as { type?: unknown }).type !== "string") return
  const event = parsed as InboundEvent
  if (ctx.cloud && handleCloudVault(ctx, event)) return
  if (event.type === "vault_list") {
    ctx.reply(vaultState(vault))
    return
  }
  if (event.type === "vault_save" && typeof event.description === "string" && typeof event.value === "string") {
    const description = event.description.trim()
    const value = event.value
    if (!description || !value) {
      ctx.reply({ type: "vault_result", ok: false, message: "Add a description and a value." })
      return
    }
    await vault.save(description, value)
    ctx.broadcast(vaultState(vault))
    ctx.reply({ type: "vault_result", ok: true, message: "Saved." })
    return
  }
  if (event.type === "vault_remove" && typeof event.description === "string") {
    const ok = await vault.remove(event.description)
    ctx.broadcast(vaultState(vault))
    ctx.reply({ type: "vault_result", ok, message: ok ? "Removed." : "Not found." })
    return
  }
  if (event.type === "vault_upsert" && typeof event.name === "string" && typeof event.website === "string" && Array.isArray(event.fields)) {
    try {
      await vault.upsert({
        id: typeof event.id === "string" ? event.id : undefined,
        name: event.name,
        website: event.website,
        fields: readFields(event.fields),
      })
      ctx.broadcast(vaultState(vault))
      ctx.reply({ type: "vault_result", ok: true, message: "Saved." })
    } catch (error) {
      ctx.reply({ type: "vault_result", ok: false, message: error instanceof Error ? error.message : "Not saved." })
    }
    return
  }
  if (event.type === "vault_delete" && typeof event.id === "string") {
    const ok = await vault.delete(event.id)
    ctx.broadcast(vaultState(vault))
    ctx.reply({ type: "vault_result", ok, message: ok ? "Removed." : "Not found." })
    return
  }
  if (event.type === "vault_reveal" && typeof event.id === "string" && typeof event.fieldId === "string") {
    const value = vault.reveal(event.id, event.fieldId)
    if (value !== null) ctx.reply({ type: "vault_reveal", id: event.id, fieldId: event.fieldId, value })
    return
  }
  if (event.type === "credential_save" && typeof event.requestId === "string" && Array.isArray(event.fields)) {
    await loop.saveCredentials(
      event.requestId,
      readFields(event.fields).map((field) => ({ label: field.label, secret: field.secret, value: field.value ?? "" })),
    )
    ctx.broadcast(vaultState(vault))
    return
  }
  if (event.type === "credential_skip" && typeof event.requestId === "string") {
    await loop.skipCredentials(event.requestId)
    return
  }
  if ((event.type === "mission" || event.type === "steer" || event.type === "answer") && event.text) {
    if (!ctx.canThink) {
      ctx.reply({ type: "message", role: "agent", text: MISSING_GROK_KEY_SHORT })
      return
    }
    ctx.touchActivity()
    loop.level = ctx.house.level
    loop.language = ctx.house.language
    await loop.acceptMission(event.text)
  }
  if (event.type === "edit_end" && event.end) loop.editEnd(event.end)
  if (event.type === "level" && (event.level === 1 || event.level === 2)) {
    ctx.setHouse({ level: event.level, language: ctx.house.language })
    loop.level = event.level
    await ctx.persist()
  }
  if (event.type === "language" && (event.language === "en" || event.language === "he")) {
    ctx.setHouse({ level: ctx.house.level, language: event.language })
    loop.language = event.language
    await ctx.persist()
  }
  if (event.type === "driver" && (event.text === "user" || event.text === "agent")) {
    loop.setDriver(event.text)
    ctx.broadcast({ type: "driver", driver: event.text })
    if (event.text === "agent") await loop.resume()
  }
  if (event.type === "work_status") {
    ctx.reply({ type: "work_status", status: workStatus.get() })
    return
  }
  if (loop.driver !== "user") return
  // The user driving the browser is activity: grace and the quiet-mission abort must wait.
  if (event.type === "click" || event.type === "scroll" || event.type === "type" || event.type === "press") {
    ctx.touchActivity()
  }
  try {
    if (event.type === "click" && typeof event.x === "number" && typeof event.y === "number") {
      await clickAt(computer, event.x, event.y)
    }
    if (event.type === "scroll" && (event.direction === "up" || event.direction === "down")) {
      await computer.userScroll(event.direction)
    }
    if (event.type === "type" && event.text) await computer.userType(event.text)
    if (event.type === "press" && event.key) await computer.userPress(event.key)
  } catch (error) {
    ctx.reply({
      type: "message",
      role: "agent",
      text: error instanceof Error ? error.message : "The computer did not take that input.",
    })
  }
}

/** The cloud answers for vault and sign-in card messages. True when `event` was one of them. */
function handleCloudVault(ctx: InboundCtx, event: InboundEvent): boolean {
  if (event.type === "vault_list") {
    ctx.reply({ type: "vault", items: [] })
    return true
  }
  if (VAULT_WRITES.has(event.type)) {
    ctx.reply({ type: "vault", items: [] })
    ctx.reply({ type: "vault_result", ok: false, message: CLOUD_VAULT_MESSAGE })
    return true
  }
  // Same as a missing id today: no reply.
  if (event.type === "vault_reveal") return true
  return event.type === "credential_save" || event.type === "credential_skip"
}

export type HouseEmitDeps = {
  conversation: Pick<ConversationStore, "appendMessage" | "saveMission">
  broadcast(event: LoopEvent): void
  touchActivity(): void
  persist(): void | Promise<void>
  /** The loop's current mission, read when the event arrives. */
  getMission(): Mission | null
}

/**
 * The loop's `emit` dep: record the event in the conversation, send it to the pages, persist.
 * `flush()` waits for every write it started, so a cloud request can save once at the end.
 */
export function createHouseEmit(deps: HouseEmitDeps): { emit(event: LoopEvent): void; flush(): Promise<void> } {
  const pending = new Set<Promise<unknown>>()

  function track(work: void | Promise<unknown>): void {
    if (!work) return
    const promise = Promise.resolve(work).catch(() => undefined)
    pending.add(promise)
    void promise.finally(() => pending.delete(promise))
  }

  return {
    emit(event) {
      deps.touchActivity()
      const mission = deps.getMission()
      if (event.type === "message") {
        track(deps.conversation.appendMessage(event.role, event.text, mission?.id ?? null))
      }
      if (event.type === "question") {
        track(deps.conversation.appendMessage("agent", event.question, mission?.id ?? null))
      }
      if ((event.type === "plan" || event.type === "status") && mission) {
        track(deps.conversation.saveMission(mission))
      }
      deps.broadcast(event)
      track(deps.persist())
    },
    async flush() {
      while (pending.size > 0) await Promise.all([...pending])
    },
  }
}

/**
 * Local page adapter. `onConnect` is the hello bundle, `onMessage` applies one inbound
 * frame, and `emit` is the factory the mission loop uses to record and broadcast.
 */
export class House {
  constructor(
    private readonly connect: () => HelloInput,
    private readonly context: (reply: (event: unknown) => void) => InboundCtx,
  ) {}

  onConnect(): HelloEvent[] {
    return helloEvents(this.connect())
  }

  async onMessage(parsed: unknown, reply: (event: unknown) => void): Promise<void> {
    await applyInbound(this.context(reply), parsed)
  }

  emit(deps: HouseEmitDeps): { emit(event: LoopEvent): void; flush(): Promise<void> } {
    return createHouseEmit(deps)
  }
}
