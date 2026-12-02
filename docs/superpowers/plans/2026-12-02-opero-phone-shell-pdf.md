---
name: PDF phone shell React
overview: "PDF-perfect rebuild of the Opero phone page (Vite + React + TS). PDF is the only design SoT. Subagent-driven-development: one implementer per task using executing-plans + frontend-design + TDD; spec review against PDF § checklists, then code-quality review. Page-only waves after a tiny house Vercel wire."
todos:
  - id: wave-0-scaffold
    content: "0.1 Scaffold Vite+React+TS; move legacy aside"
    status: pending
  - id: wave-0-tokens
    content: "0.2 Tokens, glass (.lg/.lgd/.lgx/.lgn/.lgnx), motion, layers, amber-text"
    status: pending
  - id: wave-0-icons-i18n
    content: "0.3 Icons §11, marks §1.9, catalog §10 (natural HE), style-guide"
    status: pending
  - id: wave-0b-vm
    content: "0b VM types §8.2, fixtures §12, pending §9.1, adapters"
    status: pending
  - id: wave-h-vercel
    content: "H House PR: vercel.json build → frontend/dist + root dev:page"
    status: pending
  - id: wave-1-shell
    content: "1 Shell, Ambient §1.6, bottom fade, router, Dock §3.1 exact"
    status: pending
  - id: wave-2-composer
    content: "2 Composer + FileChip + VoiceRecorder §3.2 §9.3 + demos"
    status: pending
  - id: wave-3-home
    content: "3 Home §4.1 Needs/Now/Activity pixel + edges §14"
    status: pending
  - id: wave-4-chat
    content: "4 Chat empty+thread §4.2–4.3 cards/strip/sign-in restyle"
    status: pending
  - id: wave-5-computer
    content: "5 Computer §4.4 §9.2 island/idle/plan/signin + timers"
    status: pending
  - id: wave-6-integrate
    content: "6 Live socket, Intro/Vault/Account port, keyboard visualViewport"
    status: pending
  - id: wave-7-qa
    content: "7 §6 checklist, §14 edges, §16 QA, PR claims, verify handoff"
    status: pending
isProject: false
---

# Opero phone shell (PDF) — Implementation Plan

> **For the controller:** REQUIRED SUB-SKILL: **subagent-driven-development**. Fresh implementer per task; paste the **full task text** (never make the subagent read this file). After each task: (1) PDF **spec-compliance** review using that task’s checklist, (2) **code-quality** review. Fix loops until both pass. Then next task.
>
> **For each implementer:** REQUIRED skills: **executing-plans** (steps exactly, TDD, commit), **frontend-design** (pixel fidelity to PDF — Opero navy/mint glass, not generic AI chrome), **test-driven-development**.
>
> **Design source of truth (non-negotiable):** the uploaded PDF *Opero app — Front-end build prompt* (all sections §0–§17). Match it **exactly**: colours, radii, type roles, measurements, glass inventory, state machines, copy keys, icon paths, z-index, edge states. If code and PDF disagree, **PDF wins**.
>
> **Superseded:** [`docs/superpowers/specs/2026-12-02-control-chat-shell-design.md`](docs/superpowers/specs/2026-12-02-control-chat-shell-design.md) dock/IA (Vault-next-to-Home / Settings-in-dock) — **do not implement that dock**. [`docs/superpowers/plans/2026-12-02-control-chat-shell.md`](docs/superpowers/plans/2026-12-02-control-chat-shell.md) — replace on disk with this plan at `docs/superpowers/plans/2026-12-02-opero-phone-shell-pdf.md` when execution starts.
>
> **Pixel reference mocks (read-only):** PDF §17 names `Main.dc.html`, `Chat.dc.html`, `ChatThread.dc.html`, `Dock.dc.html`, `Composer.dc.html`, `Computer*.dc.html`. Prefer those if present in the handoff zip; otherwise use PDF measurements. Repo [`design/design-source/`](design/design-source/) holds older phone mocks — useful for intuition, **not** overrides of the PDF.

```mermaid
flowchart TB
  pdf[PDF design SoT] --> scaffold[Wave 0 scaffold tokens icons]
  scaffold --> adapters[Wave 0b VM fixtures adapters]
  adapters --> houseWire[Wave H house Vercel]
  houseWire --> shell[Wave 1 Shell Dock]
  shell --> composer[Wave 2 Composer]
  composer --> home[Wave 3 Home]
  composer --> chat[Wave 4 Chat]
  composer --> computer[Wave 5 Computer]
  home --> live[Wave 6 live + ports]
  chat --> live
  computer --> live
  live --> qa[Wave 7 PDF section 6 and 16 QA]
```

**Goal:** Phone-first PWA page that is visually and behaviorally indistinguishable from the PDF at 390×844 (fluid width; never hard-code 390): Dock Home·Computer·Orb·Vault·Profile, sparse Home, Chat empty+running, Composer attach/mic, Computer watch/plan/control/signin — existing house behavior preserved; **no new socket types**.

**Architecture:** Vite + React 19 + TypeScript in `frontend/`. Frozen props/VMs from PDF §8. Fixtures (§12) until Wave 6. Transports ported from `connection.mjs` / `http-connection.mjs`. Preserve verify DOM ids via `id` props: `#tab-bar`, `#thread`, `#composer`, `#mission`, `#send`, `#full`, `#screen`.

**Tech (locked):** Vite + React + TS (not Next — client PWA + hash routes + house WS). Shared CSS for tokens/glass/motion (not CSS-in-JS inventing new values). Vitest + Testing Library. **Never edit** `socket-contract.json` / `CONTRACT.md` / `contract.mjs` in feature PRs.

---

## PDF fidelity law (every implementer + every reviewer)

1. **No invented design.** No colour, radius, shadow, duration, spacing, or string except from PDF §1 / §10 / tokens file. Missing token → escalate to Wave 0 owner / controller; do not improvise.
2. **Logical CSS only** (`inset-inline-*`, `margin-inline-*`, `padding-inline-*`). Mirror layout + chevrons in RTL. **Do not mirror:** logo/wordmark, LIVE badge, media controls. Wrap amounts and hosts in `<bdi>`.
3. **Glass inventory (§1.5) — use `.lg` / `.lgd` / navy glass; never solid fill on these:** dock, composer, file chip, ready-prompt chips, Home LIVE pill, Needs card, Activity card, mission card, approval card, status strip, computer floating controls (close, island, step row, keyboard, plan sheet), Take over / Give back. **Not glass:** Now card (solid navy), user bubbles (solid navy), agent stream surface.
4. **Mint is signal only** — never body text on light. Contrast ≥ 4.5:1 for text.
5. **Tap targets ≥ 44×44.** Icon-only → `aria-label` from §10.
6. **`prefers-reduced-motion: reduce`** kills pulse-dot, orb-dot, needs-glow, cursor-drift, wave-bar, sheet slide, island width anim, hand-over spin (instant colour swap).
7. **≤ 8 `backdrop-filter` nodes on screen.** No backdrop-filter on scrolling list rows. `@supports` fallbacks: light `rgba(255,255,255,.92)`, dark `rgba(30,38,56,.92)`.
8. **Sentence case. No emoji.** Agent = “I”; product = “Opero”. Keep “Opero” and “LIVE” Latin inside Hebrew.
9. **Component DoD (PDF §0.1):** demo page shows every §9 state in EN + HE (RTL) + reduced motion; matches canvas ±2px positions; exact colours/radii/type; no layout shift between states; no console errors.
10. **Workstream file ownership:** an implementer edits only files listed on their task. Shared contract change (§8 shapes) needs controller approval.

---

## Discovery answers (PDF §15 — locked)

| # | Answer |
|---|---|
| 1 | Rebuild with **Vite + React + TS**. Tokens live in `frontend/src/styles/tokens.css` (replace inline `:root` in legacy HTML). |
| 2 | Socket: `connection.mjs` / `http-connection.mjs`. Page→house: `mission`, `credential_save`, `credential_skip`, `driver`, `click`, `scroll`, `type`, `press`, vault_* . House→page: `thread`, `message`, `thinking`, `question`, `credential_request`, `screen`, `driver`, `plan`/`status` as today. **No `passwordOnScreen` field in contract today.** |
| 3 | Upload: none. Voice: none. UI + `NotImplementedError` adapters; PR claims must say so. |
| 4 | Stream: JPEG base64 `screen` on `<img id="screen">`. Native house viewport **1280×800**. PDF wants phone-mirrored 1:1 — **UI object-fits / covers the phone stage**; do **not** change house viewport in this work (would be house/contract). |
| 5 | Inbound `driver` can change controller; UI uses same transitions as buttons. |
| 6 | Close while user drives → confirm dialog (§9.2 / `computer.closeConfirm`). |
| 7 | Hebrew agent first person: **masculine**. |
| 8 | Files: max 5, 15MB, `.pdf,.jpg,.jpeg,.png,.heic`. Voice max 60s (UI). |
| 9 | `#vault`, `#account` stay on dock. |

**`passwordOnScreen` bridge (no new socket):** Adapter sets `passwordOnScreen=true` when a `credential_request` is active **or** fixture says so. Fixtures cover signin QA. Never render stream/thumbnails when true (§14). A future contract field can replace this heuristic — out of this plan’s feature PRs.

---

## Frozen contracts (PDF §8 — copy into `frontend/src/vm/types.ts` + component props)

Implementers must not rename fields. Extra optional UI-only fields need controller approval.

```ts
type Tone = 'light' | 'dark'
type DockSlot = 'home' | 'computer' | 'chat' | 'vault' | 'profile'
type IconName =
  | 'home' | 'computer' | 'vault' | 'profile' | 'plus' | 'mic' | 'send' | 'close'
  | 'chevron-down' | 'chevron-up' | 'chevron-end' | 'check' | 'list-check' | 'calendar'
  | 'shield' | 'check-circle' | 'clock' | 'hand' | 'keyboard' | 'lock' | 'document'
  | 'expand' | 'agent-cursor'

interface DockProps { active: DockSlot; pending: boolean; onNavigate(slot: DockSlot): void }
interface ComposerProps {
  tone: Tone
  placeholder: string
  disabled?: boolean
  onSend(input: { text: string; files: File[] }): void
  onVoice?(input: { blob: Blob; durationMs: number }): void
  maxFiles?: number // default 5
  accept?: string   // default ".pdf,.jpg,.jpeg,.png,.heic"
}
interface PromptChipProps { icon: IconName; label: string; badge?: number; onPress(): void }
interface NeedsCardProps { item: PendingItem; onReview(id: string): void; onNotNow(id: string): void }
interface NowCardProps { mission: MissionVM; onWatch(): void }
interface ComputerThumbProps { streamSrc?: MediaStream | string; hidden?: boolean; size: 'card' | 'mini'; onPress(): void }
interface ActivityListProps { today: ActivityItem[]; next?: ScheduledItem; defaultOpen?: boolean }
interface AttachmentVM { name: string; sizeBytes: number }
interface VoiceVM { durationMs: number }
interface UserBubbleProps { text: string; attachments?: AttachmentVM[]; voice?: VoiceVM }
interface AgentMessageProps { text: string; thinking?: boolean }
interface MissionCardProps { mission: MissionVM; onWatch(): void }
interface ApprovalCardProps { item: PendingItem; onApprove(id: string): void; onDecline(id: string): void }
interface StatusStripProps { mission: MissionVM; onWatch(): void }
type RemoteInput =
  | { kind: 'click'; x: number; y: number }
  | { kind: 'scroll'; dx: number; dy: number }
  | { kind: 'type'; text: string }
  | { kind: 'press'; key: string }
interface ComputerScreenProps {
  vm: ComputerVM
  onClose(): void
  onTakeOver(): void
  onGiveBack(): void
  onRemoteInput(e: RemoteInput): void
  onPlanMessage(input: { text: string; files: File[]; voice?: Blob }): void
  onGoalEdit(goal: string): void
}

interface PendingItem {
  id: string; title: string; detail: string; savingText?: string
  createdAt: string; source: 'agent_question' | 'insurance_ok' | 'house_ok'
}
interface MissionStep { text: string; status: 'done' | 'current' | 'todo' }
interface MissionVM {
  id: string; title: string; summary?: string; goal: string
  steps: MissionStep[]; currentIndex: number
  status: 'running' | 'waiting' | 'done' | 'failed'; host?: string
}
interface ActivityItem { time: string; text: string }
interface ScheduledItem { title: string; when: string }
interface HomeVM {
  userName: string; connection: 'live' | 'offline'
  pending: PendingItem[]; mission?: MissionVM; today: ActivityItem[]; next?: ScheduledItem
}
interface ComputerVM {
  controller: 'opero' | 'user'
  passwordOnScreen: boolean
  streamSrc?: MediaStream | string
  streamState: 'connecting' | 'live' | 'lost'
  mission: MissionVM
}
```

---

## Token + type checklist (PDF §1 — Task 0.2 must include every row)

**Colour CSS vars:** `--navy #293754`, `--navy-hover #1A2440`, `--mint #09C8B8`, `--mint-light #5CE1D4`, `--good-text #0B6B63`, `--good-tint #E6F7F5`, `--bg #F5F7FA`, `--surface #FFFFFF`, `--border-strong #D5DBE4`, `--text-2 #4A5672`, `--text-3 #5E6A82`, `--on-navy-2 #B9C3D6`, `--face #000000`, `--stage #0B111D`, `--stage-2 #121A2A`, `--stage-chrome #1A2233`, `--stage-text-2 #AAB4C8`, `--tint-navy-7 rgba(41,55,84,0.07)`, `--tint-navy-8 rgba(41,55,84,0.08)`, **`--amber-text #FFD59A`** (§14 waiting eyebrow).

**Type roles (Latin):** display-m 32/1.08/800 Inter Tight −0.025em; wordmark 25/1/800 −0.02em; title-card 19/1.28/700; title-s Home 17/1.3/700, chat 16/1.35/700; body-lg 17/1.4; chat 15.5/1.45; body 15/1.45; small 14/1.4; label 13/1.4; eyebrow 12/1.3/600 tracking 0.08em UPPERCASE (LIVE at 11.5); input 16/400.

**Hebrew overrides:** Heebo; display 34/1.1/800 no negative tracking; chat 16.5; input 17; eyebrows no uppercase, no letter-spacing, weight 700.

**Radii:** pill 999; hero 24; card 20; card-s 16; frame 22; sheet 28 (plan sheet PDF also says radius 32 on floating card — **use 32 for plan sheet container**, sheet token 28 for top corners if split); tile 12; chip-file 14.

**Motion names:** `pulse-dot` 2s; `orb-dot` 2s; `needs-glow` 2.8s; `cursor-drift` 3.2s; `wave-bar` 1s stagger 0.07s; `sheet` .35s cubic-bezier(.2,.8,.2,1); `chevron` .2s.

**Z-index (§13):** ambient −1 · content 0 · fades 5 · in-screen floats 10 · dock 20 · sheets 30 · computer 100 · computer controls 110 · plan sheet 120 · toasts 200.

**Safe area:** design “top 58” = `env(safe-area-inset-top) + 11px`; “top 54” = `+ 7px`; bottom design 34 = `env(safe-area-inset-bottom)`.

---

## Layout contracts (pixel — fluid, not fixed 390)

### Dock (§3.1)
- `inset-inline: 16px`; `bottom: calc(env(safe-area-inset-bottom) - 12px)`
- Bar 64px tall, pill, `.lg`, shadow `0 12px 32px rgba(41,55,84,.16)`
- Grid `1fr 1fr 2fr 1fr 1fr`, padding-inline 6px
- **Order LTR:** Home · Computer · Orb · Vault · Profile (mirror in RTL)
- Side slots 48×48; active = navy filled icon + `--tint-navy-8` bg; inactive = `--text-3`
- Orb 66×66, `margin-top: -18px`, navy, 3px white border; glow default `0 0 0 5px rgba(9,200,184,.10), 0 8px 22px rgba(9,200,184,.30)`; chat-active stronger `.18` / `.50`
- Pending dot 15×15 mint, 2.5px white border, top −1 / inline-end −1, `orb-dot` pulse
- Behind dock: fade height 104–150px, gradient to `--bg`, pointer-events none
- Hide on Intro and Computer overlay

### Chat bottom stack (§13)
From bottom: dock (64 + 8 rise) at safe-bottom−12 → **16px gap** → composer 54h → **10px gap** → status strip 40h (if visible). Thread ends 12px above top-most bottom chrome. Recompute when strip hides.
- Composer bottom ≈ 112 in design frame; strip ≈ 176; prompts (empty) ≈ 184 above bottom.

### Home (§4.1)
Scroll: `padding: calc(safe-top + 11px) 16px 150px`; gap 16. Ambient on. Dock `active=home`.
1. Header 44h: Wordmark + LIVE/Offline pill (`.lg`, 30h)
2. Greeting + headline (display-m)
3. NeedsCard (≤1) → 4. NowCard (if mission) → 5. ActivityList

### Chat empty (§4.2)
Header centered Opero + Live. Hero ~top 210: 76px avatar + greeting + `chat.ask`. Three PromptChips. Composer `composer.mission`.

### Chat running (§4.3)
Top fade under header. Thread `column-reverse`, padding `20px 16px 8px`, gap 14; between header (~102) and strip. StatusStrip + Composer `composer.reply`.

### Computer (§4.4)
Full-bleed stream (no device frame). Controls `.lg` float. Idle after 3s → `.lgx` / `.lgnx`, opacity .5, scale .96. Island 44h pill; expanded ~232px / collapsed 44; mint=Opero, white=you; spin on hand-over .75s. Plan sheet inset 8, height 420, radius 32, slide 115%→0. Signin: blur 18 + veil + lock card; Take over disabled.

---

## State machines (implement exactly — PDF §9)

**§9.1 Pending:** `none → shown` (Home: card on, orb off; else orb on) → `dismissedOnHome` via Not now (orb on everywhere) → `none` on approve/decline/answered. Newest card only; headline counts all; chip badge = count; Not now session-scoped; new item restores card.

**§9.2 Computer:** `watch ↔ plan` (step row / handle); `watch ↔ control` (Take over / Give back); any + `passwordOnScreen` → `signin` (Take over disabled, stream hidden); leave signin → previous. Shared 3s timer rules as PDF. Escape/× close; if control → confirm.

**§9.3 Composer:** empty/hasText/hasFiles/recording/sending; mic↔send↔stop; 60s auto-send; disabled hides send, mic at 40% opacity.

**§9.4 Activity:** default collapsed; Chat “today” prompt opens Home with `defaultOpen=true`; not persisted across visits.

---

## Natural Hebrew (§10)

PDF HE column is often **display-reversed**. Catalog must use **natural Hebrew word order**, plural address, masculine agent. Examples (EN key → HE):

- `home.headline.clear` → `הכול מסודר.`
- `home.headline.one` → `דבר אחד מחכה לכם.`
- `home.headline.many` → `{n} דברים מחכים לכם.`
- `status.offline` → `לא מחובר`
- `chat.ask` → `במה לטפל?`
- `prompt.insurance` → `לבדוק את הביטוחים שלי`
- Keep `Opero` / `LIVE` Latin.

Controller/spec reviewer rejects reversed paste strings.

---

## File ownership by wave

| Wave | Owns (only) |
|---|---|
| 0 | `frontend/vite.config.ts`, `tsconfig*`, `src/main.tsx`, `src/styles/*`, `src/components/Icon.tsx`, `src/components/marks/*`, `src/i18n/*`, `src/hooks/useReducedMotion.ts`, `src/dev/StyleGuide.tsx` |
| 0b | `frontend/src/vm/**` |
| H | `vercel.json`, root `package.json` only |
| 1 | `frontend/src/shell/**`, `frontend/src/components/Dock.tsx` |
| 2 | `frontend/src/components/Composer.tsx`, `FileChip.tsx`, `VoiceRecorder.tsx`, composer demos |
| 3 | `frontend/src/screens/Home.tsx`, `NeedsCard.tsx`, `NowCard.tsx`, `ComputerThumb.tsx`, `ActivityList.tsx` |
| 4 | `frontend/src/screens/Chat.tsx`, `PromptChip.tsx`, `UserBubble.tsx`, `AgentMessage.tsx`, `MissionCard.tsx`, `ApprovalCard.tsx`, `StatusStrip.tsx`, sign-in restyle wrapper |
| 5 | `frontend/src/screens/Computer.tsx`, `ControlIsland.tsx`, `PlanSheet.tsx`, `useIdleFade.ts`, `useComputerMachine.ts` |
| 6 | `frontend/src/lib/**`, `HouseProvider.tsx`, `Intro.tsx`, `Vault.tsx`, `Account.tsx`, SW/manifest, delete legacy |
| 7 | `frontend/test/qa/**` only (+ PR body); fixes filed back to owning wave |

---

## Controller protocol

1. Git worktree off `main` per wave branch.
2. One implementer at a time for overlapping files. After Wave 2 merges to the integration branch, Waves 3/4/5 may proceed **sequentially** (preferred) or with strict file-ownership parallel if controller guarantees no shared edits.
3. Every component task ships a **demo route** under `#dev/<name>` showing required states.
4. Spec reviewer checklist = that task’s “PDF review” bullets + fidelity law. Fail on missing measurement, wrong dock order, invented colour, or skipped edge.
5. After each wave: `npm test --prefix frontend`, `npm run lanes`, open **one** PR (page or house), stop — no self-merge.

**PR order:** Wave 0 page → Wave 0b page (or same branch) → Wave H house → Waves 1–7 page PRs (may batch 1+2, 3, 4, 5, 6, 7).

---

### Task 0.1 — Scaffold Vite + React + TS

**Files:** `frontend/package.json`, `vite.config.ts`, `tsconfig*.json`, `index.html` (Vite `#root`), `src/main.tsx`, `src/App.tsx`; move current app to `frontend/legacy/` temporarily.

- [ ] Failing test `App.test.tsx` finds “Opero”.
- [ ] Scripts: `dev` vite `:8788` host `127.0.0.1`; `build`; `preview`; `test` vitest+jsdom.
- [ ] Commit `chore(page): scaffold vite react typescript`.

---

### Task 0.2 — Tokens, glass, motion, layers

**Files:** `src/styles/tokens.css`, `glass.css` (`.lg` `.lgd` `.lgx` `.lgn` `.lgnx` exact PDF gradients/shadows/mask rim), `motion.css`, `layers.css`; `useReducedMotion.ts` + test.

- [ ] Unit test: every colour token hex from checklist present in CSS.
- [ ] Unit test: reduced motion media disables animation classes.
- [ ] Commit `feat(page): pdf design tokens glass and motion`.

**PDF review:** §1.1–1.7, §13 z-index, amber-text present.

---

### Task 0.3 — Icons, marks, i18n, style-guide

**Files:** `Icon.tsx` (every §11 path, stroke 1.8 unless noted; active home filled); `OperoOrb.tsx` (66 mark geometry §1.9); `Wordmark.tsx` (mark 28 + PERO, always LTR); `AgentAvatar.tsx` (76 / 28 / 20); `catalog.ts` all §10 keys EN+natural HE; `I18nProvider.tsx`; `dev/StyleGuide.tsx` route `#dev/tokens` — **every** token swatch, **every** glass variant, **every** icon, EN↔HE toggle, reduced-motion toggle.

- [ ] Catalog key parity test; Icon snapshot/smoke for all names.
- [ ] Commit `feat(page): icons marks catalog and style guide`.

**PDF review:** §1.8–1.9, §10, §11; style-guide DoD from §0.1.

---

### Task 0b.1 — Types, fixtures, pending machine

**Files:** `vm/types.ts` (frozen §8); `vm/fixtures.ts` (exact §12 JSON + all variants: no pending, 3 pending, no mission, offline, empty today, long title, Hebrew); `vm/pendingMachine.ts` + fake tests for §9.1.

- [ ] Commit `feat(page): view models fixtures pending machine`.

---

### Task 0b.2 — Adapters

**Files:** `vm/adapters/home.ts`, `chat.ts`, `computer.ts`, `useHomeVM.ts`, `useChatVM.ts`, `useComputerVM.ts`, `usePending.ts`. Fixtures mode default until Wave 6. Map existing messages only; `next` omit/hide if unknown; `passwordOnScreen` via credential heuristic above.

- [ ] Tests with sample frames → typed VMs.
- [ ] Commit `feat(page): socket view-model adapters`.

---

### Task H1 — House Vercel wire

**Files:** `vercel.json` (`buildCommand`: `npm run build --prefix frontend`, `outputDirectory`: `frontend/dist`); root `package.json` `dev:page` → `npm run dev --prefix frontend`. **House-only PR.**

- [ ] `npm run lanes` pass. Commit. Open house PR. Stop.

---

### Task 1.1 — AppShell, Ambient, router, bottom fade

**Files:** `shell/router.ts` — `#home` `#chat` `#vault` `#account` `#intro`; computer = overlay store not hash; legacy `#house`/`#insurance` → `replace(#chat)`; post-intro → `#chat`; `Ambient.tsx` three blobs exact §1.6 sizes/positions/colours/blurs (percentage/relative so fluid); `AppShell.tsx` width 320–430, center 430 above 600px; bottom fade; safe-area helpers.

- [ ] Router + Ambient tests.
- [ ] Commit `feat(page): app shell ambient router`.

**PDF review:** §1.6, §2, §13 width/safe-area.

---

### Task 1.2 — Dock

**Files:** `components/Dock.tsx` — `DockProps`; `id="tab-bar"`; layout contract above; `onNavigate('computer')` opens overlay; pending from `usePending`; demos `#dev/dock` for active×pending×RTL.

- [ ] Tests: LTR order Home,Computer,Orb,Vault,Profile; RTL mirrored; pending aria `a11y.orbPending`; hidden when computer open.
- [ ] Commit `feat(page): pdf glass dock`.

**PDF review:** §3.1, §6 dock bullets, §9.1 orb rule.

---

### Task 2.1 — Composer + FileChip + VoiceRecorder

**Files:** `Composer.tsx`, `FileChip.tsx`, `VoiceRecorder.tsx`; ids `#composer` `#mission` `#send`; tone light|dark; §9.3 machine; waveform 16 bars; file chip absolute above; limits 5×15MB inline error; mic denied copy; NotImplemented on voice/upload send paths; demo all states EN/HE/reduced.

- [ ] Fake-timer tests for 60s auto-stop; disabled mic 40%.
- [ ] Commit `feat(page): pdf composer attach and voice ui`.

**PDF review:** §3.2, §9.3, §14 upload/voice.

---

### Task 3.1 — Home screen

**Files:** Home, NeedsCard (`.lg` + mint border 1.5 + needs-glow; Review/Not now), NowCard (solid navy hero 24; progress segments; ComputerThumb 118h; WAITING FOR YOU uses `--amber-text` when `status==='waiting'`), ActivityList (collapse chevron; Next up row hidden if no `next`), LIVE pill.

- [ ] Fixture variants render; Not now → pending machine; demo `#dev/home`.
- [ ] Commit `feat(page): pdf home control screen`.

**PDF review:** §3.4–3.6, §4.1, §9.4, §14 offline/pending/mission waiting/none.

---

### Task 4.1 — Chat empty + PromptChip

**Files:** `Chat.tsx` empty branch, `PromptChip.tsx` (height 40, `.lg`, icon+label+optional badge). Actions: insurance → canned mission string (existing insurance mission text); review → `#home`; today → `#home` + activity open. Badge = pending count.

- [ ] Commit `feat(page): pdf chat empty and ready prompts`.

**PDF review:** §3.3, §4.2, §6 ready prompts.

---

### Task 4.2 — Chat thread + cards + status strip + sign-in restyle

**Files:** UserBubble (navy, radii 20 20 6 20 mirrored RTL), AgentMessage (+ thinking), MissionCard, ApprovalCard (saving chip, approved row), StatusStrip, CredentialCard glass wrapper (behavior unchanged: save/skip/collapse). Thread `column-reverse` + bottom stack math. Demo thread with approve flow.

- [ ] Approve clears pending; strip only when mission running; secrets never as text.
- [ ] Commit `feat(page): pdf chat thread and cards`.

**PDF review:** §3.7–3.11, §4.3, §6 thread/strip, security §16.

---

### Task 5.1 — Computer overlay

**Files:** Computer, ControlIsland, PlanSheet, `useIdleFade` (shared 3s), `useComputerMachine` (§9.2). `id="full"` `role="dialog"`; `id="screen"`; focus trap; touch ring 38px mint; hand-over spin; empty mission calm state; connecting/lost `.lgd` pills; signin veil; close confirm; demos for watch/plan/control/signin/idle.

- [ ] Fake-clock tests: open→3s collapse; idle fade; password wins; Take over disabled in signin.
- [ ] Commit `feat(page): pdf agent computer overlay`.

**PDF review:** §4.4, §9.2, §6 computer bullets, §14 stream/password/empty.

---

### Task 6.1 — HouseProvider + live wire

**Files:** port lib transports + pointer; `HouseProvider`; wire mission/driver/credential/screen; `?fixture=1` keeps mocks.

- [ ] Contract message `type` strings asserted in tests (no contract file edits).
- [ ] Commit `feat(page): wire react shell to house`.

---

### Task 6.2 — Intro, Vault, Account + keyboard

**Files:** Port behavior (PDF §7 out of scope for redesign). Intro → `#chat`. Vault/Account reachable. **`visualViewport`:** keyboard open → hide dock, pin composer to keyboard, keep latest thread message visible (§13).

- [ ] Commit `feat(page): port intro vault account and keyboard docking`.

---

### Task 6.3 — Remove legacy + PWA

**Files:** delete `frontend/legacy/`; SW/vite-plugin-pwa; manifest `start_url` `./#chat`; rewrite old string-scan tests.

- [ ] `npm run build --prefix frontend` → `dist/`. Commit `chore(page): remove legacy html shell`.

---

### Task 7.1 — PDF §6 / §14 / §16 QA gate

**Files:** `test/qa/acceptance.test.tsx` automating: dock order+RTL; pending matrix; glass vs solid navy rules (Now + user bubble); ambient present; composer mic/send; ready prompts; thread latest; computer timers; password veil; reduced motion; 320 width smoke; offline greys.

**Manual (PR claims + verification-agent):** 390×844 @2x screenshots vs PDF canvas; HE RTL; keyboard open; focus rings 2px mint + 2px offset; ≤8 backdrop-filters; secrets never in logs/thumbnails.

**PR class `behavior` claims (examples):**
- Dock is Home · Computer · Opero · Vault · Profile; Chat via orb; after intro `#chat`.
- Pending: Needs card on Home / orb elsewhere; Not now → orb; approve clears.
- Liquid glass per §1.5; Now + user bubbles solid navy only.
- Computer: island/idle/signin/plan per §9.2; stream hidden when password/credential gate on.
- Attach/mic UI present; voice/upload NotImplemented until house supports them.

- [ ] `npm run lanes` + `npm test --prefix frontend`. Stop. Hand verification-agent the §6 checklist unchanged.

---

## Spec coverage matrix (controller self-review)

| PDF section | Plan locus |
|---|---|
| §0 rules (phone, safe-area, RTL, a11y, reduced motion) | Fidelity law + Tasks 0–7 |
| §0.1 waves + ownership + demos | File ownership + demos each component task |
| §1 tokens/glass/ambient/motion/icons/marks | 0.2, 0.3, 1.1 |
| §2 navigation | 1.1, 1.2 |
| §3.1 Dock | 1.2 + layout contract |
| §3.2 Composer | 2.1 |
| §3.3 PromptChip | 4.1 |
| §3.4–3.6 Home cards | 3.1 |
| §3.7–3.11 Chat pieces | 4.2 |
| §4 screens | 3.1, 4.1, 4.2, 5.1 |
| §5 data map | 0b, 6.1 |
| §6 acceptance | 7.1 |
| §7 out of scope | Wave 6 port-only; no Settings dock |
| §8 contracts | Frozen block → types.ts |
| §9 machines | 0b.1, 2.1, 5.1, 3.1 |
| §10 copy | 0.3 natural HE |
| §11 icons | 0.3 |
| §12 fixtures | 0b.1 |
| §13 layout/z/keyboard | 1.1, 4.2, 6.2 |
| §14 edges | 3.1, 5.1, 7.1 |
| §15 discovery | Locked table |
| §16 QA | 7.1 |
| §17 canvas refs | Header note |

**Gaps closed vs prior plan draft:** exact dock/chat/home/computer measurements; glass inventory; amber waiting; FileChip/VoiceRecorder; demo pages; §8 verbatim; §9 full; §13 keyboard; §14 edges; ≤8 backdrop-filter; natural HE; password bridge without new sockets; PDF §6 as hard QA gate; workstream ownership; superseded Settings-dock IA explicitly forbidden.

---

## After approval

1. Persist to `docs/superpowers/plans/2026-12-02-opero-phone-shell-pdf.md`; mark old shell plan superseded.
2. Run **subagent-driven-development** from Task 0.1 in a worktree.
3. Implementers: **executing-plans** + **frontend-design** + TDD.
4. Wave PRs; verification-agent drives §6 claims before “done.”
