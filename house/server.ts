import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { join, sep } from "node:path"
import { WebSocketServer } from "ws"
import { browserbase, Stagehand } from "@browserbasehq/stagehand"
import { HOST, PLAN_EFFORT, PORT, PROJECT_DIR, SCREEN_INTERVAL_MS, SIGNING_BODY, TALK_EFFORT } from "./config.js"
import { directoryFiles } from "./files.js"
import { complete } from "./model.js"
import { parsePlan, planPrompt, revisePrompt } from "./planner.js"
import { portFromSession, type LivePort, type SessionLike } from "./browser.js"
import { createRuntime } from "./runtime.js"
import { browserbaseSessionLogs, saveSessionLogs } from "./session-log.js"
import { replyText, talkPrompt } from "./talk.js"
import { parseClientFrame } from "../shared/types.js"

const files = directoryFiles(join(process.cwd(), PROJECT_DIR))
let sessionId = ""

function sessionPort(): LivePort {
  const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
  const projectId = process.env.BROWSERBASE_PROJECT_ID?.trim() ?? ""
  let opening: Promise<SessionLike> | null = null
  let currentUrl = ""
  const open = async (): Promise<SessionLike> => {
    opening ??= browserbase.launch({ apiKey, projectId }).then(async (browser) => {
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
    })
    return opening
  }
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
    response.writeHead(200)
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
        })
      }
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
    for (const client of sockets) client.send(JSON.stringify(runtime.state))
  }).catch(() => undefined)
}, SCREEN_INTERVAL_MS)

const apiKey = process.env.BROWSERBASE_API_KEY?.trim() ?? ""
export async function fileSessionLog(): Promise<void> {
  if (!apiKey || !sessionId) return
  await saveSessionLogs({ sessionId, apiKey, files, fetchLogs: browserbaseSessionLogs })
}

server.listen(PORT, HOST)
