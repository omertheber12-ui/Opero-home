import { afterEach, describe, expect, it, vi } from "vitest"
import { loadContract } from "../frontend/contract.mjs"
import { bearerOk } from "../src/cloud/access.js"
import { MAX_BODY, PAGE_TO_HOUSE_TYPES, handleEvents, handleSend, lazyRoute, type HttpEnv } from "../src/cloud/http.js"
import { memoryScheduler } from "../src/cloud/queue.js"
import { memoryStore } from "../src/cloud/store.js"
import { CloudFakeComputer } from "./helpers/cloud-fakes.js"
import { fakeBrain } from "./helpers/loop-fakes.js"
import type { AgentAction } from "../src/domain/types.js"

const CODE = "a".repeat(32)

function env(): HttpEnv & { scheduler: ReturnType<typeof memoryScheduler> } {
  const computer = new CloudFakeComputer("/tmp/x")
  computer.text = "plan ready"
  return {
    store: memoryStore(),
    scheduler: memoryScheduler(),
    makeComputer: async () => computer,
    brain: () => fakeBrain([{ type: "done", evidence: "plan ready" }] as AgentAction[]),
    accessCode: CODE,
  }
}

const req = (method: string, path: string, body?: unknown, code: string | null = CODE) => {
  const headers: Record<string, string> = { "content-type": "application/json" }
  if (code !== null) headers.authorization = `Bearer ${code}`
  return new Request(`https://x.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

type EventsBody = {
  events: Array<{ seq: number; event: { type: string; items?: unknown[]; ok?: boolean } }>
  latest: number
  hello?: Array<{ type: string; items?: unknown[] }>
  screen?: { type: string }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("bearerOk", () => {
  const withAuth = (value: string) => new Request("https://x.test/", { headers: { authorization: value } })

  it("accepts the right code and nothing else", () => {
    expect(bearerOk(withAuth(`Bearer ${CODE}`), CODE)).toBe(true)
    expect(bearerOk(withAuth(`Bearer ${CODE}x`), CODE)).toBe(false)
    expect(bearerOk(withAuth(CODE), CODE)).toBe(false)
    expect(bearerOk(withAuth("Bearer "), CODE)).toBe(false)
    expect(bearerOk(new Request("https://x.test/"), CODE)).toBe(false)
  })

  it("fails closed when the deployment has no code", () => {
    expect(bearerOk(withAuth("Bearer "), undefined)).toBe(false)
    expect(bearerOk(withAuth("Bearer anything"), "")).toBe(false)
  })

  it("never reads the code from the query string", () => {
    expect(bearerOk(new Request(`https://x.test/?code=${CODE}&access=${CODE}`), CODE)).toBe(false)
  })
})

describe("cloud http", () => {
  it("rejects a missing or wrong code with 401 and never echoes it", async () => {
    const e = env()
    const res = await handleSend(e, req("POST", "/api/send", { type: "mission", text: "x" }, "wrong-code-wrong-code"))
    expect(res.status).toBe(401)
    expect(await res.text()).not.toContain("wrong-code")
    expect((await handleSend(e, req("POST", "/api/send", { type: "mission", text: "x" }, null))).status).toBe(401)
    expect((await handleEvents(e, req("GET", "/api/events?after=0", undefined, "nope"))).status).toBe(401)
    expect(await e.store.inboxLength()).toBe(0)
  })

  it("rejects every request when the deployment has no access code", async () => {
    const e = { ...env(), accessCode: undefined }
    expect((await handleSend(e, req("POST", "/api/send", { type: "mission", text: "x" }))).status).toBe(401)
    expect((await handleEvents(e, req("GET", "/api/events?after=0"))).status).toBe(401)
  })

  it("send accepts a contract message and the events endpoint returns the result", async () => {
    const e = env()
    expect((await handleSend(e, req("POST", "/api/send", { type: "mission", text: "check" }))).status).toBe(202)
    const res = await handleEvents(e, req("GET", "/api/events?after=0"))
    expect(res.headers.get("cache-control")).toBe("no-store")
    const body = (await res.json()) as EventsBody
    expect(body.events.map((x) => x.event.type)).toContain("plan")
  })

  it("events with after=0 starts with the hello bundle", async () => {
    const e = env()
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    expect(body.hello?.map((x) => x.type).slice(0, 2)).toEqual(["settings", "ready"])
    expect(body.hello?.find((x) => x.type === "vault")?.items).toEqual([])
  })

  it("events after N skips the hello bundle", async () => {
    const e = env()
    await handleSend(e, req("POST", "/api/send", { type: "mission", text: "check" }))
    const first = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    const next = (await (await handleEvents(e, req("GET", `/api/events?after=${first.latest}`))).json()) as EventsBody
    expect(next.hello).toBeUndefined()
    expect(next.events).toEqual([])
    expect(next.screen).toBeUndefined()
  })

  it("a bad after is read as 0", async () => {
    const e = env()
    for (const after of ["abc", "-5", "", "Infinity"]) {
      const res = await handleEvents(e, req("GET", `/api/events?after=${after}`))
      expect(res.status).toBe(200)
      expect(((await res.json()) as EventsBody).hello).toBeDefined()
    }
  })

  it("only reads the screen when there is something newer", async () => {
    const e = env()
    await e.store.saveScreen({ image: "abc", width: 1, height: 1 })
    const spy = vi.spyOn(e.store, "latestScreen")
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    expect(body.screen?.type).toBe("screen")
    expect(spy).toHaveBeenCalledTimes(1)
    await handleEvents(e, req("GET", `/api/events?after=${body.latest}`))
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it("send rejects bodies that are not a known message type", async () => {
    const e = env()
    expect((await handleSend(e, req("POST", "/api/send", { type: "nope" }))).status).toBe(400)
    expect((await handleSend(e, req("POST", "/api/send", [1]))).status).toBe(400)
    expect((await handleSend(e, req("POST", "/api/send", "x".repeat(70_000)))).status).toBe(413)
    expect(await e.store.inboxLength()).toBe(0)
  })

  it("counts the body limit in bytes, not characters", async () => {
    const e = env()
    const text = "א".repeat(Math.ceil(MAX_BODY / 2))
    expect((await handleSend(e, req("POST", "/api/send", { type: "mission", text }))).status).toBe(413)
  })

  it("accepts the steer and answer aliases", async () => {
    const e = env()
    expect((await handleSend(e, req("POST", "/api/send", { type: "answer", text: "yes" }))).status).toBe(202)
  })

  it("knows exactly the page-to-house types of the socket contract", () => {
    const contract = loadContract() as { pageToHouse: Array<{ type: string }>; houseInboundAliases: string[] }
    const expected = [...contract.pageToHouse.map((x) => x.type), ...contract.houseInboundAliases].sort()
    expect([...PAGE_TO_HOUSE_TYPES].sort()).toEqual(expected)
  })

  it("vault messages answer an empty vault in the cloud", async () => {
    const e = env()
    await handleSend(e, req("POST", "/api/send", { type: "vault_list" }))
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    expect(body.events.find((x) => x.event.type === "vault")?.event.items).toEqual([])
  })

  it("a vault save in the cloud keeps nothing", async () => {
    const e = env()
    await handleSend(e, req("POST", "/api/send", { type: "vault_save", description: "Site password", value: "pa55" }))
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    const vaults = body.events.filter((x) => x.event.type === "vault")
    expect(vaults.length).toBeGreaterThan(0)
    for (const v of vaults) expect(v.event.items).toEqual([])
    expect(JSON.stringify(body)).not.toContain("pa55")
  })

  it("a poll recovers lines left in the inbox", async () => {
    const e = env()
    await e.store.pushInbox({ type: "mission", text: "stranded" })
    await handleEvents(e, req("GET", "/api/events?after=0"))
    expect(e.scheduler.sent.some((m) => m.kind === "kick")).toBe(true)
  })

  it("a failing recovery does not fail the poll", async () => {
    const e = env()
    e.store.claim = async () => {
      throw new Error("redis down")
    }
    expect((await handleEvents(e, req("GET", "/api/events?after=0"))).status).toBe(200)
  })
})

describe("send when the kick fails", () => {
  it("still answers 202: the line waits in the inbox for recovery", async () => {
    const e = env()
    e.store.lock = async () => {
      throw new Error("redis down")
    }
    const res = await handleSend(e, req("POST", "/api/send", { type: "mission", text: "x" }))
    expect(res.status).toBe(202)
    expect(await e.store.inboxLength()).toBe(1)
  })
})

describe("lazyRoute", () => {
  const ok = async () => new Response("ok")

  it("builds the env on the first request and keeps it", async () => {
    let built = 0
    const route = lazyRoute(() => {
      built += 1
      return env()
    }, ok)
    expect(built).toBe(0)
    await route(req("GET", "/api/events"))
    await route(req("GET", "/api/events"))
    expect(built).toBe(1)
  })

  it("answers 503 without the reason when the env cannot be built, after the code check", async () => {
    vi.stubEnv("OPERO_ACCESS_CODE", CODE)
    let built = 0
    const route = lazyRoute(() => {
      built += 1
      throw new Error("redisStore: set UPSTASH_REDIS_REST_URL secret-detail")
    }, ok)
    const res = await route(req("GET", "/api/events"))
    expect(res.status).toBe(503)
    const text = await res.text()
    expect(JSON.parse(text)).toEqual({ error: "not configured" })
    expect(text).not.toContain("secret-detail")
    // A later request tries again.
    await route(req("GET", "/api/events"))
    expect(built).toBe(2)
  })

  it("answers 401, not 503, to a wrong code when the env cannot be built", async () => {
    vi.stubEnv("OPERO_ACCESS_CODE", CODE)
    const route = lazyRoute(() => {
      throw new Error("not configured")
    }, ok)
    expect((await route(req("GET", "/api/events", undefined, "wrong"))).status).toBe(401)
    vi.stubEnv("OPERO_ACCESS_CODE", "")
    expect((await route(req("GET", "/api/events"))).status).toBe(401)
  })
})

describe("api routes", () => {
  it("health answers the house health json", async () => {
    const { GET } = await import("../api/health.js")
    const res = GET()
    expect(await res.json()).toEqual({ service: "opero-home", ok: true })
  })
})

describe("productionEnv", () => {
  it("reads the access code and model key from env", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io")
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t")
    vi.stubEnv("OPERO_ACCESS_CODE", `  ${CODE}  `)
    vi.stubEnv("XAI_API_KEY", "")
    const { productionEnv } = await import("../src/cloud/env.js")
    const e = productionEnv()
    expect(e.accessCode).toBe(CODE)
    expect(e.canThink).toBe(false)
    vi.stubEnv("OPERO_ACCESS_CODE", " ")
    expect(productionEnv().accessCode).toBeUndefined()
  })
})
