import { spawn, type ChildProcess } from "node:child_process"
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomUUID,
  sign,
} from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import {
  GatewayClient,
  GatewayClientRequestError,
  getGatewaySessionMessageSubscriptionCoordinator,
  releaseGatewaySessionMessageSubscription,
  startGatewayClientWhenEventLoopReady,
  type DeviceIdentity,
  type GatewayClientHostDeps,
} from "@openclaw/gateway-client"
import {
  readConnectErrorDetailCode,
  readPairingConnectErrorDetails,
} from "@openclaw/gateway-protocol/connect-error-details"
import {
  GATEWAY_CLIENT_CAPS,
  GATEWAY_CLIENT_MODES,
  GATEWAY_CLIENT_NAMES,
} from "@openclaw/gateway-protocol/client-info"
import { PROTOCOL_VERSION } from "@openclaw/gateway-protocol/version"
import { logCloud } from "./cloud-log.js"
import { HOST, OPENCLAW_GATEWAY_PORT, OPENCLAW_SESSION_KEY, PROJECT_DIR } from "./config.js"
import { activityFromToolEvent, pushActivity, threadFromHistoryMessages, type OperoThreadLine } from "./openclaw-map.js"

const OPENCLAW_DEVICE_FILE = resolve(PROJECT_DIR, "..", "openclaw-device.json")
const OPERATOR_SCOPES = ["operator.read", "operator.write"] as const

type StoredDeviceFile = DeviceIdentity & {
  deviceAuth?: Record<string, { token?: string; scopes?: string[] }>
}

type ChatHistoryResponse = {
  messages?: unknown[]
  sessionInfo?: { sessionId?: string }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function readStoredDeviceFile(): StoredDeviceFile | null {
  if (!existsSync(OPENCLAW_DEVICE_FILE)) return null
  try {
    const parsed: unknown = JSON.parse(readFileSync(OPENCLAW_DEVICE_FILE, "utf8"))
    if (!isRecord(parsed)) return null
    const { deviceId, privateKeyPem, publicKeyPem } = parsed
    if (
      typeof deviceId !== "string" ||
      typeof privateKeyPem !== "string" ||
      typeof publicKeyPem !== "string"
    ) {
      return null
    }
    return parsed as StoredDeviceFile
  } catch (err) {
    logCloud({
      level: "warn",
      where: "openclaw.host.device",
      message: "failed to read device identity file",
      err,
    })
    return null
  }
}

function writeStoredDeviceFile(file: StoredDeviceFile) {
  try {
    mkdirSync(dirname(OPENCLAW_DEVICE_FILE), { recursive: true })
    writeFileSync(OPENCLAW_DEVICE_FILE, `${JSON.stringify(file, null, 2)}\n`, "utf8")
  } catch (err) {
    logCloud({
      level: "warn",
      where: "openclaw.host.device",
      message: "failed to persist device identity file",
      err,
    })
    throw err
  }
}

function loadOrCreateDeviceIdentityFile(): StoredDeviceFile {
  const existing = readStoredDeviceFile()
  if (existing?.deviceId && existing.privateKeyPem && existing.publicKeyPem) return existing

  const { publicKey, privateKey } = generateKeyPairSync("ed25519")
  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString()
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }).toString()
  const rawPublic = publicKey.export({ type: "spki", format: "der" }).subarray(-32)
  const deviceId = createHash("sha256").update(rawPublic).digest("hex")
  const created: StoredDeviceFile = { deviceId, privateKeyPem, publicKeyPem, deviceAuth: {} }
  writeStoredDeviceFile(created)
  return created
}

function signDevicePayload(privateKeyPem: string, payload: string): string {
  const key = createPrivateKey(privateKeyPem)
  return sign(null, Buffer.from(payload, "utf8"), key).toString("base64url")
}

function publicKeyRawBase64UrlFromPem(publicKeyPem: string): string {
  const key = createPublicKey(publicKeyPem)
  return key.export({ type: "spki", format: "der" }).subarray(-32).toString("base64url")
}

function createDeviceHostDeps(file: StoredDeviceFile): GatewayClientHostDeps {
  return {
    loadOrCreateDeviceIdentity: () => file,
    signDevicePayload,
    publicKeyRawBase64UrlFromPem,
    loadDeviceAuthToken: ({ role }) => {
      const entry = file.deviceAuth?.[role]
      if (!entry?.token) return null
      return { token: entry.token, scopes: entry.scopes ?? [] }
    },
    storeDeviceAuthToken: ({ role, token, scopes }) => {
      file.deviceAuth = { ...file.deviceAuth, [role]: { token, scopes } }
      writeStoredDeviceFile(file)
    },
    clearDeviceAuthToken: ({ role }) => {
      if (!file.deviceAuth?.[role]) return
      const next = { ...file.deviceAuth }
      delete next[role]
      file.deviceAuth = next
      writeStoredDeviceFile(file)
    },
  }
}

export function toolCrumbFromGatewayPayload(event: string, payload: unknown): string | null {
  if (!isRecord(payload)) return null
  const source =
    event === "session.tool" && isRecord(payload.data)
      ? payload.data
      : event === "agent" && payload.stream === "tool" && isRecord(payload.data)
        ? payload.data
        : payload
  const name = typeof source.name === "string" ? source.name : undefined
  const phase = typeof source.phase === "string" ? source.phase : undefined
  const summary =
    typeof source.summary === "string"
      ? source.summary
      : typeof source.status === "string"
        ? source.status
        : undefined
  if (!name && !phase && !summary) return null
  return activityFromToolEvent({ name, phase, summary })
}

function logPairingRequired(err: unknown) {
  const details = err instanceof GatewayClientRequestError ? err.details : undefined
  const pairing = readPairingConnectErrorDetails(details)
  const requestId = pairing?.requestId
  if (!requestId && readConnectErrorDetailCode(details) !== "PAIRING_REQUIRED") return
  logCloud({
    level: "warn",
    where: "openclaw.host.pairing",
    message: "openclaw pairing required — run openclaw devices approve",
    fields: { requestId: requestId ?? "" },
  })
}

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
  const deviceFile = loadOrCreateDeviceIdentityFile()
  const gatewayUrl = `ws://${HOST}:${OPENCLAW_GATEWAY_PORT}`

  let sessionId: string | undefined
  let toolHandler: ((crumb: string) => void) | null = null
  let assistantHandler: ((text: string) => void) | null = null
  let assistantBuffer = ""

  const connected = Promise.withResolvers<void>()
  let settled = false

  const settleConnect = (ok: boolean, err?: Error) => {
    if (settled) return
    settled = true
    if (ok) connected.resolve()
    else connected.reject(err ?? new Error("openclaw gateway connect failed"))
  }

  const client = new GatewayClient({
    url: gatewayUrl,
    token: process.env.OPENCLAW_GATEWAY_TOKEN,
    role: "operator",
    scopes: [...OPERATOR_SCOPES],
    caps: [GATEWAY_CLIENT_CAPS.TOOL_EVENTS],
    clientName: GATEWAY_CLIENT_NAMES.GATEWAY_CLIENT,
    clientDisplayName: "Opero House",
    mode: GATEWAY_CLIENT_MODES.BACKEND,
    minProtocol: PROTOCOL_VERSION,
    maxProtocol: PROTOCOL_VERSION,
    deviceIdentity: deviceFile,
    hostDeps: createDeviceHostDeps(deviceFile),
    onHelloOk: () => settleConnect(true),
    onConnectError: (err) => {
      logPairingRequired(err)
      settleConnect(false, err)
    },
    onReconnectPaused: () => {
      logCloud({
        level: "warn",
        where: "openclaw.host.connect",
        message: "openclaw gateway reconnect paused",
      })
    },
    onEvent: (evt) => {
      const crumb = toolCrumbFromGatewayPayload(evt.event, evt.payload)
      if (crumb) toolHandler?.(crumb)

      if (evt.event !== "agent" || !isRecord(evt.payload)) return
      const stream = evt.payload.stream
      if (stream === "assistant") {
        const part =
          typeof evt.payload.text === "string"
            ? evt.payload.text
            : typeof evt.payload.delta === "string"
              ? evt.payload.delta
              : ""
        if (part) assistantBuffer += part
        return
      }
      if (stream === "lifecycle") {
        const phase = evt.payload.phase
        if (phase === "start") {
          assistantBuffer = ""
          return
        }
        if (phase === "end" || phase === "error") {
          const trimmed = assistantBuffer.trim()
          assistantBuffer = ""
          if (trimmed) assistantHandler?.(trimmed)
        }
      }
    },
  })

  await startGatewayClientWhenEventLoopReady(client)
  try {
    await connected.promise
  } catch (err) {
    logPairingRequired(err)
    client.stop()
    throw err
  }

  const subscription = await getGatewaySessionMessageSubscriptionCoordinator(client).acquire(
    OPENCLAW_SESSION_KEY,
  )

  return {
    async sendChat(text: string) {
      const params: Record<string, unknown> = {
        sessionKey: OPENCLAW_SESSION_KEY,
        message: text,
        idempotencyKey: randomUUID(),
      }
      if (sessionId) params.sessionId = sessionId
      await client.request("chat.send", params)
    },
    async loadHistory() {
      const history = await client.request<ChatHistoryResponse>("chat.history", {
        sessionKey: OPENCLAW_SESSION_KEY,
        limit: 200,
      })
      const sid = history.sessionInfo?.sessionId
      if (typeof sid === "string" && sid.trim()) sessionId = sid.trim()
      return threadFromHistoryMessages((history.messages ?? []) as Parameters<typeof threadFromHistoryMessages>[0])
    },
    onTool(handler) {
      toolHandler = handler
    },
    onAssistant(handler) {
      assistantHandler = handler
    },
    async close() {
      await releaseGatewaySessionMessageSubscription(subscription)
      client.stop()
      await client.stopAndWait({ timeoutMs: 5_000 })
    },
  }
}