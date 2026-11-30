import { readSocketFrame } from "../chat/frame.js"
import { WORK_STATUS_POLL_MS } from "../config.js"
import { helloEvents } from "../house/hello.js"
import { bearerOk } from "./access.js"
import { kick, recoverIfStale, type CloudEnv, type CloudState } from "./house.js"

export type HttpEnv = CloudEnv & { accessCode: string | undefined }

/** Largest body `POST /api/send` takes, in bytes. */
export const MAX_BODY = 64 * 1024

/**
 * The page-to-house message types of `frontend/socket-contract.json` (pageToHouse plus
 * houseInboundAliases). Kept here because the house build cannot import from `frontend/`;
 * test/cloud-api.test.ts checks it against the contract.
 */
export const PAGE_TO_HOUSE_TYPES: ReadonlySet<string> = new Set([
  "mission",
  "steer",
  "answer",
  "edit_end",
  "level",
  "language",
  "driver",
  "save_key",
  "vault_list",
  "vault_save",
  "vault_remove",
  "vault_upsert",
  "vault_delete",
  "vault_reveal",
  "credential_save",
  "credential_skip",
  "click",
  "scroll",
  "press",
  "type",
  "work_status",
])

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })

export async function handleSend(env: HttpEnv, request: Request): Promise<Response> {
  if (!bearerOk(request, env.accessCode)) return json(401, { error: "unauthorized" })
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > MAX_BODY) return json(413, { error: "too large" })
  const raw = await request.text()
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY) return json(413, { error: "too large" })
  const event = readSocketFrame(raw)
  if (!event || !PAGE_TO_HOUSE_TYPES.has(event.type as string)) return json(400, { error: "bad message" })
  // The cloud key is a project env var: never park a pasted key in the inbox. The house still
  // answers save_key with the "set it in the environment" line.
  await env.store.pushInbox(event.type === "save_key" ? { type: "save_key", key: "" } : event)
  try {
    await kick(env)
  } catch {
    // The line is already in the inbox: recoverIfStale (run on every poll) kicks it later.
  }
  return json(202, { ok: true })
}

/**
 * A route that builds its env on the first request and keeps it. If the env cannot be built
 * (missing Redis env vars, say), it answers 503 without the reason, and only to a caller with
 * the right code; the code is then read straight from OPERO_ACCESS_CODE. A later request tries again.
 */
export function lazyRoute(
  make: () => HttpEnv,
  handler: (env: HttpEnv, request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  let env: HttpEnv | undefined
  const getEnv = () => (env ??= make())
  return async (request) => {
    let current: HttpEnv
    try {
      current = getEnv()
    } catch {
      const code = process.env.OPERO_ACCESS_CODE?.trim() || undefined
      if (!bearerOk(request, code)) return json(401, { error: "unauthorized" })
      return json(503, { error: "not configured" })
    }
    return handler(current, request)
  }
}

function readAfter(request: Request): number {
  const raw = Number(new URL(request.url).searchParams.get("after") ?? "0")
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0
}

export async function handleEvents(env: HttpEnv, request: Request): Promise<Response> {
  if (!bearerOk(request, env.accessCode)) return json(401, { error: "unauthorized" })
  // Must finish before the response (Vercel freezes the function after it); never fails the poll.
  try {
    await recoverIfStale(env)
  } catch {
    // Best effort: the next poll tries again.
  }
  const after = readAfter(request)
  const { events, latest } = await env.store.eventsAfter(after)
  const body: Record<string, unknown> = { events, latest }
  if (latest > after) {
    const screen = await env.store.latestScreen()
    if (screen && screen.seq > after) {
      body.screen = { type: "screen", image: screen.image, width: screen.width, height: screen.height }
    }
  }
  if (after === 0) {
    const state = await env.store.loadState<Partial<CloudState>>()
    body.hello = helloEvents({
      level: state?.house?.level ?? 2,
      language: state?.house?.language ?? "en",
      workStatusPollMs: WORK_STATUS_POLL_MS,
      ready: env.canThink ?? true,
      mode: process.env.MODEL ?? "live",
      vaultItems: [],
      messages: (state?.conversation?.messages ?? []).map((m) => ({ role: m.role, text: m.text })),
      mission: state?.loop?.mission ?? null,
      lastMission: state?.conversation?.missions?.at(-1) ?? null,
      // The cloud loop shows no sign-in card.
      pendingCredential: null,
    })
  }
  return json(200, body)
}
