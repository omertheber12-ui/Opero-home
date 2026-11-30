import { readSocketFrame } from "../chat/frame.js"
import { WORK_STATUS_POLL_MS } from "../config.js"
import { helloEvents } from "../house/hello.js"
import { bearerOk } from "./access.js"
import { WORK_STATUS_KEY, kick, recoverIfStale, type CloudEnv, type CloudState } from "./house.js"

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
  // The page polls this every second during a mission. The answer rides on every events
  // response (`workStatus`), so it never takes the lock from a round or fills the log.
  if (event.type === "work_status") return json(202, { ok: true })
  await env.store.pushInbox(inboxLine(event))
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

/** The cloud house answers these from the type alone: their secrets never reach Redis. */
const TYPE_ONLY = new Set(["vault_save", "vault_upsert", "vault_reveal", "credential_save", "credential_skip"])

function inboxLine(event: Record<string, unknown>): Record<string, unknown> {
  // The cloud key is a project env var: never park a pasted key. The house still answers
  // save_key with the "set it in the environment" line.
  if (event.type === "save_key") return { type: "save_key", key: "" }
  if (TYPE_ONLY.has(event.type as string)) return { type: event.type }
  return event
}

async function readWorkStatus(env: HttpEnv): Promise<unknown> {
  const raw = await env.store.get(WORK_STATUS_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) ?? null
  } catch {
    return null
  }
}

/** The only query params read: `after` (a seq, bad values read as 0) and `hello` (exactly "1"). */
function readQuery(request: Request): { after: number; hello: boolean } {
  const params = new URL(request.url).searchParams
  const raw = Number(params.get("after") ?? "0")
  return {
    after: Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0,
    hello: params.get("hello") === "1",
  }
}

export async function handleEvents(env: HttpEnv, request: Request): Promise<Response> {
  if (!bearerOk(request, env.accessCode)) return json(401, { error: "unauthorized" })
  // Must finish before the response (Vercel freezes the function after it); never fails the poll.
  try {
    await recoverIfStale(env)
  } catch {
    // Best effort: the next poll tries again.
  }
  const { after, hello: wantsHello } = readQuery(request)
  // Same value as the `status` of the house's work_status reply. The page delivers it as one.
  const workStatus = await readWorkStatus(env)
  // Hello only when asked: a page on an empty log keeps polling after=0 and must get seq 1.
  if (wantsHello) return hello(env, workStatus)
  const { events, latest } = await env.store.eventsAfter(after)
  const body: Record<string, unknown> = { events, latest, workStatus }
  if (latest > after) {
    const screen = await env.store.latestScreen()
    if (screen && screen.seq > after) body.screen = screenEvent(screen)
  }
  return json(200, body)
}

function screenEvent(screen: { image: string; width: number; height: number }) {
  return { type: "screen", image: screen.image, width: screen.width, height: screen.height }
}

/**
 * The connect bundle. `latest` is the event seq the saved state was written at, so the thread
 * carries exactly the lines up to it: the next poll (after=latest) shows each later line once.
 */
async function hello(env: HttpEnv, workStatus: unknown): Promise<Response> {
  const saved = await env.store.loadStateWithSeq<Partial<CloudState>>()
  const state = saved?.state ?? null
  const latest = saved ? saved.seq : (await env.store.eventsAfter(0)).latest
  const body: Record<string, unknown> = {
    events: [],
    latest,
    workStatus,
    hello: helloEvents({
      level: state?.house?.level ?? 2,
      language: state?.house?.language ?? "en",
      workStatusPollMs: WORK_STATUS_POLL_MS,
      ready: env.canThink ?? true,
      // The cloud always runs the live model.
      mode: "live",
      vaultItems: [],
      messages: (state?.conversation?.messages ?? []).map((m) => ({ role: m.role, text: m.text })),
      mission: state?.loop?.mission ?? null,
      lastMission: state?.conversation?.missions?.at(-1) ?? null,
      // The cloud loop shows no sign-in card.
      pendingCredential: null,
    }),
  }
  // A newer screen (saved after the state) comes with the next poll instead.
  const screen = await env.store.latestScreen()
  if (screen && screen.seq <= latest) body.screen = screenEvent(screen)
  return json(200, body)
}
