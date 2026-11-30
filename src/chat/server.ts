import { createServer } from "node:http"
import { readSocketFrame } from "./frame.js"
import { guardConnection, selectAccessProtocol, startupProblem } from "./access.js"
import { join } from "node:path"
import { WebSocketServer, type WebSocket } from "ws"
import { HouseLoop, type LoopEvent } from "../agent/loop.js"
import { createStatusBoard } from "../agent/work-status.js"
import { createExecutor, type Executor } from "../agent/executor.js"
import { createPlanner, type Planner } from "../agent/planner.js"
import { loadEnvFile } from "../boot/env.js"
import { ensureVaultKey, loadBrowserbaseKey, loadXaiKey, saveXaiKey, verifyXaiKey } from "../boot/secrets.js"
import { FakeComputer } from "../computer/computer.js"
import { openChrome } from "../computer/playwright-computer.js"
import { jpegSize } from "../computer/jpeg-size.js"
import type { Computer } from "../computer/computer.js"
import { graceOpen } from "../domain/grace.js"
import { isLiveMission } from "../domain/mission.js"
import { markCommitUnknown } from "../domain/policy.js"
import { createTraceWriter } from "../domain/trace.js"
import type { Mission } from "../domain/types.js"
import {
  BIND_HOST,
  DEFAULT_MODEL,
  DEFAULT_PORT,
  GRACE_POLL_MS,
  HOUSE_HEALTH,
  MISSING_GROK_KEY,
  MISSING_GROK_KEY_ASK,
  MISSING_GROK_KEY_SHORT,
  RESTART_QUESTION,
  SCREEN_INTERVAL_MS,
  SUPERVISE_POLL_MS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WORK_STATUS_POLL_MS,
} from "../config.js"
import { helloEvents } from "../house/hello.js"
import { applyInbound, type InboundCtx } from "../house/inbound.js"
import { openConversation } from "../store/conversation-store.js"
import { openHouse, saveHouse, withSettings } from "../store/house-store.js"
import { loadKey, Vault } from "../vault/vault.js"

await loadEnvFile()

const port = Number(process.env.PORT ?? DEFAULT_PORT)
const accessCode = process.env.OPERO_ACCESS_CODE?.trim() || undefined
const bindHost = process.env.HOST?.trim() || BIND_HOST
const problem = startupProblem(bindHost, accessCode)
if (problem) {
  console.error(problem)
  process.exit(1)
}
const dataDir = process.env.OPERO_DATA_DIR ?? join(process.cwd(), "data")
const mode = process.env.MODEL ?? "live"
const plannerModel = process.env.OPERO_PLANNER_MODEL ?? DEFAULT_MODEL
const actorModel = process.env.OPERO_ACTOR_MODEL ?? DEFAULT_MODEL
await ensureVaultKey(dataDir)
let xaiKey = mode === "fake" ? "fake" : await loadXaiKey(dataDir)

const saved = await openHouse(dataDir)
let house = saved.house
const vault = new Vault(house.vaultPath, loadKey(process.env.OPERO_VAULT_KEY!))
await vault.load().catch(() => undefined)

const browserbaseKey = mode === "fake" ? null : await loadBrowserbaseKey(dataDir)
const computer: Computer = mode === "fake" ? new FakeComputer(house.profileDir) : await openChrome(dataDir)
if (computer instanceof FakeComputer) computer.text = "plan ready"

function fakePlanner(): Planner {
  return {
    async plan({ request }) {
      return {
        type: "plan",
        end: "plan ready",
        outcome: "read",
        steps: [{
          id: "s1",
          text: request,
          site: "the site named in the mission",
          doneWhen: "plan ready",
          commit: false,
          status: "pending",
          pause: false,
          userPause: false,
        }],
      }
    },
    async review() {
      return { type: "approve" }
    },
    async converse() {
      return { type: "reply", text: "Still on the current mission." }
    },
  }
}

function fakeExecutor(): Executor {
  return { async next() { return { type: "done", evidence: "plan ready" } } }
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

function liveBrain(): { planner: Planner; executor: Executor } {
  return {
    planner: createPlanner(plannerModel),
    executor: createExecutor(actorModel),
  }
}

function currentBrain(): { planner: Planner; executor: Executor } {
  if (mode === "fake") return { planner: fakePlanner(), executor: fakeExecutor() }
  if (!xaiKey) return { planner: missingKeyPlanner(), executor: missingKeyExecutor() }
  return liveBrain()
}

const brain = currentBrain()
const sockets = new Set<WebSocket>()

function send(socket: WebSocket, event: unknown): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event))
}

function broadcast(event: unknown): void {
  for (const socket of sockets) send(socket, event)
}

function readyState(): { type: "ready"; ready: boolean; mode: string } {
  return { type: "ready", ready: mode === "fake" || Boolean(xaiKey), mode }
}

const workStatus = createStatusBoard()
const trace = createTraceWriter(dataDir)
let lastActivityMs = saved.runtime?.lastActivityMs ?? Date.now()

const { store: conversation, abortedLeftover } = await openConversation(dataDir, {
  mission: saved.mission,
  lastActivityMs,
})

function touchActivity(): void {
  lastActivityMs = Date.now()
  loop.touchActivity(lastActivityMs)
}

function persist(): void {
  const runtime = {
    ...loop.runtimeState(),
    lastActivityMs,
  }
  void saveHouse(dataDir, house, loop.mission, runtime)
}

if (abortedLeftover) {
  void saveHouse(dataDir, house, abortedLeftover, {
    driver: saved.runtime?.driver ?? "agent",
    notes: saved.runtime?.notes ?? [],
    recent: saved.runtime?.recent ?? [],
    previousAction: saved.runtime?.previousAction ?? null,
    previousUrl: saved.runtime?.previousUrl ?? "",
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
    ...saved.runtime,
    lastActivityMs,
  })
}

const loop = new HouseLoop({
  planner: brain.planner,
  executor: brain.executor,
  computer,
  vault,
  level: house.level,
  language: house.language,
  status: workStatus,
  trace,
  recentThread: () => conversation.recentThread(),
  emit(event: LoopEvent) {
    touchActivity()
    if (event.type === "message") {
      void conversation.appendMessage(event.role, event.text, loop.mission?.id ?? null)
    }
    if (event.type === "question") {
      void conversation.appendMessage("agent", event.question, loop.mission?.id ?? null)
    }
    if ((event.type === "plan" || event.type === "status") && loop.mission) {
      void conversation.saveMission(loop.mission)
    }
    broadcast(event)
    persist()
  },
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

const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
  response.end(JSON.stringify(HOUSE_HEALTH))
})

const wss = new WebSocketServer({ server, handleProtocols: selectAccessProtocol })
wss.on("connection", (socket, request) => {
  if (!guardConnection(socket, request, accessCode)) return
  sockets.add(socket)
  const missions = conversation.snapshot().missions
  for (const event of helloEvents({
    level: house.level,
    language: house.language,
    workStatusPollMs: WORK_STATUS_POLL_MS,
    ready: readyState().ready,
    mode,
    vaultItems: vault.list(),
    messages: conversation.snapshot().messages,
    mission: loop.mission,
    lastMission: missions.at(-1) ?? null,
    pendingCredential: loop.pendingCredential,
  })) {
    send(socket, event)
  }
  socket.on("message", (raw) => {
    void onMessage(socket, String(raw))
  })
  socket.on("close", () => sockets.delete(socket))
})

function inboundCtx(socket: WebSocket): InboundCtx {
  return {
    loop,
    computer,
    vault,
    get house() {
      return house
    },
    setHouse(next) {
      house = withSettings(house, next.level, next.language)
    },
    canThink: mode === "fake" || Boolean(xaiKey),
    workStatus,
    reply: (event) => send(socket, event),
    broadcast,
    touchActivity,
    persist,
    saveKey: (key) => handleSaveKey(socket, key),
  }
}

async function onMessage(socket: WebSocket, raw: string): Promise<void> {
  const parsed = readSocketFrame(raw)
  if (!parsed) return
  await applyInbound(inboundCtx(socket), parsed)
}

async function handleSaveKey(socket: WebSocket, key: string): Promise<void> {
  if (mode === "fake") {
    send(socket, { type: "key_result", ok: true, message: "Fake mode does not need a key." })
    send(socket, readyState())
    return
  }
  if (!key) {
    send(socket, { type: "key_result", ok: false, message: "Paste a Grok API key." })
    return
  }
  send(socket, { type: "key_result", ok: null, message: "Checking key…" })
  try {
    const result = await verifyXaiKey(key)
    if (!result.ok) {
      send(socket, {
        type: "key_result",
        ok: false,
        message: `Key rejected (${result.status}). ${result.detail}`.trim(),
      })
      return
    }
    await saveXaiKey(dataDir, key)
    xaiKey = key
    const next = liveBrain()
    loop.setBrain(next.planner, next.executor)
    send(socket, { type: "key_result", ok: true, message: "Key saved on this machine." })
    broadcast(readyState())
  } catch (error) {
    send(socket, {
      type: "key_result",
      ok: false,
      message: error instanceof Error ? error.message : "Could not check the key.",
    })
  }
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
  await saveHouse(dataDir, house, loop.mission, runtime).catch(() => undefined)
  await computer.close().catch(() => undefined)
  server.close()
}

process.on("SIGINT", () => {
  void shutdown().finally(() => process.exit(0))
})
process.on("SIGTERM", () => {
  void shutdown().finally(() => process.exit(0))
})

server.listen(port, bindHost, () => {
  const waiting = [
    xaiKey || mode === "fake" ? "" : "waiting for Grok key",
    browserbaseKey || mode === "fake" ? "" : "waiting for Browserbase key",
  ].filter(Boolean)
  console.log(`Opero Home → http://${bindHost}:${port} (${mode}, ${accessCode ? "access code required" : "no access code"}${waiting.length ? `, ${waiting.join(", ")}` : ""})`)
})

export { server }
