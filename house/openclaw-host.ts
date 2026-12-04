import { spawn, type ChildProcess } from "node:child_process"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { logCloud } from "./cloud-log.js"
import { OPENCLAW_GATEWAY_PORT } from "./config.js"
import { pushActivity, type OperoThreadLine } from "./openclaw-map.js"

export type OpenClawProjection = {
  thread: OperoThreadLine[]
  activity: string[]
  phase: "idle" | "running"
}

type GatewayChild = { stop: () => Promise<void> }

export type GatewaySession = {
  sendChat: (text: string) => Promise<void>
  loadHistory: () => Promise<OperoThreadLine[]>
  onTool: (handler: (crumb: string) => void) => void
  onAssistant: (handler: (text: string) => void) => void
  close: () => Promise<void>
}

export type OpenClawHostDeps = {
  spawnGateway: () => Promise<GatewayChild>
  connectGateway: () => Promise<GatewaySession>
}

export function createOpenClawHost(deps: OpenClawHostDeps) {
  let child: GatewayChild | null = null
  let session: GatewaySession | null = null
  let projection: OpenClawProjection = { thread: [], activity: [], phase: "idle" }
  let publish: ((p: OpenClawProjection) => void) | null = null

  function ready() {
    return session !== null
  }

  function onProjection(handler: (p: OpenClawProjection) => void) {
    publish = handler
  }

  function emit() {
    publish?.(projection)
  }

  async function start() {
    try {
      child = await deps.spawnGateway()
      session = await deps.connectGateway()
      session.onTool((crumb) => {
        projection = {
          ...projection,
          phase: "running",
          activity: pushActivity(projection.activity, crumb),
        }
        emit()
      })
      session.onAssistant((text) => {
        const trimmed = text.trim()
        if (!trimmed) return
        projection = {
          ...projection,
          phase: "idle",
          activity: [],
          thread: [...projection.thread, { role: "agent", text: trimmed }],
        }
        emit()
      })
      projection.thread = await session.loadHistory()
      emit()
    } catch (err) {
      logCloud({
        level: "error",
        where: "openclaw.host.start",
        message: "openclaw host failed to start",
        err,
      })
      throw err
    }
  }

  async function handleUserText(text: string) {
    const trimmed = text.trim()
    if (!trimmed || !session) return
    projection = {
      ...projection,
      phase: "running",
      thread: [...projection.thread, { role: "user", text: trimmed }],
    }
    emit()
    await session.sendChat(trimmed)
  }

  async function stop() {
    await session?.close()
    session = null
    await child?.stop()
    child = null
  }

  return { ready, start, stop, handleUserText, onProjection, projection: () => projection }
}

/** Production spawn per OpenClaw embedding docs. */
export async function spawnOpenClawGateway(): Promise<GatewayChild> {
  const require = createRequire(import.meta.url)
  const packageEntry = require.resolve("openclaw")
  const openclawEntry = resolve(dirname(packageEntry), "..", "openclaw.mjs")
  const child: ChildProcess = spawn(
    process.execPath,
    [openclawEntry, "gateway", "--port", String(OPENCLAW_GATEWAY_PORT), "--allow-unconfigured"],
    {
      env: {
        ...process.env,
        OPENCLAW_DISABLE_BONJOUR: "1",
        OPENCLAW_EXEC_SHELL_SNAPSHOT: "0",
        OPENCLAW_NO_RESPAWN: "1",
        OPENCLAW_SKIP_CHANNELS: "1",
      },
      stdio: ["ignore", "inherit", "inherit"],
    },
  )
  child.on("exit", (code, signal) => {
    logCloud({
      level: "warn",
      where: "openclaw.host.child",
      message: "openclaw gateway exited",
      fields: { code: code ?? -1, signal: signal ?? "" },
    })
  })
  return {
    stop: async () => {
      if (!child.killed) child.kill("SIGTERM")
    },
  }
}

export async function connectOpenClawGateway(): Promise<GatewaySession> {
  throw new Error("connectOpenClawGateway not implemented — Task 3b")
}