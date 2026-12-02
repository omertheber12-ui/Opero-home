# House shell

The house page is one chat, one plan, and one Computer. A person can see all three before sending a mission.

## Sub-features

- `shell-open` shows Opero, the mission composer, the plan, and the Computer.
- `shell-ready` shows Ready or מוכן when the house can think (fake mode or `XAI_API_KEY`).

## How to get to it (user POV)

- Open `http://127.0.0.1:8788` on the phone frame (390×844).

## Driving it with control-ui

Preconditions:

- `node .cursor/skills/verify-opero/bin/drive.mjs doctor` exits 0.

Phone path (when the intro or tab shell is showing):

- **Skip intro.** If the intro overlay appears, press Skip intro or Enter Opero Home until Home shows the tab bar.
- **Open an agent.** Tap House (or Insurance) in the tab bar, then open Chat for the mission thread and composer, or Watch when Computer full screen is what the claim needs.
- **Drive `house-shell`.** `node .cursor/skills/verify-opero/bin/drive.mjs house-shell` records thread, plan, and Computer without sending — same proof folder whether you navigated manually or the command reaches Chat directly.

Claims:

- **Open the house.** The heading Opero is visible (or the active agent view under Home), the connection pill says Live or מחובר, and the badge says Ready or מוכן when applicable.
- **See the composer.** The mission textbox shows placeholder Give a mission… or תנו משימה…. The Send button is named Send or שליחה.
- **See the plan.** The End textbox is named End or סיום. Empty steps say that steps appear after a mission, or the current mission's steps are listed.
- **See the Computer.** On phone, open Watch full screen for Agent’s computer or המחשב של הסוכן. Pause agent is a button in `#full`; Resume agent appears while paused. The idle line is visible when no picture has arrived.
- **Proof.** `evidence/house-shell/aria.txt` names those controls, and `state.json` records the badge, mission pill, viewport 390×844, phone label, and whether the picture is hidden.

## Gotchas

- Button names follow the house language. An English-only name misses a Hebrew house.
- This server is shared. Opening the page does not clear a mission that is already waiting.
- Do not verify in a desktop browser tab; drives always use the phone frame.