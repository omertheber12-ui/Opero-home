import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { MISSION_ABORT_MS, THREAD_RECENT } from "./config.js"
import { isLiveMission, withAborted } from "./mission-rules.js"
import type { AgentAction, House, Language, Level, Mission } from "./mission-rules.js"

export type SavedRuntime = {
  driver: "agent" | "user"
  notes: string[]
  recent: AgentAction[]
  previousAction: AgentAction | null
  previousUrl: string
  lastActivityMs: number
}

/** Language, level, vault path, and browser profile. Stored as `house` in house.json. */
export class UserSettings {
  readonly id: string
  language: Language
  level: Level
  readonly profileDir: string
  readonly vaultPath: string

  constructor(record: House) {
    this.id = record.id
    this.language = record.language
    this.level = record.level
    this.profileDir = record.profileDir
    this.vaultPath = record.vaultPath
  }

  set(level: Level, language: Language): void {
    this.level = level
    this.language = language
  }

  toRecord(): House {
    return {
      id: this.id,
      language: this.language,
      level: this.level,
      profileDir: this.profileDir,
      vaultPath: this.vaultPath,
    }
  }
}

/** Last mission plus driver, recent actions, and activity, for restart. */
export class RunState {
  constructor(
    readonly mission: Mission | null,
    readonly runtime?: SavedRuntime,
  ) {}
}

type HouseFile = {
  house?: House
  mission?: Mission | null
  runtime?: SavedRuntime
}

export async function openHouse(dataDir: string): Promise<{ settings: UserSettings; run: RunState }> {
  await mkdir(dataDir, { recursive: true })
  const file = join(dataDir, "house.json")
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as HouseFile
    if (parsed?.house?.id) {
      return {
        settings: new UserSettings(parsed.house),
        run: new RunState(parsed.mission ?? null, parsed.runtime),
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" && !(error instanceof SyntaxError)) throw error
  }
  const settings = new UserSettings({
    id: "house_builder",
    language: "en",
    level: 2,
    profileDir: join(dataDir, "profile"),
    vaultPath: join(dataDir, "vault.json"),
  })
  const run = new RunState(null)
  await saveHouse(dataDir, settings, null)
  return { settings, run }
}

export async function saveHouse(
  dataDir: string,
  settings: UserSettings,
  mission: Mission | null,
  runtime?: SavedRuntime,
): Promise<void> {
  const payload: { house: House; mission: Mission | null; runtime?: SavedRuntime } = {
    house: settings.toRecord(),
    mission,
  }
  if (runtime) payload.runtime = runtime
  await writeFile(join(dataDir, "house.json"), JSON.stringify(payload, null, 2))
}

export type ConversationMessage = {
  id: string
  role: "user" | "agent"
  text: string
  at: number
  missionId?: string | null
}

export type ConversationSnapshot = {
  id: string
  messages: ConversationMessage[]
  missions: Mission[]
  updatedAt: number
}

export type OpenConversationResult = {
  store: ConversationStore
  /** Live leftover aborted on an empty thread; caller should sync house.json. */
  abortedLeftover: Mission | null
}

/**
 * The chat thread for one house, plus the missions recorded on that thread.
 * Settings and restart state live in UserSettings and RunState.
 */
export class ConversationStore {
  private readonly data: ConversationSnapshot
  private nextMessageId: number
  private chain: Promise<void> = Promise.resolve()

  constructor(
    snapshot: ConversationSnapshot,
    private readonly save: (snapshot: ConversationSnapshot) => Promise<void>,
  ) {
    this.data = structuredClone(snapshot)
    this.nextMessageId = this.data.messages.length + 1
  }

  /** Saves a copy of the current data, after any save already under way. */
  private persist(): Promise<void> {
    this.data.updatedAt = Date.now()
    const copy = structuredClone(this.data)
    const next = this.chain.then(() => this.save(copy))
    // A failed save still rejects for its caller, but must not stop the saves after it.
    this.chain = next.catch(() => undefined)
    return next
  }

  snapshot(): ConversationSnapshot {
    return {
      id: this.data.id,
      messages: [...this.data.messages],
      missions: this.data.missions.map((mission) => ({ ...mission })),
      updatedAt: this.data.updatedAt,
    }
  }

  recentThread(limit = THREAD_RECENT): Array<{ role: "user" | "agent"; text: string }> {
    return this.data.messages.slice(-limit).map((message) => ({ role: message.role, text: message.text }))
  }

  async appendMessage(
    role: "user" | "agent",
    text: string,
    missionId: string | null = null,
  ): Promise<ConversationMessage> {
    const message: ConversationMessage = {
      id: `msg${this.nextMessageId++}`,
      role,
      text,
      at: Date.now(),
      missionId,
    }
    this.data.messages.push(message)
    await this.persist()
    return message
  }

  async saveMission(mission: Mission): Promise<void> {
    const index = this.data.missions.findIndex((item) => item.id === mission.id)
    if (index >= 0) this.data.missions[index] = mission
    else this.data.missions.push(mission)
    await this.persist()
  }

  async abortQuietMissions(nowMs: number, lastActivityMs: number): Promise<Mission | null> {
    let aborted: Mission | null = null
    this.data.missions = this.data.missions.map((mission) => {
      if (!isLiveMission(mission)) return mission
      if (nowMs - lastActivityMs < MISSION_ABORT_MS) return mission
      aborted = withAborted(mission)
      return aborted
    })
    if (aborted) await this.persist()
    return aborted
  }
}

function conversationPath(dataDir: string): string {
  return join(dataDir, "conversation.json")
}

function blankConversation(): ConversationSnapshot {
  return {
    id: "conversation_house",
    messages: [],
    missions: [],
    updatedAt: Date.now(),
  }
}

function asConversation(value: unknown): ConversationSnapshot | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  if (typeof record.id !== "string" || !Array.isArray(record.messages) || !Array.isArray(record.missions)) {
    return null
  }
  return {
    id: record.id,
    messages: record.messages as ConversationMessage[],
    missions: record.missions as Mission[],
    updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
  }
}

export async function openConversation(
  dataDir: string,
  leftover?: { mission: Mission | null; lastActivityMs?: number },
): Promise<OpenConversationResult> {
  await mkdir(dataDir, { recursive: true })
  const file = conversationPath(dataDir)
  let data = blankConversation()
  let loaded = false
  try {
    const parsed = asConversation(JSON.parse(await readFile(file, "utf8")))
    if (parsed) {
      data = parsed
      loaded = true
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" && !(error instanceof SyntaxError)) throw error
  }

  let abortedLeftover: Mission | null = null

  if (!loaded && leftover?.mission) {
    // First conversation file: a leftover live mission must not block the next request.
    const mission = isLiveMission(leftover.mission) ? withAborted(leftover.mission) : leftover.mission
    if (isLiveMission(leftover.mission)) abortedLeftover = mission
    data.missions = [mission]
    data.updatedAt = Date.now()
    await writeFile(file, JSON.stringify(data, null, 2))
  } else if (!loaded) {
    await writeFile(file, JSON.stringify(data, null, 2))
  }

  // Empty thread: no live mission may remain, including a house leftover still waiting_on_user.
  if (data.messages.length === 0) {
    let changed = false
    if (leftover?.mission && isLiveMission(leftover.mission)) {
      const aborted = withAborted(leftover.mission)
      const index = data.missions.findIndex((mission) => mission.id === leftover.mission!.id)
      if (index < 0) {
        data.missions.push(aborted)
        changed = true
      } else if (isLiveMission(data.missions[index]!)) {
        data.missions[index] = aborted
        changed = true
      }
      abortedLeftover = index >= 0 && data.missions[index]?.status === "aborted" ? data.missions[index]! : aborted
    }
    data.missions = data.missions.map((mission) => {
      if (!isLiveMission(mission)) return mission
      changed = true
      const aborted = withAborted(mission)
      abortedLeftover = aborted
      return aborted
    })
    if (changed) {
      data.updatedAt = Date.now()
      await writeFile(file, JSON.stringify(data, null, 2))
    }
  }

  const store = createConversationStore(data, (snapshot) => writeFile(file, JSON.stringify(snapshot, null, 2)))

  return { store, abortedLeftover }
}

/**
 * The in-memory conversation. `save` gets the whole snapshot each time it changes;
 * the file house writes it to disk, the cloud house to its store.
 */
export function createConversationStore(
  snapshot: ConversationSnapshot,
  save: (snapshot: ConversationSnapshot) => Promise<void>,
): ConversationStore {
  return new ConversationStore(snapshot, save)
}
