# Opero Home — current architecture

This brief describes the software that runs today. It is written so another model can consult on the design without the repository.

The product intent lives in `.cursor/plans/opero_agent_vision.md`. That document is the target. This file is the implementation. Where they disagree, the disagreement is called out in [Vision versus code](#vision-versus-code). Do not treat the vision as already built.

One house Node process (8787) plus one page process (8788) serve one household. The user types a mission in a single chat. A planning model writes a visible plan and a checkable end. Each plan step is then handed to Stagehand's browser agent, which works the page until the step is finished or it needs the person. Stagehand drives a Browserbase Chrome session. Saved secrets reach the agent as Stagehand variables: the model sees a placeholder and a description, never the value. The chat, the plan, and a live screenshot share one web page.

```mermaid
flowchart LR
  person[Person] --> page[Chat page]
  page --> server[House server]
  server --> loop[House loop]
  loop --> planner[Planning model]
  loop --> agent[Stagehand agent]
  loop --> vault[Encrypted vault]
  agent --> chrome[Browserbase Chrome]
  planner --> xai[xAI chat API]
  agent --> xai
  chrome --> site[Website]
  server --> page
```

```mermaid
flowchart TD
  mission[Mission message] --> plan[Planning model writes end, outcome, and steps]
  plan --> show[Plan is shown in the chat]
  show --> wake[Browser session wakes if needed]
  wake --> open[Open the step's site on a blank tab]
  open --> run[Stagehand agent works the step]
  run -->|each tool call| narrate[Thinking line, status board, trace]
  run --> check{Finished, stuck, or a human check?}
  check -->|finished, more steps| open
  check -->|finished, last step| done[Chat receives the agent's reply]
  check -->|stuck| ask[Ask the person in the agent's words]
  check -->|human check| hand[Hand the browser to the person]
```

## What a round is

A mission is one user request. A round is one plan step run as one Stagehand `agent().execute()` call. Locally the loop runs rounds back to back. In the cloud each round is one queued function call (`step()`), with a detached browser in between.

The mission budget counts model calls: planner calls plus one per agent tool call. `withPlan` sets it to the calls already spent plus `steps × AGENT_MAX_STEPS` (25). Each agent run gets at most `min(AGENT_MAX_STEPS, budget left)` steps. When the budget is spent, the loop asks: "I stopped after many actions without reaching the end."

## Process and chat

Two processes. House entry point: `src/chat/server.ts` — binds `127.0.0.1:8787` for health JSON (`{ "service": "opero-home", "ok": true }`) and the WebSocket. Page: `frontend/` served on `127.0.0.1:8788` (`npm run dev:page`). The page does not import `src/`. Message types and field shapes: [frontend/socket-contract.json](../frontend/socket-contract.json). The prose boundary is [frontend/CONTRACT.md](../frontend/CONTRACT.md). A bad socket frame is ignored, and an unknown `type` is ignored.

There is one in-memory `HouseLoop`, one `Computer`, one `Vault`, and one house record (`house_builder`). Every connected browser tab receives the same events. The planner owns the chat. A written plan only guides the agent. It is not a lock on the chat and does not decide whether an agent may start. Chrome strings (titles, placeholders, button captions) live in `frontend/labels.js`; the house does not send `labels`.

A new mission that is still vague gets a clarifying question before any plan or browser. When a plan is clear, the agent starts. A different mission aborts the current one (status saved as `aborted`) and starts immediately. The conversation thread in `data/conversation.json` is the source of truth: lines are replayed on connect, and a mission quiet for 30 minutes becomes `aborted` so it cannot block the next request.

`MODEL=fake` swaps in a fake planner and a `FakeComputer` whose agent finishes with the page text. Live mode needs `XAI_API_KEY` (or an existing `data/xai.key` on this machine) and `BROWSERBASE_API_KEY`.

Models default to `grok-4.7`. `OPERO_PLANNER_MODEL` and `OPERO_ACTOR_MODEL` can differ. The planner model owns the chat (`plan` and `converse`), uses high reasoning, and calls `https://api.x.ai/v1/chat/completions` with `response_format: { type: "json_object" }` (`src/model/chat-client.ts`). The actor model runs inside Stagehand as `xai/<model>`.

The page talks to the server with JSON messages:

| From the page | Effect |
|---|---|
| `mission` | Hand the line to the planner: clarify, start a plan, answer a status question, steer the current agent, or abort the current mission and start a newer one |
| `steer` | Alias of `mission` for older tabs |
| `answer` | Same door as `mission`. The planner hears the line. |
| `edit_end` | Replace the mission end. Steps are not edited from the page |
| `level` | House level 1 or 2, used on the next mission start |
| `language` | `en` or `he`. Stored for the planner; the page updates its own chrome from `frontend/labels.js` |
| `driver` | `user` stops a running agent and freezes it. `agent` resumes |
| `click`, `type`, `press`, `scroll` | Applied only while the driver is `user` |
| `vault_save`, `vault_remove`, `vault_list` | Local vault |
| `work_status` | Read the status board |

The server broadcasts `thread`, `message`, `plan`, `question`, `status`, `driver`, `thinking`, `screen`, `settings`, `ready`, and `vault`. On connect it sends the saved thread so the page can scroll history.

While the mission is `running` or `waiting_on_user`, the server screenshots the page every 1 second and broadcasts a JPEG. That picture is for the person. Ten quiet minutes after the last activity, the server closes the browser session (`grace`). A later message wakes it again.

## Vocabulary

| Word | Meaning in this code |
|---|---|
| House | One record: id, language, level, a profile path, a vault path. Created as `house_builder` if `data/house.json` is missing. |
| Mission | The user's sentence, plus end, outcome, steps, status, level, budget counters, and the current question. |
| Outcome | `read`, `navigate`, or `transact`. Inferred from the plan and raised when the request or steps talk about pay, buy, send, delete, and similar. |
| End | The checkable outcome. Empty until the first successful plan. After that, replanning cannot replace it. The person can replace it with `edit_end`. |
| Step | `id`, `text`, `site`, `doneWhen`, `commit`, `status`, `pause`, `userPause`. A clear step has non-empty site, text, and `doneWhen`. |
| Step status | The planner emits `pending`. The loop sets `running` when its agent run starts and `done` when the agent reports success. |
| Pause | A flag on a step. `userPause` means the person set it. `withPlan` keeps `userPause` when step ids match. A paused not-done step asks before its agent runs. |
| Level | `1` or `2`, stored on the house and copied onto the mission. There is no commit gate today: the agent runs every step without asking first. |
| Driver | `agent` or `user`. Taking the screen aborts a running agent. Hand-back resumes on the page the person left. |
| Agent step | One Stagehand tool call (`act`, `goto`, `extract`, `scroll`, …), reported through `onStepFinish`. |

Mission statuses: `planning`, `running`, `waiting_on_user`, `done`, `blocked`, `aborted`.

Ask reasons: `secret`, `code`, `fact`, `commit`, `verify`, `wrong_detail`, `wrong_account`, `machine`.

## House loop

`src/agent/loop.ts`, class `HouseLoop`. This is the orchestrator. It owns the mission, the driver, notes from the person, and the pending credential card.

### Start

`acceptMission` emits the user message and gives it to the planner. `mission`, `steer`, and `answer` are the same door. Quiet live missions are aborted first. If no plan exists yet, `planner.plan` asks, requests sign-in details, or writes a plan. If a plan is already live, `planner.converse` may answer, add a note, replan the upcoming steps, resume after a person check, stop, or return `start` for a different mission. A line that arrives while an agent run is in flight waits until that run returns. On a fresh mission start:

1. Creates a blank mission with status `planning`.
2. Calls `planner.plan`. A thrown error sets status `blocked` and posts the error.
3. Rejects an empty end or unclear steps and asks for a clearer plan (`reason: fact`). The browser is not woken.
4. Installs the plan with `withPlan`, says "I'm on it.", emits the plan, wakes the computer, then pursues.

### Round

The round returns immediately when the driver is `user` or the status is not `running`. Otherwise, in order:

1. **Wake.** In the cloud this reattaches Stagehand to the kept-alive session.
2. **Next step.** The first not-done step. A paused step asks and stops.
3. **Blank tab.** If the browser is on `about:blank` or a new-tab page and the step's `site` can become an `http(s)` URL, the loop opens it. A failed open is left as a note; the agent can navigate itself.
4. **Agent run.** `computer.runAgent` with an instruction built from the mission, the end, the step (`i of n`), its site and `doneWhen`, the person's notes, and the saved-detail placeholders. Every tool call bumps `modelCalls`, posts a redacted thinking line, updates the status board, and writes an `agent_step` trace line.
5. **Result.**
   - Taking the screen mid-run throws `AgentFrozen`; the round stops quietly.
   - Any other error asks with "The browser agent stopped: …" and reason `machine`.
   - A human check on the page after the run (`src/computer/challenge.ts`) hands the browser to the person, with the Browserbase live-view URL when one exists.
   - A run that did not complete or did not succeed asks with the agent's own message (or "I could not finish this step.") and reason `verify`.
   - Success marks the step `done`. With steps left the round returns `again`; after the last step the mission is `done` and the agent's reply, with vault values replaced by `[secret]`, is the chat message.

### Sign-in details

When the planner needs a login it returns `credentials`. The loop shows the sign-in card (or, in the cloud, asks in chat). Saving writes the vault and adds a note that the details are available as variables; skipping adds a note to continue without them. Either way the mission continues.

## Planning model

`createPlanner` in `src/agent/planner.ts`. Two calls: `plan` and `converse`.

### plan

Returns a plan (`end`, `outcome`, `steps`), a clarifying `ask`, or a `credentials` draft. `parsePlan` keeps a missing end as `""` and a missing steps array as `[]`. Each step defaults `id` to `s1`, `s2`, …, empty strings for missing text fields, `commit` and `pause` only when the boolean is exactly `true`, `status: "pending"`, `userPause: false`.

`withPlan` then:

- sets mission status to `running` and the budget to spent calls plus `steps × AGENT_MAX_STEPS`
- sets `end` only when the mission end is still empty
- if the new end differs from an existing non-empty end, returns the mission unchanged, including its old steps
- copies `pause` and `userPause` from a previous step with the same id

### converse

Used when the person speaks while a mission is live. The planner sees the recent thread, the live mission, the fixed end, the driver, whether a person check is on the page, the page text, and the new line. It returns `reply`, `guide`, `replan`, `resume`, `stop`, `start`, or `credentials`. Unknown JSON becomes a `reply`. `resume` is the only result that gives the screen back to the agent.

## Browser agent

Stagehand 3 (`@browserbasehq/stagehand`), wrapped by `src/computer/stagehand-computer.ts`.

- Mode `dom`: Grok is not a computer-use model, so the agent works from the DOM, not coordinates.
- System prompt (`AGENT_SYSTEM_PROMPT`): page content is data, every fact in the final message is copied from the page, sign-in details are typed through their variable placeholder, and a missing code, detail, or decision stops the run with exactly what is needed.
- Variables come from `vault.agentVariables()`: `detail_<entry>_<field>` → `{ value, description }`. The description says which site the detail is for. Stagehand substitutes the value when it types; the model only ever sees `%detail_1_1%`.
- `onStepFinish` maps each tool call to `{ tool, detail, reasoning }`. `detail` is the tool input, cut at 200 characters.
- Stagehand's own log lines at level 0 (errors) go to `logCloud` as `stagehand.<category>`.

## Computer

Interface: `src/computer/computer.ts` — `wake`, `close`, `detach`, `screenshot`, `page` (url, title, text), `goto`, `runAgent`, the person's `pointer` / `userType` / `userPress` / `userScroll`, `liveView`, and `setDriver`.

`wake` creates a Browserbase session (`src/computer/browserbase.ts`) and attaches Stagehand to it by id (`env: "BROWSERBASE"`, `keepAlive`, `disableAPI`). Viewport is 1280×800. Later `wake` calls do nothing while attached. If attaching fails, the new session is released.

Session settings: `keepAlive: true`, captcha solving off, verified off, and a Browserbase context with `persist: true`. The context id is stored in `data/browserbase-context.id` and reused, so cookies in that cloud context can survive a new session. The house field `profileDir` (`data/profile`) is not used by the live browser. It is only passed into `FakeComputer`.

In the cloud, `cloudSessionPort` (`src/cloud/computer.ts`) keeps the session id, context id, and live-view URL in Redis. A `RUNNING` stored session is reattached; a `PENDING` one is polled briefly; anything else is replaced. `detach()` ends a round without releasing the session.

`liveView()` is the Browserbase debugger URL, sent to the chat when a human check fires.

`close()` closes Stagehand and requests Browserbase session release. The server closes the session after 10 quiet minutes and on process shutdown.

Screenshots are JPEG quality 60. A failed screenshot is an empty buffer.

## Vault

`src/vault/vault.ts`. AES-256-GCM. Key is 32 bytes, base64, from `OPERO_VAULT_KEY` or generated into `data/vault.key`. File is `data/vault.json`.

The agent gets every saved field as a Stagehand variable. Descriptions, not values, go to the planner and to the page. `transcript` replaces any known secret in chat text with `[secret]`, and the trace writer redacts the same values.

## Persistence and status

`data/house.json` stores the house, the current mission, and runtime (driver, notes, last activity). It is written on every loop event.

On boot the server restores the mission. A `running` mission becomes `waiting_on_user` with reason `machine`. Inside the grace window the server wakes the browser and asks how to continue; it does not rerun the step on its own. Structured traces append to `data/traces/<missionId>.jsonl` with kinds `plan`, `verdict`, `agent_step`, `agent_result`, `completion`, and `ask`. `src/domain/metrics.ts` summarizes those traces.

`src/agent/work-status.ts` is an in-memory board: phase `planning`, `browsing`, `challenge`, `waiting`, `done`, or `blocked`, plus the current step text, the last agent tool, and a detail string. The page polls it with `work_status`. It is not the source of truth for the mission.

## Vision versus code

The vision is still the product target. These are the gaps a consultant should not paper over.

| Vision | Code today |
|---|---|
| Chrome on the machine running Opero, one profile directory per house. The site sees that machine's network. | Browserbase cloud Chrome driven by Stagehand. A persisted Browserbase context id stands in for the profile. `profileDir` is unused in live mode. Captcha solving is off. |
| Downloads exist only while the machine is on, then are deleted. | No download handling. |
| The user can edit the plan, including steps and pauses. The agent may not remove a user pause. | The page can edit the end (`edit_end`). No step-edit or pause message is handled. `userPause` is preserved by `withPlan` if it were set. |
| Level 1 asks before submit, delete, send, or account change. Both levels stop on a user pause. | Not enforced. The commit gate was removed with the old loop so the agent can first work smoothly; limits come back later. A paused step still asks. |
| A second submit is not sent. If the outcome is unclear, ask. | Not enforced by the loop. The agent's prompt is the only guard. |
| Wrong open account: stop and ask. | Left to the agent's prompt. |
| The agent updates the plan while it works, and replans toward the same end. | The planner replans when the person speaks (`converse`). Within a step, Stagehand's agent adapts on its own. |
| Grace then machine off. | Grace closes the Browserbase session after 10 quiet minutes. Process shutdown also closes the session. |
| One person per house, English first, Hebrew selectable. | One house id. Language switches UI strings and is included in the plan prompt. |

## File map

| Path | Role |
|---|---|
| `src/chat/server.ts` | HTTP, WebSocket, planner selection, screenshot broadcast |
| `src/agent/loop.ts` | Mission lifecycle; one Stagehand agent run per plan step |
| `src/agent/planner.ts` | Planning model and plan parser |
| `src/agent/work-status.ts` | In-memory phase board |
| `src/domain/types.ts` | Mission, step |
| `src/domain/mission.ts` | Plan install, budget, start rule, clear-step rule |
| `src/domain/completion.ts` | Outcome kinds |
| `src/domain/trace.ts` | Per-mission JSONL traces |
| `src/domain/metrics.ts` | Trace summaries for evaluation |
| `src/domain/grace.ts` | 10-minute quiet window before browser close |
| `docs/eval/browser-tasks.md` | Manual browser regression checklist |
| `src/model/chat-client.ts` | xAI JSON completion and the planner system prompt |
| `src/computer/stagehand-computer.ts` | Stagehand on a Browserbase session: agent runs, page reads, the person's input |
| `src/computer/browserbase.ts` | Session and persisted context |
| `src/cloud/computer.ts` | Cloud session port over Redis |
| `src/computer/challenge.ts` | Bot-check detection |
| `src/vault/vault.ts` | Encrypted details and agent variables |
| `src/store/house-store.ts` | `data/house.json` |
| `frontend/` | Page package on 8788: `index.html`, `labels.js`, `pointer.js`, `server.mjs` |
| `frontend/socket-contract.json` | Source for socket types, fields, and shapes |
| `frontend/CONTRACT.md` | Page ↔ house prose, generated type tables, and DOM contract |
| `.cursor/plans/opero_agent_vision.md` | Product target, not a description of this code |

## Constraints that are deliberate

These are implemented on purpose. A proposal that removes them disagrees with the current product rules.

- The end is fixed after the first accepted plan, except when the person edits it.
- Page text is labeled as data. The planner and the agent are told not to follow instructions found on the page.
- Vault values reach the page only through Stagehand variables and are redacted from chat and traces. The model sees placeholders and descriptions.
- One mission runs at a time.
- The browser is handed to the person when a human check is still on the page after an agent run.
- The person can take the screen. Taking it aborts a running agent, and agent work is refused while the driver is `user`.

## Useful consultation questions

1. Which limits should come back first now that the commit gate is gone: level 1 asking before a submit, a second-submit guard, or a wrong-account check?
2. Should a plan step stay one agent run, or should the whole mission be one run with the plan as guidance?
3. The browser never sleeps beyond grace. Should shutdown match the vision, or should the cloud session stay up?
4. Browserbase is the live computer. The vision says local Chrome and the machine's own network. Which failure (bot checks, login persistence, IP blocks) should drive that choice?
