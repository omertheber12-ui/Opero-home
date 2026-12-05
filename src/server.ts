import { randomBytes } from "node:crypto"
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"
import { join } from "node:path"
import { WebSocketServer, type WebSocket } from "ws"
import { ActorAgent, PlannerAgent, type Executor, type Planner } from "./agents.js"
import { jpegSize, loadKeyFile, StagehandComputer } from "./computer.js"
import {
  BIND_HOST,
  DEFAULT_MODEL,
  DEFAULT_PORT,
  GRACE_POLL_MS,
  HOUSE_HEALTH,
  MISSING_GROK_KEY,
  MISSING_GROK_KEY_ASK,
  MISSING_GROK_KEY_SHORT,
  MODEL_FAKE_REMOVED,
  RESTART_QUESTION,
  SCREEN_INTERVAL_MS,
  SUPERVISE_POLL_MS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WORK_STATUS_POLL_MS,
} from "./config.js"
import { House, readSocketFrame } from "./house.js"
import { graceOpen, isLiveMission, markCommitUnknown, createTraceWriter, type Mission } from "./mission-rules.js"
import { createStatusBoard, MissionRunner } from "./mission-runner.js"
import { openConversation, openHouse, saveHouse } from "./stores.js"
import { loadKey, Vault } from "./vault.js"

/** Load KEY=VALUE pairs from `.env.local` into process.env when the key is unset. */
export async function loadEnvFile(cwd = process.cwd()): Promise<void> {
  const path = join(cwd, ".env.local")
  let raw: string
  try {
    raw = await readFile(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return
    throw error
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const eq = trimmed.indexOf("=")
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

export async function ensureVaultKey(dataDir: string): Promise<string> {
  if (process.env.OPERO_VAULT_KEY) return process.env.OPERO_VAULT_KEY
  await mkdir(dataDir, { recursive: true })
  const path = join(dataDir, "vault.key")
  try {
    const existing = (await readFile(path, "utf8")).trim()
    if (existing) {
      process.env.OPERO_VAULT_KEY = existing
      return existing
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
  }
  const key = randomBytes(32).toString("base64")
  await writeFile(path, key, { mode: 0o600 })
  await chmod(path, 0o600)
  process.env.OPERO_VAULT_KEY = key
  return key
}

function missingKeyPlanner(): Planner {
  return {
    async plan() {
      throw new Error(MISSING_GROK_KEY)
    },
    async review() {
      return { type: "ask", question: MISSING_GROK_KEY_ASK, reason: "machine" }
    },
    async converse() {
      return { type: "reply", text: MISSING_GROK_KEY_SHORT }
    },
  }
}

function missingKeyExecutor(): Executor {
  return {
    async next() {
      throw new Error(MISSING_GROK_KEY)
    },
  }
}

/** Local house: env, vault, Stagehand, agents, MissionRunner, and the socket. */
export class OperoServer {
  private constructor(readonly http: Server) {}

  static async start(): Promise<OperoServer> {
    await loadEnvFile()

    if (process.env.MODEL === "fake") {
      throw new Error(MODEL_FAKE_REMOVED)
    }

    const port = Number(process.env.PORT ?? DEFAULT_PORT)
    const bindHost = process.env.HOST?.trim() || BIND_HOST
    const dataDir = process.env.OPERO_DATA_DIR ?? join(process.cwd(), "data")
    const mode = process.env.MODEL ?? "live"
    const plannerModel = process.env.OPERO_PLANNER_MODEL ?? DEFAULT_MODEL
    const actorModel = process.env.OPERO_ACTOR_MODEL ?? DEFAULT_MODEL
    await ensureVaultKey(dataDir)
    const xaiKey = await loadKeyFile(dataDir, "xai.key", "XAI_API_KEY")

    const { settings, run } = await openHouse(dataDir)
    const vault = new Vault(settings.vaultPath, loadKey(process.env.OPERO_VAULT_KEY!))
    await vault.load().catch(() => undefined)

    const browserbaseKey = await loadKeyFile(dataDir, "browserbase.key", "BROWSERBASE_API_KEY")
    const computer = new StagehandComputer({ dataDir })

    const brain = xaiKey
      ? { planner: new PlannerAgent(plannerModel), executor: new ActorAgent(actorModel) }
      : { planner: missingKeyPlanner(), executor: missingKeyExecutor() }
    const sockets = new Set<WebSocket>()

    function send(socket: WebSocket, event: unknown): void {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event))
    }

    function broadcast(event: unknown): void {
      for (const socket of sockets) send(socket, event)
    }

    function readyState(): { type: "ready"; ready: boolean; mode: string } {
      return { type: "ready", ready: Boolean(xaiKey), mode }
    }

    const workStatus = createStatusBoard()
    const trace = createTraceWriter(dataDir)
    let lastActivityMs = run.runtime?.lastActivityMs ?? Date.now()

    const { store: conversation, abortedLeftover } = await openConversation(dataDir, {
      mission: run.mission,
      lastActivityMs,
    })

    let loop!: MissionRunner

    function touchActivity(): void {
      lastActivityMs = Date.now()
      loop.touchActivity(lastActivityMs)
    }

    function persist(): void {
      const runtime = {
        ...loop.runtimeState(),
        lastActivityMs,
      }
      void saveHouse(dataDir, settings, loop.mission, runtime)
    }

    if (abortedLeftover) {
      void saveHouse(dataDir, settings, abortedLeftover, {
        driver: run.runtime?.driver ?? "agent",
        notes: run.runtime?.notes ?? [],
        recent: run.runtime?.recent ?? [],
        previousAction: run.runtime?.previousAction ?? null,
        previousUrl: run.runtime?.previousUrl ?? "",
        lastActivityMs,
      })
    }

    function restoreSavedMission(savedMission: Mission | null): void {
      if (!savedMission || !isLiveMission(savedMission)) return
      let mission = savedMission
      if (mission.lastCommit?.outcome === "started") {
        mission = markCommitUnknown(mission)
      }
      if (mission.status === "running") {
        mission = {
          ...mission,
          status: "waiting_on_user",
          question: RESTART_QUESTION,
          questionReason: "machine",
        }
      }
      loop.restoreMission(mission, {
        ...run.runtime,
        lastActivityMs,
      })
    }

    const pages: House = new House(
      () => {
        const missions = conversation.snapshot().missions
        return {
          level: settings.level,
          language: settings.language,
          workStatusPollMs: WORK_STATUS_POLL_MS,
          ready: readyState().ready,
          mode,
          vaultItems: vault.list(),
          messages: conversation.snapshot().messages,
          mission: loop.mission,
          lastMission: missions.at(-1) ?? null,
          pendingCredential: loop.pendingCredential,
        }
      },
      (reply) => ({
        loop,
        computer,
        vault,
        get house() {
          return settings
        },
        setHouse(next) {
          settings.set(next.level, next.language)
        },
        canThink: Boolean(xaiKey),
        workStatus,
        reply,
        broadcast,
        touchActivity,
        persist,
      }),
    )

    // The local house never awaits flush(): writes land in the background as before.
    const houseEmit = pages.emit({
      conversation,
      broadcast,
      touchActivity,
      persist,
      getMission: () => loop.mission,
    })

    loop = new MissionRunner({
      planner: brain.planner,
      executor: brain.executor,
      computer,
      vault,
      level: settings.level,
      language: settings.language,
      status: workStatus,
      trace,
      recentThread: () => conversation.recentThread(),
      emit: houseEmit.emit,
    })

    const liveFromConversation = [...conversation.snapshot().missions].reverse().find((mission) => isLiveMission(mission))
    restoreSavedMission(liveFromConversation ?? null)
    loop.abortIfQuiet(Date.now())
    if (loop.mission && isLiveMission(loop.mission)) {
      void conversation.saveMission(loop.mission)
    }
    if (
      loop.mission &&
      (loop.mission.status === "waiting_on_user" || loop.mission.status === "running") &&
      graceOpen(Date.now(), lastActivityMs)
    ) {
      void loop.reconcileAfterRestart().then(() => persist())
    }

    const http = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
      response.end(JSON.stringify(HOUSE_HEALTH))
    })

    const wss = new WebSocketServer({ server: http })
    wss.on("connection", (socket) => {
      sockets.add(socket)
      for (const event of pages.onConnect()) {
        send(socket, event)
      }
      socket.on("message", (raw) => {
        void onMessage(socket, String(raw))
      })
      socket.on("close", () => sockets.delete(socket))
    })

    async function onMessage(socket: WebSocket, raw: string): Promise<void> {
      const parsed = readSocketFrame(raw)
      if (!parsed) return
      await pages.onMessage(parsed, (event) => send(socket, event))
    }

    setInterval(() => {
      const status = loop.mission?.status
      if (status !== "running" && status !== "waiting_on_user") return
      void computer
        .screenshot()
        .then((image) => {
          if (image.length === 0) return
          const size = jpegSize(image) ?? { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT }
          broadcast({ type: "screen", image: image.toString("base64"), width: size.width, height: size.height })
        })
        .catch(() => undefined)
    }, SCREEN_INTERVAL_MS)

    setInterval(() => {
      void loop.supervise().catch(() => undefined)
    }, SUPERVISE_POLL_MS)

    setInterval(() => {
      if (loop.abortIfQuiet(Date.now())) {
        persist()
        return
      }
      if (graceOpen(Date.now(), lastActivityMs)) return
      const status = loop.mission?.status
      if (status === "running") return
      void computer.close().catch(() => undefined)
    }, GRACE_POLL_MS)

    async function shutdown(): Promise<void> {
      const runtime = { ...loop.runtimeState(), lastActivityMs }
      await saveHouse(dataDir, settings, loop.mission, runtime).catch(() => undefined)
      await computer.close().catch(() => undefined)
      http.close()
    }

    process.on("SIGINT", () => {
      void shutdown().finally(() => process.exit(0))
    })
    process.on("SIGTERM", () => {
      void shutdown().finally(() => process.exit(0))
    })

    http.listen(port, bindHost, () => {
      const waiting = [
        xaiKey ? "" : "missing XAI_API_KEY",
        browserbaseKey ? "" : "waiting for Browserbase key",
      ].filter(Boolean)
      console.log(`Opero Home → http://${bindHost}:${port} (${mode}${waiting.length ? `, ${waiting.join(", ")}` : ""})`)
    })

    return new OperoServer(http)
  }
}

await OperoServer.start()
