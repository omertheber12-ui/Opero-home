# src OOP + Stagehand Consolidation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Same Opero house capabilities (local + Vercel), ~70% fewer files under `src/` (~44 → ~12) and a 50–70% line cut, via OOP merges, Fake deletion, and Stagehand-backed Actor tools.

**Architecture:** One shared mission brain. `House` / `CloudHouse` adapt transport. `MissionRunner` only orchestrates. `PlannerAgent` / `ActorAgent` share `Agent` + `AiChatCompletions`. Browser is `Computer` implemented by `StagehandComputer` on Browserbase (`@browserbasehq/stagehand` v4). Domain collapses into `mission-rules.ts`. No socket-contract change. No FakeComputer / no test double.

**Tech Stack:** TypeScript Node 22, Vitest, `@browserbasehq/stagehand` + existing `@browserbasehq/sdk`, Upstash Redis / Vercel queue for cloud, WebSocket local server.

**Success bar (founding):**
- Files: `src/**/*.ts` from **44 → ≤13** (target **12** listed below).
- Lines: roughly **50–70%** fewer than today’s ~5.4k weighed house modules (delete Fake, fold helpers, shrink loop/policy around fewer actions—not a second vocab).
- Green: `npm test`, `npm run typecheck`, `npm run lanes`.
- PR: house-only, class **`behavior`** (Actor/browser behavior changes).

**Locked decisions (no reopen):**
- Mega-plan: consolidation **and** Stagehand/tools in one sequence.
- Measure primarily by **file count**; lines 50–70% is good enough.
- Domain → **one** [`src/mission-rules.ts`](../../../src/mission-rules.ts) module (named exports / small classes inside—not a second parallel `domain/` tree).
- Agents stay **separate classes** from `MissionRunner` (may share one file `agents.ts`).
- Delete Fake entirely; **no** `TestComputer`.
- Opero `src/` must not import `playwright` / `playwright-core` (transitive inside Stagehand OK).
- Keep Browserbase sessions; verify-opero / docs drop `dev:fake`.

```mermaid
flowchart TB
  subgraph shrink [Founding goal]
    files["src files 44 to about 12"]
    lines["lines cut about 50 to 70 percent"]
  end
  subgraph target [Target units]
    server[OperoServer]
    house[House]
    runner[MissionRunner]
    agents[PlannerAgent and ActorAgent]
    ai[AiChatCompletions]
    computer[StagehandComputer]
    rules[mission-rules]
    stores[stores and Vault]
    cloud[CloudHouse]
  end
  shrink --> target
  house --> runner
  runner --> agents
  runner --> computer
  runner --> rules
  agents --> ai
  cloud --> house
  cloud --> computer
```

---

## Target file map (≤13 files)

Replace today’s trees with these modules only (plus keep path `src/log/cloud-log.ts` if counting log separate—then cap total at 13 by folding `chat/frame` into `house`):

- [`src/config.ts`](../../../src/config.ts) — constants (unchanged role; trim dead Fake strings)
- [`src/log/cloud-log.ts`](../../../src/log/cloud-log.ts) — `logCloud` (keep; do not merge)
- [`src/server.ts`](../../../src/server.ts) — `OperoServer`: boot env/secrets + today’s [`src/chat/server.ts`](../../../src/chat/server.ts)
- [`src/house.ts`](../../../src/house.ts) — `House`: inbound, hello, emit, frame
- [`src/mission-runner.ts`](../../../src/mission-runner.ts) — `MissionRunner`: loop + loop-state + work-status (orchestration only)
- [`src/agents.ts`](../../../src/agents.ts) — `Agent`, `PlannerAgent`, `ActorAgent`
- [`src/ai-chat.ts`](../../../src/ai-chat.ts) — `AiChatCompletions` from chat-client
- [`src/computer.ts`](../../../src/computer.ts) — `Computer`, `StagehandComputer`, Browserbase helpers, `CloudSession`
- [`src/vault.ts`](../../../src/vault.ts) — Vault + credential-request
- [`src/stores.ts`](../../../src/stores.ts) — `UserSettings`, `RunState`, `ConversationStore`
- [`src/mission-rules.ts`](../../../src/mission-rules.ts) — all of today’s `domain/*`
- [`src/cloud-house.ts`](../../../src/cloud-house.ts) — cloud env, store, queue, http, house runner

**Delete after migration:** empty old dirs under `src/agent/`, `src/computer/`, `src/domain/`, `src/house/`, `src/cloud/`, `src/chat/`, `src/boot/`, `src/model/`, `src/store/`, `src/vault/` once imports move. Update [`api/*.ts`](../../../api/) imports to new paths. Update [`package.json`](../../../package.json): add `@browserbasehq/stagehand` (+ zod if required by Stagehand); remove direct `playwright-core` dependency when unused; remove `dev:fake` script. Keep `playwright` **devDependency** only if verify-opero / frontend tooling still needs it (verify skill uses Playwright separately—do not remove that skill’s Playwright).

**Out of scope:** frontend feature work; socket contract shape changes; chat idempotency; adding a Fake stub.

---

## New Actor / Computer contracts (lock early)

**AgentAction** (in `mission-rules.ts` types section) becomes:

```ts
export type AgentAction =
  | { type: "stagehand_act"; instruction: string; commit?: boolean }
  | { type: "stagehand_extract"; instruction: string }
  | { type: "stagehand_observe"; instruction?: string }
  | { type: "fill_detail"; description: string }
  | { type: "request_review"; reason: string }
  | { type: "ask"; question: string; reason: AskReason }
  | { type: "done"; evidence: string }
```

**Policy:** `consequential` / fingerprints use `stagehand_act.instruction` (+ optional `commit: true`) and the existing consequential-name regex on the instruction text—not refs. `fill_detail` / `ask` / `done` / `observe` / `extract` / `request_review` stay non-commit unless policy already treated them as run.

**Computer** (public):

```ts
export type Computer = {
  wake(): Promise<void>
  close(): Promise<void>
  detach(): Promise<void>
  screenshot(): Promise<Buffer>
  screenshotForModel(secrets?: string[]): Promise<Buffer>
  pageText(): Promise<string>
  url(): Promise<string>
  snapshot(): Promise<PageSnapshot> // controls: [] unless observe cached
  act(instruction: string): Promise<void>
  extract(instruction: string): Promise<string>
  observe(instruction?: string): Promise<string>
  fillSecret(description: string, value: string): Promise<void> // vault path; secret never in Actor prompt
  userType(text: string): Promise<void>
  userPress(key: string): Promise<void>
  userScroll(direction: "up" | "down"): Promise<void>
  cookies(): Promise<Array<{ name: string; value: string }>>
  liveView(): string
  setDriver(driver: "agent" | "user"): void
}
```

Stagehand v4 pattern to wrap:

```ts
import { browserbase, Stagehand } from "@browserbasehq/stagehand"
// browser = await browserbase.launch(...) or browserbase.connect({ sessionId })
// stagehand = await Stagehand.create({ browser })
// await stagehand.act(instruction)
// const { data } = await stagehand.extract(instruction, schema?)
// const { data: actions } = await stagehand.observe(instruction?)
```

---

## Task 0: Check in the plan doc

**Files:**
- Create: `docs/superpowers/plans/2026-12-04-src-oop-stagehand-consolidation.md` (this plan body)

- [x] **Step 1:** Write the plan into that path (house docs; may ride with the feature PR per split-ownership).
- [x] **Step 2:** Commit that doc (and `.gitignore` entry for `.worktrees/` if present). Message: `docs(house): add src OOP Stagehand consolidation plan`.

---

## Task 1: New types + mission-rules merge (file cut starts)

**Files:**
- Create: `src/mission-rules.ts` (merge all of `src/domain/*`)
- Modify: every import of `../domain/...` → `../mission-rules.js` (temporary dual-path OK until later tasks delete old files)
- Test: move/keep `test/mission.test.ts` imports; add assertions for new `AgentAction` parse helpers if present

- [ ] **Step 1:** Write failing test that `parseAction`-equivalent accepts only the new Stagehand union (and rejects old `goto`/`click`).

```ts
// test/mission-rules-actions.test.ts
import { describe, expect, it } from "vitest"
import { parseAgentAction } from "../src/mission-rules.js"

describe("AgentAction Stagehand vocab", () => {
  it("accepts stagehand_act", () => {
    expect(parseAgentAction({ type: "stagehand_act", instruction: "Go to example.com" })).toEqual({
      type: "stagehand_act",
      instruction: "Go to example.com",
    })
  })
  it("rejects legacy click", () => {
    expect(() => parseAgentAction({ type: "click", ref: 1, commit: false })).toThrow()
  })
})
```

- [ ] **Step 2:** Run `npx vitest run test/mission-rules-actions.test.ts` — expect FAIL (module/helper missing).
- [ ] **Step 3:** Create `src/mission-rules.ts` by concatenating domain modules; export prior symbols; add `parseAgentAction`; change `AgentAction` union to Stagehand set; update `consequential` / `actionFingerprint` / `decidePolicy` / `guard` for `stagehand_act` instruction (+ optional commit).
- [ ] **Step 4:** Re-export from thin `src/domain/*.ts` shims **or** update all imports in one pass—prefer **one pass update** then delete `src/domain/*`.
- [ ] **Step 5:** `npx vitest run test/mission.test.ts test/mission-rules-actions.test.ts` — PASS.
- [ ] **Step 6:** Commit: `refactor(house): merge domain into mission-rules Stagehand actions`.

---

## Task 2: Delete FakeComputer and Fake-dependent tests

**Files:**
- Modify: [`src/chat/server.ts`](../../../src/chat/server.ts) (remove `MODEL=fake` branch)
- Modify: [`package.json`](../../../package.json) (remove `dev:fake`)
- Delete: Fake class usage; [`test/helpers/cloud-fakes.ts`](../../../test/helpers/cloud-fakes.ts); Fake paths in [`test/helpers/loop-fakes.ts`](../../../test/helpers/loop-fakes.ts)
- Delete or gut: [`test/loop.test.ts`](../../../test/loop.test.ts), [`test/computer.test.ts`](../../../test/computer.test.ts), Fake-based parts of [`test/cloud-*.test.ts`](../../../test/)
- Modify docs/skills mentioning fake: [`docs/architecture.md`](../../architecture.md), [`.cursor/skills/verify-opero/SKILL.md`](../../../.cursor/skills/verify-opero/SKILL.md), [`docs/verification-claims.md`](../../verification-claims.md), [`frontend/CONTRACT.md`](../../../frontend/CONTRACT.md) only for `dev:fake` mention (page-zone doc line—if lanes blocks, leave CONTRACT and fix in a tiny follow-up page PR; prefer editing only house docs in this PR)

- [ ] **Step 1:** Remove Fake from production entry; fail boot if someone sets `MODEL=fake`.
- [ ] **Step 2:** Delete Fake helpers/tests; keep domain/inbound/vault/hello/contract tests green.
- [ ] **Step 3:** `npm test` — PASS for remaining suite.
- [ ] **Step 4:** Commit: `refactor(house): remove FakeComputer and fake-mode tests`.

---

## Task 3: AiChatCompletions + Agent base + Planner/Actor (new tools prompt)

**Files:**
- Create: `src/ai-chat.ts`, `src/agents.ts`
- Delete later: `src/model/chat-client.ts`, `src/agent/planner.ts`, `src/agent/executor.ts`

- [ ] **Step 1:** Move `complete` / `SYSTEM_TEXT` into `AiChatCompletions` class in `src/ai-chat.ts` with same HTTP behavior.
- [ ] **Step 2:** `Agent` base holds model id, completions client, shared JSON complete helper.
- [ ] **Step 3:** `PlannerAgent` — port plan/converse/review prompts from planner.ts (JSON shapes unchanged).
- [ ] **Step 4:** `ActorAgent` — replace control/ref prompt with Stagehand tools only:

```ts
// prompt fragment for ActorAgent
`Reply with one JSON action only:
{"type":"stagehand_act","instruction":"...","commit":false}
{"type":"stagehand_extract","instruction":"..."}
{"type":"stagehand_observe","instruction":"..."}
{"type":"fill_detail","description":"..."}
{"type":"request_review","reason":"..."}
{"type":"done","evidence":"..."}
{"type":"ask","question":"...","reason":"fact"}
Use stagehand_act for navigation and clicks. Never invent page facts in done.evidence.`
```

- [ ] **Step 5:** Point temporary loop imports at new agents; `npx vitest run test/mission-rules-actions.test.ts test/inbound.test.ts` PASS.
- [ ] **Step 6:** Commit: `refactor(house): add Agent hierarchy and Stagehand Actor tools`.

---

## Task 4: StagehandComputer + CloudSession (drop Playwright from src)

**Files:**
- Create/overwrite: `src/computer.ts`
- Delete: `src/computer/playwright-computer.ts`, old computer split files after move
- Modify: cloud session wiring

- [ ] **Step 1:** `npm install @browserbasehq/stagehand` (and zod if peer-required). Do not import playwright in `src/`.
- [ ] **Step 2:** Implement `StagehandComputer` with wake via `browserbase.launch` / `connect({ sessionId })`, `Stagehand.create({ browser })`, act/extract/observe wrappers, screenshot/pageText/url via Stagehand browser page APIs, `detach`/`close`/`release` semantics matching today’s session port, `AgentFrozen` on user driver, `fillSecret` deterministic page fill (secret not sent to Stagehand model prompt—type into focused/observed field without putting value in `act` instruction when possible; if act must type, keep instruction construction inside Computer only).
- [ ] **Step 3:** `CloudSession` class: Redis-backed session id persistence (from [`src/cloud/computer.ts`](../../../src/cloud/computer.ts)); open/act through StagehandComputer.
- [ ] **Step 4:** Snapshot: url, title, headings, text; `controls: []` (Actor no longer uses refs).
- [ ] **Step 5:** Wire local server `openChrome` replacement to `StagehandComputer`.
- [ ] **Step 6:** `npm run typecheck` — fix until clean for touched files.
- [ ] **Step 7:** Commit: `feat(house): replace Playwright Computer with Stagehand`.

---

## Task 5: MissionRunner — loop dispatch for new actions

**Files:**
- Create: `src/mission-runner.ts` from [`src/agent/loop.ts`](../../../src/agent/loop.ts) + [`loop-state.ts`](../../../src/agent/loop-state.ts) + [`work-status.ts`](../../../src/agent/work-status.ts)
- Slim perform-action switch to Stagehand cases only

- [ ] **Step 1:** Rename `HouseLoop` → `MissionRunner`; inject `PlannerAgent`, `ActorAgent`, `Computer`, vault, stores, emit.
- [ ] **Step 2:** Replace action execution:

```ts
switch (action.type) {
  case "stagehand_act":
    await this.computer.act(action.instruction)
    break
  case "stagehand_extract": {
    const text = await this.computer.extract(action.instruction)
    this.notes.push(text)
    break
  }
  case "stagehand_observe": {
    const text = await this.computer.observe(action.instruction)
    this.notes.push(text)
    break
  }
  case "fill_detail": {
    const value = await this.vault.resolve(action.description) // existing vault API
    await this.computer.fillSecret(action.description, value)
    break
  }
  case "ask": /* existing ask path */
  case "done": /* existing completion/evidence */
  case "request_review": /* existing planner review */
  default: {
    const _exhaustive: never = action
    return _exhaustive
  }
}
```

- [ ] **Step 3:** Delete legacy goto/click/type/press/scroll/wait/pointer_click/read_cookies branches and ref fingerprint helpers that no longer apply.
- [ ] **Step 4:** Keep budget/stall/rescue/review orchestration; feed Actor notes from extract/observe.
- [ ] **Step 5:** `npm run typecheck` + remaining `npm test`.
- [ ] **Step 6:** Commit: `refactor(house): MissionRunner Stagehand action dispatch`.

---

## Task 6: House + stores + Vault file merges

**Files:**
- Create: `src/house.ts`, `src/stores.ts`, `src/vault.ts`
- Absorb: inbound, hello, emit, frame; house-store split; conversation-store; vault + credential-request

- [ ] **Step 1:** `UserSettings` — language, level, vaultPath, profileDir.
- [ ] **Step 2:** `RunState` — last mission + driver/recent/lastActivity for restart.
- [ ] **Step 3:** `ConversationStore` — chat thread only.
- [ ] **Step 4:** `House` class methods: `onConnect` → helloEvents; `onMessage` → applyInbound; emit factory.
- [ ] **Step 5:** Update MissionRunner / server imports; delete old store/house/vault files.
- [ ] **Step 6:** `npx vitest run test/inbound.test.ts test/hello.test.ts test/vault.test.ts test/conversation-core.test.ts`.
- [ ] **Step 7:** Commit: `refactor(house): merge House stores and Vault modules`.

---

## Task 7: CloudHouse + api import update

**Files:**
- Create: `src/cloud-house.ts` (env, store, queue, http, house)
- Modify: [`api/send.ts`](../../../api/send.ts), [`api/events.ts`](../../../api/events.ts), [`api/step.ts`](../../../api/step.ts), [`api/health.ts`](../../../api/health.ts) imports only

- [ ] **Step 1:** Merge cloud modules; preserve `withHouse` / `runStep` / queue semantics and `logCloud` calls.
- [ ] **Step 2:** Point api routes at `../src/cloud-house.js` (and config).
- [ ] **Step 3:** Rewrite remaining cloud tests without Fake—or delete Fake-only cloud tests; keep any pure store/queue unit tests.
- [ ] **Step 4:** `npm run typecheck` + `npm test`.
- [ ] **Step 5:** Commit: `refactor(house): merge CloudHouse and fix api imports`.

---

## Task 8: OperoServer entry + delete empty trees

**Files:**
- Create: `src/server.ts` (boot + former chat/server)
- Modify: [`package.json`](../../../package.json) `start`/`dev` → `tsx src/server.ts`
- Delete: emptied dirs; remove `playwright-core` from dependencies if unused

- [ ] **Step 1:** Single entry constructs stores, vault, StagehandComputer, agents, MissionRunner, House, timers.
- [ ] **Step 2:** Count `find src -name '*.ts' | wc -l` — must be **≤13**.
- [ ] **Step 3:** Rough line count vs pre-change baseline — aim **50–70%** reduction on former weighed set.
- [ ] **Step 4:** `npm run lanes` + `npm test` + `npm run typecheck`.
- [ ] **Step 5:** Commit: `refactor(house): OperoServer entry and src file cap`.

---

## Task 9: architecture.md + canvas note + PR

**Files:**
- Modify: [`docs/architecture.md`](../../architecture.md) — Playwright→Stagehand, Fake removed, new file map, Agent diagram
- Optional: update canvas under Cursor projects to match (not in git)

- [ ] **Step 1:** Rewrite architecture “current” sections to match code.
- [ ] **Step 2:** `npm run lanes` + `npm test`.
- [ ] **Step 3:** Open house PR from `main`:

```
## Class
behavior

## Claims
- src/ TypeScript file count is at most 13 (down from 44).
- Actor browser tools are stagehand_act, stagehand_extract, stagehand_observe plus ask, done, fill_detail, and rare request_review.
- Opero src/ does not import playwright or playwright-core.
- FakeComputer and npm run dev:fake are removed; remaining unit tests pass without a Computer double.
- Local house and Vercel cloud still share MissionRunner / House inbound behavior; socket contract unchanged.
```

- [ ] **Step 4:** Stop. Do not self-review-pass or merge. Hand to verification / fresh review session.

---

## Self-review (author checklist)

- Spec coverage: file shrink, line shrink band, Stagehand, Fake delete, Agents vs Runner, CloudHouse, stores split, docs, PR claims — each has a task.
- No TBD placeholders in steps.
- Types: `AgentAction` / `Computer` names consistent across Tasks 1–5.
- Zone: house only; CONTRACT.md fake mention avoided or split if lanes fails.
- Canvas “MissionRunner swallows planner” is **rejected**; Agents stay in `agents.ts`.

---

## Execution handoff

After Task 0 lands in-repo:

**1. Subagent-Driven (recommended)** — fresh subagent per task, review between tasks  
**2. Inline Execution** — executing-plans in one session with checkpoints

Which approach?