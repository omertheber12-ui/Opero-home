# Fixed conversation window

The phone shell stays one viewport tall. Long history scrolls inside middle panels (`#thread`, Found, vault). Tab bar and composer stay on screen with safe-area padding.

## Sub-features

- `page-one-screen` — document does not scroll; shell is viewport-bounded.
- `thread-scrolls` — history scrolls inside `#thread` on Chat; composer stays pinned.
- `computer-visible-wide` — **retired.** Wide desk “computer beside chat” is not the target UI; use [phone-ui-shell](./phone-ui-shell.md) one-tap Computer.
- `narrow-stacked` — **retired.** ≤960 stacked three-column desk is not the target UI; use phone viewport ~390×844.

## How to get to it (user POV)

- Open `OPERO_URL` or `http://127.0.0.1:8788` at ~390×844.
- `#home` or agent **Chat** with a tall `#thread` (or scrollable Home/Vault).

## Driving it with control-ui

Preconditions: doctor exit 0. Layout-only; fake house OK.

Drive as [phone-ui-shell](./phone-ui-shell.md) **phone-scroll-safe-area**:

1. Viewport 390×844, `#home` (or agent Chat with tall thread).
2. Assert `document.documentElement.scrollHeight` equals viewport height.
3. Assert `#thread` or home/vault middle region scrolls internally.
4. Assert tab bar / composer CSS uses `env(safe-area-inset-bottom)`.

Proof: `.cursor/skills/verify-opero/evidence/phone-scroll-safe-area/` (preferred) or `fixed-layout-wide/` if renamed.

## Gotchas

- Do not resize to ≤960 expecting a stacked desk.
- Without enough thread lines, overflow never engages.
- See phone-ui-shell for agent push and Computer one-tap.
