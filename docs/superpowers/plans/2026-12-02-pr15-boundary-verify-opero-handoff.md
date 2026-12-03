# PR #15 Boundary Fail — Builder Handoff Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Unblock review of page PR #15 by aligning the React phone shell with the verify-opero DOM / button contract (or updating that skill in a lanes-safe way), without touching house PR #16.

**Architecture:** Boundary failed because the page rebuild dropped or renamed verification anchors (`#conn-text`, `#ready-badge`, `#take`, `#hand`, heading `Opero`, Live/Ready strings, Pause agent / Resume agent) while `.cursor/skills/verify-opero/` stayed out of the diff. `verify-opero` is contract-zone when those names change; `npm run lanes` refuses a page+contract mix. The clean fix is a **corrected page PR** that restores the verification surface (Path A). Updating the skill for new React selectors is Path B and requires a hand merge.

**Tech Stack:** Vite + React page (`frontend/`), Playwright harness `.cursor/skills/verify-opero/bin/drive.mjs`, GitHub PR #15 (`page/opero-phone-shell-pdf`), PR #16 untouched until #15 reviews.

---

```mermaid
flowchart LR
  review[Review session] -->|boundary fail| handoff[This handoff]
  handoff --> builder[Builder on page branch]
  builder -->|Path A restore ids| pagePR[PR 15 push]
  builder -->|Path B skill update| mixed[Page plus verify-opero]
  mixed -->|lanes red| handMerge[Hand merge after review]
  pagePR --> rereview[Fresh review session]
  handMerge --> rereview
  rereview -->|pass| verify[Verification drive]
  verify -->|pass| pr16[Then review PR 16]
```

## Failure record (do not re-litigate)

| Check | Result |
|------|--------|
| Frontend tests | Pass (167) |
| Boundary | **Fail** |
| Verification | Not run |
| `review-pass` | Failure on `83c7ac9…` — description: `Boundary fail: DOM ids/button names changed without verify-opero` |
| `verify-pass` | Not posted |
| PR #16 | Untouched (merge order) |

**Boundary rule:** A DOM id or verification button name changes without `.cursor/skills/verify-opero/` in the same diff → fail.

**Lanes rule:** `.cursor/skills/verify-opero/**` is `contract`. A feature (page) diff that also edits it fails with: `A feature diff edits the socket contract.`

## File structure (Path A — recommended)

| File | Responsibility |
|------|----------------|
| `frontend/src/screens/Home.tsx` | Expose `#conn-text` with doctor strings `Live` / `מחובר`; keep visual LIVE pill if desired via separate visible text |
| `frontend/src/components/marks/Wordmark.tsx` (or Home header) | Level-1 accessible name `Opero` for doctor (`getByRole('heading', { name: 'Opero', level: 1 })`) |
| `frontend/src/screens/Chat.tsx` (or shell) | `#ready-badge` text `Ready` / `מוכן`; Mission `h2`; keep `#thread` |
| `frontend/src/screens/Computer.tsx` | `#take` / `#hand` with accessible names `Pause agent` / `Resume agent` (and Hebrew pair); open path that replaces `Watch full screen`; keep `#screen`, `#full`; `#driver-hint` for handoff |
| `frontend/src/i18n/catalog.ts` | Only if catalog keys must match harness names; prefer hard verification ids/names on elements over rewriting the whole PDF copy |
| Page unit tests under `frontend/src/**/*.test.tsx` | Assert the verification anchors exist |

Do **not** edit: `src/`, root `test/`, `vercel.json`, PR #16 branch, `frontend/socket-contract.json`, or (on Path A) `.cursor/skills/verify-opero/`.

## Inventory: harness vs PR #15 head

`drive.mjs` still reads:

| Anchor / name | Harness expectation | PR #15 React today |
|---------------|---------------------|--------------------|
| `h1` Opero | `getByRole('heading', { name: 'Opero', level: 1 })` | Wordmark shows `PERO`; home `h1` is greeting copy |
| `#conn-text` | `Live` or `מחובר` | Status span `LIVE` / `Offline` / `לא מחובר` — no id |
| `#ready-badge` | `Ready` or `מוכן` | Missing |
| `#key-overlay` | Must be absent | Absent (OK) |
| `#mission`, `#send` | Present | Present on Composer |
| `#thread` | Present | Present on Chat |
| `#screen`, `#full` | Present | Present on Computer |
| `#take` / `#hand` | Button text used for exact click | `data-testid` take-over / give-back; copy `Take over` / `Give back to Opero` |
| `Pause agent` / `Resume agent` | Role names for handoff | Missing |
| `Watch full screen` | Opens computer before pause | `Watch` / mission watch — different name |
| `#driver-hint` | Handoff hint cycle | Missing |

---

### Task 1: Choose Path A or Path B (builder decision, then stick)

**Files:** none yet

- [ ] **Step 1: Decide**

**Path A (recommended):** Corrected **page-only** PR #15 — restore verification DOM ids and button accessible names on the React shell (sr-only / visually hidden where PDF chrome must stay). `lanes` stays green. Boundary can pass. Then a fresh session re-reviews #15 and drives verification.

**Path B:** Update `.cursor/skills/verify-opero/` for the new React selectors **and** keep the page changes. That mixes page + contract → `npm run lanes` fails. Only valid if the team will **hand-merge** after a fresh review (same exception as rules PRs). Do not open a separate contract-only skill PR first hoping #15 boundary will pass — boundary requires verify-opero **in the same page diff** when ids change.

- [ ] **Step 2: Record the choice in the PR body** under Summary (one sentence). Do not change Class away from `behavior` on Path A.

- [ ] **Step 3: Commit nothing yet** — proceed to Task 2 (A) or Task 3 (B).

---

### Task 2 (Path A): Restore verification anchors on the page

**Files:**
- Modify: `frontend/src/screens/Home.tsx`
- Modify: `frontend/src/components/marks/Wordmark.tsx` (or Home header only)
- Modify: `frontend/src/screens/Chat.tsx`
- Modify: `frontend/src/screens/Computer.tsx`
- Modify: matching `*.test.tsx` files
- Optional: `frontend/src/i18n/catalog.ts` only for harness-facing accessible names

- [ ] **Step 1: Write failing tests for doctor anchors**

In `frontend/src/screens/Home.test.tsx` (extend existing fixture render):

```tsx
it("exposes #conn-text Live when connection is live", () => {
  // render Home with connection: "live"
  expect(document.querySelector("#conn-text")?.textContent).toBe("Live")
})

it("exposes an Opero level-1 heading", () => {
  expect(
    document.querySelector("h1, [role='heading'][aria-level='1']")
      // prefer getByRole in RTL:
  )
  // RTL: expect(screen.getByRole("heading", { name: "Opero", level: 1 })).toBeTruthy()
})
```

In Chat test:

```tsx
it("exposes #ready-badge Ready", () => {
  expect(document.querySelector("#ready-badge")?.textContent).toBe("Ready")
})
```

In Computer test:

```tsx
it("exposes #take Pause agent and #hand Resume agent", () => {
  // render computer overlay open with agent driving, then user driving
  expect(document.querySelector("#take")?.textContent).toMatch(/Pause agent/)
  expect(document.querySelector("#hand")?.textContent).toMatch(/Resume agent/)
})
```

- [ ] **Step 2: Run tests — expect FAIL**

```bash
npm test --prefix frontend -- Home.test.tsx Chat.test.tsx Computer.test.tsx
```

Expected: FAIL on missing `#conn-text` / `#ready-badge` / `#take` / Opero heading.

- [ ] **Step 3: Minimal Home + Wordmark hooks**

Keep the visible PDF status pill (`LIVE`) if product wants it. Add a verification node doctor can read:

```tsx
{/* verification contract — doctor reads #conn-text */}
<span id="conn-text" className="sr-only">
  {live ? "Live" : "Offline"}
</span>
```

For Hebrew UI, when locale is `he`, `#conn-text` must be `מחובר` when live (harness accepts only `Live` | `מחובר`).

Add an `h1` named Opero (visible brand or sr-only):

```tsx
<h1 className="sr-only">Opero</h1>
```

Do not remove the Wordmark `PERO` visual.

- [ ] **Step 4: Minimal Chat `#ready-badge`**

```tsx
<span id="ready-badge" className="sr-only" aria-hidden="true">
  Ready
</span>
```

When locale is `he`, text is `מוכן`. Ensure Mission `h2` remains findable (`getByRole('heading', { name: 'Mission', level: 2 })` or localized equivalent house-shell waits on). Keep `id="thread"`.

- [ ] **Step 5: Minimal Computer take/hand + watch + hint**

Map existing take-over / give-back controls to verification contract without ripping the PDF layout:

```tsx
<button
  type="button"
  id="take"
  data-testid="computer-take-over"
  /* visible label may stay PDF "Take over" in a child; harness also uses role name */
  aria-label="Pause agent"
>
  …
</button>
<button
  type="button"
  id="hand"
  hidden={/* when not user-driving */}
  data-testid="computer-give-back"
  aria-label="Resume agent"
>
  …
</button>
```

`drive.mjs` handoff clicks by **exact button name** from `#take` / `#hand` **textContent**, not aria-label. So the **accessible text content** (or the labeled string `textContent` reads) must be exactly `Pause agent` / `Resume agent` (or Hebrew `השהיית הסוכן` / `המשך הסוכן`). Prefer putting that string in the button text (PDF marketing copy can live elsewhere), e.g.:

```tsx
<button type="button" id="take" data-testid="computer-take-over">
  Pause agent
</button>
```

Provide a control matching `/Watch full screen|צפייה במסך מלא/` that opens `#full` (or ensure Computer route is open so handoff can find Pause). Add:

```tsx
<p id="driver-hint" className="sr-only">{hintText}</p>
```

where `hintText` changes when user vs Opero drives (handoff waits for hint change).

Keep `id="screen"` and `id="full"`.

- [ ] **Step 6: Re-run page tests**

```bash
npm test --prefix frontend
```

Expected: PASS (167 or higher if tests added).

- [ ] **Step 7: Local doctor smoke (optional but strong)**

```bash
npm run lanes
# with page on 8788 and house on 8787:
node .cursor/skills/verify-opero/bin/drive.mjs doctor
```

Expected: `ok: true`. If doctor fails, fix anchors before push — do not expect the review session to invent selectors.

- [ ] **Step 8: Commit and push to `page/opero-phone-shell-pdf`**

```bash
git add frontend/src/screens/Home.tsx frontend/src/screens/Home.test.tsx \
  frontend/src/screens/Chat.tsx frontend/src/screens/Chat.test.tsx \
  frontend/src/screens/Computer.tsx frontend/src/screens/Computer.test.tsx \
  frontend/src/components/marks/Wordmark.tsx
# add any other files actually touched
git commit -m "$(cat <<'EOF'
fix(page): restore verify-opero DOM anchors for boundary

EOF
)"
git push
```

Do not edit `.cursor/skills/verify-opero/`. Do not touch PR #16.

---

### Task 3 (Path B only): Update verify-opero with the page — hand-merge path

**Files:**
- Modify: `.cursor/skills/verify-opero/bin/drive.mjs`
- Modify: `.cursor/skills/verify-opero/SKILL.md` and affected `features/*.md`
- Modify: same page files as needed so new selectors exist

Skip this task entirely if Path A was chosen.

- [ ] **Step 1: Point `drive.mjs` at React selectors**

Replace `#conn-text` reads with the live status control you will keep (e.g. `[data-testid="home-screen"] .home__status` or a dedicated `data-testid="conn-text"`). Accept `LIVE` / new Hebrew offline string if that is the product copy. Replace `#take`/`#hand` with `data-testid="computer-take-over"` / `computer-give-back`. Replace `PAUSE_NAME` / `WATCH_NAME` with the real accessible names. Replace Opero `h1` wait with the Wordmark/heading the page actually exposes. Keep doctor requiring no `#key-overlay`.

- [ ] **Step 2: Update feature docs** that name `#conn-text`, `#ready-badge`, Pause agent, Watch full screen.

- [ ] **Step 3: Run**

```bash
npm test --prefix frontend
npm run lanes
```

Expected: **lanes FAIL** (page + contract). Document that in the PR body. Fresh review may still boundary-pass because verify-opero is in the diff; merge is **by hand** after `review-pass` / drive — do not enable auto-merge until lanes is waived or the PR is split (splitting cannot satisfy same-diff boundary — do not split).

- [ ] **Step 4: Commit and push** both page and verify-opero files together.

---

### Task 4: Stop for fresh review (builder must not self-review)

**Files:** none

- [ ] **Step 1: Confirm CI** `lanes` + `test` on the new head SHA (Path A: both green. Path B: lanes red expected).

- [ ] **Step 2: Comment on PR #15** that the boundary fail is addressed and a **fresh local session** should re-run review → verify on #15, then #16. Do not post `review-pass` / `verify-pass` from the builder session. Do not merge.

- [ ] **Step 3: Leave PR #16 alone** until #15 has `review-pass` success (and drive when required).

---

## Review session checklist (after builder push — different session)

1. `gh pr view 15` — new head SHA ≠ `83c7ac9…`
2. `npm test --prefix frontend` (and `npm test` if contract files present)
3. Boundary reviewer on the new diff
4. On pass + class `drive`: verification agent with PR claims
5. Post `review-pass` / `verify-pass` per `.cursor/agents/review-session.md`
6. Only then: same flow for PR #16

## Self-review (plan author)

1. **Spec coverage:** Boundary fail, lanes constraint, Path A and B, no #16 edits, no self-review/merge — covered.
2. **Placeholders:** None; selectors and commands are concrete.
3. **Type consistency:** Ids `#conn-text`, `#ready-badge`, `#take`, `#hand`, `#driver-hint`, `#screen`, `#full`, `#thread`, `#mission`, `#send` match `drive.mjs`.
