import { afterEach, describe, expect, it, vi } from "vitest"
import { loadContract } from "../frontend/contract.mjs"
import { MAX_BODY, PAGE_TO_HOUSE_TYPES, handleEvents, handleSend, lazyRoute, type HttpEnv } from "../src/cloud/http.js"
import type { CloudState } from "../src/cloud/house.js"
import { memoryScheduler } from "../src/cloud/queue.js"
import { memoryStore } from "../src/cloud/store.js"
import { CloudFakeComputer } from "./helpers/cloud-fakes.js"
import { fakeBrain } from "./helpers/loop-fakes.js"
import type { AgentAction } from "../src/domain/types.js"

function env(): HttpEnv & { scheduler: ReturnType<typeof memoryScheduler> } {
  const computer = new CloudFakeComputer("/tmp/x")
  computer.text = "plan ready"
  return {
    store: memoryStore(),
    scheduler: memoryScheduler(),
    makeComputer: async () => computer,
    brain: () => fakeBrain([{ type: "done", evidence: "plan ready" }] as AgentAction[]),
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
    const send = req("POST", "/api/send", { type: "mission", text: "check" })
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

  it("send accepts a contract message and the events endpoint returns the result", async () => {
    const e = env()
    await e.store.appendEvents([{ type: "earlier" }])
    expect((await handleSend(e, req("POST", "/api/send", { type: "mission", text: "check" }))).status).toBe(202)
    const res = await handleEvents(e, req("GET", "/api/events?after=1"))
    expect(res.headers.get("cache-control")).toBe("no-store")
    const body = (await res.json()) as EventsBody
    expect(body.events.map((x) => x.event.type)).toContain("plan")
  })

  it("hello=1 returns the hello bundle", async () => {
    const e = env()
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody
    expect(body.hello?.map((x) => x.type).slice(0, 2)).toEqual(["settings", "ready"])
    expect(body.hello?.find((x) => x.type === "vault")?.items).toEqual([])
  })

  it("events after N skips the hello bundle", async () => {
    const e = env()
    await handleSend(e, req("POST", "/api/send", { type: "mission", text: "check" }))
    const first = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody
    expect(first.screen).toBeUndefined() // saved after the state: it comes with the next poll
    const next = (await (await handleEvents(e, req("GET", `/api/events?after=${first.latest}`))).json()) as EventsBody
    expect(next.hello).toBeUndefined()
    expect(next.events).toEqual([])
    expect(next.screen?.type).toBe("screen")
    const third = (await (await handleEvents(e, req("GET", `/api/events?after=${next.latest}`))).json()) as EventsBody
    expect(third.screen).toBeUndefined()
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

  it("an empty house's first event reaches a page polling after=0", async () => {
    const e = env()
    const empty = (await (await handleEvents(e, req("GET", "/api/events?after=0&hello=1"))).json()) as EventsBody
    expect(empty.latest).toBe(0)
    const idle = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    expect(idle.events).toEqual([])
    expect(idle.hello).toBeUndefined()
    await handleSend(e, req("POST", "/api/send", { type: "vault_list" }))
    const body = (await (await handleEvents(e, req("GET", "/api/events?after=0"))).json()) as EventsBody
    expect(body.events.map((x) => x.event.type)).toContain("vault")
    // The log's latest, which also counts the screen saved after the events.
    expect(body.latest).toBeGreaterThanOrEqual(Math.max(...body.events.map((x) => x.seq)))
    expect(body.screen?.type).toBe("screen")
    const next = (await (await handleEvents(e, req("GET", `/api/events?after=${body.latest}`))).json()) as EventsBody
    expect(next.events).toEqual([])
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

  it("accepts the steer and answer aliases", async () => {
    const e = env()
    expect((await handleSend(e, req("POST", "/api/send", { type: "answer", text: "yes" }))).status).toBe(202)
  })

})

