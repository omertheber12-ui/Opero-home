# Control + Chat shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the agent-picker home with a phone-first shell: quiet Control on Home, Chat through a centered Opero mark, thin ready prompts, and dock icons for Vault / Account / Settings stubs — page zone only.

**Architecture:** All UI and routing changes live in `frontend/index.html` + `frontend/labels.js`, with static assertions in `frontend/test/page.test.ts`. Chat keeps existing contract DOM ids (`#thread`, `#composer`, `#mission`, `#send`). No socket-contract edits. No `src/` house edits. Insurance entry becomes a Chat ready prompt that sends the existing canned `mission` text.

**Tech Stack:** Plain HTML/CSS/JS page (`frontend/index.html`, `frontend/labels.js`), Vitest (`frontend/test/page.test.ts`), Opero brand tokens already in `:root`.

**Design source:** [docs/superpowers/specs/2026-12-02-control-chat-shell-design.md](../specs/2026-12-02-control-chat-shell-design.md)

```mermaid
flowchart LR
  person[Person] -->|Opero mark| chat[view-chat]
  person -->|Home| control[view-home Control]
  person -->|Vault| vault[view-vault]
  person -->|Account| account[view-account]
  person -->|Settings| settings[view-settings]
  chat -->|ready prompt| missionMsg[mission]
  control -->|needs OK| chat
```

---

## File map

| File | Responsibility |
|---|---|
| `frontend/index.html` | Markup, CSS, `route()` / dock / Control / Chat shell |
| `frontend/labels.js` | EN/HE strings for dock, Control, ready prompts, Settings stub |
| `frontend/test/page.test.ts` | Static IA asserts (hashes, dock, no agent-picker, prompt wiring) |
| `frontend/assets/opero-mark.svg` | Center dock mark (already present) |
| `.cursor/skills/verify-opero/` | Only if a feature doc still requires `#insurance` / agent-push as the only path — update feature notes to Chat/Control after UI ships |

**Out of this plan:** `src/**`, `frontend/socket-contract.json`, Vault/Account interior redesign, house agent routing.

**PR class:** `behavior` (page). Claims go in the PR body per `when-to-pr.mdc`.

---

### Task 1: Lock failing IA tests for the new shell

**Files:**
- Modify: `frontend/test/page.test.ts`
- Modify: `frontend/labels.js` (add keys only; markup in later tasks)

- [ ] **Step 1: Add label keys (both `en` and `he`)**

In `frontend/labels.js`, add keys used by the new shell (keep existing keys that tests still need):

```js
// en (mirror he with natural Hebrew)
tabSettings: "Settings",
controlClear: "You're clear.",
controlNeedsOne: "One thing needs you.",
controlNeedsHint: "Tap a line only when you want the detail.",
controlToday: "What Opero did today",
controlContinueChat: "Continue in chat",
promptInsurance: "Check my insurance",
promptNeedsOk: "Review what needs OK",
promptToday: "Show what you did today",
chatHandle: "What should I handle?",
settingsStub: "Settings will live here. Nothing to change yet.",
settingsTitle: "Settings",
```

Keep `tabHome`, `tabVault`, `tabAccount`, `insuranceMission`, greet keys.

- [ ] **Step 2: Rewrite the phone-routing / tab-bar asserts in `page.test.ts`**

Replace asserts that require agent-picker home, `#insurance` / `#house` push as primary, and tab bar Home/Vault/Account only. New expectations:

```js
it("dock is Home Vault Opero Account Settings with chat via mark", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8")
  expect(html).toContain('id="tab-bar"')
  expect(html).toContain('href="#home"')
  expect(html).toContain('href="#vault"')
  expect(html).toContain('href="#account"')
  expect(html).toContain('href="#settings"')
  expect(html).toContain('id="opero-chat-open"') // center mark → #chat
  expect(html).toContain('href="#chat"')
  expect(html).toContain('id="view-settings"')
  expect(html).toContain('id="view-chat"')
  // agent roster gone from home
  expect(html).not.toContain('id="insurance-card"')
  expect(html).not.toContain('id="house-card"')
  // ready prompts, not #ins-run primary CTA
  expect(html).toContain('id="prompt-insurance"')
  expect(html).toContain('id="control-today"')
  // contract chat ids still present
  expect(html).toContain('id="thread"')
  expect(html).toContain('id="composer"')
  expect(html).toContain('id="mission"')
  expect(html).toContain('id="send"')
})
```

Adjust or remove older tests that assert `#tab-found` / `#tab-chat` agent-push as the only chat path, `#ins-run`, and “tab bar Home Vault Account” three-link shape. If a test still documents `updateTabBar` hide rules, update it so the dock shows for `home|chat|vault|account|settings` and hides on intro / full-screen computer.

- [ ] **Step 3: Run the new test and confirm it fails**

Run:

```bash
npm test --prefix frontend -- --run test/page.test.ts
```

Expected: FAIL — missing `#view-chat`, `#opero-chat-open`, `#prompt-insurance`, etc.

- [ ] **Step 4: Commit labels + failing test**

```bash
git add frontend/labels.js frontend/test/page.test.ts
git commit -m "$(cat <<'EOF'
test(page): lock control-chat shell IA asserts

EOF
)"
```

---

### Task 2: Dock markup and routes

**Files:**
- Modify: `frontend/index.html` (markup + `route` / `updateTabBar`)

- [ ] **Step 1: Replace `#tab-bar` markup**

Structure (icons only, Opero center). Use existing `opero-mark.svg`:

```html
<nav class="tab-bar dock" id="tab-bar" data-l-aria="mainNav" aria-label="Main navigation">
  <div class="dock-side" role="presentation">
    <a class="tab" href="#home" data-l-aria="tabHome" aria-label="Home" title="Home"><!-- home svg --></a>
    <a class="tab" href="#vault" data-l-aria="tabVault" aria-label="Vault" title="Vault"><!-- lock svg --></a>
  </div>
  <a class="agent-fab" id="opero-chat-open" href="#chat" aria-label="Talk to Opero" title="Opero">
    <img src="./assets/opero-mark.svg" width="34" height="34" alt="" />
    <span class="agent-fab-badge" id="opero-need-badge" hidden>0</span>
  </a>
  <div class="dock-side" role="presentation">
    <a class="tab" href="#account" data-l-aria="tabAccount" aria-label="Account" title="Account"><!-- person svg --></a>
    <a class="tab" href="#settings" data-l-aria="tabSettings" aria-label="Settings" title="Settings"><!-- gear svg --></a>
  </div>
</nav>
```

Style with existing brand tokens: light dock pills, mint-tint FAB, badge on navy. Active tab gets `aria-current="page"`; when hash is `#chat`, FAB gets `.on` (navy fill).

- [ ] **Step 2: Add `#view-chat` and `#view-settings`; slim `#view-home`**

- Move thread + composer into `#view-chat` (keep the same element ids).  
- `#view-home` becomes Control only: headline `#control-headline`, needs block `#control-needs`, fold `#control-today` / `#control-today-body`.  
- Remove `#insurance-card`, `#house-card`, coming-soon agent roster from home.  
- `#view-settings`: title + `data-l="settingsStub"` paragraph.  
- Remove or stop linking the agent-push Found/Chat segment UI as the primary shell (`#view-house` may remain for full-screen computer / legacy; do not show it from Home cards).

- [ ] **Step 3: Update `route()` and `updateTabBar()`**

```js
function route() {
  const raw = (location.hash || "#chat").slice(1)
  const name = raw || "chat"
  const known = ["intro", "home", "chat", "vault", "account", "settings"]
  const view = known.includes(name) ? name : "chat"
  // show only #view-${view}; intro unchanged
  // if legacy #insurance or #house → location.replace("#chat")
  updateTabBar(view)
  if (view === "home") renderControl()
  if (view === "chat") {/* focus composer optional */}
  if (view === "vault") renderVaultList?.()
  if (view === "account") renderAccount?.()
}

function updateTabBar(view) {
  const bar = $("#tab-bar")
  const show = ["home", "chat", "vault", "account", "settings"].includes(view) && !$("#full")?.classList.contains("open")
  bar.hidden = !show
  bar.querySelectorAll("a.tab, a.agent-fab").forEach((a) => {
    const on = a.getAttribute("href") === `#${view}`
    if (on) a.setAttribute("aria-current", "page")
    else a.removeAttribute("aria-current")
    a.classList.toggle("on", on)
  })
}
```

After intro ends, navigate to `#chat`.

- [ ] **Step 4: Run page tests**

```bash
npm test --prefix frontend -- --run test/page.test.ts
```

Expected: Task 1 asserts pass (or only Control/prompt wiring still failing).

- [ ] **Step 5: Commit**

```bash
git add frontend/index.html
git commit -m "$(cat <<'EOF'
feat(page): center Opero dock and add chat/settings routes

EOF
)"
```

---

### Task 3: Control screen (sparse + expand)

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/labels.js` if extra strings appear

- [ ] **Step 1: Implement `renderControl()`**

```js
function renderControl() {
  const needs = pendingNeedFromState() // from last question / credential_request / blocked status already tracked in page state
  const headline = $("#control-headline")
  const needsEl = $("#control-needs")
  if (!needs) {
    headline.textContent = t("controlClear")
    needsEl.hidden = true
  } else {
    headline.textContent = t("controlNeedsOne")
    needsEl.hidden = false
    needsEl.querySelector(".title").textContent = needs.title
    needsEl.querySelector(".detail").textContent = needs.detail
  }
  // Today fold: collapsed by default; body filled from recent steps / did-list already on page
}
```

Wire `#control-needs` click / “Continue in chat” → `location.hash = "#chat"`.  
Wire `#control-today` summary toggle to expand/collapse `#control-today-body` (start collapsed).

- [ ] **Step 2: Do not show the long insurance summary essay on Control**

Leave detailed insurance tables out of Home. If demo data exists, only a one-line need + today rows.

- [ ] **Step 3: Badge the Opero FAB**

When `pendingNeedFromState()` is non-null, show `#opero-need-badge` with count; else `hidden`.

- [ ] **Step 4: Run tests + manual glance**

```bash
npm test --prefix frontend -- --run test/page.test.ts
```

- [ ] **Step 5: Commit**

```bash
git add frontend/index.html frontend/labels.js
git commit -m "$(cat <<'EOF'
feat(page): sparse control home with expandable today

EOF
)"
```

---

### Task 4: Chat ready prompts (thin) replace insurance CTA

**Files:**
- Modify: `frontend/index.html`
- Modify: `frontend/labels.js`

- [ ] **Step 1: Chat empty-state prompts markup**

Inside `#view-chat`, above `#thread` (or overlaid when thread empty):

```html
<div id="ready-prompts" class="ready-prompts">
  <p class="chat-handle" data-l="chatHandle">What should I handle?</p>
  <button type="button" class="ready-prompt" id="prompt-insurance" data-l="promptInsurance">Check my insurance</button>
  <button type="button" class="ready-prompt" id="prompt-needs-ok" data-l="promptNeedsOk">Review what needs OK</button>
  <button type="button" class="ready-prompt" id="prompt-today" data-l="promptToday">Show what you did today</button>
</div>
```

CSS: transparent background, `1px solid var(--border-strong)`, padding `8px 14px`, font-weight 500, font-size 13–14px, radius 999px. Not thick filled chips.

Hide `#ready-prompts` when the thread has user/agent lines (optional: show again when idle).

- [ ] **Step 2: Wire actions**

```js
$("#prompt-insurance")?.addEventListener("click", () => {
  const input = $("#mission")
  input.value = t("insuranceMission")
  // submit same path as composer send → { type: "mission", text }
  $("#composer").requestSubmit()
})
$("#prompt-needs-ok")?.addEventListener("click", () => { location.hash = "#home" })
$("#prompt-today")?.addEventListener("click", () => {
  location.hash = "#home"
  $("#control-today").setAttribute("open", "") // or class .open
})
```

Remove `#ins-run` as the primary insurance CTA (delete button or leave unused off-DOM).

- [ ] **Step 3: Update tests that mentioned `insuranceRun` / `#ins-run`**

Point them at `#prompt-insurance` + `insuranceMission` still present in `labels.js`.

- [ ] **Step 4: Run frontend tests**

```bash
npm test --prefix frontend
```

Expected: PASS for page/contract/connection suites.

- [ ] **Step 5: Commit**

```bash
git add frontend/index.html frontend/labels.js frontend/test/page.test.ts
git commit -m "$(cat <<'EOF'
feat(page): thin ready prompts; insurance starts from chat

EOF
)"
```

---

### Task 5: Lanes, claims, page PR

**Files:**
- Modify: only page-zone files already touched  
- Verify: `npm run lanes`, `npm test --prefix frontend`

- [ ] **Step 1: Run lanes from repo root**

```bash
npm run lanes
npm test --prefix frontend
```

Expected: lanes PASS (page-only diff). Frontend tests PASS.

- [ ] **Step 2: Open page PR from `main`**

Branch e.g. `feat/control-chat-shell`. PR body:

```markdown
## Class
behavior

## Claims
- Opening the app lands on Chat through Opero, not an agent picker.
- The dock center mark is Chat; Home opens a quiet Control center.
- Check my insurance is a thin ready prompt in Chat, not a large Control button.
- Control keeps detail behind an expandable What Opero did today.
- Vault, Account, and Settings remain reachable from the dock.
```

- [ ] **Step 3: Stop**

Do not self-review, do not post `review-pass`, do not merge. Hand to a fresh session / verification when Claims need a drive.

---

## Spec coverage check

| Spec requirement | Task |
|---|---|
| Opero mark = Chat, no Chat tab | 2 |
| Home = sparse Control | 2, 3 |
| Thin ready prompts; insurance from Chat | 4 |
| Vault / Account / Settings on dock; Settings stub | 2 |
| No contract / house change | all (file map) |
| Keep `#thread` / `#composer` / `#mission` / `#send` | 1, 2, 4 |
| Default after intro → Chat | 2 |

## Placeholder scan

No TBD steps. Legacy `#view-house` may remain for full-screen computer until a follow-up removes agent-push; this plan only stops routing people through the agent picker and insurance push as the main IA.
