---
name: verify-opero
description: Drive the Opero page at http://127.0.0.1:8787 the way a person does, and capture evidence. Use when verifying Opero Home, Chat, Computer, Vault/Account, or a Stage 5 spec claim. Opero is one shared in-memory house that also serves the page.
---

# Verify Opero

Opero on `main-v2` is one local house process. It serves the phone page and the WebSocket on `127.0.0.1:8787`. A person opens Home, Chat, and Computer from the dock. Vault and Account are local not-built screens. Two drivers on the same house corrupt the same mission.

## Launch

Reuse the house already listening on `127.0.0.1:8787` when `curl -fsS http://127.0.0.1:8787/` returns the Opero HTML (`<title>Opero</title>` / `#app`) and `/page/client.js` is 200. Do not start a second house. Do not kill a process by name.

If nothing is listening, from the repo root (with `.env.local` exported when a live model is needed):

```bash
set -a && source .env.local && set +a
npm run dev
```

Ready means the house serves the page at `http://127.0.0.1:8787/` and a WebSocket on the same origin delivers one `ViewState` so Home paints a greeting. Doctor and drives use **8787** (not 8788). Without `XAI_API_KEY`, talk still replies with the on-it fallback; plan stays null.

Teardown of a house this run started is `kill` on that process id only, after evidence is copied. A reused house stays up.

## Doctor

Run this before every drive. It is read-only.

```bash
node .cursor/skills/verify-opero/bin/drive.mjs doctor
```

It passes only when the page at `http://127.0.0.1:8787/` paints after `ViewState` (greeting text or home wordmark Opero), the Live pill is visible, and the Home dock control exists. It writes `.cursor/skills/verify-opero/evidence/doctor/`. A failing doctor means do not drive.

## Drive

The harness is Playwright. Prefer roles, dock `aria-label`s, and stable ids. Phone viewport is 390×844.

```bash
node .cursor/skills/verify-opero/bin/drive.mjs doctor
node .cursor/skills/verify-opero/bin/drive.mjs home-greeting
node .cursor/skills/verify-opero/bin/drive.mjs snapshot <name>
node .cursor/skills/verify-opero/bin/drive.mjs send <name> --text "<line>" --wait-ms 20000
node .cursor/skills/verify-opero/bin/drive.mjs stage5
```

`home-greeting` opens `#home` and records greeting + Live. `send` goes to `#chat`, types the composer, presses Send, waits for an agent bubble. `stage5` drives the Stage 5 claim set from `docs/verification-claims.md`. `snapshot` records the page and WebSocket frames.

Composer placeholder is `Type a mission…` / `Reply to Opero…` / `Change the plan…`. Send is the button named Send (`#composer-send`).

## Evidence

Each command writes `.cursor/skills/verify-opero/evidence/<name>/` with `aria.txt`, `page.png`, and `state.json` (route, greeting, homeLine, thread, needs visible, computer jpeg, signing cover, outgoing frames). A proof is the action plus the resulting state. A screenshot alone is not a pass.

## Cleanup

```bash
node .cursor/skills/verify-opero/bin/drive.mjs cleanup
```

Cleanup deletes `.cursor/skills/verify-opero/tmp/` only. It does not delete `evidence/`, and it does not kill the shared house.

## Helpers

`node .cursor/skills/verify-opero/bin/drive.mjs <command>` is the only helper. Commands: `doctor`, `home-greeting`, `snapshot <name>`, `send <name> --text <line> --wait-ms <ms>`, `stage5`, `cleanup`.
