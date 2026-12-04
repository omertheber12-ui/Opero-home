import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join, sep } from "node:path"
import { WebSocketServer } from "ws"
import { browserbase, Stagehand } from "@browserbasehq/stagehand"
import { HOST, OPENCLAW_EMBED, PLAN_EFFORT, PORT, PROJECT_DIR, SCREEN_INTERVAL_MS, SIGNING_BODY, TALK_EFFORT } from "./config.js"
import { directoryFiles } from "./files.js"
import { complete } from "./model.js"
import { parsePlan, planPrompt, revisePrompt } from "./planner.js"
import { portFromSession, type LivePort, type SessionLike } from "./browser.js"
import { createCachedOpener } from "./browser-session.js"
import { logCloud } from "./cloud-log.js"
import { connectOpenClawGateway, createOpenClawHost, spawnOpenClawGateway } from "./openclaw-host.js"
import { createRuntime } from "./runtime.js"
import { browserbaseSessionLogs, saveSessionLogs } from "./session-log.js"
import { replyText, talkPrompt } from "./talk.js"
import { parseClientFrame } from "../shared/types.js"
import type { ViewState } from "../shared/types.js"
import type { WebSocket } from "ws"

const files = directoryFiles(join(process.cwd(), PROJECT_DIR))
let sessionId = ""

function sessionPort(): LivePort {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() ?? ""
  let currentUrl = ""
  const open = createCachedOpener<SessionLike>({
    launch: async () => {
      const browser = await browserbase.launch({ apiKey, projectId })
      sessionId = browser.sessionId ?? ""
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
        async shot() { return Buffer.from(await page.screenshot({ type: "jpeg", quality: 60 })) },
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
    shot: async () => (await open()).shot(),
  })
}

const browser = sessionPort()

function broadcastState(sockets: Set<WebSocket>, state: ViewState): void {
  for (const client of sockets) client.send(JSON.stringify(state))
}

async function startHouse() {
  const openclaw = OPENCLAW_EMBED
    ? createOpenClawHost({
        spawnGateway: spawnOpenClawGateway,
        connectGateway: connectOpenClawGateway,
      })
    : null

  if (openclaw) {
    await openclaw.start().catch((err) => {
      logCloud({ level: "error", where: "server.openclaw", message: "embed start failed", err })
    })
  }

  const runtime = createRuntime({
    files,
    browser,
    now: () => Date.now(),
    openclaw,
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

  const sockets = new Set<WebSocket>()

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

  const wss = new WebSocketServer({ server })
  wss.on("connection", (socket) => {
    sockets.add(socket)
    socket.send(JSON.stringify(runtime.state))
    socket.on("message", (raw) => {
      const frame = parseClientFrame(String(raw))
      if (!frame) return
      const send = (state: ViewState) => broadcastState(sockets, state)
      void runtime.handle(frame, send).then((state) => {
        send(state)
        if (frame.type === "mission" || frame.type === "steer") {
          void runtime.settled().then(() => {
            broadcastState(sockets, runtime.state)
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

  setInterval(() => {
    if (runtime.state.phase === "idle") return
    void browser.shot().then((image) => {
      runtime.state.screen = image
        ? { hidden: false, image: image.toString("base64") }
        : { hidden: true, image: null }
      if (!image) {
        runtime.state.phase = "signing-in"
        runtime.state.homeLine = SIGNING_BODY
      } else if (runtime.state.phase === "signing-in") {
        runtime.state.phase = "running"
        if (runtime.state.homeLine === SIGNING_BODY) runtime.state.homeLine = ""
      }
      broadcastState(sockets, runtime.state)
    }).catch(() => undefined)
  }, SCREEN_INTERVAL_MS)

  server.listen(PORT, HOST)
}

const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
export async function fileSessionLog(): Promise<void> {
  if (!apiKey || !sessionId) return
  await saveSessionLogs({ sessionId, apiKey, files, fetchLogs: browserbaseSessionLogs })
}

void startHouse().catch((err) => {
  logCloud({ level: "error", where: "server.start", message: "house failed to start", err })
})