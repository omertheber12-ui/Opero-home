import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join, sep } from "node:path"
import { WebSocketServer } from "ws"
import { browserbase, Stagehand } from "@browserbasehq/stagehand"
import { HOST, PLAN_EFFORT, PORT, PROJECT_DIR, SCREEN_INTERVAL_MS, SIGNING_BODY, TALK_EFFORT } from "./config.js"
import { directoryFiles } from "./files.js"
import { complete } from "./model.js"
import { parsePlan, planPrompt, revisePrompt } from "./planner.js"
import { portFromSession, type LivePort, type SessionLike } from "./browser.js"
import { createCachedOpener } from "./browser-session.js"
import { logCloud } from "./cloud-log.js"
import { fetchLiveViewUrl } from "./live-view.js"
import { createRuntime } from "./runtime.js"
import { browserbaseSessionLogs, saveSessionLogs } from "./session-log.js"
import { replyText, talkPrompt } from "./talk.js"
import { parseClientFrame } from "../shared/types.js"

const files = directoryFiles(join(process.cwd(), PROJECT_DIR))
let sessionId = ""
let liveViewUrl: string | null = null

function broadcast(): void {
  const payload = JSON.stringify(runtime.state)
  for (const client of sockets) client.send(payload)
}

function sessionPort(): LivePort {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() ?? ""
  let currentUrl = ""
  const open = createCachedOpener<SessionLike>({
    launch: async () => {
      const browser = await browserbase.launch({ apiKey, projectId })
      sessionId = browser.sessionId ?? ""
      liveViewUrl = await fetchLiveViewUrl(sessionId, apiKey)
      const stagehand = await Stagehand.create({ browser })
      const context = stagehand.browser.context
      const page = (await context.activePage()) ?? (await context.newPage())
      return {
        async goto(url: string) {
          await page.goto(url)
          currentUrl = await page.url()
        },
        url: () => currentUrl,
        async text() { return (await page.locator("body").textContent()) ?? "" },
        async act(instruction: string) { await stagehand.act(instruction) },
        async extract(instruction: string) {
          const result = await stagehand.extract(instruction)
          return result.data.extraction ?? ""
        },
        async passwordVisible() {
          return (await page.locator("input[type=password]").count()) > 0
        },
        liveUrl: () => liveViewUrl,
        async ensure() { /* session already opened by createCachedOpener */ },
      }
    },
  })
  return portFromSession({
    goto: async (url) => (await open()).goto(url),
    url: () => currentUrl,
    text: async () => (await open()).text(),
    act: async (instruction) => (await open()).act(instruction),
    extract: async (instruction) => (await open()).extract(instruction),
    passwordVisible: async () => (await open()).passwordVisible(),
    liveUrl: () => liveViewUrl,
    ensure: async () => { await open() },
  })
}

const browser = sessionPort()
const runtime = createRuntime({
  files,
  browser,
  now: () => Date.now(),
  talk: async (text, log) => {
    if (!process.env.XAI_API_KEY) return replyText({})
    const value = await complete({ system: "Reply with one JSON object that has text.", user: talkPrompt(text, log), effort: TALK_EFFORT })
    return replyText(value)
  },
  plan: async (text, log, current) => {
    if (!process.env.XAI_API_KEY) return null
    const user = current ? revisePrompt(text, current, log) : planPrompt(text, log)
    return parsePlan(await complete({ system: "Reply with one JSON object.", user, effort: PLAN_EFFORT }))
  },
})

const server = createServer(async (request, response) => {
  const url = request.url === "/" ? "/page/index.html" : request.url ?? "/"
  const root = process.cwd()
  const path = join(root, url.replace(/^\/+/, ""))
  if (path !== root && !path.startsWith(root + sep)) {
    response.writeHead(404)
    response.end("Not found")
    return
  }
  try {
    const body = await readFile(path)
    const types: Record<string, string> = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
    }
    const type = types[extname(path)]
    response.writeHead(200, type ? { "Content-Type": type } : undefined)
    response.end(body)
  } catch {
    response.writeHead(404)
    response.end("Not found")
  }
})

const sockets = new Set<import("ws").WebSocket>()
const wss = new WebSocketServer({ server })
wss.on("connection", (socket) => {
  sockets.add(socket)
  socket.send(JSON.stringify(runtime.state))
  socket.on("message", (raw) => {
    const frame = parseClientFrame(String(raw))
    if (!frame) return
    const send = (state: import("../shared/types.js").ViewState) => {
      for (const client of sockets) client.send(JSON.stringify(state))
    }
    void runtime.handle(frame, send).then((state) => {
      send(state)
      if (frame.type === "mission" || frame.type === "steer") {
        void runtime.settled().then(() => {
          for (const client of sockets) client.send(JSON.stringify(runtime.state))
          return fileSessionLog()
        }).catch((err) => {
          logCloud({ level: "error", where: "house.settled", message: "settled work failed", err })
        })
      }
    }).catch((err) => {
      logCloud({ level: "error", where: "house.handle", message: "handle failed", err })
    })

  })
  socket.on("close", () => sockets.delete(socket))
})

/** Keep screen.liveUrl + hidden in sync with the live Browserbase session (no JPEG UI). */
setInterval(() => {
  if (runtime.state.phase === "idle") {
    if (runtime.state.screen.liveUrl || runtime.state.screen.hidden) {
      runtime.state.screen = { hidden: false, image: null, liveUrl: null }
      if (runtime.state.homeLine === SIGNING_BODY) runtime.state.homeLine = ""
      broadcast()
    }
    return
  }
  void browser.ensure().then(async () => {
    const password = await browser.passwordVisible()
    const url = browser.liveUrl()
    const next = password
      ? { hidden: true, image: null, liveUrl: null as string | null }
      : { hidden: false, image: null, liveUrl: url }
    const changed =
      runtime.state.screen.hidden !== next.hidden ||
      runtime.state.screen.liveUrl !== next.liveUrl
    runtime.state.screen = next
    if (password) {
      if (runtime.state.phase !== "signing-in") {
        runtime.state.phase = "signing-in"
        runtime.state.homeLine = SIGNING_BODY
      }
    } else if (runtime.state.phase === "signing-in") {
      runtime.state.phase = "running"
      if (runtime.state.homeLine === SIGNING_BODY) runtime.state.homeLine = ""
    }
    if (changed || password || runtime.state.phase === "signing-in") broadcast()
  }).catch((err) => {
    logCloud({ level: "warn", where: "house.screen", message: "live screen sync failed", err })
  })
}, SCREEN_INTERVAL_MS)

const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
export async function fileSessionLog(): Promise<void> {
  if (!apiKey || !sessionId) return
  await saveSessionLogs({ sessionId, apiKey, files, fetchLogs: browserbaseSessionLogs })
}

server.listen(PORT, HOST)
