# Phone-only UI shell

Opero is a phone app shell (~430px). Bottom tabs are Home · Vault · Account. Agents push Found | Chat. The computer is one tap from Watch. Chrome stays in the safe area; middle regions scroll. Intro goes to Home with no phone auth.

## Sub-features

- `phone-app-shell` — centred `.app-shell` near 430px; `#tab-bar` on home, vault, and account with Home, Vault, Account.
- `agent-push-found-chat` — opening an agent hides the tab bar and dock; shows What Opero found | Chat and a back control.
- `phone-computer-one-tap` — header monitor or Chat Watch opens `#full` in one tap.
- `phone-scroll-safe-area` — document does not grow; tab bar and composer use `env(safe-area-inset-bottom)`; middle panels scroll.
- `phone-intro-to-home` — Skip / Enter from intro lands on Home; no first-time phone sign-in screens.

## How to get to it (user POV)

- Open `$OPERO_URL` (preview) or `http://127.0.0.1:8788` (local) at about 390×844.
- Finish or skip intro if shown; land on Home.
- Open Insurance (or House) from Your agents.
- From the agent header, tap Watch the agent’s computer; or open Chat and tap Watch.
- For intro: open `#intro`, then Skip intro or Enter Opero Home.

## Driving it with control-ui

Preconditions:

- Prefer named Vercel preview via `OPERO_URL`; do not start local Opero when verifying that preview. Local fake/page on 8787/8788 only when no preview is named.
- Phone-shell doctor: Live/Ready, no key overlay, no pageerror (built-in heading wait may fail on sr-only `#title`).
- Prefer viewport `{ width: 390, height: 844 }`. Playwright sets `navigator.webdriver`, so cold loads skip the Netflix-style intro redirect; drive `#intro` explicitly for the intro claim.

- **Phone app shell.** Go to `#home`. Confirm `.app-shell` / `#app` max-width is near 430px. Confirm `#tab-bar` is visible with links to `#home`, `#vault`, `#account` (labels Home / Vault / Account or Hebrew). Repeat on `#vault` and `#account`. Evidence: `evidence/phone-app-shell/`.
- **Agent push.** From Home, open Insurance (`#insurance` / `#insurance-card`). Confirm `#tab-bar` is hidden, `#dock` is hidden, agent-nav side column is not shown as primary nav, and tabs What Opero found / Chat exist with a back control. Evidence: `evidence/agent-push-found-chat/`.
- **Computer one tap.** On the agent screen, press Watch the agent’s computer (`#agent-monitor`) or Chat Watch. Confirm `#full` opens with Close and Pause (or Pause agent / Hebrew). Evidence: `evidence/phone-computer-one-tap/`.
- **Scroll / safe area.** On Home or agent Chat, confirm `document.documentElement.scrollHeight` matches the viewport and middle regions (`#view-home`, `#thread`, vault) can overflow internally. Confirm CSS on `#tab-bar` / composer uses `env(safe-area-inset-bottom)`. Evidence: `evidence/phone-scroll-safe-area/`.
- **Intro to Home.** Navigate to `#intro`. Press Skip intro or Enter Opero Home. Land on Home (`#home`). Confirm no Welcome / phone number / SMS / name sign-in UI. Evidence: `evidence/phone-intro-to-home/`.

## Gotchas

- Default empty hash in automation may open the house agent workspace, not Home — set `#home` for tab-bar claims.
- `#watch-open` is visually sr-only; prefer `#agent-monitor` or the Chat strip Watch control.
- Full-screen Pause control may read `Pause` / `השהיה` (label `fullPause`) while the shared take button still carries Pause agent in some states — match the visible name.
- Do not treat design-source phone sign-in mockups as live product screens unless they are in the served `frontend/` page.
- `#intro-skip` / `#intro-enter` are links (`href="#home"`), not buttons — role `link` or those ids.
- `#tab-bar` is `position: fixed`; do not use `offsetParent === null` as “hidden” (fixed nodes often have a null offsetParent).
- Built-in `drive.mjs doctor` may fail waiting for a visible Opero heading (`#title` can be sr-only). Prefer Live/Ready + no key overlay + no pageerror for phone-shell doctor.
