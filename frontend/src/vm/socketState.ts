/** Folded house→page socket snapshot (existing contract shapes only). */

export type ThreadMessage = { role: "user" | "agent"; text: string }

export type PlanMission = {
  end: string
  steps: Array<{ text: string; status: string }>
  status?: string
}

export type WorkStatusPayload = {
  missionId?: string
  phase?: string
  stepHint?: string
  lastAction?: string
  updatedAt?: number
  detail?: string
}

export type CredentialRequestPayload = {
  id: string
  site?: string
  domain?: string
  portal?: string
  purpose?: string
  fields?: unknown[]
}

export type VaultField = {
  id: string
  label: string
  secret?: boolean
  value?: string
}

export type VaultItem = {
  id: string
  name?: string
  website?: string
  purpose?: string
  usedBy?: string
  lastUsedAt?: string
  fields?: VaultField[]
}

export type VaultResult = {
  ok: boolean
  message: string
}

export type InboundMessage =
  | { type: "settings"; level?: number; language?: string; workStatusPollMs?: number }
  | { type: "vault"; items?: VaultItem[] }
  | { type: "vault_result"; ok?: boolean; message?: string }
  | {
      type: "vault_reveal"
      id?: string
      fieldId?: string
      value?: string
    }
  | { type: "ready"; ready: boolean; mode?: string }
  | { type: "thread"; messages: ThreadMessage[] }
  | { type: "message"; role: "user" | "agent"; text: string }
  | { type: "thinking"; text: string }
  | { type: "question"; question: string; reason: string }
  | { type: "status"; status: string }
  | { type: "plan"; mission: PlanMission }
  | { type: "screen"; image: string; width?: number; height?: number }
  | { type: "driver"; driver: "user" | "agent" }
  | { type: "credential_request"; request: CredentialRequestPayload | null }
  | { type: "work_status"; status: WorkStatusPayload | null }
  | { type: string; [key: string]: unknown }

export interface ActionLogItem {
  at: number
  text: string
}

export interface SocketStoreState {
  connected: boolean
  ready: boolean
  userName: string
  thread: ThreadMessage[]
  thinkingText: string | null
  question: { question: string; reason: string } | null
  missionStatus: string
  plan: PlanMission | null
  screen: { image: string; width?: number; height?: number } | null
  driver: "user" | "agent"
  credentialRequest: CredentialRequestPayload | null
  workStatus: WorkStatusPayload | null
  actions: ActionLogItem[]
  lastActionSeen: string
  scheduledNext?: { title: string; when: string }
  explanationLevel: 1 | 2
  settingsLanguage?: "en" | "he"
  vaultItems: VaultItem[]
  vaultResult: VaultResult | null
  lastVaultReveal?: { key: string; value: string }
}

export function initialSocketStore(userName = ""): SocketStoreState {
  return {
    connected: false,
    ready: false,
    userName,
    thread: [],
    thinkingText: null,
    question: null,
    missionStatus: "",
    plan: null,
    screen: null,
    driver: "agent",
    credentialRequest: null,
    workStatus: null,
    actions: [],
    lastActionSeen: "",
    explanationLevel: 2,
    vaultItems: [],
    vaultResult: null,
  }
}

function formatActionTime(at: number): string {
  const date = new Date(at)
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
}

function appendAction(state: SocketStoreState, text: string, at: number): SocketStoreState {
  const capped = state.actions.length >= 50 ? state.actions.slice(-49) : state.actions
  return {
    ...state,
    actions: [...capped, { at, text }],
  }
}

export function reduceSocketMessage(
  state: SocketStoreState,
  raw: InboundMessage,
): SocketStoreState {
  switch (raw.type) {
    case "settings": {
      const level = raw.level === 1 ? 1 : raw.level === 2 ? 2 : state.explanationLevel
      const language =
        raw.language === "he" ? "he" : raw.language === "en" ? "en" : state.settingsLanguage
      return {
        ...state,
        explanationLevel: level,
        settingsLanguage: language,
      }
    }
    case "vault":
      return {
        ...state,
        vaultItems: Array.isArray(raw.items)
          ? raw.items.filter(isVaultItem)
          : [],
      }
    case "vault_result":
      return {
        ...state,
        vaultResult: {
          ok: Boolean(raw.ok),
          message: String(raw.message ?? ""),
        },
      }
    case "vault_reveal": {
      const id = typeof raw.id === "string" ? raw.id : ""
      const fieldId = typeof raw.fieldId === "string" ? raw.fieldId : ""
      if (!id || !fieldId) return state
      return {
        ...state,
        lastVaultReveal: {
          key: `${id}/${fieldId}`,
          value: String(raw.value ?? ""),
        },
      }
    }
    case "ready":
      return { ...state, ready: Boolean(raw.ready) }
    case "thread":
      return {
        ...state,
        thread: Array.isArray(raw.messages) ? raw.messages.filter(isThreadLine) : [],
        thinkingText: null,
      }
    case "message":
      if (!isThreadLine(raw)) return state
      return {
        ...state,
        thread: [...state.thread, { role: raw.role, text: raw.text }],
        thinkingText: null,
      }
    case "thinking":
      return { ...state, thinkingText: typeof raw.text === "string" ? raw.text : "" }
    case "question": {
      const text = String(raw.question ?? "")
      return {
        ...state,
        question: {
          question: text,
          reason: String(raw.reason ?? ""),
        },
        missionStatus: "waiting_on_user",
        thinkingText: null,
        thread: [...state.thread, { role: "agent", text }],
      }
    }
    case "status":
      return {
        ...state,
        missionStatus: String(raw.status ?? ""),
        question: raw.status === "waiting_on_user" ? state.question : null,
      }
    case "plan": {
      if (!raw.mission || typeof raw.mission !== "object") return state
      const plan = raw.mission as PlanMission
      return {
        ...state,
        plan,
        missionStatus: plan.status ?? state.missionStatus,
      }
    }
    case "screen":
      return {
        ...state,
        screen: {
          image: String(raw.image ?? ""),
          width: typeof raw.width === "number" ? raw.width : undefined,
          height: typeof raw.height === "number" ? raw.height : undefined,
        },
      }
    case "driver":
      return {
        ...state,
        driver: raw.driver === "user" ? "user" : "agent",
      }
    case "credential_request":
      return {
        ...state,
        credentialRequest:
          raw.request && typeof raw.request === "object"
            ? (raw.request as CredentialRequestPayload)
            : null,
      }
    case "work_status": {
      const status =
        raw.status && typeof raw.status === "object"
          ? (raw.status as WorkStatusPayload)
          : null
      let next = { ...state, workStatus: status }
      const lastAction = status?.lastAction
      if (
        typeof lastAction === "string" &&
        lastAction &&
        lastAction !== state.lastActionSeen
      ) {
        const at = typeof status.updatedAt === "number" ? status.updatedAt : Date.now()
        next = appendAction(next, lastAction, at)
        next = { ...next, lastActionSeen: lastAction }
      }
      return next
    }
    default:
      return state
  }
}

export function foldSocketMessages(
  messages: InboundMessage[],
  seed: SocketStoreState = initialSocketStore(),
): SocketStoreState {
  let state = { ...seed, connected: true }
  for (const message of messages) {
    state = reduceSocketMessage(state, message)
  }
  return state
}

export function activityFromActions(actions: ActionLogItem[]): { time: string; text: string }[] {
  return actions.map((item) => ({
    time: formatActionTime(item.at),
    text: item.text,
  }))
}

function isVaultItem(value: unknown): value is VaultItem {
  if (!value || typeof value !== "object") return false
  const item = value as Record<string, unknown>
  return typeof item.id === "string"
}

function isThreadLine(
  value: unknown,
): value is ThreadMessage {
  if (!value || typeof value !== "object") return false
  const line = value as Record<string, unknown>
  return (
    (line.role === "user" || line.role === "agent") && typeof line.text === "string"
  )
}