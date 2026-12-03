# Mobile-first verification agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every verification drive open Opero as a phone (390×844, touch, mobile UA) so mobile layout bugs are caught before a desktop browser pass hides them.

**Architecture:** The Playwright harness in `.cursor/skills/verify-opero/bin/drive.mjs` hardcodes a desktop viewport today. Change it to a fixed phone context (iPhone 14–sized 390×844 with `isMobile` / `hasTouch` / mobile Safari UA), record that viewport in every evidence `state.json`, and teach the verification agent (and feature map) that phone is the only drive surface. Split ownership forces two pull requests: contract for `verify-opero/`, then house for the agent doc.

**Tech Stack:** Node, Playwright (`chromium` + device-style context options), Cursor agent markdown, Opero verify skill.

```mermaid
flowchart LR
  builder[Builder finishes] --> agent[Verification agent]
  agent -->|always phone| drive[drive.mjs / control-ui]
  drive -->|390 by 844 touch| page[Opero page]
  page -->|aria plus state.json| evidence[Evidence]
  evidence --> verdict[Pass or fail]
```

---

## Why this exists

A desktop Cursor browser tab at ~1280×800 can look fine while the same Vercel URL on a real phone shows layout and interaction bugs. Design already targets **390×844 (iPhone 14)** (`design/docs/PHONE-APP.md`). Claims under “phone-only UI shell” already say to drive at that size, but `openPage()` still does:

```js
await browser.newPage({ viewport: { width: 1280, height: 800 } })
```

## Lanes (do not mix)

| Pull request | Zone | Files |
| --- | --- | --- |
| **1 — contract** | `verify-opero/` is contract | `.cursor/skills/verify-opero/**`, plus shared `docs/verification-claims.md` if needed |
| **2 — house** | `.cursor/agents/` is house | `.cursor/agents/verification-agent.md`, optionally `.cursor/rules/verify-after-build.mdc` |

`scripts/check-lanes.mjs` fails if contract and house appear in one diff. Ship PR 1 first; PR 2 after it merges (or after PR 1 is open, both keep speaking the previous process until each lands).

## File map

| File | Responsibility |
| --- | --- |
| `.cursor/skills/verify-opero/bin/phone-context.mjs` | Single exported phone context (size, touch, UA). Importable by drive and by a unit test. |
| `.cursor/skills/verify-opero/bin/drive.mjs` | Use phone context for every command; put `viewport` on every saved `state.json`. |
| `.cursor/skills/verify-opero/bin/phone-context.test.mjs` | Unit test: width/height/touch/mobile flags. |
| `.cursor/skills/verify-opero/SKILL.md` | Document phone-only driving. |
| `.cursor/skills/verify-opero/features/README.md` | Baseline: phone viewport required. |
| `.cursor/skills/verify-opero/features/fixed-conversation-window.md` | Drop “open at 1280×800 / wide beside-chat”; align with phone shell claims. |
| `.cursor/skills/verify-opero/features/plan-block-room.md` | Same: phone viewport, not 1280×800. |
| `.cursor/skills/verify-opero/features/house-shell.md` | Drive path through phone Home → agent → Chat / Watch when needed. |
| `docs/verification-claims.md` | Default: all drives are phone; retire “wide window” as the verification surface. |
| `.cursor/agents/verification-agent.md` | Explicit rule: always emulate phone when using drive or control-ui. |

Do **not** change product UI in this plan. Do **not** rename DOM ids (that would expand the contract PR). Do **not** use Playwright’s stock `devices['iPhone 14']` viewport height **664** (Safari chrome). Opero is verified as a phone **app** / PWA frame: **390×844**, matching design and existing `evidence/phone-*` artifacts.

---

### Task 1: Phone context module + failing test (contract)

**Files:**
- Create: `.cursor/skills/verify-opero/bin/phone-context.mjs`
- Create: `.cursor/skills/verify-opero/bin/phone-context.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `.cursor/skills/verify-opero/bin/phone-context.test.mjs`:

```js
import { describe, expect, it } from "vitest"
import { OPERO_PHONE_CONTEXT, OPERO_PHONE_LABEL } from "./phone-context.mjs"

describe("OPERO_PHONE_CONTEXT", () => {
  it("is an iPhone-14-sized touch phone, not a desktop pane", () => {
    expect(OPERO_PHONE_LABEL).toBe("iPhone 14 (390×844)")
    expect(OPERO_PHONE_CONTEXT.viewport).toEqual({ width: 390, height: 844 })
    expect(OPERO_PHONE_CONTEXT.deviceScaleFactor).toBe(3)
    expect(OPERO_PHONE_CONTEXT.isMobile).toBe(true)
    expect(OPERO_PHONE_CONTEXT.hasTouch).toBe(true)
    expect(OPERO_PHONE_CONTEXT.userAgent).toMatch(/iPhone/)
    expect(OPERO_PHONE_CONTEXT.userAgent).toMatch(/Mobile/)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
npx vitest run .cursor/skills/verify-opero/bin/phone-context.test.mjs
```

Expected: FAIL with cannot find module `./phone-context.mjs` (or similar).

- [ ] **Step 3: Write minimal phone context**

Create `.cursor/skills/verify-opero/bin/phone-context.mjs`:

```js
/** Fixed phone frame for every Opero verification drive. Matches design/docs/PHONE-APP.md. */
export const OPERO_PHONE_LABEL = "iPhone 14 (390×844)"

export const OPERO_PHONE_CONTEXT = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  // Chromium still runs the page; UA + flags make CSS/touch behave like a phone.
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
npx vitest run .cursor/skills/verify-opero/bin/phone-context.test.mjs
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add .cursor/skills/verify-opero/bin/phone-context.mjs .cursor/skills/verify-opero/bin/phone-context.test.mjs
git commit -m "$(cat <<'EOF'
test: add phone context for verification drives

EOF
)"
```

---

### Task 2: Wire `drive.mjs` to phone context and record viewport (contract)

**Files:**
- Modify: `.cursor/skills/verify-opero/bin/drive.mjs`
- Test: doctor evidence after a local fake house (manual command below)

- [ ] **Step 1: Import phone context at top of `drive.mjs`**

Add with the other imports (no inline imports):

```js
import { OPERO_PHONE_CONTEXT, OPERO_PHONE_LABEL } from "./phone-context.mjs"
```

- [ ] **Step 2: Change `openPage` to use the phone context**

Replace the `newPage` call so it spreads the phone context (not 1280×800):

```js
async function openPage() {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ ...OPERO_PHONE_CONTEXT })
  const sent = []
  const received = []
  page.on("websocket", (ws) => {
    ws.on("framesent", (frame) => sent.push(String(frame.payload)))
    ws.on("framereceived", (frame) => {
      const text = String(frame.payload)
      if (text.includes('"type":"screen"')) {
        received.push('{"type":"screen"}')
        return
      }
      received.push(text.length > 1500 ? `${text.slice(0, 1500)}…` : text)
    })
  })
  await page.goto(pageUrl, { waitUntil: "domcontentloaded" })
  await page.getByRole("heading", { name: "Opero", level: 1 }).waitFor({ timeout: 10000 })
  await page.waitForFunction(() => {
    const text = document.querySelector("#conn-text")?.textContent ?? ""
    return text === "Live" || text === "מחובר"
  }, null, { timeout: 10000 })
  return { browser, page, sent, received }
}
```

- [ ] **Step 3: Record viewport + label on every `save`**

Update `save` so evidence always proves the phone frame was used:

```js
async function save(name, page, extra) {
  const dir = join(evidenceRoot, name)
  await mkdir(dir, { recursive: true })
  const aria = await page.locator("body").ariaSnapshot()
  await writeFile(join(dir, "aria.txt"), aria)
  await page.screenshot({ path: join(dir, "page.png"), fullPage: true })
  const snap = await readState(page)
  const size = page.viewportSize()
  const body = {
    ...snap,
    ...extra,
    phoneLabel: OPERO_PHONE_LABEL,
    viewport: size ? { width: size.width, height: size.height } : null,
  }
  await writeFile(join(dir, "state.json"), JSON.stringify(body, null, 2))
  return body
}
```

- [ ] **Step 4: Fail doctor if the page is not the phone frame**

Extend `doctorProblems`:

```js
function doctorProblems(snap) {
  const problems = []
  if (snap.title !== "Opero") problems.push("heading is not Opero")
  if (snap.conn !== "Live" && snap.conn !== "מחובר") problems.push(`connection is ${snap.conn || "blank"}`)
  if (snap.keyOverlayPresent) problems.push("key-overlay element is still in the DOM")
  if (snap.connectGrokVisible) problems.push("Connect Grok card is visible")
  if (snap.badge !== "Ready" && snap.badge !== "מוכן") problems.push(`badge is ${snap.badge || "blank"}`)
  if (!snap.viewport || snap.viewport.width !== 390 || snap.viewport.height !== 844) {
    problems.push(`viewport is not phone 390×844 (got ${JSON.stringify(snap.viewport)})`)
  }
  if (snap.phoneLabel !== OPERO_PHONE_LABEL) {
    problems.push(`phoneLabel is ${snap.phoneLabel || "blank"}`)
  }
  return problems
}
```

- [ ] **Step 5: Prove doctor on a running page**

With house + page already healthy (or start `npm run dev:fake` and `npm run dev:page`):

```bash
node .cursor/skills/verify-opero/bin/drive.mjs doctor
```

Expected: exit 0, JSON `"ok": true`. Then:

```bash
node -e "const s=require('./.cursor/skills/verify-opero/evidence/doctor/state.json'); if(s.viewport.width!==390||s.viewport.height!==844) process.exit(1); console.log(s.viewport, s.phoneLabel)"
```

Expected: `{ width: 390, height: 844 }` and `iPhone 14 (390×844)`.

If `house-shell` or `handoff` fail because the phone UI path differs (intro, Home → agent → Watch), fix **only** the drive commands’ navigation to match the phone shell already described in `docs/verification-claims.md` (Skip intro → Home → open House/Insurance agent → Watch). Do not invent a desktop fallback.

- [ ] **Step 6: Commit**

```bash
git add .cursor/skills/verify-opero/bin/drive.mjs
git commit -m "$(cat <<'EOF'
fix: drive Opero verification as a phone frame

EOF
)"
```

---

### Task 3: Update verify skill docs and stale desktop feature maps (contract)

**Files:**
- Modify: `.cursor/skills/verify-opero/SKILL.md`
- Modify: `.cursor/skills/verify-opero/features/README.md`
- Modify: `.cursor/skills/verify-opero/features/fixed-conversation-window.md`
- Modify: `.cursor/skills/verify-opero/features/plan-block-room.md`
- Modify: `.cursor/skills/verify-opero/features/house-shell.md`
- Modify: `docs/verification-claims.md` (zone: shared — may ride on this contract PR)

- [ ] **Step 1: Add a Phone drive section to `SKILL.md`**

Insert after the opening paragraph (before `## Launch`):

```markdown
## Phone frame (required)

Every drive opens the page as a phone app: **390×844**, `isMobile`, `hasTouch`, and an iPhone Mobile Safari user agent. The harness sets this in `bin/phone-context.mjs`. Do not open a desktop viewport “to see more.” Desktop Cursor tabs hide the bugs this skill exists to catch.

Evidence `state.json` must include `"viewport": { "width": 390, "height": 844 }` and `"phoneLabel": "iPhone 14 (390×844)"`. A doctor pass without that viewport is invalid.
```

In `## Drive`, add one line under the harness sentence:

```markdown
All commands use the phone frame above. There is no desktop mode flag.
```

- [ ] **Step 2: Update `features/README.md` baseline**

Under `## Baseline preconditions`, add:

```markdown
- Drives always use the phone frame (390×844, touch). See `bin/phone-context.mjs`. Do not resize to a desktop pane for verification.
```

- [ ] **Step 3: Rewrite desktop-sized steps in feature files**

In `fixed-conversation-window.md`:

- Remove sub-feature `computer-visible-wide` and `narrow-stacked` as verification targets.
- Replace drive bullets that say “Open at ~1280×800” / “beside chat” / “≤960” with the phone claims already in `docs/verification-claims.md` under **phone-only UI shell** and **Computer on phone**: one-screen phone shell, `#thread` scrolls, computer via one-tap Watch → `#full`.

In `plan-block-room.md`:

- Change “Open at ~1280×800” to “Open on the phone frame (390×844), agent Chat view.”

In `house-shell.md` **Driving it with control-ui**:

- Keep doctor.
- Document the phone path: if intro shows, Skip intro / Enter Opero Home → Home with tab bar → open House (or Insurance) agent → Chat / Watch as needed for Computer. Proof still lands under `evidence/house-shell/`.

- [ ] **Step 4: Update `docs/verification-claims.md` defaults**

Near the top (after “Before you claim done”), add:

```markdown
## Phone is the verification surface

Opero is verified as a phone app. Doctor and every drive use **390×844** with touch (`node .cursor/skills/verify-opero/bin/drive.mjs …`). A desktop browser tab is not a pass. Prefer the same frame when driving a Vercel preview via `OPERO_URL=…`.
```

Under older “fixed conversation window” / plan-block sections that still say “wide window (~1280×800)”, change “How to reach it” to the phone frame and point at the retired wide-beside-chat note already present for Computer on phone.

- [ ] **Step 5: Commit**

```bash
git add .cursor/skills/verify-opero/SKILL.md .cursor/skills/verify-opero/features/README.md .cursor/skills/verify-opero/features/fixed-conversation-window.md .cursor/skills/verify-opero/features/plan-block-room.md .cursor/skills/verify-opero/features/house-shell.md docs/verification-claims.md
git commit -m "$(cat <<'EOF'
docs: require phone frame for Opero verification

EOF
)"
```

---

### Task 4: Open the contract pull request

**Files:** only contract + shared docs from Tasks 1–3.

- [ ] **Step 1: Run lanes and the phone-context test**

```bash
npm run lanes
npx vitest run .cursor/skills/verify-opero/bin/phone-context.test.mjs
```

Expected: both exit 0. If `lanes` complains about house files, remove them from this branch.

- [ ] **Step 2: Push and open PR**

Branch from `main`. Body:

```markdown
## Class
contract

## Claims
- Every `drive.mjs` command opens Opero at 390×844 with touch and a mobile Safari user agent.
- Doctor fails unless evidence records that phone viewport and phoneLabel.
- Verify skill docs no longer treat a desktop pane as the verification surface.
```

Then stop. Do not review or merge this PR in the same session.

---

### Task 5: Verification agent always treats Opero as a phone (house)

**Files:**
- Modify: `.cursor/agents/verification-agent.md`
- Optional: `.cursor/rules/verify-after-build.mdc` (one sentence pointer only)

Depends on Task 4 landing (or at least existing on a branch that does not mix zones).

- [ ] **Step 1: Add a Phone rule to the agent**

In `.cursor/agents/verification-agent.md`, after “## Proof rules”, add:

```markdown
## Phone frame (always)

Opero is a phone app for verification. Always drive it that way, whether the URL is local `8788` or a Vercel preview.

- Prefer `node .cursor/skills/verify-opero/bin/drive.mjs …` (phone context is built in).
- If you use `control-ui` / Playwright yourself, open the page with viewport **390×844**, `isMobile: true`, `hasTouch: true`, and an iPhone Mobile Safari user agent. Same numbers as `.cursor/skills/verify-opero/bin/phone-context.mjs`.
- Do not “check desktop too” as a substitute. A pass on a wide Cursor browser tab is not a pass for the phone.
- Evidence must show the phone viewport. If `state.json` lacks `viewport.width === 390` and `viewport.height === 844`, the claim is not checked.
```

Also in “## Do this in order” step 5 (Drive the spec), append:

```markdown
Drive on the phone frame only (see Phone frame).
```

- [ ] **Step 2: Optional one-liner in `verify-after-build.mdc`**

After the sentence about handing off to the verification agent, add:

```markdown
The verification agent drives Opero as a phone (390×844). Desktop-looking Cursor tabs are not the check.
```

- [ ] **Step 3: Commit on a house-only branch**

```bash
git add .cursor/agents/verification-agent.md .cursor/rules/verify-after-build.mdc
git commit -m "$(cat <<'EOF'
docs: verification agent always drives Opero as a phone

EOF
)"
```

- [ ] **Step 4: Run lanes and open the house PR**

```bash
npm run lanes
```

Expected: exit 0 (no `verify-opero/` files on this branch).

PR body:

```markdown
## Class
behavior

## Claims
- The verification agent always drives Opero as a phone (390×844, touch), including when using control-ui.
- A wide desktop browser tab is not accepted as verification evidence.
```

Then stop. Do not review or merge in the same session.

---

## Self-review

1. **Spec coverage:** User ask = verification must scout mobile problems. Covered by phone context in the harness (Tasks 1–2), skill/claims docs (Task 3), and agent instructions (Task 5). Two-PR lane rule covered in Task 4/5.
2. **Placeholders:** None; code and commands are concrete.
3. **Type consistency:** `OPERO_PHONE_CONTEXT` / `OPERO_PHONE_LABEL` / 390×844 used everywhere; doctor checks the same numbers `save` writes.

## Out of scope

- Fixing product mobile bugs found after this lands (verification-followup owns that).
- Adding a second desktop drive mode.
- Changing socket contract JSON or DOM ids.
- Switching Playwright from Chromium to WebKit (UA + flags on Chromium are enough for layout/touch media).
