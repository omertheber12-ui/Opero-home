# Opero Home — current architecture

This brief describes the software that runs today. It is written so another model can consult on the design without the repository.

The product intent lives in `.cursor/plans/opero_agent_vision.md`. That document is the target. This file is the implementation. Where they disagree, the disagreement is called out in [Vision versus code](#vision-versus-code). Do not treat the vision as already built.

One house Node process (8787) plus one page process (8788) serve one household. The user types a mission in a single chat. Opero trusts Stagehand 4 with the page. There is no Opero planner and no Stagehand agent loop. One round is `observe` (one model call that lists the next actions), then `act` replays each action with no extra model call, then `extract` decides whether the task is done, needs the person, or should continue. Stagehand owns the Browserbase Chrome session: Opero launches it with `browserbase.launch` so the Stagehand extension is present from the start, and reconnects with `browserbase.connect`. The model is Browserbase's gateway, so Opero does not send an xAI key. Saved secrets reach Stagehand as variables: the model sees a placeholder and a description, never the value. The chat, the mission card, and a live screenshot share one web page.

```mermaid
flowchart LR
  person[Person] --> page[Chat page]
  page --> server[House server]
  server --> loop[House loop]
  loop --> vault[Encrypted vault]
  loop --> observe[Observe the page]
  observe --> act[Replay each action]
  act --> extract[Read the page]
  extract --> page
  observe --> chrome[Browserbase Chrome]
  chrome --> site[Website]
```

```mermaid
flowchart TD
  line[Chat line] --> live{Live mission?}
  live -->|no| start[New mission: the line is the task]
  live -->|yes| note[Answer note: what was asked, what the person said]
  start --> look[Observe, then replay the actions]
  note --> look
  look --> read{Extract}
  read -->|line arrived during the round| note
  read -->|continue| more[Continue note] --> look
  read -->|done| done[Chat receives the extracted reply]
  read -->|needs the person| ask[Ask in those words]
  read -->|error| machine[Ask: the browser stopped]
```

## What a round is

A mission is one user request. A round is one `observe`, at most `OBSERVE_ACT_LIMIT` (8) replayed `act` calls, and one `extract`. Each call is bounded by `AGENT_TOOL_TIMEOUT_MS` (30 s). A `continue` answer starts another round, at most `AGENT_MAX_CONTINUES` (3) times, then Opero asks the person. Locally the loop runs rounds back to back while they return `again`. In the cloud each round is one queued function call (`step()`). Between rounds the browser is disconnected and the keep-alive session stays up.

## Process and chat

Two processes. House entry point: `src/chat/server.ts` — binds `127.0.0.1:8787` for health JSON (`{ "service": "opero-home", "ok": true }`) and the WebSocket. Page: `frontend/` served on `127.0.0.1:8788` (`npm run dev:page`). The page does not import `src/`. Message types and field shapes: [frontend/socket-contract.json](../frontend/socket-contract.json). The prose boundary is [frontend/CONTRACT.md](../frontend/CONTRACT.md). A bad socket frame is ignored, and an unknown `type` is ignored.

There is one in-memory `HouseLoop`, one `Computer`, one `Vault`, and one house record (`house_builder`). Every connected browser tab receives the same events. Chrome strings live in `frontend/labels.js`.

The conversation thread in `data/conversation.json` is the source of truth: lines are replayed on connect, and a mission quiet for 30 minutes becomes `aborted` so it cannot block the next request.

`MODEL=fake` swaps in a `FakeComputer` whose extract finishes with the page text. Live mode needs `BROWSERBASE_API_KEY`. Without it, a mission line is answered with "Add BROWSERBASE_API_KEY to .env.local. Live mode uses Browserbase Chrome." and nothing starts. Stagehand bills the model through the Browserbase gateway. Live mode uses Grok and Playwright MCP on that same Browserbase Chrome by default, so it also needs `XAI_API_KEY`. `COMPUTER=stagehand` keeps the Stagehand computer until it is removed. `MODEL=fake` still uses `FakeComputer`.

The page talks to the server with JSON messages:

| From the page | Effect |
|---|---|
| `mission` | Start a mission, or answer the live one |
| `steer`, `answer` | Aliases of `mission` |
| `level` | House level 1 or 2, used on the next mission start |
| `language` | `en` or `he`. Stored on the house; the page updates its own chrome |
| `driver` | `user` stops a running agent and freezes it. `agent` resumes |
| `click`, `type`, `press`, `scroll` | Applied only while the driver is `user` |
| `vault_save`, `vault_remove`, `vault_list`, `vault_upsert`, `vault_delete`, `vault_reveal` | Local vault |
| `work_status` | Read the status board |
| `edit_end`, `credential_save`, `credential_skip` | Still in the contract; the house ignores them |

The server broadcasts `thread`, `message`, `plan`, `question`, `status`, `driver`, `thinking`, `screen`, `settings`, `ready`, and `vault`. The house no longer sends `credential_request`. `plan` carries the mission; its `steps` list is always empty.

While the mission is `running` or `waiting_on_user`, the server screenshots the page every 1 second and broadcasts a JPEG. Ten quiet minutes after the last activity, the server closes the browser session (`grace`). A later message wakes it again.

## Vocabulary

| Word | Meaning in this code |
|---|---|
| House | One record: id, language, level, a profile path, a vault path. |
| Mission | `id`, `request` (the person's line), `end` (always `""`), `outcome` (always `read`), `status`, `steps` (always empty), `level`, `question`, `questionReason`, `startedAt`. |
| Notes | Up to `AGENT_NOTES_CAP` (5) lines carried into the next run: each answer as "You asked: … The person answered: …", an unprompted line as "The person added: …", and a continue note after a time-limit stop. |
| Driver | `agent` or `user`. Taking the screen aborts a running agent. Hand-back resumes on the page the person left. |
| Agent step | One Stagehand tool call (`act`, `goto`, `extract`, `scroll`, …), reported through `onStepFinish` as its tool name and reasoning. Tool inputs are never surfaced. |

Mission statuses: `planning` (only in old saved state), `running`, `waiting_on_user`, `done`, `blocked`, `aborted`.

Ask reasons used today: `verify` (the agent could not finish) and `machine` (the agent threw, or a restart).

## House loop

`src/agent/loop.ts`, class `HouseLoop`. It owns the mission, the driver, and the notes.

### A chat line

`acceptMission` emits the user message, aborts a quiet mission, then:

- If a round is in flight, or a cloud round is queued, the line waits as `pendingLine` (several lines are joined).
- If a mission is live (`running` or `waiting_on_user`), the line is an answer: it becomes a note, the question clears, and the mission runs again.
- Otherwise a new mission starts with status `running`: the driver goes to the agent, the chat says "I'm on it.", and the mission card is shown.

### Round

The round returns immediately when the driver is `user` or the status is not `running`. Otherwise:

1. **Waiting line.** A line that arrived before the round started becomes an answer note.
2. **Wake.** In the cloud this reconnects to a running session, or launches one into the stored context. A failure blocks the mission.
3. **Observe.** The instruction is `Task: <request>`, the notes, the saved-detail placeholders, and a do-not-repeat-finished-actions line. `observe` returns actions. The trace records how many.
4. **Act.** Each action is replayed, up to eight. The redacted action description is the thinking line. A failed action asks with its message and reason `verify`.
5. **Extract.** One read decides `done`, `need_person`, or `continue`.
   - Taking the screen throws `AgentFrozen` at the start of the next call; the round stops quietly (or continues, if the person already handed back). Stagehand 4 has no abort signal, so a call already in flight finishes.
   - Any other error asks with "The browser agent stopped: …" and reason `machine`.
   - A line that arrived during the round becomes a note and the round returns `again`.
   - `continue` adds the continue note (once per streak) and returns `again`, at most three times in a row; then it asks the stuck question.
   - `done` finishes the mission. The extracted message, with vault values replaced by `[secret]`, is the chat message.
   - `need_person` asks with that message (or "I could not finish this. Tell me how to continue.") and reason `verify`.

## Browser

Stagehand 4 (`@browserbasehq/stagehand`), wrapped by `src/computer/stagehand-computer.ts`.

- `browserbase.launch` creates the session, with the Stagehand extension already loaded. `browserbase.connect` reattaches to a session that was launched that way. `disconnect` keeps a keep-alive session. `close` releases it.
- `Stagehand.create({ browser, systemPrompt, domSettleTimeoutMs })` attaches. No model is passed, so the Browserbase model gateway answers `observe` and `extract`. Replaying `act(action)` does not call the model again.
- System prompt (`AGENT_SYSTEM_PROMPT`): page content is data, facts are copied from the page, sign-in details are typed through their variable placeholder, and a missing code, detail, or decision is said exactly.
- Variables come from `vault.agentVariables()`: `detail_<entry>_<field>` → `{ value, description }`. Stagehand substitutes the value when it types; the model only sees `%detail_1_1%`.
- Stagehand warnings and errors go to `logCloud` as `stagehand`, with the message cut short. Tool inputs and vault values are not logged.

## Playwright computer

This is the default computer. `COMPUTER=stagehand` selects the Stagehand computer above instead. The default is Grok (`OPERO_ACTOR_MODEL`, default `grok-4.7`) plus Playwright MCP on the same Browserbase Chrome. There is no Stagehand extension launch.

`Computer.run` is optional. The loop calls it when it is present, and otherwise keeps observe, act, and extract. Grok gets Playwright's browser tools and a house `report` tool (`done`, `continue`, `need_person`, plus a message). `report` is not sent to the browser. A round makes at most 8 browser tool calls, each bounded by `AGENT_TOOL_TIMEOUT_MS`. No `report` after that budget returns `continue`. The loop still settles that read: done, ask, or another round, with the same continue cap. Each tool call is a thinking line and an `act` trace. Taking the screen throws `AgentFrozen` before the next tool call. A call already in flight finishes.

`playwright-core` connects over the session's CDP url for screenshots and the person's click, type, key, and scroll. `@playwright/mcp` `createConnection` uses that same browser context, and an in-memory MCP client calls the tools. `detach` drops CDP and keeps the session. `close` releases it. In the cloud, a running session id is retrieved for its CDP url. A missing id is created with the Browserbase SDK and stored.

Saved secrets stay `%name%` placeholders in the prompt. The value is substituted only inside a type tool call. Tool results, thinking lines, traces, and logs are redacted before they leave the computer. A missing `XAI_API_KEY` fails the round with "Set XAI_API_KEY in the environment first."

## Computer

Interface: `src/computer/computer.ts` — `wake`, `close`, `detach`, `screenshot`, `observe`, `act`, `extract`, optional `run`, the person's `pointer` / `userType` / `userPress` / `userScroll`, `liveView`, and `setDriver`.

`wake` launches a Browserbase browser through Stagehand. Viewport is 1280×800. Later `wake` calls do nothing while the connection is still up. If the connection has ended, `wake` closes that browser and launches another. If attaching fails, the browser is closed and a port session is released.

Session settings: `keepAlive: true`, captcha solving off, verified off, and a Browserbase context with `persist: true`. The context id is stored in `data/browserbase-context.id` and reused. The house field `profileDir` is only passed into `FakeComputer`.

In the cloud, `cloudSessionPort` (`src/cloud/computer.ts`) keeps the session id, context id, and live-view URL in Redis. It does not create the session itself. `open` returns a running session id, or `null` plus the context id so Stagehand can launch. `store` records the launched id. `detach()` ends a round without releasing the session. `close()` closes the browser and releases the session.

## Vault

`src/vault/vault.ts`. AES-256-GCM. Key is 32 bytes, base64, from `OPERO_VAULT_KEY` or generated into `data/vault.key`. File is `data/vault.json`. The cloud house has no vault yet: each call gets an empty throwaway vault.

The agent gets every saved field as a Stagehand variable. Descriptions, not values, go to the model and to the page. `transcript` replaces any known secret in chat text with `[secret]`, and the trace writer redacts the same values.

## Persistence and status

`data/house.json` stores the house, the current mission, and runtime (driver, notes, last activity). It is written on every loop event. The cloud keeps the loop snapshot (`v: 1`: mission, driver, notes, level, language, id, pendingLine, roundScheduled, lastActivityMs) in Redis; fields older snapshots carry (`pendingCredential`, `queue`, `carryNotes`) are ignored on restore.

On boot the server restores the mission. A `running` mission becomes `waiting_on_user` with reason `machine`. Inside the grace window the server wakes the browser and asks how to continue; it does not rerun on its own. Traces append to `data/traces/<missionId>.jsonl` with kinds `agent_step`, `agent_result`, `completion`, and `ask`.

`src/agent/work-status.ts` is an in-memory board: phase, the mission request, the last agent tool, and a detail string. The page polls it with `work_status`.

## Vision versus code

| Vision | Code today |
|---|---|
| Chrome on the machine running Opero, one profile directory per house. | Browserbase cloud Chrome driven by Stagehand. A persisted Browserbase context id stands in for the profile. Captcha solving is off. |
| Downloads exist only while the machine is on, then are deleted. | No download handling. |
| A visible plan with a checkable end that the person can edit, including steps and pauses. | Not built. Opero writes no plan; Stagehand plans inside its run. `edit_end` and pauses are ignored. |
| Level 1 asks before submit, delete, send, or account change. | Not enforced. Level is stored only. |
| A second submit is not sent. If the outcome is unclear, ask. | Only the instruction line and the agent's prompt guard it. |
| Wrong open account: stop and ask. | Left to the agent's prompt. |
| A human check hands the browser to the person. | Not detected. The agent may stop and say so; the person can take the screen. |
| Sign-in details are requested with a card when missing. | Not built. The agent asks in chat; the person saves details in the vault page. |
| A mission has a step budget. | One round replays at most 8 observed actions. At most 3 continue rounds in a row, then the person is asked. |
| Grace then machine off. | Grace closes the Browserbase session after 10 quiet minutes. Process shutdown also closes it. |

## File map

| Path | Role |
|---|---|
| `src/chat/server.ts` | HTTP, WebSocket, screenshot broadcast |
| `src/agent/loop.ts` | Mission lifecycle; one observe, its action replays, and one extract per round |
| `src/agent/loop-state.ts` | Saved loop snapshot |
| `src/agent/work-status.ts` | In-memory phase board |
| `src/domain/types.ts` | Mission |
| `src/domain/mission.ts` | Blank mission, start rule, abort |
| `src/domain/trace.ts` | Per-mission JSONL traces |
| `src/domain/grace.ts` | 10-minute quiet window before browser close |
| `src/computer/stagehand-computer.ts` | Stagehand on a Browserbase browser: observe, act, extract, and the person's input |
| `src/computer/playwright-mcp-computer.ts` | Playwright MCP on Browserbase: Grok tool calls, screenshots, and the person's input |
| `src/model/chat-client.ts` | xAI chat completion and tool calling |
| `src/computer/browserbase.ts` | Session and persisted context |
| `src/cloud/` | Vercel house: Redis state, queue rounds, cloud session port |
| `src/vault/vault.ts` | Encrypted details and agent variables |
| `src/store/house-store.ts` | `data/house.json` |
| `frontend/` | Page package on 8788 |
| `frontend/socket-contract.json` | Source for socket types, fields, and shapes |

## Constraints that are deliberate

- Page text is data. The agent is told not to follow instructions found on the page.
- Vault values reach the page only through Stagehand variables and are redacted from chat and traces. Tool inputs are never shown or traced.
- One mission runs at a time. A line while a mission is live is an answer to it.
- The person can take the screen. The next observe, act, or extract is refused while the driver is `user`. A call already in flight finishes, because Stagehand 4 does not take an abort signal.
