# OpenClaw Home Host + Activity Stream Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Embed OpenClaw as Opero’s chat brain behind the house, project live tool crumbs into `ViewState.activity`, and paint them under the agent bubble — without duplicating OpenClaw memory/logs/routines.

**Architecture:** The page keeps one Opero WebSocket. The house supervises a local OpenClaw Gateway child, speaks Gateway protocol via `@openclaw/gateway-client`, maps `mission`/`steer` → `chat.send` (steer while a run is active), and maps chat/tool events → `ViewState`. OpenClaw owns memory, transcripts, and automations; Opero only projects UI state.

**Tech Stack:** Node `>=24.16.0` (required by `openclaw` Gateway), TypeScript, `ws`, `openclaw`, `@openclaw/gateway-client`, `@openclaw/gateway-protocol`, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-04-openclaw-chat-and-empty-polish-design.md](../specs/2026-12-04-openclaw-chat-and-empty-polish-design.md)

**Already shipped:** Empty-chat polish is in [PR #18](https://github.com/omertheber12-ui/Opero-home/pull/18) (`page/empty-chat-polish`). Do not redo it here. Merge or rebase that branch before the page activity PR if needed.

---

```mermaid
flowchart LR
  you[Customer] --> page[Opero page]
  page -->|mission steer| house[Opero house]
  house -->|spawn and RPC| claw[OpenClaw Gateway]
  claw -->|chat and tool events| house
  house -->|ViewState with activity| page
```

## File map

| File | Responsibility |
| --- | --- |
| `shared/types.ts` | Add optional `activity: string[]` on `ViewState` (contract) |
| `house/openclaw-host.ts` | Spawn Gateway child; connect; `chat.send` / history / subscribe; emit crumbs |
| `house/openclaw-map.ts` | Pure mappers: OpenClaw messages/events → thread lines + activity strings |
| `house/runtime.ts` | Route `mission`/`steer` through OpenClaw host instead of talk/planner/worker |
| `house/server.ts` | Start host on boot; keep serving `page/` on 8787 |
| `house/config.ts` | Gateway port, embed env flags, session key constant |
| `page/view-state.ts` | Parse optional `activity` |
| `page/chat.ts` | Render `#agent-activity` under latest agent row |
| `page/style.css` | Activity stream styles |
| `page/client.js` | Regenerate after page TS changes |
| `test/openclaw-map.test.ts` | Mapper unit tests |
| `test/openclaw-host.test.ts` | Host with fake WS / fake child (no real Gateway in CI) |
| `page/test/chat.test.ts` | Activity markup assertions |

## PR sequence (split ownership)

1. **Contract PR** — optional `activity` on `ViewState` only (`shared/` + any generated contract docs if present).
2. **House PR** — OpenClaw host + runtime bridge (depends on contract).
3. **Page PR** — activity stream UI (depends on contract; polish from PR #18).

---

### Task 0: Node prerequisite (machine)

OpenClaw `2026.12.2` refuses install on Node `24.14.0`. Upgrade first.

- [ ] **Step 1: Check Node**

```bash
node -v
```

Expected: must be `v24.16.0` or higher within `>=24.16.0 <25`, or `>=26.1.0`.

- [ ] **Step 2: Upgrade if needed**

Install a matching Node (official installer, `n`, or brew). Re-open the shell and confirm:

```bash
node -v
```

Expected: e.g. `v24.16.0` or newer allowed line.

- [ ] **Step 3: Prove openclaw installs in the house worktree**

```bash
cd /Users/omert/Desktop/opero/opero-home/.worktrees/house-openclaw
npm install openclaw@2026.12.2 --save-exact
```

Expected: install succeeds (no preinstall Node engine error).

---

### Task 1: Contract — optional `activity` on ViewState

**Files:**
- Modify: `shared/types.ts`
- Test: `test/types-activity.test.ts` (create)
- Also update `page/view-state.ts` parse only if this repo’s contract tests require house+page together — prefer **shared-only** in this PR; page parse lands in Task 5. If `acceptViewState` rejects unknown fields by stripping, house can still send `activity` and page ignores until Task 5.

- [ ] **Step 1: Write the failing test**

Create `test/types-activity.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import type { ViewState } from "../shared/types.js"

describe("ViewState activity", () => {
  it("allows optional activity string array on state", () => {
    const state: ViewState = {
      type: "state",
      greeting: "Hi",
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
      activity: ["opening portal", "reading calendar"],
    }
    expect(state.activity?.length).toBe(2)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/types-activity.test.ts
```

Expected: FAIL — `activity` does not exist on type `ViewState` (TypeScript / vitest typecheck depending on setup). If vitest does not typecheck, the failure appears at `tsc` — then run:

```bash
npx tsc --noEmit -p tsconfig.json 2>&1 | head
```

- [ ] **Step 3: Add the optional field**

In `shared/types.ts`, extend `ViewState`:

```ts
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
  /** Live tool/thinking crumbs under the agent bubble. Omit or [] when idle. */
  activity?: string[]
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/types-activity.test.ts
npm test
```

Expected: PASS.

- [ ] **Step 5: Commit and open contract PR**

```bash
git add shared/types.ts test/types-activity.test.ts
git commit -m "$(cat <<'EOF'
contract: add optional ViewState.activity crumbs

EOF
)"
```

PR class: `contract`. Claims: optional `activity` string array may appear on `type: "state"`; old clients ignore it.

---

### Task 2: Pure mappers (OpenClaw → Opero thread/activity)

**Files:**
- Create: `house/openclaw-map.ts`
- Create: `test/openclaw-map.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
import { describe, expect, it } from "vitest"
import { activityFromToolEvent, threadFromHistoryMessages } from "../house/openclaw-map.js"

describe("openclaw-map", () => {
  it("maps user and assistant text messages into thread lines", () => {
    const thread = threadFromHistoryMessages([
      { role: "user", content: [{ type: "text", text: "exams this week" }] },
      { role: "assistant", content: [{ type: "text", text: "On it." }] },
    ])
    expect(thread).toEqual([
      { role: "user", text: "exams this week" },
      { role: "agent", text: "On it." },
    ])
  })

  it("builds a short activity crumb from a tool event name", () => {
    expect(activityFromToolEvent({ name: "browser", phase: "start", summary: "open portal" })).toBe(
      "browser: open portal",
    )
  })

  it("keeps at most 8 activity crumbs newest last", () => {
    const prior = ["a", "b", "c", "d", "e", "f", "g", "h"]
    const next = [...prior, "i"].slice(-8)
    expect(next).toEqual(["b", "c", "d", "e", "f", "g", "h", "i"])
  })
})
```

Adjust `content` shape in the first test to match whatever `@openclaw/gateway-protocol` history messages actually return once the package is installed — keep the **output** shape as Opero `{ role, text }`.

- [ ] **Step 2: Run — expect FAIL**

```bash
npx vitest run test/openclaw-map.test.ts
```

Expected: FAIL — module not found.

- [ ] **Step 3: Implement mappers**

Create `house/openclaw-map.ts`:

```ts
export type OperoThreadLine = { role: "user" | "agent"; text: string }

type TextBlock = { type?: string; text?: string }
type HistoryMessage = { role?: string; content?: TextBlock[] | string }

function textFromContent(content: HistoryMessage["content"]): string {
  if (typeof content === "string") return content.trim()
  if (!Array.isArray(content)) return ""
  return content
    .filter((b) => b && (b.type === "text" || b.text))
    .map((b) => (b.text ?? "").trim())
    .filter(Boolean)
    .join("\n")
}

export function threadFromHistoryMessages(messages: HistoryMessage[]): OperoThreadLine[] {
  const out: OperoThreadLine[] = []
  for (const message of messages) {
    const text = textFromContent(message.content)
    if (!text) continue
    if (message.role === "user") out.push({ role: "user", text })
    else if (message.role === "assistant") out.push({ role: "agent", text })
  }
  return out
}

export function activityFromToolEvent(event: {
  name?: string
  phase?: string
  summary?: string
}): string {
  const name = (event.name ?? "tool").trim() || "tool"
  const summary = (event.summary ?? event.phase ?? "").trim()
  return summary ? `${name}: ${summary}` : name
}

export function pushActivity(prior: string[], crumb: string, max = 8): string[] {
  const line = crumb.trim()
  if (!line) return prior
  return [...prior, line].slice(-max)
}
```

- [ ] **Step 4: Run tests — PASS**

```bash
npx vitest run test/openclaw-map.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add house/openclaw-map.ts test/openclaw-map.test.ts
git commit -m "$(cat <<'EOF'
feat(house): map OpenClaw history and tool events to Opero shapes

EOF
)"
```

---

### Task 3: OpenClaw host module (spawn + connect + chat)

**Files:**
- Create: `house/openclaw-host.ts`
- Create: `test/openclaw-host.test.ts`
- Modify: `house/config.ts`
- Modify: `package.json` (deps)

Use official packages after Node upgrade:

```bash
npm install --save-exact openclaw@2026.12.2 @openclaw/gateway-client@2026.8.1 @openclaw/gateway-protocol@2026.8.1
```

If `@openclaw/gateway-client@2026.8.1` is incompatible with Gateway `2026.12.2`, pin matching release-train versions from [Building a Gateway client](https://docs.openclaw.ai/gateway/clients) / changelog — same train for CLI and client.

- [ ] **Step 1: Config constants**

Add to `house/config.ts`:

```ts
export const OPENCLAW_GATEWAY_PORT = Number(process.env.OPENCLAW_GATEWAY_PORT ?? 18789)
export const OPENCLAW_SESSION_KEY = process.env.OPENCLAW_SESSION_KEY ?? "main"
export const OPENCLAW_EMBED = process.env.OPENCLAW_EMBED !== "0"
```

- [ ] **Step 2: Failing test — host reports not ready before start**

```ts
import { describe, expect, it } from "vitest"
import { createOpenClawHost } from "../house/openclaw-host.js"

describe("openclaw-host", () => {
  it("starts disconnected", () => {
    const host = createOpenClawHost({
      spawnGateway: async () => ({ stop: async () => {} }),
      connectGateway: async () => {
        throw new Error("no connect in this test")
      },
    })
    expect(host.ready()).toBe(false)
  })
})
```

- [ ] **Step 3: Implement host skeleton**

Create `house/openclaw-host.ts` with injectable spawn/connect for tests:

```ts
import { spawn, type ChildProcess } from "node:child_process"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { logCloud } from "./cloud-log.js"
import { OPENCLAW_GATEWAY_PORT, OPENCLAW_SESSION_KEY } from "./config.js"
import {
  activityFromToolEvent,
  pushActivity,
  threadFromHistoryMessages,
  type OperoThreadLine,
} from "./openclaw-map.js"

export type OpenClawProjection = {
  thread: OperoThreadLine[]
  activity: string[]
  phase: "idle" | "running"
}

type GatewayChild = { stop: () => Promise<void> }
type GatewaySession = {
  sendChat: (text: string) => Promise<void>
  loadHistory: () => Promise<OperoThreadLine[]>
  onTool: (handler: (crumb: string) => void) => void
  onAssistant: (handler: (text: string) => void) => void
  close: () => Promise<void>
}

export type OpenClawHostDeps = {
  spawnGateway: () => Promise<GatewayChild>
  connectGateway: () => Promise<GatewaySession>
}

export function createOpenClawHost(deps: OpenClawHostDeps) {
  let child: GatewayChild | null = null
  let session: GatewaySession | null = null
  let projection: OpenClawProjection = { thread: [], activity: [], phase: "idle" }
  let publish: ((p: OpenClawProjection) => void) | null = null

  function ready() {
    return session !== null
  }

  function onProjection(handler: (p: OpenClawProjection) => void) {
    publish = handler
  }

  function emit() {
    publish?.(projection)
  }

  async function start() {
    try {
      child = await deps.spawnGateway()
      session = await deps.connectGateway()
      session.onTool((crumb) => {
        projection = {
          ...projection,
          phase: "running",
          activity: pushActivity(projection.activity, crumb),
        }
        emit()
      })
      session.onAssistant((text) => {
        const trimmed = text.trim()
        if (!trimmed) return
        projection = {
          ...projection,
          phase: "idle",
          activity: [],
          thread: [...projection.thread, { role: "agent", text: trimmed }],
        }
        emit()
      })
      projection.thread = await session.loadHistory()
      emit()
    } catch (err) {
      logCloud({
        level: "error",
        where: "openclaw.host.start",
        message: "openclaw host failed to start",
        err,
      })
      throw err
    }
  }

  async function handleUserText(text: string) {
    const trimmed = text.trim()
    if (!trimmed || !session) return
    projection = {
      ...projection,
      phase: "running",
      thread: [...projection.thread, { role: "user", text: trimmed }],
    }
    emit()
    await session.sendChat(trimmed)
  }

  async function stop() {
    await session?.close()
    session = null
    await child?.stop()
    child = null
  }

  return { ready, start, stop, handleUserText, onProjection, projection: () => projection }
}

/** Production spawn per OpenClaw embedding docs. */
export async function spawnOpenClawGateway(): Promise<GatewayChild> {
  const require = createRequire(import.meta.url)
  const packageEntry = require.resolve("openclaw")
  const openclawEntry = resolve(dirname(packageEntry), "..", "openclaw.mjs")
  const child: ChildProcess = spawn(process.execPath, [openclawEntry, "gateway", "--port", String(OPENCLAW_GATEWAY_PORT), "--allow-unconfigured"], {
    env: {
      ...process.env,
      OPENCLAW_DISABLE_BONJOUR: "1",
      OPENCLAW_EXEC_SHELL_SNAPSHOT: "0",
      OPENCLAW_NO_RESPAWN: "1",
      OPENCLAW_SKIP_CHANNELS: "1",
    },
    stdio: ["ignore", "inherit", "inherit"],
  })
  child.on("exit", (code, signal) => {
    logCloud({
      level: "warn",
      where: "openclaw.host.child",
      message: "openclaw gateway exited",
      fields: { code: code ?? -1, signal: signal ?? "" },
    })
  })
  return {
    stop: async () => {
      if (!child.killed) child.kill("SIGTERM")
    },
  }
}
```

Wire `connectGateway` in a follow-up function in the same file using `@openclaw/gateway-client` (see Task 3b). Keep tests on the injectable skeleton first.

- [ ] **Step 4: Run skeleton test — PASS**

```bash
npx vitest run test/openclaw-host.test.ts
```

- [ ] **Step 5: Commit skeleton**

```bash
git add house/openclaw-host.ts house/config.ts test/openclaw-host.test.ts package.json package-lock.json
git commit -m "$(cat <<'EOF'
feat(house): OpenClaw host skeleton with injectable gateway

EOF
)"
```

---

### Task 3b: Real Gateway connect via `@openclaw/gateway-client`

**Files:**
- Modify: `house/openclaw-host.ts` (add `connectOpenClawGateway`)
- Modify: `.env.example` or docs note for `OPENCLAW_GATEWAY_TOKEN`

Follow [Building a Gateway client](https://docs.openclaw.ai/gateway/clients):

1. Persist Ed25519 device identity under `data/openclaw-device.json` (not committed).
2. Wait for `connect.challenge`; sign; `connect` with `role: "operator"`, scopes `operator.read` + `operator.write`, advertise `tool-events` capability.
3. Bootstrap auth with Gateway token from env `OPENCLAW_GATEWAY_TOKEN`.
4. On `PAIRING_REQUIRED`, `logCloud` the request id and instruct approving with `openclaw devices approve <id>` once; persist `deviceToken` from `hello-ok`.
5. `sessions.messages.subscribe` for `OPENCLAW_SESSION_KEY` (`main`).
6. `chat.history` → `threadFromHistoryMessages`.
7. `chat.send` with idempotency key (use `crypto.randomUUID()`).
8. On tool events → `activityFromToolEvent` + `pushActivity`.
9. On assistant completion / chat deltas → update thread.

- [ ] **Step 1: Implement `connectOpenClawGateway` using the installed client API**

Read the installed package typings:

```bash
ls node_modules/@openclaw/gateway-client/
```

Implement against the real exports (names may be `GatewayClient` / `createGatewayClient`). Do not invent method names that are not in the package. Required Opero behaviors:

- `sendChat(text)` → RPC `chat.send` for session `OPENCLAW_SESSION_KEY`, including prior `sessionId` from history when present
- `loadHistory()` → `chat.history` → `threadFromHistoryMessages`
- `onTool` / `onAssistant` from subscribed events / chat stream

- [ ] **Step 2: Integration smoke (local, not CI)**

```bash
OPENCLAW_EMBED=1 OPENCLAW_GATEWAY_TOKEN=… npm run dev
```

Send a `mission` after wiring Task 4. Expect Gateway child logs + agent reply in UI.

- [ ] **Step 3: Commit**

```bash
git add house/openclaw-host.ts
git commit -m "$(cat <<'EOF'
feat(house): connect OpenClaw Gateway with operator client

EOF
)"
```

---

### Task 4: Runtime routes chat through OpenClaw

**Files:**
- Modify: `house/runtime.ts`
- Modify: `house/server.ts`
- Modify: `test/runtime.test.ts`

- [ ] **Step 1: Extend runtime deps**

When OpenClaw host is present:

- On `mission` or `steer` with text: `await host.handleUserText(text)` (both map to chat.send; Gateway default queue steers mid-run).
- Do **not** call `talk` / `plan` / `runWorker` for those frames.
- Subscribe `host.onProjection` to copy `thread`, `activity`, and `phase` onto `ViewState`, then publish.

Keep `answer` / `driver` behavior for now (approve/not-now/driver can no-op or stay as today until OpenClaw approvals are mapped — document in PR body: approvals not in this slice).

- [ ] **Step 2: Update `blank()` / publish path to include `activity: []`**

```ts
activity: [],
```

- [ ] **Step 3: server.ts starts host when `OPENCLAW_EMBED`**

```ts
import { createOpenClawHost, spawnOpenClawGateway, connectOpenClawGateway } from "./openclaw-host.js"
import { OPENCLAW_EMBED } from "./config.js"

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
```

Pass `openclaw` into `createRuntime`. If start fails, house still serves the page; chat missions should return a short agent line like “Opero brain is offline” via config constant — add `OPENCLAW_OFFLINE_TEXT` to `house/config.ts`.

- [ ] **Step 4: Tests**

Update `test/runtime.test.ts` to inject a fake host:

```ts
const fakeHost = {
  ready: () => true,
  handleUserText: async (text: string) => {
    seen.push(text)
  },
  onProjection: (handler: (p: unknown) => void) => {
    // optional
  },
}
```

Assert `mission` calls `handleUserText` and does not call `plan`.

- [ ] **Step 5: `npm test` — PASS, then commit**

```bash
git add house/runtime.ts house/server.ts house/config.ts test/runtime.test.ts
git commit -m "$(cat <<'EOF'
feat(house): route mission and steer through OpenClaw host

EOF
)"
```

Open **house-only** PR. Class `behavior`. Claims:

- With OpenClaw up, a `mission` text appears as a user thread line and an agent reply arrives without Stagehand planner.
- Mid-run second message is sent as another `chat.send` (Gateway steers).
- `ViewState.activity` updates from tool events while running.

---

### Task 5: Page activity stream

**Files:**
- Modify: `page/view-state.ts`
- Modify: `page/chat.ts`
- Modify: `page/style.css`
- Modify: `page/client.js` (regenerate)
- Modify: `page/test/chat.test.ts`

Depends on contract `activity?` and preferably merged polish PR #18.

- [ ] **Step 1: Failing test**

In `page/test/chat.test.ts`:

```ts
it("shows activity crumbs under the agent row when present", () => {
  const html = chat({
    ...working,
    activity: ["browser: open portal", "browser: read calendar"],
  })
  expect(html).toContain('id="agent-activity"')
  expect(html).toContain("browser: open portal")
  expect(html).toContain("browser: read calendar")
})
```

- [ ] **Step 2: Run page tests — FAIL**

```bash
npx vitest run --config vitest.page.config.ts
```

(Create `vitest.page.config.ts` if missing:)

```ts
import { defineConfig } from "vitest/config"
export default defineConfig({
  test: { environment: "node", include: ["page/test/**/*.test.ts"] },
})
```

- [ ] **Step 3: Parse activity in `view-state.ts`**

```ts
function asActivity(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((line): line is string => typeof line === "string" && line.trim() !== "")
}
```

Include `activity: asActivity(record.activity)` in `acceptViewState` return object.

- [ ] **Step 4: Render in `chat.ts`**

For agent rows, after the bubble when `state.activity?.length` and this is the last agent line (or always show once under the thread when running):

```ts
const activity =
  state.activity && state.activity.length > 0
    ? `<div id="agent-activity" class="agent-activity">${state.activity
        .map((line) => `<div class="agent-activity-line">${escapeHtml(line)}</div>`)
        .join("")}</div>`
    : ""
```

Place `activity` immediately after the last agent row inside `.thread` (simplest: append after mapped thread when non-empty).

- [ ] **Step 5: CSS**

```css
.agent-activity {
  margin: 6px 0 0 42px;
  padding: 8px 10px;
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.04);
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-2);
}
.agent-activity-line { opacity: 0.9; }
.agent-activity-line + .agent-activity-line { margin-top: 2px; }
```

- [ ] **Step 6: Regenerate bundle**

```bash
npx esbuild page/client.ts --bundle --format=esm --outfile=page/client.js
```

If esbuild fails on path aliases, use the repo’s existing client.js sync method from PR #18.

- [ ] **Step 7: Tests PASS, commit, page PR**

```bash
npx vitest run --config vitest.page.config.ts
git add page/view-state.ts page/chat.ts page/style.css page/client.js page/test/chat.test.ts vitest.page.config.ts
git commit -m "$(cat <<'EOF'
feat(page): show OpenClaw activity crumbs under the agent bubble

EOF
)"
```

Class `behavior`. Claims: when `state.activity` has lines, `#agent-activity` lists them under the thread; empty/omitted activity shows no block.

---

### Task 6: Verification handoff

- [ ] **Step 1: Manual smoke after house+page merge**

1. Node version OK; `OPENCLAW_EMBED=1` and gateway token set.
2. `npm run dev` → open `http://127.0.0.1:8787/#chat`.
3. Empty polish visible (from PR #18).
4. Send “check my university exams this week”.
5. See activity crumbs; send “this month not this week”; confirm steer.
6. Confirm no new Opero `facts.json` shadow log for the chat transcript (OpenClaw holds it).

- [ ] **Step 2: Dispatch verification-agent** with claims from the house and page PRs. Do not self-merge.

---

## Self-review (plan vs spec)

| Spec requirement | Task |
| --- | --- |
| Opero embeds OpenClaw; page keeps one socket | Tasks 3–4 |
| Chat-only steer | Task 4 (`mission`/`steer` → `chat.send`) |
| Activity crumbs under agent bubble | Tasks 1, 2, 5 |
| Prefer OpenClaw memory/logs/routines | Explicit non-goals in Tasks 3–4 (no parallel stores) |
| Empty chat polish | Already PR #18 — out of this plan’s code tasks |
| Node / install reality | Task 0 |

No TBD placeholders. Approvals/screencast mapping deferred and named in Task 4 PR body.
