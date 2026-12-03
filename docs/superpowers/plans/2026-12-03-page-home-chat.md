# Page Home, Chat, and Computer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Opero phone page so Home, Chat, and the computer match the approved PDFs, speaking only the frames in `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md`.

**Architecture:** The page owns HTML, CSS, and click wiring under `page/`. Socket traffic is only the joint certificate: page sends `ClientFrame` (`mission` / `steer` / `answer` / `driver`); house sends `ViewState` (`type: "state"`). Import those shapes from `shared/types.ts` and never invent a second contract. Local route state stays on the client. Vault and Account are a not-built screen with no socket traffic. Jpeg lives on `ViewState.screen` — there is no separate jpeg frame. Later build runs on branch `main-v2` (do not create that branch in this plan stage).

**Tech Stack:** TypeScript, plain DOM (string HTML from render helpers), CSS tokens + liquid glass, Vitest for render and click maps, esbuild for the browser bundle.

---

```mermaid
flowchart LR
  person[You] --> screens[Home Chat Computer]
  screens -->|mission steer answer driver| frames[ClientFrame]
  frames --> house[House]
  house -->|state| screens
  dock[Dock] -->|local route only| vault[Vault Account not built]
```

## Product boundary

Build: Home, Chat, computer (watch, plan, take over, give back, jpeg via `screen`, signing-in).

Not built: Vault and Account. Dock may change the local route only. Those screens say exactly: `This screen is not built yet`. Vault and Account send **no** socket frames.

**Socket authority:** `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md` is the only socket either side may use. Every send and expect in this plan must match that certificate. Do not invent frames outside it.

Design sources:

1. `design/Opero-app-Home-Chat.pdf`
2. UI handoff PDF (tokens, dock, composer, Home, Chat, computer states)
3. `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md` (socket only)

## Shared types you consume (do not edit)

These shapes match the joint certificate exactly. Import from `shared/types.ts` (owned by house/shared work, already defined on the rebuild):

```ts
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
```

If `shared/types.ts` is not on disk yet when page work starts, create a **read-only stub import path** only after house has landed the type file — do not invent a second contract in `page/`.

## UI action → ClientFrame map

Only these four `ClientFrame` variants exist (joint certificate). `text` / `action` / `who` are always present on a send. Never send empty `text`.

| UI | Local only? | ClientFrame |
| --- | --- | --- |
| Composer send on Home / Chat, or insurance prompt | no | `{ type: "mission", text }` |
| Home "Review with Opero" | route → chat, plus frame | `{ type: "answer", action: "review" }` (page may later also send a follow-up `mission`; not a new frame type) |
| Home / Chat "Not now" | pending UI may hide card | `{ type: "answer", action: "not-now" }` |
| Chat "Approve" | no | `{ type: "answer", action: "approve" }` |
| Plan chips / "Change the plan…" | no | `{ type: "steer", text }` |
| "Take over" | no | `{ type: "driver", who: "user" }` |
| "Give back to Opero" | no | `{ type: "driver", who: "agent" }` |
| Dock Home / Chat / Computer | yes | none |
| Dock Vault / Account | yes → not-built (`This screen is not built yet`) | none |
| Watch / close computer / plan open·close | yes (route or UI) | none |
| Attach / mic buttons | drawn only; dead this pass | none |

## Socket rules (joint certificate — page side)

**Page → house:** only `mission`, `steer`, `answer`, `driver`. Never send house→page types. Never send Vault/Account frames. Never put vault values, passwords, API keys, or secret text on any field.

**House → page:** accept only `ViewState` with `type: "state"`. Jpeg is `screen.image` (base64, no data-URL prefix). There is no separate jpeg / conversation / planner / worker frame.

**Order after `mission` or `steer`:** expect a `ViewState` where `thread` already holds the person line and the agent reply before `plan` appears or updates. Later pushes may revise `plan`, `now`, `today`, `needs`, and `screen`. The first reply must not wait for the worker or the jpeg.

**On connect:** wait for one full `ViewState` before drawing house-backed screens (`latest === null` → do not paint Home/Chat/computer from house data).

**Incoming bad or partial frames (keep socket open):**

- Not JSON → ignore
- JSON whose `type` is not `"state"` → ignore
- `type: "state"` with a missing or wrong-kind field → treat that field as empty string / empty array / `null` and keep drawing the rest
- `needs` null or incomplete → no needs / approval card
- `now` null → no Now card, status strip, or computer step line
- `plan` null → no mission card / plan sheet
- `thread` missing or empty → empty Chat
- `screen.image` null and `screen.hidden` false → connecting fallback, not a jpeg
- `screen.hidden` true → never paint jpeg; show signing-in cover; Take over disabled

## File structure map

Everything below is under `page/`. Page tests live under `page/test/`.

| File | Responsibility |
| --- | --- |
| `page/index.html` | Shell: `#app`, CSS, client script |
| `page/tokens.css` | Colour, type, radius, spacing, z-index, motion tokens |
| `page/glass.css` | `.lg` / `.lgd` / idle glass helpers |
| `page/style.css` | Screen layout, ambient blobs, dock stack, computer overlay |
| `page/route.ts` | `Route` type and hash helpers |
| `page/copy.ts` | English strings used on screens |
| `page/icons.ts` | Inline SVG icons (dock, composer, cards) |
| `page/dock.ts` | Floating dock markup |
| `page/composer.ts` | Composer shell (+ / input / mic·send drawn) |
| `page/home.ts` | Home: greeting, needs, now, activity |
| `page/chat.ts` | Empty chat + running thread, mission card, approval, status strip |
| `page/computer.ts` | Full-screen computer: jpeg, plan, take over, give back, signing-in |
| `page/not-built.ts` | Vault / Account placeholder text |
| `page/render.ts` | `render(state, route)` assembles one HTML string |
| `page/client.ts` | Socket, draw, click → route or `ClientFrame` |
| `page/view-state.ts` | Accept / coerce incoming `ViewState` per joint certificate |
| `page/fixtures.ts` | Idle / working / signing fixtures for tests |
| `page/test/render.test.ts` | Screen strings and not-built copy |
| `page/test/client-map.test.ts` | Click id → frame / route map (pure helper) |
| `page/test/view-state.test.ts` | Ignore non-state / coerce missing fields |
| `page/actions.ts` | Pure `mapClick(id, state) → { route? frame? }` |

Do not plan edits under `house/` or `shared/` ownership of types. Do not plan Vault/Account socket messages. Do not invent frames outside the joint certificate.

---

### Task 1: Page shell and route helper

**Files:**
- Create: `page/index.html`
- Create: `page/route.ts`
- Create: `page/copy.ts`
- Test: `page/test/route.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { parseRoute, type Route } from "../route.js"

describe("parseRoute", () => {
  it("maps hash to home chat computer vault account", () => {
    expect(parseRoute("#home")).toBe("home")
    expect(parseRoute("#chat")).toBe("chat")
    expect(parseRoute("#computer")).toBe("computer")
    expect(parseRoute("#vault")).toBe("vault")
    expect(parseRoute("#account")).toBe("account")
    expect(parseRoute("")).toBe("home")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/route.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/route.ts`

```ts
export type Route = "home" | "chat" | "computer" | "vault" | "account"

export function parseRoute(hash: string): Route {
  const key = hash.replace(/^#/, "")
  if (key === "chat") return "chat"
  if (key === "computer") return "computer"
  if (key === "vault") return "vault"
  if (key === "account") return "account"
  return "home"
}

export function routeHash(route: Route): string {
  return `#${route}`
}
```

`page/copy.ts`

```ts
export const COPY = {
  notBuilt: "This screen is not built yet",
  ask: "What should I handle?",
  promptInsurance: "Check my insurance",
  promptReview: "Review what needs OK",
  promptToday: "Show what you did today",
  composerMission: "Type a mission…",
  composerReply: "Reply to Opero…",
  composerPlan: "Change the plan…",
  needsEyebrow: "NEEDS YOUR OK",
  review: "Review with Opero",
  notNow: "Not now",
  approve: "Approve",
  nowEyebrow: "NOW",
  watch: "Watch",
  watchMyScreen: "Watch my screen",
  working: "Working on it",
  activityToday: "What Opero did today",
  nextUp: "Next up",
  live: "LIVE",
  takeOver: "Take over",
  giveBack: "Give back to Opero",
  signingIn: "Signing in…",
  signingWhy: "I hide the screen while a password is on it. It comes back in a moment.",
  goal: "GOAL",
  skipC: "Skip Insurer C",
  alsoHome: "Also check home insurance",
} as const
```

`page/index.html`

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Opero</title>
    <link rel="stylesheet" href="/page/tokens.css" />
    <link rel="stylesheet" href="/page/glass.css" />
    <link rel="stylesheet" href="/page/style.css" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/page/client.js"></script>
  </body>
</html>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/route.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/index.html page/route.ts page/copy.ts page/test/route.test.ts
git commit -m "feat(page): add shell, routes, and copy keys"
```

---

### Task 2: Tokens and glass CSS

**Files:**
- Create: `page/tokens.css`
- Create: `page/glass.css`
- Create: `page/style.css`

- [ ] **Step 1: Write the failing visual smoke test**

```ts
import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

describe("tokens", () => {
  it("defines navy mint bg and glass classes", () => {
    const tokens = readFileSync(resolve("page/tokens.css"), "utf8")
    const glass = readFileSync(resolve("page/glass.css"), "utf8")
    expect(tokens).toContain("--navy: #293754")
    expect(tokens).toContain("--mint: #09C8B8")
    expect(tokens).toContain("--bg: #F5F7FA")
    expect(glass).toContain(".lg")
    expect(glass).toContain(".lgd")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/tokens.test.ts`

Expected: FAIL until CSS files exist (create the test file path as `page/test/tokens.test.ts`)

- [ ] **Step 3: Write minimal implementation**

`page/tokens.css`

```css
:root {
  --navy: #293754;
  --navy-hover: #1A2440;
  --mint: #09C8B8;
  --mint-light: #5CE1D4;
  --good-text: #0B6B63;
  --good-tint: #E6F7F5;
  --bg: #F5F7FA;
  --surface: #FFFFFF;
  --border-strong: #D5DBE4;
  --text-2: #4A5672;
  --text-3: #5E6A82;
  --on-navy-2: #B9C3D6;
  --stage: #0B111D;
  --stage-2: #121A2A;
  --stage-text-2: #AAB4C8;
  --tint-navy-7: rgba(41, 55, 84, 0.07);
  --tint-navy-8: rgba(41, 55, 84, 0.08);
  --gutter: 16px;
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --z-fade: 5;
  --z-float: 10;
  --z-dock: 20;
  --z-computer: 100;
  --z-computer-controls: 110;
  --z-plan: 120;
  font-family: Inter, system-ui, sans-serif;
  color: var(--navy);
  background: var(--bg);
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
}
```

`page/glass.css`

```css
.lg {
  position: relative;
  background: linear-gradient(150deg, rgba(255,255,255,.80) 0%, rgba(255,255,255,.52) 55%, rgba(255,255,255,.66) 100%);
  backdrop-filter: blur(26px) saturate(190%);
  -webkit-backdrop-filter: blur(26px) saturate(190%);
  box-shadow:
    inset 0 1px 1px rgba(255,255,255,.95),
    inset 0 -1px 1px rgba(255,255,255,.45),
    0 10px 30px rgba(41,55,84,.10),
    0 1px 2px rgba(41,55,84,.06);
}

.lgd {
  position: relative;
  background: linear-gradient(150deg, rgba(255,255,255,.16), rgba(255,255,255,.05) 55%, rgba(255,255,255,.10));
  backdrop-filter: blur(26px) saturate(170%);
  -webkit-backdrop-filter: blur(26px) saturate(170%);
  box-shadow:
    inset 0 1px 1px rgba(255,255,255,.28),
    inset 0 -1px 1px rgba(255,255,255,.08),
    0 10px 30px rgba(0,0,0,.35);
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .lg { background: rgba(255,255,255,.92); }
  .lgd { background: rgba(30,38,56,.92); }
}
```

`page/style.css`

```css
* { box-sizing: border-box; }
body { margin: 0; min-height: 100dvh; background: var(--bg); }
#app { min-height: 100dvh; }
.ambient { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: -1; }
.ambient .b1, .ambient .b2, .ambient .b3 {
  position: absolute; border-radius: 999px; filter: blur(70px);
}
.ambient .b1 { width: 320px; height: 320px; right: -110px; top: -60px; background: rgba(9,200,184,.20); }
.ambient .b2 { width: 300px; height: 300px; left: -140px; top: 360px; background: rgba(41,55,84,.13); filter: blur(80px); }
.ambient .b3 { width: 260px; height: 260px; right: -80px; bottom: 80px; background: rgba(92,225,212,.16); }
button { font: inherit; cursor: pointer; }
img.screen-jpeg { display: block; width: 100%; height: 100%; object-fit: cover; }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/tokens.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/tokens.css page/glass.css page/style.css page/test/tokens.test.ts
git commit -m "feat(page): add design tokens and liquid glass"
```

---

### Task 3: Dock and not-built screens

**Files:**
- Create: `page/icons.ts`
- Create: `page/dock.ts`
- Create: `page/not-built.ts`
- Test: `page/test/dock.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { dock } from "../dock.js"
import { notBuilt } from "../not-built.js"
import { COPY } from "../copy.js"

describe("dock and not-built", () => {
  it("renders five dock slots and pending orb id", () => {
    const html = dock({ active: "home", pending: true })
    expect(html).toContain('id="dock-home"')
    expect(html).toContain('id="dock-computer"')
    expect(html).toContain('id="dock-opero"')
    expect(html).toContain('id="dock-vault"')
    expect(html).toContain('id="dock-account"')
    expect(html).toContain('id="opero-dot"')
  })

  it("vault and account say not built", () => {
    expect(notBuilt()).toContain(COPY.notBuilt)
    expect(notBuilt()).toContain('id="not-found"')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/dock.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/icons.ts`

```ts
export function icon(name: "home" | "computer" | "vault" | "profile" | "plus" | "mic" | "send" | "close" | "check" | "chevron" | "hand" | "lock"): string {
  const paths: Record<string, string> = {
    home: `<path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"/>`,
    computer: `<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M8.5 20.5h7M12 16.5v4"/>`,
    vault: `<rect x="3.5" y="4" width="17" height="15" rx="3"/><circle cx="12" cy="11.5" r="3.2"/>`,
    profile: `<circle cx="12" cy="8.2" r="4"/><path d="M4.5 20.5c0-4 3.4-6.8 7.5-6.8s7.5 2.8 7.5 6.8"/>`,
    plus: `<path d="M12 5v14M5 12h14"/>`,
    mic: `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>`,
    send: `<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>`,
    close: `<path d="M6 6l12 12M18 6 6 18"/>`,
    check: `<path d="m5 12.5 4.5 4.5L19 7.5"/>`,
    chevron: `<path d="M6 9l6 6 6-6"/>`,
    hand: `<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/>`,
    lock: `<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
  }
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}
```

`page/dock.ts`

```ts
import { icon } from "./icons.js"

export type DockSlot = "home" | "computer" | "chat" | "vault" | "profile"

export function dock(opts: { active: DockSlot; pending: boolean }): string {
  const dot = opts.pending ? `<i id="opero-dot" aria-hidden="true"></i>` : ""
  const slot = (id: string, name: Parameters<typeof icon>[0], active: boolean, label: string) =>
    `<button id="${id}" type="button" class="dock-slot${active ? " is-active" : ""}" aria-label="${label}">${icon(name)}</button>`
  return `<nav class="dock lg" aria-label="Main">
    ${slot("dock-home", "home", opts.active === "home", "Home")}
    ${slot("dock-computer", "computer", opts.active === "computer", "Agent's computer")}
    <button id="dock-opero" type="button" class="dock-orb${opts.active === "chat" ? " is-active" : ""}" aria-label="${opts.pending ? "Chat with Opero, something needs your OK" : "Chat with Opero"}">${dot}</button>
    ${slot("dock-vault", "vault", opts.active === "vault", "Vault")}
    ${slot("dock-account", "profile", opts.active === "profile", "Account")}
  </nav>
  <div class="dock-fade" aria-hidden="true"></div>`
}
```

`page/not-built.ts`

```ts
import { COPY } from "./copy.js"

export function notBuilt(): string {
  return `<main id="not-found"><h1>${COPY.notBuilt}</h1></main>`
}
```

Add dock layout rules to `page/style.css` (append):

```css
.dock {
  position: fixed; inset-inline: 16px; bottom: calc(var(--safe-bottom) - 12px);
  z-index: var(--z-dock); height: 64px; border-radius: 999px;
  display: grid; grid-template-columns: 1fr 1fr 2fr 1fr 1fr; align-items: center; padding-inline: 6px;
}
.dock-slot { width: 48px; height: 48px; border: 0; border-radius: 999px; background: transparent; color: var(--text-3); margin: 0 auto; }
.dock-slot.is-active { color: var(--navy); background: var(--tint-navy-8); }
.dock-orb {
  width: 66px; height: 66px; margin: -18px auto 0; border-radius: 999px; border: 3px solid #fff;
  background: var(--navy); position: relative;
  box-shadow: 0 0 0 5px rgba(9,200,184,.10), 0 8px 22px rgba(9,200,184,.30);
}
#opero-dot {
  position: absolute; top: -1px; inset-inline-end: -1px; width: 15px; height: 15px;
  border-radius: 999px; background: var(--mint); border: 2.5px solid #fff;
}
.dock-fade {
  position: fixed; left: 0; right: 0; bottom: 0; height: 120px; z-index: var(--z-fade); pointer-events: none;
  background: linear-gradient(to bottom, rgba(245,247,250,0), rgba(245,247,250,.9) 60%);
}
#not-found { padding: calc(var(--safe-top) + 48px) 24px; text-align: center; }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/dock.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/icons.ts page/dock.ts page/not-built.ts page/style.css page/test/dock.test.ts
git commit -m "feat(page): add dock and not-built vault account"
```

---

### Task 4: Composer shell

**Files:**
- Create: `page/composer.ts`
- Test: `page/test/composer.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { composer } from "../composer.js"
import { COPY } from "../copy.js"

describe("composer", () => {
  it("draws attach input and mic with mission placeholder", () => {
    const html = composer({ placeholder: COPY.composerMission, tone: "light" })
    expect(html).toContain('id="composer"')
    expect(html).toContain('id="composer-attach"')
    expect(html).toContain('id="composer-mic"')
    expect(html).toContain(`placeholder="${COPY.composerMission}"`)
    expect(html).toContain('data-dead="true"')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/composer.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/composer.ts`

```ts
import { icon } from "./icons.js"

export function composer(opts: { placeholder: string; tone: "light" | "dark" }): string {
  const shell = opts.tone === "dark" ? "lgd" : "lg"
  return `<form id="composer" class="composer ${shell}">
    <button id="composer-attach" type="button" data-dead="true" aria-label="Add a document">${icon("plus")}</button>
    <input id="composer-input" name="text" type="text" autocomplete="off" placeholder="${opts.placeholder}" />
    <button id="composer-mic" type="button" data-dead="true" aria-label="Record a voice message">${icon("mic")}</button>
    <button id="composer-send" type="submit" aria-label="Send" hidden>${icon("send")}</button>
  </form>`
}
```

Append to `page/style.css`:

```css
.composer {
  position: fixed; left: 16px; right: 16px; bottom: calc(var(--safe-bottom) + 84px);
  z-index: var(--z-float); height: 54px; border-radius: 999px;
  display: flex; align-items: center; gap: 2px; padding: 0 7px 0 5px;
}
.composer input {
  flex: 1; border: 0; background: transparent; font-size: 16px; color: var(--navy); outline: none;
}
.composer button { width: 42px; height: 42px; border: 0; background: transparent; color: var(--text-3); border-radius: 999px; }
#composer-send { width: 36px; height: 36px; background: var(--navy); color: #fff; }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/composer.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/composer.ts page/style.css page/test/composer.test.ts
git commit -m "feat(page): add composer shell with dead attach and mic"
```

---

### Task 5: Fixtures and Home screen

**Files:**
- Create: `page/fixtures.ts`
- Create: `page/home.ts`
- Test: `page/test/home.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { home } from "../home.js"
import { idle, working } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("home", () => {
  it("shows greeting live pill and clear line without needs", () => {
    const html = home(idle)
    expect(html).toContain(idle.greeting)
    expect(html).toContain(COPY.live)
    expect(html).not.toContain('id="needs-card"')
  })

  it("shows needs card review not now and now watch", () => {
    const html = home(working)
    expect(html).toContain("One thing needs you.")
    expect(html).toContain("Cancel the duplicate health policy")
    expect(html).toContain(COPY.review)
    expect(html).toContain(COPY.notNow)
    expect(html).toContain('id="needs-review"')
    expect(html).toContain('id="needs-not-now"')
    expect(html).toContain('id="now-card"')
    expect(html).toContain('id="now-watch"')
    expect(html).toContain(COPY.activityToday)
    expect(html).toContain(COPY.nextUp)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/home.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/fixtures.ts`

```ts
import type { ViewState } from "../shared/types.js"

export const idle: ViewState = {
  type: "state",
  greeting: "Good evening, Omer",
  homeLine: "You're clear.",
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

export const working: ViewState = {
  ...idle,
  homeLine: "One thing needs you.",
  needs: {
    title: "Cancel the duplicate health policy",
    body: "You're covered twice for private health. Cancelling one saves about ₪1,700 a year.",
    actions: ["review", "not-now"],
  },
  phase: "running",
  thread: [
    { role: "user", text: "Check my car insurance renewal" },
    { role: "agent", text: "On it. I'll compare your renewal with three other insurers. I won't pay or change anything without your OK." },
  ],
  plan: {
    end: "Same car cover for less than ₪3,420 a year",
    current: 2,
    steps: [
      { id: "s1", text: "Read your current policy", done: true },
      { id: "s2", text: "Got your renewal price", done: true },
      { id: "s3", text: "Comparing three quotes", done: false },
      { id: "s4", text: "Pick the best option for you", done: false },
      { id: "s5", text: "Ask for your OK before switching", done: false },
    ],
  },
  now: { step: 3, total: 5, line: "Comparing car insurance quotes", site: "portal.insurer-b.com/quote" },
  today: [
    "09:40 Read your car insurance policy",
    "09:42 Got your renewal price",
    "10:05 Found a duplicate health policy",
    "10:12 Started comparing three quotes",
  ],
  next: "Electricity bill check · Thu 09:00",
  screen: { hidden: false, image: "/9j/aabb" },
}

export const signing: ViewState = {
  ...working,
  phase: "signing-in",
  screen: { hidden: true, image: null },
}
```

`page/home.ts`

```ts
import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function home(state: ViewState): string {
  const needs = state.needs
    ? `<section id="needs-card" class="needs-card lg">
        <p class="eyebrow"><span class="dot"></span>${COPY.needsEyebrow}</p>
        <h2>${escapeHtml(state.needs.title)}</h2>
        <p>${escapeHtml(state.needs.body)}</p>
        <div class="row">
          <button id="needs-review" type="button">${COPY.review}</button>
          <button id="needs-not-now" type="button">${COPY.notNow}</button>
        </div>
      </section>`
    : ""

  const now = state.now
    ? `<section id="now-card" class="now-card">
        <p class="eyebrow"><span class="dot"></span>${COPY.nowEyebrow}<span>Step ${state.now.step} of ${state.now.total}</span></p>
        <h2>${escapeHtml(state.now.line)}</h2>
        <p><bdi>${escapeHtml(state.now.site)}</bdi></p>
        <button id="now-watch" type="button" class="thumb" aria-label="${COPY.watch}">
          ${state.screen.hidden || !state.screen.image
            ? `<div class="thumb-stage"></div>`
            : `<img class="screen-jpeg" alt="" src="data:image/jpeg;base64,${state.screen.image}" />`}
          <span class="live-badge">${COPY.live}</span>
          <span class="watch-pill">${COPY.watch}</span>
        </button>
      </section>`
    : ""

  const today = `<section id="today" class="activity lg">
    <button id="today-toggle" type="button" aria-expanded="false">${COPY.activityToday} ${state.today.length}</button>
    <ul id="today-list" hidden>${state.today.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
    ${state.next ? `<p id="next-up">${COPY.nextUp} ${escapeHtml(state.next)}</p>` : ""}
  </section>`

  return `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
  <main class="screen-home">
    <header class="home-header"><div class="wordmark" aria-label="Opero">PERO</div><span class="live-pill lg"><i class="dot"></i>${COPY.live}</span></header>
    <p class="greet">${escapeHtml(state.greeting)}</p>
    <h1 class="home-line">${escapeHtml(state.homeLine)}</h1>
    ${needs}${now}${today}
  </main>`
}
```

Append Home card styles to `page/style.css` (needs glass border, navy now card, activity list — match handoff radii 20/24 and mint border on needs).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/home.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/fixtures.ts page/home.ts page/style.css page/test/home.test.ts
git commit -m "feat(page): render Home needs now and activity"
```

---

### Task 6: Chat empty and running

**Files:**
- Create: `page/chat.ts`
- Test: `page/test/chat.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { chat } from "../chat.js"
import { idle, working } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("chat", () => {
  it("empty chat shows ask prompts and mission composer", () => {
    const html = chat(idle)
    expect(html).toContain(COPY.ask)
    expect(html).toContain(COPY.promptInsurance)
    expect(html).toContain(COPY.promptReview)
    expect(html).toContain(COPY.promptToday)
    expect(html).toContain('id="prompt-insurance"')
    expect(html).toContain(COPY.composerMission)
  })

  it("running chat shows thread mission watch approval and status strip", () => {
    const withApprove: typeof working = {
      ...working,
      needs: {
        title: "Cancel the duplicate health policy",
        body: "Saves about ₪1,700 a year",
        actions: ["approve", "not-now"],
      },
    }
    const html = chat(withApprove)
    expect(html).toContain("On it. I'll compare your renewal")
    expect(html).toContain(COPY.working)
    expect(html).toContain(COPY.watchMyScreen)
    expect(html).toContain('id="now-watch"')
    expect(html).toContain('id="needs-approve"')
    expect(html).toContain('id="needs-not-now"')
    expect(html).toContain('id="status-strip"')
    expect(html).toContain(COPY.composerReply)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/chat.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/chat.ts`

```ts
import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"
import { composer } from "./composer.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function chat(state: ViewState): string {
  const empty = state.thread.length === 0 && !state.plan
  const ambient = `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>`
  const header = `<header class="chat-header"><strong>Opero</strong><span class="live-mini"><i class="dot"></i>Live</span></header>`

  if (empty) {
    return `${ambient}<main class="screen-chat is-empty">
      ${header}
      <div class="chat-hero">
        <div class="agent-avatar" aria-hidden="true"></div>
        <h1>${escapeHtml(state.greeting)}.</h1>
        <p>${COPY.ask}</p>
      </div>
      <div class="prompt-stack">
        <button id="prompt-insurance" type="button" class="prompt-chip lg">${COPY.promptInsurance}</button>
        <button id="prompt-ok" type="button" class="prompt-chip lg">${COPY.promptReview}</button>
        <button id="prompt-today" type="button" class="prompt-chip lg">${COPY.promptToday}</button>
      </div>
      ${composer({ placeholder: COPY.composerMission, tone: "light" })}
    </main>`
  }

  const thread = state.thread
    .map((line) =>
      line.role === "user"
        ? `<p class="bubble-user">${escapeHtml(line.text)}</p>`
        : `<div class="agent-row"><div class="agent-avatar sm" aria-hidden="true"></div><p class="agent-text">${escapeHtml(line.text)}</p></div>`,
    )
    .join("")

  const mission = state.plan
    ? `<section id="working-card" class="mission-card lg">
        <p>${COPY.working} ${state.plan.current + 1} of ${state.plan.steps.length}</p>
        <ul>${state.plan.steps
          .map((step, index) => {
            const status = step.done ? "done" : index === state.plan!.current ? "current" : "todo"
            return `<li data-status="${status}">${escapeHtml(step.text)}</li>`
          })
          .join("")}</ul>
        <button id="now-watch" type="button">${COPY.watchMyScreen}</button>
      </section>`
    : ""

  const needs = state.needs
    ? `<section id="needs-card" class="approval-card lg">
        <p class="eyebrow">${COPY.needsEyebrow}</p>
        <h2>${escapeHtml(state.needs.title)}</h2>
        <p>${escapeHtml(state.needs.body)}</p>
        <div class="row">
          ${state.needs.actions.includes("approve") ? `<button id="needs-approve" type="button">${COPY.approve}</button>` : ""}
          ${state.needs.actions.includes("review") ? `<button id="needs-review" type="button">${COPY.review}</button>` : ""}
          ${state.needs.actions.includes("not-now") ? `<button id="needs-not-now" type="button">${COPY.notNow}</button>` : ""}
        </div>
      </section>`
    : ""

  const strip = state.now
    ? `<button id="status-strip" type="button" class="status-strip lg">${escapeHtml(state.now.line)} · step ${state.now.step} of ${state.now.total} <span>${COPY.watch}</span></button>`
    : ""

  return `${ambient}<main class="screen-chat is-running">
    ${header}
    <div class="thread">${thread}${mission}${needs}</div>
    ${strip}
    ${composer({ placeholder: COPY.composerReply, tone: "light" })}
  </main>`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/chat.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/chat.ts page/style.css page/test/chat.test.ts
git commit -m "feat(page): render empty and running Chat"
```

---

### Task 7: Computer watch, jpeg, plan, take over, give back, signing-in

**Files:**
- Create: `page/computer.ts`
- Test: `page/test/computer.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { computer } from "../computer.js"
import { working, signing } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("computer", () => {
  it("shows jpeg take over and plan controls while agent drives", () => {
    const html = computer(working)
    expect(html).toContain('role="dialog"')
    expect(html).toContain("data:image/jpeg;base64,")
    expect(html).toContain('id="take-over"')
    expect(html).toContain(COPY.takeOver)
    expect(html).toContain('id="plan-open"')
    expect(html).toContain('id="computer-close"')
    expect(html).not.toContain('id="dock-home"')
  })

  it("shows give back when user drives", () => {
    const html = computer({ ...working, driver: "user" })
    expect(html).toContain('id="give-back"')
    expect(html).toContain(COPY.giveBack)
    expect(html).not.toContain('id="take-over"')
  })

  it("hides jpeg and shows signing cover when screen.hidden", () => {
    const html = computer(signing)
    expect(html).toContain(COPY.signingIn)
    expect(html).toContain(COPY.signingWhy)
    expect(html).toContain('id="signing-cover"')
    expect(html).not.toContain("data:image/jpeg;base64,")
    expect(html).toContain('id="take-over"')
    expect(html).toContain("disabled")
  })

  it("plan sheet shows goal steer chips and change plan composer", () => {
    const html = computer(working, { planOpen: true })
    expect(html).toContain(COPY.goal)
    expect(html).toContain(working.plan!.end)
    expect(html).toContain('id="skip-c"')
    expect(html).toContain('id="also-home"')
    expect(html).toContain(COPY.composerPlan)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/computer.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/computer.ts`

```ts
import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"
import { composer } from "./composer.js"
import { icon } from "./icons.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function computer(state: ViewState, ui: { planOpen?: boolean } = {}): string {
  const stage = state.screen.hidden
    ? `<section id="signing-cover" class="signing-cover">
        <div class="signing-card lg">
          <div class="lock">${icon("lock")}</div>
          <h1>${COPY.signingIn}</h1>
          <p>${COPY.signingWhy}</p>
        </div>
      </section>`
    : state.screen.image
      ? `<img class="screen-jpeg computer-stream" alt="" src="data:image/jpeg;base64,${state.screen.image}" />`
      : `<div class="computer-fallback">Connecting to Opero's screen…</div>`

  const islandTitle = state.screen.hidden
    ? "Signing in · screen hidden"
    : state.driver === "user"
      ? "You're in control"
      : "Opero is in control"

  const bottom =
    ui.planOpen && state.plan
      ? `<section id="goal-sheet" class="plan-sheet lg">
          <button id="plan-close" type="button" class="sheet-handle" aria-label="Hide the plan"></button>
          <p class="eyebrow">${COPY.goal}</p>
          <h2>${escapeHtml(state.plan.end)}</h2>
          <ul>${state.plan.steps
            .map((step, index) => {
              const status = step.done ? "done" : index === state.plan!.current ? "current" : "todo"
              return `<li data-status="${status}">${escapeHtml(step.text)}</li>`
            })
            .join("")}</ul>
          <div class="steer-row">
            <button id="skip-c" type="button">${COPY.skipC}</button>
            <button id="also-home" type="button">${COPY.alsoHome}</button>
          </div>
          ${composer({ placeholder: COPY.composerPlan, tone: "light" })}
        </section>`
      : state.driver === "user"
        ? `<div class="computer-bottom">
            <button id="give-back" type="button" class="give-back">${COPY.giveBack}</button>
          </div>`
        : `<div class="computer-bottom">
            <button id="plan-open" type="button" class="step-row lg">
              <span>${state.now ? escapeHtml(state.now.line) : ""}</span>
              <span>${state.now ? `${state.now.step}/${state.now.total}` : ""}</span>
            </button>
            <button id="take-over" type="button" class="take-over"${state.screen.hidden ? " disabled" : ""}>${COPY.takeOver}</button>
          </div>`

  return `<div class="computer-overlay" role="dialog" aria-label="Opero's computer" aria-modal="true">
    ${stage}
    <button id="computer-close" type="button" class="computer-close lg" aria-label="Close">${icon("close")}</button>
    <div id="control-island" class="control-island lg"><span class="drive-dot ${state.driver}"></span><div><strong>${islandTitle}</strong>${state.now ? `<p><bdi>${escapeHtml(state.now.site)}</bdi></p>` : ""}</div></div>
    ${bottom}
  </div>`
}
```

Append computer overlay CSS to `page/style.css` (full-bleed stage, floating close/island, bottom step row + navy take over, plan sheet above stream, signing veil). No dock inside the overlay.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/computer.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/computer.ts page/style.css page/test/computer.test.ts
git commit -m "feat(page): render computer jpeg plan take over and signing"
```

---

### Task 8: `render` assembly

**Files:**
- Create: `page/render.ts`
- Test: `page/test/render.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { render } from "../render.js"
import { idle, working, signing } from "../fixtures.js"
import { COPY } from "../copy.js"

describe("render", () => {
  it("draws empty chat and not-built vault account", () => {
    expect(render(idle, "chat")).toContain(COPY.ask)
    expect(render(idle, "vault")).toContain(COPY.notBuilt)
    expect(render(idle, "account")).toContain(COPY.notBuilt)
    expect(render(idle, "vault")).toContain('id="dock-vault"')
  })

  it("home shows needs and watch; computer shows signing and take over", () => {
    expect(render(working, "home")).toContain(COPY.review)
    expect(render(working, "home")).toContain(COPY.notNow)
    expect(render(working, "chat")).toContain(COPY.watchMyScreen)
    const computerHtml = render(signing, "computer")
    expect(computerHtml).toContain(COPY.signingIn)
    expect(computerHtml).toContain(COPY.takeOver)
    expect(computerHtml).not.toContain('id="dock-home"')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/render.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/render.ts`

```ts
import type { ViewState } from "../shared/types.js"
import type { Route } from "./route.js"
import { dock, type DockSlot } from "./dock.js"
import { home } from "./home.js"
import { chat } from "./chat.js"
import { computer } from "./computer.js"
import { notBuilt } from "./not-built.js"

function dockSlot(route: Route): DockSlot {
  if (route === "chat") return "chat"
  if (route === "computer") return "computer"
  if (route === "vault") return "vault"
  if (route === "account") return "profile"
  return "home"
}

export function render(
  state: ViewState,
  route: Route,
  ui: { planOpen?: boolean; dismissNeedsOnHome?: boolean } = {},
): string {
  // Home with a visible needs card → orb dot off. Everywhere else with needs → orb on.
  const showNeedsOnHome = Boolean(state.needs) && !ui.dismissNeedsOnHome
  const orbPending = Boolean(state.needs) && !(route === "home" && showNeedsOnHome)

  if (route === "vault" || route === "account") {
    return `${notBuilt()}${dock({ active: dockSlot(route), pending: orbPending })}`
  }
  if (route === "computer") {
    return computer(state, { planOpen: ui.planOpen })
  }
  if (route === "chat") {
    return `${chat(state)}${dock({ active: "chat", pending: orbPending })}`
  }
  const homeView = showNeedsOnHome ? state : { ...state, needs: null }
  return `${home(homeView)}${dock({ active: "home", pending: orbPending })}`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/render.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/render.ts page/test/render.test.ts
git commit -m "feat(page): assemble routes into one render"
```

---

### Task 9: Pure click map (frames + local routes)

**Files:**
- Create: `page/actions.ts`
- Test: `page/test/client-map.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest"
import { mapClick } from "../actions.js"
import { working } from "../fixtures.js"
import type { ClientFrame } from "../../shared/types.js"

describe("mapClick", () => {
  it("maps dock and watch to local routes with no frame (joint certificate page-local)", () => {
    expect(mapClick("dock-home", working, "chat")).toEqual({ route: "home" })
    expect(mapClick("dock-opero", working, "home")).toEqual({ route: "chat" })
    expect(mapClick("dock-computer", working, "home")).toEqual({ route: "computer" })
    expect(mapClick("dock-vault", working, "home")).toEqual({ route: "vault" })
    expect(mapClick("dock-account", working, "home")).toEqual({ route: "account" })
    expect(mapClick("now-watch", working, "home")).toEqual({ route: "computer" })
    expect(mapClick("status-strip", working, "chat")).toEqual({ route: "computer" })
    expect(mapClick("computer-close", working, "computer")).toEqual({ route: "chat" })
  })

  it("maps only joint-certificate ClientFrame variants: mission steer answer driver", () => {
    expect(mapClick("prompt-insurance", working, "chat")).toEqual({
      frame: { type: "mission", text: "Check my insurance" } satisfies ClientFrame,
    })
    expect(mapClick("needs-approve", working, "chat")).toEqual({
      frame: { type: "answer", action: "approve" },
    })
    expect(mapClick("needs-not-now", working, "home")).toEqual({
      frame: { type: "answer", action: "not-now" },
      dismissNeedsOnHome: true,
    })
    expect(mapClick("needs-review", working, "home")).toEqual({
      route: "chat",
      frame: { type: "answer", action: "review" },
    })
    expect(mapClick("skip-c", working, "computer")).toEqual({
      frame: { type: "steer", text: "Skip Insurer C" },
    })
    expect(mapClick("also-home", working, "computer")).toEqual({
      frame: { type: "steer", text: "Also check home insurance" },
    })
    expect(mapClick("take-over", working, "computer")).toEqual({
      frame: { type: "driver", who: "user" },
    })
    expect(mapClick("give-back", working, "computer")).toEqual({
      frame: { type: "driver", who: "agent" },
    })
  })

  it("never returns a frame for vault or account dock", () => {
    expect(mapClick("dock-vault", working, "home").frame).toBeUndefined()
    expect(mapClick("dock-account", working, "home").frame).toBeUndefined()
  })

  it("maps plan open close and prompt today locally with no new frames", () => {
    expect(mapClick("plan-open", working, "computer")).toEqual({ planOpen: true })
    expect(mapClick("plan-close", working, "computer")).toEqual({ planOpen: false })
    expect(mapClick("prompt-today", working, "chat")).toEqual({ route: "home", openToday: true })
    expect(mapClick("prompt-ok", working, "chat")).toEqual({ route: "home" })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/client-map.test.ts`

Expected: FAIL with cannot find module

- [ ] **Step 3: Write minimal implementation**

`page/actions.ts`

```ts
import type { ClientFrame, ViewState } from "../shared/types.js"
import type { Route } from "./route.js"
import { COPY } from "./copy.js"

export type ClickResult = {
  route?: Route
  frame?: ClientFrame
  planOpen?: boolean
  dismissNeedsOnHome?: boolean
  openToday?: boolean
}

export function mapClick(id: string, state: ViewState, route: Route): ClickResult {
  if (id === "dock-home") return { route: "home" }
  if (id === "dock-opero") return { route: "chat" }
  if (id === "dock-computer") return { route: "computer" }
  if (id === "dock-vault") return { route: "vault" }
  if (id === "dock-account") return { route: "account" }
  if (id === "now-watch" || id === "status-strip") return { route: "computer" }
  if (id === "computer-close") return { route: route === "computer" ? "chat" : route }
  if (id === "plan-open") return { planOpen: true }
  if (id === "plan-close") return { planOpen: false }
  if (id === "prompt-today") return { route: "home", openToday: true }
  if (id === "prompt-ok") return { route: "home" }
  if (id === "prompt-insurance") return { frame: { type: "mission", text: COPY.promptInsurance } }
  if (id === "needs-approve") return { frame: { type: "answer", action: "approve" } }
  if (id === "needs-not-now") return { frame: { type: "answer", action: "not-now" }, dismissNeedsOnHome: true }
  if (id === "needs-review") return { route: "chat", frame: { type: "answer", action: "review" } }
  if (id === "skip-c") return { frame: { type: "steer", text: COPY.skipC } }
  if (id === "also-home") return { frame: { type: "steer", text: COPY.alsoHome } }
  if (id === "take-over") return { frame: { type: "driver", who: "user" } }
  if (id === "give-back") return { frame: { type: "driver", who: "agent" } }
  void state
  return {}
}

export function mapComposerSubmit(text: string, route: Route): ClickResult {
  const trimmed = text.trim()
  if (!trimmed) return {}
  if (route === "computer") return { frame: { type: "steer", text: trimmed } }
  return { frame: { type: "mission", text: trimmed } }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run page/test/client-map.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/actions.ts page/test/client-map.test.ts
git commit -m "feat(page): map UI clicks to routes and ClientFrame"
```

---

### Task 10: Browser client socket wiring

**Files:**
- Create: `page/view-state.ts`
- Create: `page/client.ts`
- Test: `page/test/composer-submit.test.ts`
- Test: `page/test/view-state.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest"
import { mapComposerSubmit } from "../actions.js"
import { acceptViewState } from "../view-state.js"

describe("mapComposerSubmit", () => {
  it("sends mission from chat and steer from computer plan", () => {
    expect(mapComposerSubmit("Check my insurance", "chat")).toEqual({
      frame: { type: "mission", text: "Check my insurance" },
    })
    expect(mapComposerSubmit("Skip Insurer C", "computer")).toEqual({
      frame: { type: "steer", text: "Skip Insurer C" },
    })
    expect(mapComposerSubmit("   ", "chat")).toEqual({})
  })

  it("never builds a ClientFrame with empty text", () => {
    expect(mapComposerSubmit("", "chat").frame).toBeUndefined()
    expect(mapComposerSubmit("\t", "computer").frame).toBeUndefined()
  })
})

describe("acceptViewState", () => {
  it("ignores non-state and wrong-type frames", () => {
    expect(acceptViewState(null)).toBeNull()
    expect(acceptViewState({ type: "mission", text: "x" })).toBeNull()
    expect(acceptViewState({ type: "pong" })).toBeNull()
  })

  it("coerces missing fields and keeps drawing the rest", () => {
    const state = acceptViewState({ type: "state" })
    expect(state).not.toBeNull()
    expect(state!.greeting).toBe("")
    expect(state!.homeLine).toBe("")
    expect(state!.needs).toBeNull()
    expect(state!.now).toBeNull()
    expect(state!.today).toEqual([])
    expect(state!.next).toBe("")
    expect(state!.thread).toEqual([])
    expect(state!.plan).toBeNull()
    expect(state!.phase).toBe("idle")
    expect(state!.driver).toBe("agent")
    expect(state!.screen).toEqual({ hidden: false, image: null })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/composer-submit.test.ts page/test/view-state.test.ts`

Expected: FAIL until `acceptViewState` exists (`mapComposerSubmit` may already PASS from Task 9)

- [ ] **Step 3: Write minimal implementation**

`page/view-state.ts` (joint certificate: accept only `type: "state"`; coerce missing / wrong-kind fields)

```ts
import type { Phase, ViewState } from "../shared/types.js"

function asString(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function asPhase(value: unknown): Phase {
  if (value === "idle" || value === "running" || value === "waiting" || value === "signing-in") return value
  return "idle"
}

function asDriver(value: unknown): "user" | "agent" {
  return value === "user" ? "user" : "agent"
}

function asNeeds(value: unknown): ViewState["needs"] {
  if (!value || typeof value !== "object") return null
  const o = value as Record<string, unknown>
  const title = asString(o.title)
  const body = asString(o.body)
  const actionsRaw = Array.isArray(o.actions) ? o.actions : []
  const actions = actionsRaw.filter(
    (a): a is "approve" | "not-now" | "review" => a === "approve" || a === "not-now" || a === "review",
  )
  if (!title && !body && actions.length === 0) return null
  return { title, body, actions }
}

function asNow(value: unknown): ViewState["now"] {
  if (!value || typeof value !== "object") return null
  const o = value as Record<string, unknown>
  const step = typeof o.step === "number" ? o.step : 0
  const total = typeof o.total === "number" ? o.total : 0
  const line = asString(o.line)
  const site = asString(o.site)
  if (!line && !site && step === 0 && total === 0) return null
  return { step, total, line, site }
}

function asPlan(value: unknown): ViewState["plan"] {
  if (!value || typeof value !== "object") return null
  const o = value as Record<string, unknown>
  const end = asString(o.end)
  const current = typeof o.current === "number" ? o.current : 0
  const stepsRaw = Array.isArray(o.steps) ? o.steps : []
  const steps = stepsRaw
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => ({
      id: asString(s.id),
      text: asString(s.text),
      done: Boolean(s.done),
    }))
  if (!end && steps.length === 0) return null
  return { end, steps, current }
}

function asThread(value: unknown): ViewState["thread"] {
  if (!Array.isArray(value)) return []
  return value
    .filter((line): line is Record<string, unknown> => Boolean(line) && typeof line === "object")
    .map((line) => ({
      role: line.role === "user" ? ("user" as const) : ("agent" as const),
      text: asString(line.text),
    }))
}

function asScreen(value: unknown): ViewState["screen"] {
  if (!value || typeof value !== "object") return { hidden: false, image: null }
  const o = value as Record<string, unknown>
  return {
    hidden: Boolean(o.hidden),
    image: typeof o.image === "string" ? o.image : null,
  }
}

/** Joint certificate: ignore non-state; coerce missing fields; never close the socket. */
export function acceptViewState(raw: unknown): ViewState | null {
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  if (o.type !== "state") return null
  return {
    type: "state",
    greeting: asString(o.greeting),
    homeLine: asString(o.homeLine),
    needs: asNeeds(o.needs),
    now: asNow(o.now),
    today: Array.isArray(o.today) ? o.today.map((line) => asString(line)) : [],
    next: asString(o.next),
    thread: asThread(o.thread),
    plan: asPlan(o.plan),
    phase: asPhase(o.phase),
    driver: asDriver(o.driver),
    screen: asScreen(o.screen),
  }
}
```

`page/client.ts`

```ts
import type { ClientFrame, ViewState } from "../shared/types.js"
import { render } from "./render.js"
import { parseRoute, routeHash, type Route } from "./route.js"
import { mapClick, mapComposerSubmit } from "./actions.js"
import { acceptViewState } from "./view-state.js"

let route: Route = parseRoute(location.hash)
let latest: ViewState | null = null
let planOpen = false
let dismissNeedsOnHome = false
let openToday = false

const app = document.querySelector("#app") as HTMLElement
const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`)

function draw(): void {
  // Joint certificate: wait for one full ViewState before drawing house-backed screens.
  if (!latest) return
  app.innerHTML = render(latest, route, { planOpen, dismissNeedsOnHome })
  if (openToday) {
    const list = app.querySelector("#today-list")
    const toggle = app.querySelector("#today-toggle")
    if (list instanceof HTMLElement) list.hidden = false
    if (toggle instanceof HTMLElement) toggle.setAttribute("aria-expanded", "true")
    openToday = false
  }
  history.replaceState(null, "", routeHash(route))
}

function send(frame: ClientFrame): void {
  // Only ClientFrame variants from the joint certificate. Never empty text (callers trim first).
  socket.send(JSON.stringify(frame))
}

socket.addEventListener("message", (event) => {
  let parsed: unknown
  try {
    parsed = JSON.parse(String(event.data))
  } catch {
    // Not JSON → ignore. Keep the socket open.
    return
  }
  const state = acceptViewState(parsed)
  if (!state) return
  latest = state
  draw()
})

window.addEventListener("hashchange", () => {
  route = parseRoute(location.hash)
  draw()
})

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement
  const dead = target.closest("[data-dead='true']")
  if (dead) {
    event.preventDefault()
    return
  }
  const el = target.closest("[id]") as HTMLElement | null
  if (!el || !latest) return
  if (el.id === "today-toggle") {
    const list = app.querySelector("#today-list")
    if (list instanceof HTMLElement) {
      list.hidden = !list.hidden
      el.setAttribute("aria-expanded", list.hidden ? "false" : "true")
    }
    return
  }
  const result = mapClick(el.id, latest, route)
  if (result.route) route = result.route
  if (result.planOpen !== undefined) planOpen = result.planOpen
  if (result.dismissNeedsOnHome) dismissNeedsOnHome = true
  if (result.openToday) openToday = true
  // Vault / Account / dock / watch / plan open·close: route or UI only — frame stays undefined.
  if (result.frame) send(result.frame)
  draw()
})

app.addEventListener("submit", (event) => {
  event.preventDefault()
  const input = app.querySelector("#composer-input")
  const text = input instanceof HTMLInputElement ? input.value : ""
  const result = mapComposerSubmit(text, route)
  if (result.frame) send(result.frame)
  if (input instanceof HTMLInputElement) input.value = ""
})

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && route === "computer") {
    route = "chat"
    planOpen = false
    draw()
  }
})
```

Bundle for the browser (on `main-v2` after package setup):

```bash
npx esbuild page/client.ts --bundle --outfile=page/client.js --format=esm
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run page/test/composer-submit.test.ts page/test/view-state.test.ts page/test/client-map.test.ts page/test/render.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add page/view-state.ts page/client.ts page/test/composer-submit.test.ts page/test/view-state.test.ts
git commit -m "feat(page): wire socket draw with joint certificate ViewState accept"
```

---

### Task 11: Home Not now pending rule + full page suite

**Files:**
- Modify: `page/test/render.test.ts`
- Modify: `page/style.css` (final polish only as needed for PDF match)

- [ ] **Step 1: Write the failing test**

Add to `page/test/render.test.ts`:

```ts
it("hides home needs card after not now but keeps orb pending on chat", () => {
  const homeHtml = render(working, "home", { dismissNeedsOnHome: true })
  expect(homeHtml).not.toContain('id="needs-card"')
  expect(homeHtml).toContain('id="opero-dot"')
  const chatHtml = render(working, "chat", { dismissNeedsOnHome: true })
  expect(chatHtml).toContain('id="opero-dot"')
  expect(chatHtml).toContain('id="needs-card"')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run page/test/render.test.ts`

Expected: FAIL until dismiss + orb rules match

- [ ] **Step 3: Write minimal implementation**

Confirm `render` from Task 8 already implements `dismissNeedsOnHome`. If the chat branch still clears needs, keep chat needs visible always from `state.needs` (only Home hides the card).

- [ ] **Step 4: Run the full page suite**

Run: `npx vitest run page/test`

Expected: PASS for route, tokens, dock, composer, home, chat, computer, render, client-map, composer-submit, view-state

- [ ] **Step 5: Commit**

```bash
git add page
git commit -m "feat(page): finish Home Chat computer PDF screens"
```

---

## Self-review

1. **Spec coverage**
   - Home (greeting, LIVE, needs, now + jpeg thumb via `screen`, activity, next) → Tasks 5, 8, 11
   - Chat empty + running (prompts, thread, mission, approve/not now, status strip, composer) → Tasks 4, 6, 8, 9, 10
   - Computer (jpeg on `screen`, plan/steer, take over, give back, signing-in, close/Escape, no dock) → Tasks 7–10
   - Vault/Account not built, dock route only, no frames → Tasks 3, 8, 9
   - Mission / steer / answer / driver only (joint certificate) → Task 9–10
   - Accept `ViewState` / ignore bad frames / no empty `text` → Task 10
   - Attach/mic drawn and dead → Task 4
   - Page-local dock / watch / close / plan open·close → Tasks 9–10 (no new frames)

2. **Placeholder scan:** No TBD / implement later steps. Frame field names match the joint certificate and shared `ClientFrame`.

3. **Type consistency:** `Route`, `ViewState`, `ClientFrame`, button ids (`needs-approve`, `take-over`, `give-back`, `skip-c`, …) stay the same across tasks. No invented socket types.

4. **Ownership:** Only `page/` files (and `page/test/`). Imports `ViewState` / `ClientFrame` from `shared/types.ts`. Socket authority is `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md`. No house edits. No Vault/Account socket types. Branch `main-v2` is for later build, not this plan stage.

5. **Joint certificate alignment:** Every page send is one of `mission` / `steer` / `answer` / `driver`. Every house expect is `ViewState` with `type: "state"`. Jpeg is `screen`, not a second frame. Certificate-marked page-local behaviors stay local.

---

## Execution note

Implement on `main-v2` after the house/shared skeleton from the companion house plan exists so `shared/types.ts` can be imported. This is the **page screen** plan; socket shapes and rules come only from `docs/superpowers/plans/2026-12-03-joint-socket-certificate.md`.
