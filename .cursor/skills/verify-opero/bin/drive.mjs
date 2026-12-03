#!/usr/bin/env node
import { mkdir, writeFile, rm, readFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const evidenceRoot = join(root, "evidence")
const tmpRoot = join(root, "tmp")
const pageUrl = process.env.OPERO_URL ?? "http://127.0.0.1:8787"

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }

function arg(name, fallback = "") {
  const index = process.argv.indexOf(name)
  if (index === -1) return fallback
  return process.argv[index + 1] ?? fallback
}

const workingState = {
  type: "state",
  greeting: "Good evening, Omer",
  homeLine: "One thing needs you.",
  needs: {
    title: "Cancel the duplicate health policy",
    body: "You're covered twice for private health.",
    actions: ["approve", "not-now", "review"],
  },
  now: { step: 3, total: 5, line: "Comparing car insurance quotes", site: "portal.example.com" },
  today: ["09:40 Read your car insurance policy"],
  next: "Electricity bill check · Thu 09:00",
  thread: [
    { role: "user", text: "Check my car insurance renewal" },
    { role: "agent", text: "On it." },
  ],
  plan: {
    end: "Same car cover for less",
    current: 2,
    steps: [
      { id: "s1", text: "Read your current policy", done: true },
      { id: "s2", text: "Got your renewal price", done: true },
      { id: "s3", text: "Comparing three quotes", done: false },
    ],
  },
  phase: "running",
  driver: "agent",
  // 1x1 jpeg
  screen: {
    hidden: false,
    image:
      "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAGcP//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//Z",
  },
}

async function save(name, page, extra) {
  const dir = join(evidenceRoot, name)
  await mkdir(dir, { recursive: true })
  const aria = await page.locator("body").ariaSnapshot()
  await writeFile(join(dir, "aria.txt"), aria)
  await page.screenshot({ path: join(dir, "page.png"), fullPage: true })
  const snap = await readState(page)
  const body = { ...snap, ...extra }
  await writeFile(join(dir, "state.json"), JSON.stringify(body, null, 2))
  return body
}

async function readState(page) {
  return page.evaluate(() => {
    const greet = document.querySelector(".greet")?.textContent ?? ""
    const homeLine = document.querySelector(".home-line")?.textContent ?? ""
    const notBuilt = document.querySelector("#not-found h1")?.textContent ?? ""
    const thread = Array.from(document.querySelectorAll(".bubble")).map((el) => el.textContent ?? "")
    const needs = Boolean(document.querySelector("#needs-card"))
    const signing = Boolean(document.querySelector("#signing-cover"))
    const jpeg = Boolean(document.querySelector("img.screen-jpeg"))
    const take = document.querySelector("#take-over")
    const give = document.querySelector("#give-back")
    const live = /LIVE|Live/.test(document.body?.innerText ?? "")
    return {
      url: location.href,
      hash: location.hash,
      greet,
      homeLine,
      notBuilt,
      thread,
      needs,
      signing,
      jpeg,
      takeDisabled: take ? take.hasAttribute("disabled") : null,
      takePresent: Boolean(take),
      givePresent: Boolean(give),
      live,
      wordmark: document.querySelector("[aria-label='Opero']")?.getAttribute("aria-label") ?? "",
      placeholder: document.querySelector("#composer-input")?.getAttribute("placeholder") ?? "",
    }
  })
}

async function openPage(hash = "#home") {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage(PHONE)
  const sent = []
  const received = []
  await page.addInitScript(() => {
    window.__operoSockets = []
    const Orig = WebSocket
    window.WebSocket = function (...args) {
      const ws = new Orig(...args)
      window.__operoSockets.push(ws)
      const origSend = ws.send.bind(ws)
      ws.send = (data) => {
        window.__operoSent = window.__operoSent || []
        window.__operoSent.push(String(data))
        return origSend(data)
      }
      return ws
    }
    window.WebSocket.prototype = Orig.prototype
  })
  page.on("websocket", (ws) => {
    ws.on("framesent", (frame) => sent.push(String(frame.payload)))
    ws.on("framereceived", (frame) => {
      const text = String(frame.payload)
      received.push(text.length > 2000 ? `${text.slice(0, 2000)}…` : text)
    })
  })
  await page.goto(`${pageUrl}/${hash}`, { waitUntil: "domcontentloaded" })
  await page.waitForFunction(() => {
    const greet = document.querySelector(".greet")
    const chat = document.querySelector(".chat-header")
    const notBuilt = document.querySelector("#not-found")
    const computer = document.querySelector("#control-island")
    return Boolean(greet || chat || notBuilt || computer)
  }, null, { timeout: 15000 })
  return { browser, page, sent, received }
}

async function pageSent(page) {
  return page.evaluate(() => window.__operoSent ?? [])
}

async function injectState(page, state) {
  await page.evaluate((payload) => {
    const ws = window.__operoSockets?.[0]
    if (!ws) throw new Error("no captured websocket")
    ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(payload) }))
  }, state)
  await page.waitForTimeout(200)
}

function doctorProblems(snap) {
  const problems = []
  if (!snap.live) problems.push("Live pill missing")
  if (!snap.wordmark && !snap.greet && snap.thread.length === 0 && !snap.notBuilt) {
    problems.push("page did not paint house-backed content")
  }
  return problems
}

async function doctor() {
  const session = await openPage("#home")
  try {
    await session.page.waitForTimeout(400)
    const snap = await save("doctor", session.page, {
      sent: session.sent,
      receivedCount: session.received.length,
    })
    const problems = doctorProblems(snap)
    if (!snap.greet) problems.push("home greeting missing")
    console.log(JSON.stringify({ ok: problems.length === 0, problems, greet: snap.greet, live: snap.live }, null, 2))
    process.exitCode = problems.length === 0 ? 0 : 2
  } finally {
    await session.browser.close()
  }
}

async function homeGreeting() {
  const session = await openPage("#home")
  try {
    await session.page.waitForTimeout(300)
    const snap = await save("stage5-home-greeting", session.page, { sent: session.sent })
    const problems = []
    if (!snap.greet) problems.push("greeting missing")
    if (!snap.live) problems.push("Live missing")
    console.log(JSON.stringify({ ok: problems.length === 0, problems, greet: snap.greet, homeLine: snap.homeLine }, null, 2))
    process.exitCode = problems.length === 0 ? 0 : 2
  } finally {
    await session.browser.close()
  }
}

async function snapshot(name) {
  const session = await openPage("#home")
  try {
    const waitMs = Number(arg("--wait-ms", "800"))
    await session.page.waitForTimeout(waitMs)
    const snap = await save(name, session.page, { sent: session.sent, received: session.received })
    console.log(JSON.stringify({ name, ...snap, sent: session.sent }, null, 2))
  } finally {
    await session.browser.close()
  }
}

async function send(name) {
  const text = arg("--text")
  if (!text) throw new Error("send requires --text")
  const waitMs = Number(arg("--wait-ms", "25000"))
  const session = await openPage("#chat")
  try {
    await session.page.waitForSelector("#composer-input", { timeout: 10000 })
    await session.page.locator("#composer-input").fill(text)
    await session.page.locator("#composer-send").evaluate((el) => {
      el.hidden = false
    })
    await session.page.locator("#composer-send").click()
    const started = Date.now()
    while (Date.now() - started < waitMs) {
      const snap = await readState(session.page)
      if (snap.thread.some((line) => /on it|I'm on it|On it/i.test(line)) || snap.thread.length >= 2) break
      await session.page.waitForTimeout(400)
    }
    const snap = await save(name, session.page, {
      typed: text,
      sent: session.sent,
      pageSent: await pageSent(session.page),
      received: session.received,
    })
    console.log(JSON.stringify({
      name,
      thread: snap.thread,
      sent: session.sent,
      pageSent: snap.pageSent,
    }, null, 2))
  } finally {
    await session.browser.close()
  }
}

async function stage5() {
  const report = { claims: [], problems: [] }

  // 1) Home greeting
  {
    const session = await openPage("#home")
    try {
      await session.page.waitForTimeout(300)
      const snap = await save("stage5-home-greeting", session.page, { sent: session.sent })
      const ok = Boolean(snap.greet) && snap.live
      report.claims.push({
        id: "home-greeting",
        ok,
        done: "Opened #home after ViewState",
        seen: { greet: snap.greet, homeLine: snap.homeLine, live: snap.live },
      })
      if (!ok) report.problems.push("home greeting / Live missing")
    } finally {
      await session.browser.close()
    }
  }

  // 2) Reply before plan
  {
    const session = await openPage("#chat")
    try {
      const mission = `verify reply ${Date.now()}`
      await session.page.waitForSelector("#composer-input", { timeout: 10000 })
      await session.page.locator("#composer-input").fill(mission)
      await session.page.locator("#composer-send").evaluate((el) => {
        el.hidden = false
      })
      await session.page.locator("#composer-send").click()
      const started = Date.now()
      let snap = await readState(session.page)
      while (Date.now() - started < 30000) {
        snap = await readState(session.page)
        const hasUser = snap.thread.some((t) => t.includes(mission))
        const hasAgent = snap.thread.length >= 2
        if (hasUser && hasAgent) break
        await session.page.waitForTimeout(400)
      }
      snap = await save("stage5-reply-before-plan", session.page, {
        typed: mission,
        sent: session.sent,
        pageSent: await pageSent(session.page),
        planCard: Boolean(await session.page.locator("#working-card").count()),
      })
      const hasUser = snap.thread.some((t) => t.includes(mission))
      const hasAgent = snap.thread.length >= 2
      const ok = hasUser && hasAgent
      report.claims.push({
        id: "reply-before-plan",
        ok,
        done: `Sent mission from Chat: ${mission}`,
        seen: { thread: snap.thread, planCard: snap.planCard, sent: session.sent },
      })
      if (!ok) report.problems.push("reply-before-plan: thread missing user/agent lines")
    } finally {
      await session.browser.close()
    }
  }

  // 3) Needs actions + local Not now dismiss
  {
    const session = await openPage("#home")
    try {
      await injectState(session.page, workingState)
      await session.page.waitForSelector("#needs-card", { timeout: 5000 })
      const beforeDismiss = await readState(session.page)
      await session.page.locator("#needs-not-now").click()
      await session.page.waitForTimeout(200)
      const afterDismiss = await readState(session.page)
      const sentAfterNotNow = await pageSent(session.page)

      await injectState(session.page, workingState)
      await session.page.getByRole("button", { name: "Chat with Opero, something needs your OK" }).or(session.page.getByRole("button", { name: "Chat with Opero" })).click()
      await session.page.waitForTimeout(200)
      await injectState(session.page, workingState)
      await session.page.waitForSelector("#needs-approve", { timeout: 5000 })
      await session.page.locator("#needs-approve").click()
      await session.page.waitForTimeout(100)
      await injectState(session.page, workingState)
      await session.page.waitForSelector("#needs-review", { timeout: 5000 })
      await session.page.locator("#needs-review").click()
      await session.page.waitForTimeout(100)
      const frames = await pageSent(session.page)
      const snap = await save("stage5-needs-actions", session.page, {
        beforeNeeds: beforeDismiss.needs,
        afterNotNowNeeds: afterDismiss.needs,
        frames,
        sentAfterNotNow,
      })
      const parsed = frames.map((f) => {
        try {
          return JSON.parse(f)
        } catch {
          return null
        }
      }).filter(Boolean)
      const actions = parsed.filter((f) => f.type === "answer").map((f) => f.action)
      const ok =
        beforeDismiss.needs === true &&
        afterDismiss.needs === false &&
        actions.includes("not-now") &&
        actions.includes("approve") &&
        actions.includes("review")
      report.claims.push({
        id: "needs-actions",
        ok,
        done: "Injected needs ViewState; clicked Not now on Home, Approve and Review on Chat",
        seen: { beforeNeeds: beforeDismiss.needs, afterNotNowNeeds: afterDismiss.needs, actions, frames },
      })
      if (!ok) report.problems.push("needs-actions mapping or local dismiss failed")
    } finally {
      await session.browser.close()
    }
  }

  // 4) Computer jpeg / driver / signing-in
  {
    const session = await openPage("#computer")
    try {
      await injectState(session.page, workingState)
      await session.page.waitForTimeout(200)
      // Navigate via dock if inject on computer route needs redraw
      await session.page.evaluate(() => {
        location.hash = "#computer"
      })
      await injectState(session.page, workingState)
      await session.page.waitForTimeout(200)
      let snapJpeg = await readState(session.page)
      if (!snapJpeg.jpeg) {
        await session.page.getByRole("button", { name: "Agent's computer" }).click()
        await injectState(session.page, workingState)
        await session.page.waitForTimeout(200)
        snapJpeg = await readState(session.page)
      }
      const beforeDriver = await pageSent(session.page)
      if (snapJpeg.takePresent) {
        await session.page.locator("#take-over").click()
        await session.page.waitForTimeout(100)
      }
      const afterTake = await pageSent(session.page)
      const userState = { ...workingState, driver: "user" }
      await injectState(session.page, userState)
      await session.page.waitForTimeout(150)
      if (await session.page.locator("#give-back").count()) {
        await session.page.locator("#give-back").click()
        await session.page.waitForTimeout(100)
      }
      const afterGive = await pageSent(session.page)
      const signingState = {
        ...workingState,
        phase: "signing-in",
        screen: { hidden: true, image: null },
        driver: "agent",
      }
      await injectState(session.page, signingState)
      await session.page.waitForTimeout(200)
      const snapSign = await save("stage5-computer-screen", session.page, {
        jpegBefore: snapJpeg.jpeg,
        frames: afterGive,
        beforeDriverCount: beforeDriver.length,
      })
      const parsed = afterGive.map((f) => {
        try {
          return JSON.parse(f)
        } catch {
          return null
        }
      }).filter(Boolean)
      const drivers = parsed.filter((f) => f.type === "driver").map((f) => f.who)
      const ok =
        snapJpeg.jpeg === true &&
        drivers.includes("user") &&
        drivers.includes("agent") &&
        snapSign.signing === true &&
        snapSign.jpeg === false &&
        snapSign.takeDisabled === true
      report.claims.push({
        id: "computer-screen",
        ok,
        done: "Injected screen.image, clicked Take over / Give back, then hidden signing-in state",
        seen: {
          jpeg: snapJpeg.jpeg,
          drivers,
          signing: snapSign.signing,
          takeDisabled: snapSign.takeDisabled,
          afterTake,
        },
      })
      if (!ok) report.problems.push("computer jpeg / driver / signing-in failed")
    } finally {
      await session.browser.close()
    }
  }

  // 5) Vault / Account local only
  {
    const session = await openPage("#home")
    try {
      const before = await pageSent(session.page)
      await session.page.getByRole("button", { name: "Vault" }).click()
      await session.page.waitForTimeout(200)
      const vault = await readState(session.page)
      await session.page.getByRole("button", { name: "Account" }).click()
      await session.page.waitForTimeout(200)
      const account = await save("stage5-vault-account", session.page, {
        vaultCopy: vault.notBuilt,
        frames: await pageSent(session.page),
        beforeCount: before.length,
      })
      const frames = account.frames.slice(before.length)
      const ok =
        vault.notBuilt === "This screen is not built yet" &&
        account.notBuilt === "This screen is not built yet" &&
        frames.length === 0
      report.claims.push({
        id: "vault-account-local",
        ok,
        done: "Opened Vault then Account from dock",
        seen: { vault: vault.notBuilt, account: account.notBuilt, newFrames: frames },
      })
      if (!ok) report.problems.push("vault/account copy or unexpected frames")
    } finally {
      await session.browser.close()
    }
  }

  // 6) Bad frames leave socket open
  {
    const session = await openPage("#chat")
    try {
      await session.page.waitForTimeout(300)
      const openBefore = await session.page.evaluate(() => window.__operoSockets?.[0]?.readyState)
      await session.page.evaluate(() => {
        const ws = window.__operoSockets?.[0]
        ws.dispatchEvent(new MessageEvent("message", { data: "not-json" }))
        ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "weird" }) }))
        ws.send(JSON.stringify({ type: "nope" }))
        ws.send("@@@")
      })
      await session.page.waitForTimeout(200)
      const openAfter = await session.page.evaluate(() => window.__operoSockets?.[0]?.readyState)
      const mission = `socket ignore ${Date.now()}`
      await session.page.locator("#composer-input").fill(mission)
      await session.page.locator("#composer-send").evaluate((el) => {
        el.hidden = false
      })
      await session.page.locator("#composer-send").click()
      const started = Date.now()
      let snap = await readState(session.page)
      while (Date.now() - started < 30000) {
        snap = await readState(session.page)
        if (snap.thread.some((t) => t.includes(mission)) && snap.thread.length >= 2) break
        await session.page.waitForTimeout(400)
      }
      snap = await save("stage5-socket-ignore", session.page, {
        openBefore,
        openAfter,
        typed: mission,
        sent: session.sent,
      })
      const ok =
        openBefore === 1 &&
        openAfter === 1 &&
        snap.thread.some((t) => t.includes(mission)) &&
        snap.thread.length >= 2
      report.claims.push({
        id: "socket-ignore",
        ok,
        done: "Delivered bad page+house frames then sent a valid mission",
        seen: { openBefore, openAfter, thread: snap.thread },
      })
      if (!ok) report.problems.push("socket closed or mission failed after bad frames")
    } finally {
      await session.browser.close()
    }
  }

  const ok = report.claims.every((c) => c.ok) && report.problems.length === 0
  await mkdir(evidenceRoot, { recursive: true })
  await writeFile(join(evidenceRoot, "stage5-report.json"), JSON.stringify({ ok, ...report }, null, 2))
  console.log(JSON.stringify({ ok, claims: report.claims, problems: report.problems }, null, 2))
  process.exitCode = ok ? 0 : 2
}

async function cleanup() {
  await rm(tmpRoot, { recursive: true, force: true })
  const marker = join(evidenceRoot, "doctor", "state.json")
  const still = await readFile(marker, "utf8").then(() => true).catch(() => false)
  console.log(JSON.stringify({ removed: tmpRoot, evidenceRemains: still }))
  process.exitCode = still ? 0 : 2
}

const command = process.argv[2]
const commands = {
  doctor,
  "home-greeting": homeGreeting,
  snapshot,
  send,
  stage5,
  cleanup,
}
const run = commands[command]
if (!run) {
  console.error("usage: drive.mjs doctor|home-greeting|snapshot <name>|send <name> --text <line>|stage5|cleanup")
  process.exit(1)
}
if (command === "snapshot" || command === "send") {
  await run(process.argv[3])
} else {
  await run()
}
