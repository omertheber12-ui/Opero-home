# Home and Chat from zero Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new Opero, on a new branch, whose only screens are the Home and Chat PDF, and whose only backend is the conversation, the planner, one worker, the checker, and one HomeAgent — speaking only the frames in `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md`.

**Architecture:** Cut `main-v2` from `main` and delete the old app on that branch. `main` stays as it is. The house replies before it plans. The planner then freezes a plan. One worker runs it. The checker writes a fact only when the log matches. HomeAgent reads those facts. A side function, with no model, files the Browserbase session log. The page draws the PDF and sends clicks back. A dock item with no PDF screen is a 404. Socket traffic is only the joint certificate: page sends `ClientFrame` (`mission` / `steer` / `answer` / `driver`); house sends `ViewState` (`type: "state"`). Vault and Account get no frames. Do not invent a second contract.

**Tech Stack:** TypeScript, Vitest, `tsx`, one house process on `127.0.0.1:8787`, xAI chat completions, Stagehand on Browserbase.

---

```mermaid
flowchart LR
  person[Person] --> page[PDF page]
  page -->|mission steer answer driver| house[House]
  house -->|state| page
  house --> talk[Conversation]
  talk --> planner[Planner]
  planner --> worker[Worker]
  worker --> browser[Browserbase]
  worker --> checker[Checker]
  checker --> facts[facts.json]
  facts --> home[HomeAgent]
  browser --> side[Session log side function]
  side --> file[Session log file]
```

## The end, and nothing past it

The picture is `design/Opero-app-Home-Chat.pdf`. Read it before changing a screen.

The page has five dock items. Home, the computer, and Opero are screens in the PDF. Vault and Account are not. They open one 404 page. Plus and the microphone are drawn on the composer and do not open a screen.

The house has five roles:

- Conversation sees the person's words and the step log, and returns the reply. It does not browse and it does not write the plan.
- Planner runs after that reply is sent. It sees the words, the current plan, and the log. It returns a frozen plan.
- Worker runs that plan. It cannot change the end. It stops before pay, send, delete, or book. It stops when the page misses `doneWhen`. A stop flag makes it exit before the next step.
- Checker writes `facts.json` only when every step is in the log and the end sentence is on the page.
- HomeAgent is the only class. `routine()` reads `facts.json` and writes `conclusions.json`. `log()` appends `logs/home.jsonl`.

A side function requests the Browserbase session log and writes the body to `logs/browser/<sessionId>.json`. The worker does not call it. No model call is in that path.

There is no morning agent, no base class, and no second mission beside the current one.

## Socket (joint certificate)

**Socket authority:** `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md` is the only socket either side may use. Every `ClientFrame` / `ViewState` message and field in this plan must match that certificate. Do not invent frames outside it. House roles (conversation, planner, worker, checker, HomeAgent, session-log) stay inside the house — they are not socket types.

**Page → house (`ClientFrame` only):**

| `type` | Fields |
| --- | --- |
| `mission` | `text: string` |
| `steer` | `text: string` |
| `answer` | `action: "approve" \| "not-now" \| "review"` |
| `driver` | `who: "user" \| "agent"` |

**House → page (`ViewState` only):** one full object every push, including connect and screen polls. Fields: `type` (`"state"`), `greeting`, `homeLine`, `needs`, `now`, `today`, `next`, `thread`, `plan`, `phase`, `driver`, `screen`. Use empty strings, empty arrays, or `null` — do not omit keys. Jpeg is `screen.image` (base64, no data-URL prefix). No second house→page type.

**Order on `mission` or `steer`:** append person line → conversation reply → publish `ViewState` (reply visible) → planner → worker. The first reply does not wait for the worker or the jpeg.

**Incoming bad `ClientFrame` (keep the socket open):**

- Not JSON → ignore
- Unknown or missing `type` → ignore
- Known `type` but required field missing or wrong kind (`text`, `action`, `who`) → ignore; do not change state
- `answer` with `action: "review"` → no state change (fall through)
- `answer` with `action: "approve"` when there is no current plan → no worker start

**Will not send:** Vault/Account frames; separate frames for conversation / planner / worker / checker / HomeAgent / session-log; `steer` or `answer` from the house; vault values, passwords, API keys, or secret text on any field.

## Branch rule

Never delete `main`. Task 1 creates `main-v2` and deletes the old app only there. Keep this plan file and `design/Opero-app-Home-Chat.pdf`. Do not read or merge any other feature branch.

## File map

- `shared/types.ts` — `ClientFrame` / `ViewState` (joint certificate) and the plan shape.
- `house/config.ts` — strings, the port, the model URL.
- `house/plan.ts` — freeze a plan.
- `house/talk.ts` — the reply text.
- `house/planner.ts` — write and revise a frozen plan.
- `house/worker.ts` — run the plan on a browser port.
- `house/checker.ts` — grade the log and build the fact.
- `house/files.ts` — the project folder.
- `house/home-agent.ts` — the one class.
- `house/session-log.ts` — the Browserbase file.
- `house/model.ts` — one `complete` call.
- `house/runtime.ts` — reply, plan, worker, reroute, approve.
- `house/browser.ts` — Stagehand port, screenshot, password cover.
- `house/server.ts` — HTTP, websocket, screen poll, session file.
- `page/render.ts` — the PDF screens as HTML.
- `page/client.ts` — clicks and the socket.
- `page/style.css` — the layout.
- Tests live in `test/`.

---

### Task 1: Branch and delete the old app

**Files:**
- Keep: `docs/superpowers/plans/2026-12-03-home-chat-from-zero.md`
- Keep: `design/Opero-app-Home-Chat.pdf`
- Delete on the new branch: `src/`, `frontend/`, `test/`, `docs/superpowers/plans/2026-12-03-verified-agent-house.md`, `docs/superpowers/specs/2026-12-02-control-chat-shell-design.md`

- [ ] **Step 1: Create the branch from main**

```bash
git checkout main
git checkout -b main-v2
```

Expected: `git branch --show-current` prints `main-v2`.

- [ ] **Step 2: Delete the old app**

```bash
rm -rf src frontend test
rm -f docs/superpowers/plans/2026-12-03-verified-agent-house.md
rm -f docs/superpowers/specs/2026-12-02-control-chat-shell-design.md
```

Do not delete this plan. Do not delete the PDF. Do not commit `.env.local`.

- [ ] **Step 3: Prove the old app is gone**

```bash
test ! -e src/agent/loop.ts && test ! -e frontend/index.html && test -f docs/superpowers/plans/2026-12-03-home-chat-from-zero.md
```

Expected: exit 0.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "chore: clear the old app on the rebuild branch"
```

---

### Task 2: Skeleton

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vitest.config.ts`
- Create: `house/config.ts`
- Test: `test/config.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { PORT, ON_IT_FALLBACK } from "../house/config.js"

describe("config", () => {
  it("serves the house on 8787 and keeps a fallback reply", () => {
    expect(PORT).toBe(8787)
    expect(ON_IT_FALLBACK).toBe("I'm on it.")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/config.test.ts`
Expected: FAIL with cannot find module `../house/config.js`

- [ ] **Step 3: Write minimal implementation**

`package.json`

```json
{
  "name": "opero-home",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "dev": "tsx house/server.ts"
  },
  "dependencies": {
    "@browserbasehq/sdk": "^2.29.0",
    "@browserbasehq/stagehand": "^4.5.0",
    "tsx": "^4.20.6",
    "ws": "^8.18.3"
  },
  "devDependencies": {
    "@types/node": "^24.10.1",
    "@types/ws": "^8.18.1",
    "typescript": "^5.9.3",
    "vitest": "^3.2.4"
  }
}
```

`tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["house", "page", "shared", "test"]
}
```

`vitest.config.ts`

```ts
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: { environment: "node" },
})
```

`house/config.ts`

```ts
export const HOST = "127.0.0.1"
export const PORT = 8787
export const XAI_CHAT_URL = "https://api.x.ai/v1/chat/completions"
export const MODEL = "grok-4.7"
export const TALK_EFFORT = "low"
export const PLAN_EFFORT = "high"
export const BROWSERBASE_API_ORIGIN = "https://api.browserbase.com"
export const SCREEN_INTERVAL_MS = 1000
export const PROJECT_DIR = "data/project"
export const ON_IT_FALLBACK = "I'm on it."
export const ASK_FALLBACK = "What should I handle?"
export const MISMATCH_TEXT = "I stopped because the log did not match the plan."
export const NEEDS_PERSON_TEXT = "This step spends, sends, deletes, or books. Should I continue?"
export const GREETING = "Good evening, Omer"
export const HOME_NEEDS_LINE = "One thing needs you."
export const SIGNING_TITLE = "Signing in…"
export const SIGNING_BODY = "I hide the screen while a password is on it."
```

Run `npm install` once so Vitest exists.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/config.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts house/config.ts test/config.test.ts
git commit -m "chore: start the rebuild with a house config"
```

---

### Task 3: Frozen plan

**Files:**
- Create: `shared/types.ts`
- Create: `house/plan.ts`
- Test: `test/plan.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { freezePlan } from "../house/plan.js"
import { parseClientFrame } from "../shared/types.js"

describe("freezePlan", () => {
  it("copies the end and the steps", () => {
    const plan = freezePlan({
      end: "The fare is listed",
      steps: [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }],
    })
    expect(plan.end).toBe("The fare is listed")
    expect(plan.steps[0].id).toBe("s1")
  })
})

describe("parseClientFrame", () => {
  it("accepts the four joint-certificate ClientFrame variants", () => {
    expect(parseClientFrame(JSON.stringify({ type: "mission", text: "Find the fare" }))).toEqual({
      type: "mission",
      text: "Find the fare",
    })
    expect(parseClientFrame(JSON.stringify({ type: "steer", text: "Skip Insurer C" }))).toEqual({
      type: "steer",
      text: "Skip Insurer C",
    })
    expect(parseClientFrame(JSON.stringify({ type: "answer", action: "review" }))).toEqual({
      type: "answer",
      action: "review",
    })
    expect(parseClientFrame(JSON.stringify({ type: "driver", who: "user" }))).toEqual({
      type: "driver",
      who: "user",
    })
  })

  it("ignores bad frames per the joint certificate", () => {
    expect(parseClientFrame("not-json")).toBeNull()
    expect(parseClientFrame(JSON.stringify({ type: "vault" }))).toBeNull()
    expect(parseClientFrame(JSON.stringify({ type: "mission" }))).toBeNull()
    expect(parseClientFrame(JSON.stringify({ type: "answer", action: "maybe" }))).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/plan.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`shared/types.ts`

These `ClientFrame` and `ViewState` shapes match the joint certificate exactly. Do not add variants or fields.

```ts
export type Step = { id: string; text: string; site: string; doneWhen: string }
export type FrozenPlan = { end: string; steps: Step[] }
export type StepRow = {
  stepId: string
  tool: "goto" | "act" | "extract"
  url: string
  result: string
  pageText: string
}
export type Fact = { at: number; end: string; evidence: string }

export type ClientFrame =
  | { type: "mission"; text: string }
  | { type: "steer"; text: string }
  | { type: "answer"; action: "approve" | "not-now" | "review" }
  | { type: "driver"; who: "user" | "agent" }

export type Phase = "idle" | "running" | "waiting" | "signing-in"

export type ViewState = {
  type: "state"
  greeting: string
  homeLine: string
  needs: { title: string; body: string; actions: Array<"approve" | "not-now" | "review"> } | null
  now: { step: number; total: number; line: string; site: string } | null
  today: string[]
  next: string
  thread: Array<{ role: "user" | "agent"; text: string }>
  plan: { end: string; steps: Array<{ id: string; text: string; done: boolean }>; current: number } | null
  phase: Phase
  driver: "user" | "agent"
  screen: { hidden: boolean; image: string | null }
}

/** Joint certificate: ignore bad frames; keep the socket open. */
export function parseClientFrame(raw: string): ClientFrame | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  if (record.type === "mission" || record.type === "steer") {
    if (typeof record.text !== "string") return null
    return { type: record.type, text: record.text }
  }
  if (record.type === "answer") {
    if (record.action !== "approve" && record.action !== "not-now" && record.action !== "review") return null
    return { type: "answer", action: record.action }
  }
  if (record.type === "driver") {
    if (record.who !== "user" && record.who !== "agent") return null
    return { type: "driver", who: record.who }
  }
  return null
}
```

`house/plan.ts`

```ts
import type { FrozenPlan, Step } from "../shared/types.js"

export function freezePlan(plan: FrozenPlan): FrozenPlan {
  return { end: plan.end, steps: plan.steps.map((step: Step) => ({ ...step })) }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/plan.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/types.ts house/plan.ts test/plan.test.ts
git commit -m "feat: freeze a plan the worker cannot own"
```

---

### Task 4: Conversation reply

**Files:**
- Create: `house/talk.ts`
- Test: `test/talk.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { ON_IT_FALLBACK } from "../house/config.js"
import { replyText } from "../house/talk.js"

describe("replyText", () => {
  it("uses the model text", () => {
    expect(replyText({ text: "On it. I'll compare the quotes." })).toBe("On it. I'll compare the quotes.")
  })

  it("falls back when the model text is empty", () => {
    expect(replyText({})).toBe(ON_IT_FALLBACK)
    expect(replyText({ text: "  " })).toBe(ON_IT_FALLBACK)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/talk.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import { ON_IT_FALLBACK } from "./config.js"

export function replyText(value: unknown): string {
  if (value && typeof value === "object" && typeof (value as { text?: unknown }).text === "string") {
    const text = (value as { text: string }).text.trim()
    if (text) return text
  }
  return ON_IT_FALLBACK
}

export function talkPrompt(text: string, log: unknown[]): string {
  return `${text}\n${JSON.stringify(log)}`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/talk.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/talk.ts test/talk.test.ts
git commit -m "feat: take the first bubble from the conversation model"
```

---

### Task 5: Planner writes and revises

**Files:**
- Create: `house/planner.ts`
- Test: `test/planner.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { parsePlan, planPrompt, revisePrompt } from "../house/planner.js"

const steps = [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }]

describe("planner", () => {
  it("parses a frozen plan", () => {
    expect(parsePlan({ end: "The fare is listed", steps })).toEqual({ end: "The fare is listed", steps })
  })

  it("puts the person's words in the write prompt", () => {
    expect(planPrompt("Find the fare", [])).toContain("Find the fare")
  })

  it("puts the current end in the revise prompt", () => {
    expect(revisePrompt("Skip Insurer C", { end: "The fare is listed", steps }, [])).toContain("Skip Insurer C")
    expect(revisePrompt("Skip Insurer C", { end: "The fare is listed", steps }, [])).toContain("The fare is listed")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/planner.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import { freezePlan } from "./plan.js"
import type { FrozenPlan, Step, StepRow } from "../shared/types.js"

function parseStep(value: unknown): Step | null {
  if (!value || typeof value !== "object") return null
  const step = value as Record<string, unknown>
  if (typeof step.id !== "string" || typeof step.text !== "string") return null
  if (typeof step.site !== "string" || typeof step.doneWhen !== "string") return null
  if (!step.id.trim() || !step.text.trim() || !step.site.trim() || !step.doneWhen.trim()) return null
  return { id: step.id, text: step.text, site: step.site, doneWhen: step.doneWhen }
}

export function parsePlan(value: unknown): FrozenPlan | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  if (typeof record.end !== "string" || !record.end.trim() || !Array.isArray(record.steps)) return null
  const steps = record.steps.map(parseStep).filter((step): step is Step => step !== null)
  if (steps.length === 0) return null
  return freezePlan({ end: record.end, steps })
}

export function planPrompt(text: string, log: StepRow[]): string {
  return `Write the plan as JSON with end and steps. Each step has id, text, site, and doneWhen. The end must be words that will appear on the page.\n${text}\n${JSON.stringify(log)}`
}

export function revisePrompt(text: string, plan: FrozenPlan, log: StepRow[]): string {
  return `Revise the plan as JSON with end and steps. Keep done steps in the log. The end must be words that will appear on the page.\n${text}\n${JSON.stringify(plan)}\n${JSON.stringify(log)}`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/planner.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/planner.ts test/planner.test.ts
git commit -m "feat: let the planner write and revise a frozen plan"
```

---

### Task 6: Worker

**Files:**
- Create: `house/worker.ts`
- Test: `test/worker.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { freezePlan } from "../house/plan.js"
import { runWorker, type BrowserPort } from "../house/worker.js"

function port(pageText: string): BrowserPort {
  return {
    async goto(url) { return { url, text: pageText } },
    async act() { return { url: "https://example.com/fare", text: pageText } },
    async extract() { return { url: "https://example.com/fare", text: pageText, quote: pageText } },
  }
}

describe("runWorker", () => {
  it("stops before a pay step and does not browse", async () => {
    let calls = 0
    const browser: BrowserPort = {
      async goto() { calls += 1; return { url: "", text: "" } },
      async act() { calls += 1; return { url: "", text: "" } },
      async extract() { calls += 1; return { url: "", text: "", quote: "" } },
    }
    const plan = freezePlan({
      end: "Ticket bought",
      steps: [{ id: "s1", text: "Pay for the ticket", site: "https://example.com", doneWhen: "paid" }],
    })
    const ran = await runWorker({ plan, browser, log: [], stop: () => false, allowDanger: false })
    expect(ran.stop).toBe("needs-person")
    expect(calls).toBe(0)
  })

  it("exits before the next step when the flag is set", async () => {
    const plan = freezePlan({
      end: "The fare is listed",
      steps: [
        { id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" },
        { id: "s2", text: "Read the fare", site: "https://example.com", doneWhen: "fare" },
      ],
    })
    let stop = false
    const browser = port("The fare is listed")
    const realGoto = browser.goto
    browser.goto = async (url) => {
      stop = true
      return realGoto(url)
    }
    const ran = await runWorker({ plan, browser, log: [], stop: () => stop, allowDanger: false })
    expect(ran.stop).toBe("replaced")
    expect(ran.plan.end).toBe("The fare is listed")
  })
})
```

The flag test above sets the flag during the first goto, so the second step sees it. That is the behavior to keep.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/worker.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import type { FrozenPlan, StepRow } from "../shared/types.js"

const STOP_FOR_PERSON = /\b(pay|payment|purchase|buy|delete|remove|send|book|checkout|place order)\b/i

export type BrowserPort = {
  goto(url: string): Promise<{ url: string; text: string }>
  act(instruction: string): Promise<{ url: string; text: string }>
  extract(instruction: string): Promise<{ url: string; text: string; quote: string }>
}

export function stepNeedsPerson(text: string): boolean {
  return STOP_FOR_PERSON.test(text)
}

function contains(page: string, needle: string): boolean {
  return page.toLowerCase().includes(needle.toLowerCase())
}

export async function runWorker(input: {
  plan: FrozenPlan
  browser: BrowserPort
  log: StepRow[]
  stop: () => boolean
  allowDanger: boolean
}): Promise<{ plan: FrozenPlan; stop: "done" | "needs-person" | "contradict" | "replaced" }> {
  const end = input.plan.end
  for (const step of input.plan.steps) {
    if (input.stop()) return { plan: input.plan, stop: "replaced" }
    if (stepNeedsPerson(step.text) && !input.allowDanger) return { plan: input.plan, stop: "needs-person" }
    const opened = await input.browser.goto(step.site)
    input.log.push({ stepId: step.id, tool: "goto", url: opened.url, result: opened.url, pageText: opened.text })
    const acted = await input.browser.act(step.text)
    input.log.push({ stepId: step.id, tool: "act", url: acted.url, result: step.text, pageText: acted.text })
    const extracted = await input.browser.extract(step.doneWhen)
    input.log.push({
      stepId: step.id,
      tool: "extract",
      url: extracted.url,
      result: extracted.quote,
      pageText: extracted.text || acted.text,
    })
    if (!contains(extracted.text, step.doneWhen)) return { plan: input.plan, stop: "contradict" }
  }
  if (input.plan.end !== end) throw new Error("worker changed the end")
  return { plan: input.plan, stop: "done" }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/worker.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/worker.ts test/worker.test.ts
git commit -m "feat: run a frozen plan and stop for a person or a new plan"
```

---

### Task 7: Checker writes a fact

**Files:**
- Create: `house/checker.ts`
- Create: `house/files.ts`
- Test: `test/checker.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { checkRun, factFromPass } from "../house/checker.js"
import { freezePlan } from "../house/plan.js"

const plan = freezePlan({
  end: "The fare is listed",
  steps: [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }],
})

describe("checkRun", () => {
  it("passes when the page contains doneWhen and the end", () => {
    const result = checkRun(plan, [{
      stepId: "s1", tool: "extract", url: "https://example.com/fare", result: "The fare is listed", pageText: "The fare is listed",
    }])
    expect(result).toEqual({ ok: true, evidence: "The fare is listed" })
    expect(factFromPass(plan, "The fare is listed", 5)).toEqual({ at: 5, end: "The fare is listed", evidence: "The fare is listed" })
  })

  it("fails when the end is not on the page", () => {
    expect(checkRun(plan, [{
      stepId: "s1", tool: "extract", url: "https://example.com", result: "fare", pageText: "fare shown",
    }])).toEqual({ ok: false, reason: "no-evidence" })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/checker.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`house/files.ts`

```ts
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"

export type ProjectFiles = {
  read(name: string): Promise<string>
  write(name: string, body: string): Promise<void>
}

function assertName(name: string): void {
  if (isAbsolute(name) || name.includes("..")) throw new Error("project file escapes the folder")
}

export function directoryFiles(root: string): ProjectFiles {
  return {
    async read(name) {
      assertName(name)
      return readFile(join(root, name), "utf8")
    },
    async write(name, body) {
      assertName(name)
      const path = join(root, name)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, body)
    },
  }
}
```

`house/checker.ts`

```ts
import type { Fact, FrozenPlan, StepRow } from "../shared/types.js"

function contains(page: string, needle: string): boolean {
  return page.toLowerCase().includes(needle.toLowerCase())
}

export function checkRun(plan: FrozenPlan, log: StepRow[]): { ok: true; evidence: string } | { ok: false; reason: "mismatch" | "no-evidence" } {
  for (const step of plan.steps) {
    const row = log.find((item) => item.stepId === step.id && item.tool === "extract")
    if (!row) return { ok: false, reason: "mismatch" }
    if (!contains(row.pageText, step.doneWhen)) return { ok: false, reason: "no-evidence" }
  }
  const endRow = [...log].reverse().find((row) => row.tool === "extract" && contains(row.pageText, plan.end))
  if (!endRow) return { ok: false, reason: "no-evidence" }
  return { ok: true, evidence: plan.end }
}

export function factFromPass(plan: FrozenPlan, evidence: string, at: number): Fact {
  return { at, end: plan.end, evidence }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/checker.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/checker.ts house/files.ts test/checker.test.ts
git commit -m "feat: save a fact only when the log matches the plan"
```

---

### Task 8: One HomeAgent

**Files:**
- Create: `house/home-agent.ts`
- Test: `test/home-agent.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { HomeAgent } from "../house/home-agent.js"
import type { ProjectFiles } from "../house/files.js"

describe("HomeAgent", () => {
  it("writes conclusions from facts and appends one log line", async () => {
    const store: Record<string, string> = {
      "facts.json": JSON.stringify([{ at: 1, end: "The fare is listed", evidence: "The fare is listed" }]),
    }
    const files: ProjectFiles = {
      async read(name) { return store[name] ?? "" },
      async write(name, body) { store[name] = body },
    }
    const agent = new HomeAgent(files, () => 5)
    await agent.routine()
    expect(JSON.parse(store["conclusions.json"])).toEqual(["The fare is listed"])
    expect(store["logs/home.jsonl"]).toContain("\"tool\":\"routine\"")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/home-agent.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import type { Fact } from "../shared/types.js"
import type { ProjectFiles } from "./files.js"

export class HomeAgent {
  constructor(
    private files: ProjectFiles,
    private now: () => number,
  ) {}

  async routine(): Promise<string[]> {
    let facts: Fact[] = []
    try {
      const parsed: unknown = JSON.parse(await this.files.read("facts.json"))
      if (Array.isArray(parsed)) facts = parsed as Fact[]
    } catch {
      facts = []
    }
    const lines = facts.map((fact) => fact.evidence).filter((line) => line.trim()).slice(0, 3)
    await this.files.write("conclusions.json", JSON.stringify(lines))
    await this.log("routine", "wrote conclusions")
    return lines
  }

  async log(tool: string, outcome: string): Promise<void> {
    const name = "logs/home.jsonl"
    let prior = ""
    try {
      prior = await this.files.read(name)
    } catch {
      prior = ""
    }
    const line = JSON.stringify({ agent: "home", at: this.now(), tool, outcome })
    await this.files.write(name, `${prior}${line}\n`)
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/home-agent.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/home-agent.ts test/home-agent.test.ts
git commit -m "feat: give HomeAgent a routine and a working log"
```

---

### Task 9: Browserbase session file

**Files:**
- Create: `house/session-log.ts`
- Test: `test/session-log.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { saveSessionLogs } from "../house/session-log.js"
import type { ProjectFiles } from "../house/files.js"

describe("saveSessionLogs", () => {
  it("writes the response body and the worker does not call it", async () => {
    const store: Record<string, string> = {}
    const files: ProjectFiles = {
      async read() { return "" },
      async write(name, body) { store[name] = body },
    }
    await saveSessionLogs({
      sessionId: "sess-1",
      apiKey: "key",
      files,
      fetchLogs: async (id, key) => {
        expect(id).toBe("sess-1")
        expect(key).toBe("key")
        return "[{\"method\":\"Network.requestWillBeSent\"}]"
      },
    })
    expect(store["logs/browser/sess-1.json"]).toContain("Network.requestWillBeSent")
    const worker = readFileSync(new URL("../house/worker.ts", import.meta.url), "utf8")
    expect(worker).not.toContain("saveSessionLogs")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/session-log.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import { BROWSERBASE_API_ORIGIN } from "./config.js"
import type { ProjectFiles } from "./files.js"

export async function browserbaseSessionLogs(sessionId: string, apiKey: string): Promise<string> {
  const response = await fetch(`${BROWSERBASE_API_ORIGIN}/v1/sessions/${sessionId}/logs`, {
    headers: { "X-BB-API-Key": apiKey },
  })
  if (!response.ok) throw new Error(`Browserbase logs ${response.status}`)
  return response.text()
}

export async function saveSessionLogs(input: {
  sessionId: string
  apiKey: string
  files: ProjectFiles
  fetchLogs: (sessionId: string, apiKey: string) => Promise<string>
}): Promise<void> {
  const body = await input.fetchLogs(input.sessionId, input.apiKey)
  await input.files.write(`logs/browser/${input.sessionId}.json`, body)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/session-log.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/session-log.ts test/session-log.test.ts
git commit -m "feat: file the Browserbase session log from the side"
```

---

### Task 10: Reply, then plan, then worker

**Files:**
- Create: `house/runtime.ts`
- Test: `test/runtime.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { createRuntime } from "../house/runtime.js"
import type { ProjectFiles } from "../house/files.js"
import type { BrowserPort } from "../house/worker.js"

describe("createRuntime", () => {
  it("replies before the planner runs", async () => {
    const order: string[] = []
    const store: Record<string, string> = {}
    const files: ProjectFiles = {
      async read(name) { return store[name] ?? "" },
      async write(name, body) { store[name] = body },
    }
    const browser: BrowserPort = {
      async goto(url) { return { url, text: "The fare is listed" } },
      async act() { return { url: "https://example.com/fare", text: "The fare is listed" } },
      async extract() { return { url: "https://example.com/fare", text: "The fare is listed", quote: "The fare is listed" } },
    }
    const runtime = createRuntime({
      files,
      browser,
      now: () => 5,
      talk: async (text) => {
        order.push(`talk:${text}`)
        return "On it. I'll compare the fare."
      },
      plan: async (text) => {
        order.push(`plan:${text}`)
        return { end: "The fare is listed", steps: [{ id: "s1", text: "Open the fare page", site: "https://example.com", doneWhen: "fare" }] }
      },
    })
    const seen: string[] = []
    const state = await runtime.handle({ type: "mission", text: "Find the fare" }, () => {
      seen.push("sent")
      order.push("sent")
    })
    expect(state.thread[0].text).toBe("Find the fare")
    expect(state.thread[1].text).toBe("On it. I'll compare the fare.")
    expect(order).toEqual(["talk:Find the fare", "sent", "plan:Find the fare"])
    await runtime.settled()
    expect(store["facts.json"]).toContain("The fare is listed")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/runtime.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import { HOME_NEEDS_LINE, GREETING, MISMATCH_TEXT, NEEDS_PERSON_TEXT } from "./config.js"
import { checkRun, factFromPass } from "./checker.js"
import { HomeAgent } from "./home-agent.js"
import type { ProjectFiles } from "./files.js"
import { freezePlan } from "./plan.js"
import { runWorker, type BrowserPort } from "./worker.js"
import type { ClientFrame, Fact, FrozenPlan, StepRow, ViewState } from "../shared/types.js"

type Deps = {
  files: ProjectFiles
  browser: BrowserPort
  now: () => number
  talk: (text: string, log: StepRow[]) => Promise<string>
  plan: (text: string, log: StepRow[], current: FrozenPlan | null) => Promise<FrozenPlan | null>
}

function blank(): ViewState {
  return {
    type: "state",
    greeting: GREETING,
    homeLine: "",
    needs: null,
    now: null,
    today: [],
    next: "",
    thread: [],
    plan: null,
    phase: "idle",
    driver: "agent",
    screen: { hidden: false, image: null },
  }
}

export function createRuntime(deps: Deps) {
  const state = blank()
  const log: StepRow[] = []
  let stopCurrent = false
  let allowDanger = false
  let current: FrozenPlan | null = null
  let work: Promise<void> = Promise.resolve()
  const home = new HomeAgent(deps.files, deps.now)

  async function refreshToday(): Promise<void> {
    state.today = await home.routine()
    state.next = state.today.find((line) => /\b\d{1,2}:\d{2}\b/.test(line)) ?? ""
  }

  function showPlan(plan: FrozenPlan, stepIndex: number): void {
    state.plan = {
      end: plan.end,
      current: stepIndex,
      steps: plan.steps.map((step, index) => ({ id: step.id, text: step.text, done: index < stepIndex })),
    }
    state.now = {
      step: Math.min(stepIndex + 1, plan.steps.length),
      total: plan.steps.length,
      line: plan.steps[Math.min(stepIndex, plan.steps.length - 1)]?.text ?? plan.end,
      site: plan.steps[Math.min(stepIndex, plan.steps.length - 1)]?.site ?? "",
    }
  }

  async function run(plan: FrozenPlan): Promise<void> {
    current = plan
    state.phase = "running"
    state.homeLine = ""
    showPlan(plan, 0)
    const start = log.length
    const ran = await runWorker({
      plan,
      browser: deps.browser,
      log,
      stop: () => stopCurrent,
      allowDanger,
    })
    allowDanger = false
    if (ran.stop === "needs-person") {
      state.phase = "waiting"
      state.homeLine = HOME_NEEDS_LINE
      state.needs = { title: NEEDS_PERSON_TEXT, body: plan.end, actions: ["approve", "not-now"] }
      return
    }
    if (ran.stop === "replaced") return
    if (ran.stop === "contradict") {
      state.phase = "idle"
      state.thread.push({ role: "agent", text: MISMATCH_TEXT })
      return
    }
    const check = checkRun(plan, log.slice(start))
    if (!check.ok) {
      state.phase = "idle"
      state.thread.push({ role: "agent", text: MISMATCH_TEXT })
      return
    }
    const raw = await deps.files.read("facts.json").catch(() => "[]")
    const prior = JSON.parse(raw) as Fact[]
    prior.push(factFromPass(plan, check.evidence, deps.now()))
    await deps.files.write("facts.json", JSON.stringify(prior))
    await refreshToday()
    state.phase = "idle"
    state.now = null
    state.thread.push({ role: "agent", text: check.evidence })
  }

  return {
    state,
    settled: () => work,
    async handle(frame: ClientFrame, publish: (state: ViewState) => void = () => undefined): Promise<ViewState> {
      if (frame.type === "mission" || frame.type === "steer") {
        state.thread.push({ role: "user", text: frame.text })
        const spoken = await deps.talk(frame.text, log)
        state.thread.push({ role: "agent", text: spoken })
        publish(state)
        const next = freezePlanOrNull(await deps.plan(frame.text, log, current))
        if (!next) return state
        stopCurrent = true
        await work
        stopCurrent = false
        work = run(next)
        return state
      }
      if (frame.type === "answer" && frame.action === "approve" && current) {
        state.needs = null
        state.homeLine = ""
        allowDanger = true
        stopCurrent = false
        work = run(current)
        return state
      }
      if (frame.type === "answer" && frame.action === "not-now") {
        stopCurrent = true
        state.needs = null
        state.homeLine = ""
        state.phase = "idle"
        state.now = null
        return state
      }
      if (frame.type === "driver") {
        state.driver = frame.who
        if (frame.who === "user") stopCurrent = true
        return state
      }
      return state
    },
  }
}

function freezePlanOrNull(plan: FrozenPlan | null): FrozenPlan | null {
  if (!plan) return null
  return { end: plan.end, steps: plan.steps.map((step) => ({ ...step })) }
}
```

`answer` with `action: "review"` is a valid joint-certificate frame. The house accepts it and leaves state unchanged (fall through to `return state`). The page may later send a follow-up `mission`; that is page choice, not a new frame type. `approve` with no current plan does not start the worker.

`publish` runs after the reply is in the state and before `plan` is called. The socket sends that full `ViewState` at once (joint certificate order). `await runtime.settled()` waits for the fact. The reply does not wait for the worker or the jpeg.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/runtime.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/runtime.ts test/runtime.test.ts
git commit -m "feat: reply first, then freeze a plan and run it"
```

---

### Task 11: Model call

**Files:**
- Create: `house/model.ts`
- Test: `test/model.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { parseModelJson } from "../house/model.js"

describe("parseModelJson", () => {
  it("reads a JSON object from the model text", () => {
    expect(parseModelJson("{\"text\":\"On it.\"}")).toEqual({ text: "On it." })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/model.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import { MODEL, PLAN_EFFORT, TALK_EFFORT, XAI_CHAT_URL } from "./config.js"

export function parseModelJson(content: string): unknown {
  return JSON.parse(content.trim()) as unknown
}

export async function complete(input: { system: string; user: string; effort: typeof TALK_EFFORT | typeof PLAN_EFFORT }): Promise<unknown> {
  const key = process.env.XAI_API_KEY
  if (!key) throw new Error("XAI_API_KEY is missing")
  const response = await fetch(XAI_CHAT_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
      response_format: { type: "json_object" },
      reasoning_effort: input.effort,
    }),
  })
  if (!response.ok) throw new Error(`model request failed: ${response.status}`)
  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = body.choices?.[0]?.message?.content
  if (!content) throw new Error("model returned an empty message")
  return parseModelJson(content)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/model.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/model.ts test/model.test.ts
git commit -m "feat: call the model once for a JSON reply"
```

---

### Task 12: Browser port and the signing cover

**Files:**
- Create: `house/browser.ts`
- Test: `test/browser.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { portFromSession, type SessionLike } from "../house/browser.js"

describe("portFromSession", () => {
  it("hides the picture when a password field is on the page", async () => {
    const session: SessionLike = {
      async goto() {},
      url: () => "https://example.com/login",
      async text() { return "Sign in" },
      async act() {},
      async extract() { return "Sign in" },
      async passwordVisible() { return true },
      async shot() { return Buffer.from("jpeg") },
    }
    const port = portFromSession(session)
    expect(await port.passwordVisible()).toBe(true)
    expect(await port.shot()).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/browser.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

```ts
import type { BrowserPort } from "./worker.js"

export type SessionLike = {
  goto(url: string): Promise<unknown>
  url(): string
  text(): Promise<string>
  act(instruction: string): Promise<unknown>
  extract(instruction: string): Promise<string>
  passwordVisible(): Promise<boolean>
  shot(): Promise<Buffer>
}

export type LivePort = BrowserPort & {
  passwordVisible(): Promise<boolean>
  shot(): Promise<Buffer | null>
}

export function portFromSession(session: SessionLike): LivePort {
  return {
    async goto(url) {
      await session.goto(url)
      return { url: session.url(), text: await session.text() }
    },
    async act(instruction) {
      await session.act(instruction)
      return { url: session.url(), text: await session.text() }
    },
    async extract(instruction) {
      const quote = await session.extract(instruction)
      return { url: session.url(), text: await session.text(), quote }
    },
    passwordVisible: () => session.passwordVisible(),
    async shot() {
      if (await session.passwordVisible()) return null
      return session.shot()
    },
  }
}
```

Stagehand is wired in Task 13. This task does not import it.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/browser.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/browser.ts test/browser.test.ts
git commit -m "feat: hide the picture while a password is on the page"
```

---

### Task 13: Server

**Files:**
- Create: `house/server.ts`
- Test: `test/server-wire.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

describe("server wire", () => {
  it("replies through the runtime, polls the screen, and files the session log", () => {
    const src = readFileSync(new URL("../house/server.ts", import.meta.url), "utf8")
    expect(src).toContain("createRuntime")
    expect(src).toContain("saveSessionLogs")
    expect(src).toContain("SCREEN_INTERVAL_MS")
    expect(src).toContain("sessionId")
    expect(src).toContain("parseClientFrame")
    const worker = readFileSync(new URL("../house/worker.ts", import.meta.url), "utf8")
    expect(worker).not.toContain("saveSessionLogs")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/server-wire.test.ts`
Expected: FAIL because `house/server.ts` does not exist

- [ ] **Step 3: Write minimal implementation**

```ts
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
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
          currentUrl = page.url()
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
        async shot() { return page.screenshot({ type: "jpeg", quality: 60 }) },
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
  const path = join(process.cwd(), url.replace(/^\/+/, ""))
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
      if (frame.type === "mission" || frame.type === "steer") void runtime.settled().then(() => fileSessionLog())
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/server-wire.test.ts && npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add house/server.ts test/server-wire.test.ts
git commit -m "feat: serve the house, the screen, and the session log"
```

---

### Task 14: PDF page

**Files:**
- Create: `page/index.html`
- Create: `page/style.css`
- Create: `page/render.ts`
- Create: `page/client.ts`
- Test: `test/render.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { render } from "../page/render.js"
import type { ViewState } from "../shared/types.js"

const idle: ViewState = {
  type: "state",
  greeting: "Good evening, Omer",
  homeLine: "",
  needs: null,
  now: null,
  today: [],
  next: "",
  thread: [],
  plan: null,
  phase: "idle",
  driver: "agent",
  screen: { hidden: false, image: null },
}

describe("render", () => {
  it("draws the empty chat and a 404 for Vault", () => {
    const html = render(idle, "chat")
    expect(html).toContain("What should I handle?")
    expect(html).toContain("Check my insurance")
    expect(html).toContain("Type a mission…")
    expect(render(idle, "vault")).toContain("This screen is not built yet")
    expect(render(idle, "account")).toContain("This screen is not built yet")
  })

  it("draws the working card, the goal, and the signing cover", () => {
    const working: ViewState = {
      ...idle,
      homeLine: "One thing needs you.",
      phase: "running",
      thread: [{ role: "agent", text: "On it. I'll compare your renewal with three other insurers." }],
      plan: {
        end: "Same car cover for less than ₪3,420 a year",
        current: 2,
        steps: [
          { id: "s1", text: "Read your current policy", done: true },
          { id: "s2", text: "Got your renewal price", done: true },
          { id: "s3", text: "Comparing three quotes", done: false },
        ],
      },
      now: { step: 3, total: 5, line: "Comparing three quotes", site: "portal.insurer-b.com/quote" },
      screen: { hidden: true, image: null },
    }
    const chat = render(working, "chat")
    expect(chat).toContain("On it. I'll compare your renewal")
    expect(chat).toContain("Watch my screen")
    const computer = render(working, "computer")
    expect(computer).toContain("Signing in…")
    expect(computer).toContain("I hide the screen while a password is on it.")
    expect(computer).toContain("Take over")
    expect(computer).toContain("Skip Insurer C")
    expect(computer).toContain("Give back to Opero")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/render.test.ts`
Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/render.ts`

```ts
import type { ViewState } from "../shared/types.js"

export type Route = "home" | "chat" | "computer" | "vault" | "account"

function button(id: string, label: string): string {
  return `<button id="${id}" type="button">${label}</button>`
}

function dock(needs: boolean): string {
  const dot = needs ? `<i id="opero-dot"></i>` : ""
  return `<nav>
    ${button("dock-home", "Home")}
    ${button("dock-computer", "Computer")}
    <button id="dock-opero" type="button">Opero${dot}</button>
    ${button("dock-vault", "Vault")}
    ${button("dock-account", "Account")}
  </nav>`
}

function actions(items: Array<"approve" | "not-now" | "review">): string {
  return items.map((item) => {
    if (item === "review") return button("needs-review", "Review with Opero")
    if (item === "approve") return button("needs-approve", "Approve")
    return button("needs-not-now", "Not now")
  }).join("")
}

export function render(state: ViewState, route: Route): string {
  if (route === "vault" || route === "account") {
    return `<main id="not-found"><h1>This screen is not built yet</h1></main>${dock(Boolean(state.needs))}`
  }
  if (route === "home") {
    const needs = state.needs ? `<section id="needs-card"><h2>${state.needs.title}</h2><p>${state.needs.body}</p>${actions(state.needs.actions)}</section>` : ""
    const now = state.now ? `<section id="now-card"><p>Step ${state.now.step} of ${state.now.total}</p><p>${state.now.line}</p><p>${state.now.site}</p>${button("now-watch", "Watch")}</section>` : ""
    const today = state.today.length ? `<section id="today"><h2>What Opero did today ${state.today.length}</h2><ul>${state.today.map((line) => `<li>${line}</li>`).join("")}</ul></section>` : ""
    const next = state.next ? `<p id="next-up">Next up ${state.next}</p>` : ""
    return `<main><p>LIVE</p><h1>${state.greeting}</h1><p>${state.homeLine}</p>${needs}${now}${today}${next}</main>${dock(Boolean(state.needs))}`
  }
  if (route === "chat") {
    const thread = state.thread.map((line) => `<p>${line.text}</p>`).join("")
    const card = state.plan ? `<section id="working-card"><p>Working on it ${state.plan.current + 1} of ${state.plan.steps.length}</p><ul>${state.plan.steps.map((step) => `<li>${step.text}</li>`).join("")}</ul>${button("now-watch", "Watch my screen")}</section>` : ""
    const needs = state.needs ? `<section id="needs-card">${actions(state.needs.actions)}</section>` : ""
    return `<main><h1>${state.greeting}</h1><p>What should I handle?</p>${thread}${card}${needs}
      ${button("prompt-insurance", "Check my insurance")}
      ${button("prompt-ok", "Review what needs OK")}
      ${button("prompt-today", "Show what you did today")}
      <form id="composer"><button type="button" data-dead="true">+</button><input placeholder="Type a mission…" /><button type="button" data-dead="true">Microphone</button></form>
    </main>${dock(Boolean(state.needs))}`
  }
  const cover = state.screen.hidden ? `<section id="signing-cover"><h1>Signing in…</h1><p>I hide the screen while a password is on it.</p></section>` : `<img alt="" src="data:image/jpeg;base64,${state.screen.image ?? ""}" />`
  const goal = state.plan ? `<section id="goal-sheet"><h2>${state.plan.end}</h2><ul>${state.plan.steps.map((step) => `<li>${step.text}</li>`).join("")}</ul>${button("skip-c", "Skip Insurer C")}${button("also-home", "Also check home insurance")}${button("change-plan", "Change the plan…")}</section>` : ""
  const drive = state.driver === "user" ? button("give-back", "Give back to Opero") : button("take-over", "Take over")
  return `<main>${cover}${drive}${goal}</main>${dock(Boolean(state.needs))}`
}
```

`page/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Opero</title>
    <link rel="stylesheet" href="/page/style.css" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/page/client.js"></script>
  </body>
</html>
```

`page/style.css`

```css
body { margin: 0; font-family: sans-serif; }
nav { position: fixed; bottom: 0; display: flex; width: 100%; }
#now-card { background: #17233a; color: white; }
#opero-dot { display: inline-block; width: 8px; height: 8px; background: #9ee6c8; border-radius: 8px; }
#signing-cover { position: fixed; inset: 0; background: white; }
```

`page/client.ts`

```ts
import { render, type Route } from "./render.js"
import type { ViewState } from "../shared/types.js"

let route: Route = "home"
let latest: ViewState | null = null
const app = document.querySelector("#app") as HTMLElement
const socket = new WebSocket(`ws://${location.host}`)

function draw(): void {
  if (!latest) return
  app.innerHTML = render(latest, route)
}

function send(frame: unknown): void {
  socket.send(JSON.stringify(frame))
}

socket.addEventListener("message", (event) => {
  latest = JSON.parse(String(event.data)) as ViewState
  draw()
})

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement
  const id = target.id
  if (id === "dock-home") route = "home"
  if (id === "dock-opero") route = "chat"
  if (id === "dock-computer" || id === "now-watch") route = "computer"
  if (id === "dock-vault") route = "vault"
  if (id === "dock-account") route = "account"
  if (id === "prompt-insurance") send({ type: "mission", text: "Check my insurance" })
  if (id === "prompt-ok") send({ type: "mission", text: "Review what needs OK" })
  if (id === "prompt-today") send({ type: "mission", text: "Show what you did today" })
  if (id === "needs-review") send({ type: "answer", action: "review" })
  if (id === "needs-approve") send({ type: "answer", action: "approve" })
  if (id === "needs-not-now") send({ type: "answer", action: "not-now" })
  if (id === "skip-c") send({ type: "steer", text: "Skip Insurer C" })
  if (id === "also-home") send({ type: "steer", text: "Also check home insurance" })
  if (id === "change-plan") send({ type: "steer", text: "Change the plan…" })
  if (id === "take-over") send({ type: "driver", who: "user" })
  if (id === "give-back") send({ type: "driver", who: "agent" })
  // Dock Vault / Account / Home / Chat / Computer, Watch, attach, mic: local or dead — no socket (joint certificate).
  draw()
})

app.addEventListener("submit", (event) => {
  event.preventDefault()
  const input = app.querySelector("input")
  const text = input instanceof HTMLInputElement ? input.value.trim() : ""
  if (!text) return
  send({ type: "mission", text })
})
```

Add `esbuild` as a dev dependency and compile the client:

```bash
npm install -D esbuild
npx esbuild page/client.ts --bundle --outfile=page/client.js --format=esm
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/render.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page test/render.test.ts package.json package-lock.json
git commit -m "feat: draw the Home and Chat PDF"
```

---

### Task 15: Page and house together

**Files:**
- Modify: `house/server.ts`
- Test: `test/render.test.ts`

- [ ] **Step 1: Write the failing test**

Add this case to `test/render.test.ts`:

```ts
it("home shows a needs card only when the house has one", () => {
  const html = render({
    ...idle,
    homeLine: "One thing needs you.",
    needs: { title: "Cancel the duplicate health policy", body: "You're covered twice for private health.", actions: ["review", "not-now"] },
  }, "home")
  expect(html).toContain("One thing needs you.")
  expect(html).toContain("Review with Opero")
  expect(html).toContain("Not now")
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run test/render.test.ts`
Expected: FAIL until the home branch of `render` prints those strings

- [ ] **Step 3: Write minimal implementation**

The `actions` function in `page/render.ts` from Task 14 already prints `Review with Opero` and `Not now`. If this test fails, that function is missing those labels. The root route in `house/server.ts` already serves `page/index.html`. No second renderer.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run test/render.test.ts test/runtime.test.ts test/server-wire.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/render.ts house/server.ts test/render.test.ts
git commit -m "feat: show the needs card from the house state"
```

---

## Self-review

- The PDF screens are Task 14 and Task 15. Vault and Account are the 404 with no socket frames. Plus and the microphone do not open a screen.
- Conversation, planner, worker, checker, and HomeAgent are Tasks 4 to 8 and Task 10. There is one class. They are not socket types.
- Socket traffic matches `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md` only: `ClientFrame` (`mission` / `steer` / `answer` / `driver`) in, full `ViewState` out. `parseClientFrame` ignores bad frames. `review` leaves state unchanged. No invented frames.
- The planner prompts include the person's words. A reroute waits only for the reply, then stops the current plan.
- The checker and HomeAgent share `facts.json`.
- The Browserbase file is Task 9 and Task 13. The worker does not write it.
- The signing cover is Task 12 and Task 14.
- This plan does not keep the old loop, the old page, or a morning agent.
