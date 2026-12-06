import { createServer } from "node:http"
import { readSocketFrame } from "./frame.js"
import { join } from "node:path"
import { WebSocketServer, type WebSocket } from "ws"
import { HouseLoop } from "../agent/loop.js"
import { createStatusBoard } from "../agent/work-status.js"
import { loadEnvFile } from "../boot/env.js"
import { ensureVaultKey, loadBrowserbaseKey } from "../boot/secrets.js"
import { FakeComputer } from "../computer/computer.js"
import { openPlaywrightMcp } from "../computer/playwright-mcp-computer.js"
import { openStagehand } from "../computer/stagehand-computer.js"
import { jpegSize } from "../computer/jpeg-size.js"
import type { Computer } from "../computer/computer.js"
import { graceOpen } from "../domain/grace.js"
import { isLiveMission } from "../domain/mission.js"
import { createTraceWriter } from "../domain/trace.js"
import type { Mission } from "../domain/types.js"
import {
  BIND_HOST,
  DEFAULT_PORT,
  GRACE_POLL_MS,
  HOUSE_HEALTH,
  liveComputerKind,
  RESTART_QUESTION,
  SCREEN_INTERVAL_MS,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WORK_STATUS_POLL_MS,
} from "../config.js"
import { createHouseEmit } from "../house/emit.js"
import { helloEvents } from "../house/hello.js"
import { applyInbound, type InboundCtx } from "../house/inbound.js"
import { openConversation } from "../store/conversation-store.js"
import { openHouse, saveHouse, withSettings } from "../store/house-store.js"
import { loadKey, Vault } from "../vault/vault.js"

await loadEnvFile()

const port = Number(process.env.PORT ?? DEFAULT_PORT)
const bindHost = process.env.HOST?.trim() || BIND_HOST
const dataDir = process.env.OPERO_DATA_DIR ?? join(process.cwd(), "data")
const mode = process.env.MODEL ?? "live"
await ensureVaultKey(dataDir)

const saved = await openHouse(dataDir)
let house = saved.house
const vault = new Vault(house.vaultPath, loadKey(process.env.OPERO_VAULT_KEY!))
await vault.load().catch(() => undefined)

const browserbaseKey = mode === "fake" ? null : await loadBrowserbaseKey(dataDir)
const computer: Computer = mode === "fake" ? new FakeComputer(house.profileDir) : await openLiveComputer(dataDir)
if (computer instanceof FakeComputer) computer.text = "plan ready"

const sockets = new Set<WebSocket>()

function send(socket: WebSocket, event: unknown): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event))
}

function broadcast(event: unknown): void {
  for (const socket of sockets) send(socket, event)
}

function readyState(): { type: "ready"; ready: boolean; mode: string } {
  return { type: "ready", ready: mode === "fake" || Boolean(browserbaseKey), mode }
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
    lastActivityMs,
  })
}

function restoreSavedMission(savedMission: Mission | null): void {
  if (!savedMission || !isLiveMission(savedMission)) return
  let mission = savedMission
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

// The local house never awaits flush(): writes land in the background as before.
const houseEmit = createHouseEmit({
  conversation,
  broadcast,
  touchActivity,
  persist,
  getMission: () => loop.mission,
})

const loop = new HouseLoop({
  computer,
  vault,
  level: house.level,
  language: house.language,
  status: workStatus,
  trace,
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

const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" })
  response.end(JSON.stringify(HOUSE_HEALTH))
})

const wss = new WebSocketServer({ server })
wss.on("connection", (socket) => {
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
  })) {
    send(socket, event)
  }
  socket.on("message", (raw) => {
    void onMessage(socket, String(raw))
  })
  socket.on("close", () => sockets.delete(socket))
})

async function openLiveComputer(dir: string): Promise<Computer> {
  const kind = liveComputerKind()
  switch (kind) {
    case "playwright":
      return openPlaywrightMcp(dir)
    case "stagehand":
      return openStagehand(dir)
    default: {
      const unreachable: never = kind
      return unreachable
    }
  }
}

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
    canThink: mode === "fake" || Boolean(browserbaseKey),
    workStatus,
    reply: (event) => send(socket, event),
    broadcast,
    touchActivity,
    persist,
  }
}

async function onMessage(socket: WebSocket, raw: string): Promise<void> {
  const parsed = readSocketFrame(raw)
  if (!parsed) return
  await applyInbound(inboundCtx(socket), parsed)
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
  const waiting = browserbaseKey || mode === "fake" ? [] : ["waiting for Browserbase key"]
  console.log(`Opero Home → http://${bindHost}:${port} (${mode}${waiting.length ? `, ${waiting.join(", ")}` : ""})`)
})

export { server }
