import { afterEach, describe, expect, it, vi } from "vitest"
import { loadContract } from "../frontend/contract.mjs"
import { MAX_BODY, PAGE_TO_HOUSE_TYPES, handleEvents, handleSend, lazyRoute, type HttpEnv } from "../src/cloud/http.js"
import { memoryScheduler } from "../src/cloud/queue.js"
import { WORK_STATUS_KEY } from "../src/cloud/house.js"
import { memoryStore } from "../src/cloud/store.js"

function env(): HttpEnv & { scheduler: ReturnType<typeof memoryScheduler> } {
  return {
    store: memoryStore(),
    scheduler: memoryScheduler(),
    makeComputer: async () => {
      throw new Error("no computer in this test")
    },
    brain: () => {
      throw new Error("no brain in this test")
    },
  }
}

const req = (method: string, path: string, body?: unknown) => {
  const headers: Record<string, string> = { "content-type": "application/json" }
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
  workStatus?: unknown
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("cloud http", () => {
  it("send and events work with no Authorization header", async () => {
    const e = env()
    const send = req("POST", "/api/send", { type: "work_status" })
    expect(send.headers.has("authorization")).toBe(false)
    expect((await handleSend(e, send)).status).toBe(202)
    const events = req("GET", "/api/events?after=0&hello=1")
    expect(events.headers.has("authorization")).toBe(false)
    const res = await handleEvents(e, events)
    expect(res.status).toBe(200)
    expect(((await res.json()) as EventsBody).hello?.length).toBeGreaterThan(0)
  })

  it("ignores a stray Authorization header", async () => {
    const e = env()
    const withAuth = (method: string, path: string, body?: unknown) =>
      new Request(`https://x.test${path}`, {
        method,
        headers: { "content-type": "application/json", authorization: "Bearer old-code" },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    expect((await handleSend(e, withAuth("POST", "/api/send", { type: "work_status" }))).status).toBe(202)
    expect((await handleEvents(e, withAuth("GET", "/api/events?after=0"))).status).toBe(200)
  })

  it("hello=1 returns the hello bundle", async () => {
    const e = env()
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody
    expect(body.hello?.map((x) => x.type).slice(0, 2)).toEqual(["settings", "ready"])
    expect(body.hello?.find((x) => x.type === "vault")?.items).toEqual([])
  })

  it("a bad after is read as 0", async () => {
    const e = env()
    await e.store.appendEvents([{ type: "first" }])
    for (const after of ["abc", "-5", "", "Infinity"]) {
      const res = await handleEvents(e, req("GET", `/api/events?after=${after}`))
      expect(res.status).toBe(200)
      const body = (await res.json()) as EventsBody
      expect(body.hello).toBeUndefined()
      expect(body.events.map((x) => x.event.type)).toEqual(["first"])
    }
  })

  it("only hello=1 exactly asks for hello", async () => {
    const e = env()
    await e.store.appendEvents([{ type: "first" }])
    for (const flag of ["0", "true", "yes", "", "1x", " 1"]) {
      const body = (await (await handleEvents(e, req("GET", `/api/events?after=0&hello=${encodeURIComponent(flag)}`))).json()) as EventsBody
      expect(body.hello).toBeUndefined()
      expect(body.events.map((x) => x.event.type)).toEqual(["first"])
    }
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=5&hello=1"))).json()) as EventsBody
    expect(body.hello).toBeDefined()
    expect(body.events).toEqual([])
  })

  it("only reads the screen when there is something newer", async () => {
    const e = env()
    await e.store.saveScreen({ image: "abc", width: 1, height: 1 })
    const spy = vi.spyOn(e.store, "latestScreen")
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody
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

  it("knows exactly the page-to-house types of the socket contract", () => {
    const contract = loadContract() as { pageToHouse: Array<{ type: string }>; houseInboundAliases: string[] }
    const expected = [...contract.pageToHouse.map((x) => x.type), ...contract.houseInboundAliases].sort()
    expect([...PAGE_TO_HOUSE_TYPES].sort()).toEqual(expected)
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

describe("work status over http", () => {
  it("a work_status line is answered 202 and touches neither the inbox nor the house", async () => {
    const e = env()
    const lock = vi.spyOn(e.store, "lock")
    expect((await handleSend(e, req("POST", "/api/send", { type: "work_status" }))).status).toBe(202)
    expect(await e.store.inboxLength()).toBe(0)
    expect(lock).not.toHaveBeenCalled()
    expect(e.scheduler.sent).toEqual([])
  })

  it("every events answer carries the work status, null before any mission", async () => {
    const e = env()
    const first = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody
    expect(first.workStatus).toBeNull()
    for (const query of ["after=0", "after=0&hello=1", `after=${first.latest}`, "after=999"]) {
      const body = (await (await handleEvents(e, req("GET", `/api/events?${query}`))).json()) as EventsBody
      expect(body.workStatus).toBeNull()
    }
  })

  it("reads the work status without loading the state on a later poll", async () => {
    const e = env()
    await e.store.set(WORK_STATUS_KEY, JSON.stringify({ phase: "planning", text: "Planning" }))
    await handleEvents(e, req("GET", "/api/events?after=1"))
    const load = vi.spyOn(e.store, "loadState")
    const loadWithSeq = vi.spyOn(e.store, "loadStateWithSeq")
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=1"))).json()) as EventsBody
    expect(body.workStatus).toEqual({ phase: "planning", text: "Planning" })
    expect(load).not.toHaveBeenCalled()
    expect(loadWithSeq).not.toHaveBeenCalled()
  })
})

describe("secrets stay out of the inbox", () => {
  it("vault and sign-in lines are kept by type only", async () => {
    const e = env()
    e.store.lock = async () => {
      throw new Error("hold the inbox")
    }
    const lines = [
      { type: "vault_save", description: "Site password", value: "pa55-1" },
      { type: "vault_upsert", name: "Site", website: "site.example", fields: [{ label: "Password", secret: true, value: "pa55-2" }] },
      { type: "vault_reveal", id: "x", fieldId: "y" },
      { type: "credential_save", requestId: "r", fields: [{ label: "Password", value: "pa55-3" }] },
      { type: "credential_skip", requestId: "r" },
    ]
    for (const line of lines) expect((await handleSend(e, req("POST", "/api/send", line))).status).toBe(202)
    const inbox = await e.store.drainInbox()
    expect(inbox).toEqual([
      { type: "vault_save" },
      { type: "vault_upsert" },
      { type: "vault_reveal" },
      { type: "credential_save" },
      { type: "credential_skip" },
    ])
    expect(JSON.stringify(inbox)).not.toMatch(/pa55|value|fields/)
  })
})

describe("hello", () => {
  it("reports mode live in the cloud", async () => {
    vi.stubEnv("MODEL", "fake")
    const e = env()
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody & {
      hello: Array<{ type: string; mode?: string }>
    }
    expect(body.hello.find((x) => x.type === "ready")?.mode).toBe("live")
  })
})

describe("send when the kick fails", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("still answers 202: the line waits in the inbox for recovery", async () => {
    const e = env()
    e.store.lock = async () => {
      throw new Error("redis down")
    }
    expect((await handleSend(e, req("POST", "/api/send", { type: "mission", text: "x" }))).status).toBe(202)
    expect(await e.store.inboxLength()).toBe(1)
  })

  it("logs the kick failure without changing the response", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const e = env()
    e.store.lock = async () => {
      throw new Error("redis down")
    }
    await handleSend(e, req("POST", "/api/send", { type: "mission", text: "x" }))
    const line = JSON.parse(String(spy.mock.calls.find((c) => String(c[0]).includes("http.kick"))?.[0]))
    expect(line).toMatchObject({ level: "error", where: "http.kick", message: "kick failed", err: "redis down" })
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

  it("answers 503 without the reason to every request when the env cannot be built", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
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
    const line = JSON.parse(String(spy.mock.calls.find((c) => String(c[0]).includes("http.env"))?.[0]))
    expect(line.where).toBe("http.env")
    expect(line.err).toContain("secret-detail")
    expect(line.message).toBe("env build failed")
    await route(req("GET", "/api/events"))
    expect(built).toBe(2)
    spy.mockRestore()
  })

  it("answers 503 to a request with no Authorization header when the env cannot be built", async () => {
    const route = lazyRoute(() => {
      throw new Error("not configured")
    }, ok)
    const res = await route(req("POST", "/api/send", { type: "mission", text: "x" }))
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: "not configured" })
  })
})

describe("api routes", () => {
  it("the step route builds its env only when a message comes", async () => {
    for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) {
      vi.stubEnv(key, undefined)
    }
    const route = await import("../api/step.js")
    expect(typeof route.POST).toBe("function")
  })

  it("health answers the house health json", async () => {
    const { GET } = await import("../api/health.js")
    const res = GET()
    expect(await res.json()).toEqual({ service: "opero-home", ok: true })
  })
})

describe("productionEnv", () => {
  it("builds without an access code and does not soft-gate on the model key", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io")
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "t")
    vi.stubEnv("XAI_API_KEY", "")
    const { productionEnv } = await import("../src/cloud/env.js")
    const e = productionEnv()
    expect("accessCode" in e).toBe(false)
    expect(e.canThink).toBeUndefined()
  })
})
