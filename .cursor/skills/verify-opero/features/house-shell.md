# House shell

The agent workspace is the phone push screen: Found | Chat, with plan on Found and thread + computer strip on Chat. A person reaches it from Home (or `#house` / `#insurance` under automation).

## Sub-features

- `shell-open` shows the agent push chrome (Found | Chat), composer (on Chat), plan surfaces on Found, and a path to the Computer.
- `shell-ready` shows Ready or מוכן when the house can think (fake mode or `XAI_API_KEY`).

## How to get to it (user POV)

- Prefer `OPERO_URL` preview, or open `http://127.0.0.1:8788`.
- Automation: empty hash often lands on `#house`. For tabs first, go `#home` then open an agent.
- Switch to **Chat** to use the mission composer; **Found** shows End / steps / Needs your OK.

## Driving it with control-ui

Preconditions:

- Doctor exits 0 (`OPERO_URL=… node .cursor/skills/verify-opero/bin/drive.mjs doctor`, or phone Live/Ready doctor when Opero heading is sr-only).

- **Open the agent.** `node .cursor/skills/verify-opero/bin/drive.mjs house-shell` (opens `#house`) or navigate `#home` → agent. Viewport ~390×844 for phone truth.
- **See Found | Chat.** Tabs named What Opero found / Chat (or Hebrew). Plan End + steps live on Found.
- **See the composer on Chat.** Placeholder Give a mission… or תנו משימה…. Send / שליחה.
- **See the Computer.** Prefer `#agent-monitor` (Watch the agent’s computer) or Chat strip Watch. Full screen `#full` has Close and **Pause** / **Resume** (not only “Pause agent”). Idle line when no picture.
- **Proof.** `evidence/house-shell/` records Live/Ready, composer, take/hand names, screen/idle.

## Gotchas

- Do not expect chat, plan, and computer all visible at once — Found and Chat are segments.
- `#watch-open` (Watch full screen) may be sr-only; prefer `#agent-monitor`.
- Full-screen pause button often reads **Pause** / **השהיה**; `labels.take` “Pause agent” is the longer name used elsewhere.
- Button names follow language. Empty hash ≠ Home tab bar.
