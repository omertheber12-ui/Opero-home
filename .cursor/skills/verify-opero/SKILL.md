---
name: verify-opero
description: Drive the Opero page (Vercel preview via OPERO_URL, or local http://127.0.0.1:8788) the way a person does, and capture evidence. Use when verifying Opero phone shell, Home/Vault/Account tabs, agent Found|Chat, Computer, or a spec claim.
---

# Verify Opero

Opero is a phone-first page plus a house (WebSocket + health). A person opens one page: intro (optional for automation), Home with agents, Vault, Account, and pushed agent screens (What Opero found | Chat) plus a full-screen Computer. Two drivers on the same house corrupt the same mission.

Set `OPERO_URL` to the origin under test (no trailing slash). Default is `http://127.0.0.1:8788`.

## Launch

**Vercel preview (preferred when the handoff names a preview URL):** Do not start local 8787/8788. Ready means:

```bash
export OPERO_URL=https://opero-home-git-phone-ui-design-omertheber12-5991.vercel.app
curl -fsS "$OPERO_URL/"          # Opero page
curl -fsS "$OPERO_URL/api/health" # {"service":"opero-home","ok":true}
```

**Local only when no preview is named:** Reuse the house on `127.0.0.1:8787` when health JSON is already OK. Do not start a second house. Do not kill a process by name. The page on 8788 may restart.

```bash
npm run dev
# or: npm run dev:fake
npm run dev:page
```

Ready locally means health on 8787 and the page on 8788. Doctor and drives use `OPERO_URL` or 8788. If the ready badge is not Ready or מוכן, stop (live / preview needs a configured house).

Teardown kills only a house this run started. A reused house or a remote preview stays up. Cleanup never deletes `evidence/`.

## Doctor

Run this before every drive. It is read-only.

```bash
OPERO_URL=<origin> node .cursor/skills/verify-opero/bin/drive.mjs doctor
```

Built-in doctor waits for a visible Opero heading; on the phone shell `#title` can be sr-only, so that wait may time out. For phone-shell / preview doctor, require connection `Live` or `מחובר`, badge `Ready` or `מוכן`, no `#key-overlay` / Connect Grok, and no pageerror — write that under `.cursor/skills/verify-opero/evidence/doctor/`. A failing doctor means do not drive.

Playwright sets `navigator.webdriver`, so cold loads skip the Netflix-style intro redirect. Empty hash may land on the house agent workspace; phone-tab claims must navigate to `#home` / `#vault` / `#account`. Prefer viewport `390×844` for phone claims.

## Drive

The harness is Playwright, already installed in this repo. It uses roles and accessible names. Prefer phone viewport `390×844` for phone-shell claims. The house language is a setting. English controls include `Send`, `Pause` / `Pause agent`, `Resume` / `Resume agent`, `Vault`, `Watch the agent’s computer`, `What Opero found`, `Chat`, `Skip intro`, `Enter Opero Home`. Hebrew mirrors those via `frontend/labels.js`. Read the visible name and use that exact string.

```bash
node .cursor/skills/verify-opero/bin/drive.mjs doctor
node .cursor/skills/verify-opero/bin/drive.mjs house-shell
node .cursor/skills/verify-opero/bin/drive.mjs handoff
node .cursor/skills/verify-opero/bin/drive.mjs snapshot <name>
node .cursor/skills/verify-opero/bin/drive.mjs send <name> --text "<line>" --wait-ms 20000
node .cursor/skills/verify-opero/bin/drive.mjs cleanup
```

For phone-only UI shell claims, drive with a temporary Playwright script (or extend the helper) at viewport 390×844 following `.cursor/skills/verify-opero/features/phone-ui-shell.md`:

1. `#home` → `#tab-bar` Home · Vault · Account; `.app-shell` max-width ~430px
2. Open Insurance → Found | Chat; tab bar and `#dock` hidden
3. `#agent-monitor` or Chat Watch → `#full` with Close and Pause
4. Document height equals viewport; safe-area padding on tab bar / composer
5. `#intro` → Skip or Enter → `#home` with no phone sign-in screens

The composer is the textbox whose placeholder is the mission prompt. The Computer picture is the image named Computer or מחשב when a frame exists. Prefer `#agent-monitor` over the sr-only Watch full screen control. Clicks go by role/label, not coordinates chosen ahead of time.

## Evidence

Each command writes `.cursor/skills/verify-opero/evidence/<name>/` with `aria.txt` (accessibility snapshot), `page.png`, and `state.json` (badge, mission pill, hint, end, steps, thread, whether the picture is visible, and WebSocket frames). A proof is the action plus the resulting state. A screenshot alone is not a pass. Side effects the spec names (thread text, plan end, hint, tab visibility, hash, full-screen open) are part of the proof. Do not call a test-only setter. Fake mode is a production `MODEL=fake` boundary, not a shortcut for a live claim.

## Cleanup

```bash
node .cursor/skills/verify-opero/bin/drive.mjs cleanup
```

Cleanup deletes `.cursor/skills/verify-opero/tmp/` only. It does not delete `evidence/`, and it does not kill the shared house.

## Helpers

`node .cursor/skills/verify-opero/bin/drive.mjs <command>` is the only helper. Commands: `doctor`, `house-shell`, `handoff`, `snapshot <name>`, `send <name> --text <line> --wait-ms <ms>`, `cleanup`. Phone shell journeys may use one-off Playwright under `tmp/` that writes the same evidence shape; cleanup removes `tmp/` and leaves `evidence/`.
