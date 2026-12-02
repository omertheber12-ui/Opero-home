# Fixed conversation window

The house stays one viewport tall on the phone frame. A long Mission history scrolls inside `#thread`. The app bar and composer stay on screen. Computer is one tap away via Watch full screen. CSS-only in `frontend/index.html`.

## Sub-features

- `page-one-screen` — body and shell stay viewport-bounded; the document does not grow or scroll when the thread is taller than the panel.
- `thread-scrolls` — history scrolls inside Mission `#thread`; latest line is reachable; composer and app bar stay in place.
- `computer-via-watch` — Computer is not beside chat on phone; Watch full screen opens `#full` with Pause agent and Resume agent.

## How to get to it (user POV)

- Open `http://127.0.0.1:8788` (drive uses 390×844).
- Have enough Mission lines that `#thread` content is taller than the panel (existing conversation history is enough when the store already has many turns).
- For Computer controls, tap Watch full screen to open `#full`.

## Driving it with control-ui

Preconditions:

- `node .cursor/skills/verify-opero/bin/drive.mjs doctor` exits 0.
- Claims are layout-only; `npm run dev` + `npm run dev:page`, or an already-running house on 8787 and page on 8788, is fine. Fake mode is acceptable.

Drive each claim from [docs/verification-claims.md](../../../../docs/verification-claims.md) under "This build — fixed conversation window":

- **Page stays one screen tall.** Open on the phone frame (390×844). Confirm thread overflows. Measure: document scroll height equals viewport; `body`/`html` overflow does not create a page scroll.
- **History scrolls inside Mission.** Scroll `#thread` to the end. Latest line is visible. Composer and app bar bounding boxes stay in the viewport.
- **Computer via Watch.** On phone, the computer card is not beside chat. Tap Watch full screen; `#full` opens with Pause agent (and Resume agent while paused). The wide beside-chat layout is retired for verification — do not pass via a desktop tab.

Proof artifacts go under `.cursor/skills/verify-opero/evidence/fixed-layout-phone/` (aria, page.png, and a `layout.json` of measured scroll/visibility).

## Gotchas

- Without enough thread lines, overflow never engages — pad by ensuring history is tall, not by weakening the claim.
- The Computer *picture* (`#screen`) appears only after a screen frame; the idle Computer panel still counts as the Computer surface when no frame has arrived — reach it through Watch on phone.
- Button names follow the house language (Pause agent / Resume agent or השהיית הסוכן / המשך הסוכן).
- Do not start a second house on 8787. Do not kill by process name. The page on 8788 is fine to restart.
- Do not resize to a desktop viewport; the harness always uses the phone frame.