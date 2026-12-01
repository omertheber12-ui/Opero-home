# Remove Connect Grok key overlay

The page never blocks cold boot with a Grok API key card. Without a ready key, Send and Check my insurance are inert instead of opening a key overlay.

## Sub-features

- `cold-boot-no-key-card` — fresh load never shows Connect Grok or `#key-overlay`.
- `not-ready-actions-silent` — with `ready: false`, Send and Check my insurance cause no visible change and no key dialog.

## How to get to it (user POV)

- Open `http://127.0.0.1:8788` on a cold load (new browser context).
- For the silent-action claim, connect to a live house that reports `ready: false` (no saved xAI key, not fake mode).

## Driving it with control-ui

Preconditions:

- Fake house (`npm run dev:fake`) plus `npm run dev:page` for the cold-boot claim; doctor may run in fake mode.
- Empty data dir and unset `XAI_API_KEY` for the not-ready claim; badge shows Not ready.

- **Cold boot.** Navigate to the page. Confirm `#key-overlay` is not in the DOM and no dialog is titled Connect Grok or חיבור ל-Grok.
- **Send while not ready.** Open the house panel, type in the mission composer, press Send. Thread, mission pill, and overlays stay unchanged; no Connect Grok dialog.
- **Insurance while not ready.** Go to `#insurance`, press Check my insurance. No panel jump with mission activity unless ready; no key card.

**Proof.** `evidence/cold-boot-no-key-card/` and `evidence/not-ready-actions-silent/` with `state.json` recording overlay absence and before/after thread text.

## Gotchas

- Doctor in fake mode expects badge Ready; not-ready drives use badge Not ready and doctor may fail — drive those claims anyway.
- Shared `data/xai.key` or `XAI_API_KEY` in the environment makes the house report ready and invalidates the second claim.
- `#nohouse-overlay` is unrelated; only the removed Grok key overlay counts.