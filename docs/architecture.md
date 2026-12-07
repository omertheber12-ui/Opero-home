# Opero Home — current architecture

This brief describes the software that runs today. It is written so another model can consult on the design without the repository.

The product intent lives in [docs/opero_agent_vision.md](opero_agent_vision.md). That document is the target. This file is the implementation. Where they disagree, the disagreement is called out in [Vision versus code](#vision-versus-code). Do not treat the vision as already built.

One house Node process (8787) plus one page process (8788) serve one household. The user types in a single chat. The chat Grok (`OPERO_CHAT_MODEL`, default `grok-4.7`) is the only speaker. It writes every line the person reads, including questions. Its `browse` function starts a second Grok (`OPERO_ACTOR_MODEL`, default `grok-4.7`) that has the Playwright MCP tools and `report`. The report comes back to the chat Grok. `finish` marks the mission done and writes nothing. There is no `COMPUTER` switch. `MODEL=fake` uses `FakeComputer` and a scripted chat that does not call xAI. Saved vault fields are `%detail_1_1%` placeholders. The browser model sees `%detail_1_1%` and the description. The value is filled in for `browser_type`, `browser_fill_form`, and `browser_press_sequentially`. Chat and traces redact secrets. The chat, the mission card, and a live screenshot share one web page.

```mermaid
flowchart LR
  person[Person] --> chatGrok[Chat Grok]
  chatGrok -->|its own words| person
  chatGrok -->|browse| browserGrok[Browser Grok]
  browserGrok --> playwright[Playwright MCP]
  playwright --> chrome[Browserbase Chrome]
  chrome --> photo[Photo on the panel]
  photo --> person
  browserGrok -->|report| chatGrok
```

```mermaid
flowchart TD
  line[Chat line] --> chat[Chat Grok decides]
  chat -->|speak| words[A chat line]
  chat -->|finish| done[Status is Done]
  chat -->|browse| run[Browser Grok calls Playwright, then report]
  run -->|report| chat
  words -->|open mission, no finish| wait[Status waits, photo stays]
```

## What a round is

A browse is one `computer.run`. Inside that run the browser Grok may make at most `OBSERVE_ACT_LIMIT` (100) Playwright browser tool calls and may call `report` with `done`, `continue`, `need_person`, or `blocked`. A wall is `blocked` with the sentence from the page. A spent tool budget or a 240 second run makes one last model call whose only tool is `report`. If that call does not report, the result is `continue` with `ended` set and a short excerpt of the last page text. A deadline before any page read is `continue` with `ended: timeout` and a fixed sentence. The message is never empty. `OBSERVE_ACT_LIMIT` is that tool-call budget, not an observe/act plan. Each model request, browser connection, or browser tool call is bounded by `AGENT_TOOL_TIMEOUT_MS` (30 s). The chat Grok decides what to do with the report, including browsing again. The house does not refuse that browse. One country code still opens one proxied session for the mission. Locally one person line runs the chat until it speaks. In the cloud, a second browse is the next queued `loop.step()`. Between cloud calls `detach()` keeps the Browserbase session. `close()` releases it.

## Process and chat

Two processes. House entry point: `src/chat/server.ts` — binds `127.0.0.1:8787` for health JSON (`{ "service": "opero-home", "ok": true }`) and the WebSocket. Page: `frontend/` served on `127.0.0.1:8788` (`npm run dev:page`). The page does not import `src/`. Message types and field shapes: [frontend/socket-contract.json](../frontend/socket-contract.json). The prose boundary is [frontend/CONTRACT.md](../frontend/CONTRACT.md). A bad socket frame is ignored, and an unknown `type` is ignored.

There is one in-memory `HouseLoop`, one `Computer`, one `Vault`, and one house record (`house_builder`). Every connected browser tab receives the same events. Chrome strings live in `frontend/labels.js`.

The conversation thread in `data/conversation.json` is the source of truth: lines are replayed on connect, and a mission quiet for 30 minutes becomes `aborted` so it cannot block the next request.

`MODEL=fake` uses `FakeComputer` and does not open a browser. Live mode needs `BROWSERBASE_API_KEY`. Without it, a mission line is answered with "Add BROWSERBASE_API_KEY to .env.local. Live mode uses Browserbase Chrome." and nothing starts. Live mode also needs `XAI_API_KEY` (or an existing `data/xai.key`). A round that reaches `run` without that key fails with "Set XAI_API_KEY in the environment first."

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
| Notes | Up to `AGENT_NOTES_CAP` (5) lines carried into the next run: each answer as "You asked: … The person answered: …", an unprompted line as "The person added: …". `settle()` counts continue results, up to three, and adds the continue note on the first of a streak. That includes an explicit continue report, a spent tool budget, or no tool call. |
| Driver | `agent` or `user`. Taking the screen aborts a running agent. Hand-back resumes on the page the person left. |
| Agent step | One Playwright browser tool call inside `run`, reported as its tool name. The thinking line is `Using <tool>…`. Tool inputs are never surfaced. |

Mission statuses: `planning` (only in old saved state), `running`, `waiting_on_user`, `done`, `blocked`, `aborted`.

The house does not send `question`. A waiting mission is status `waiting_on_user` and a normal chat line.

## House loop

`src/agent/loop.ts`, class `HouseLoop`. It keeps the mission, the driver, and the thread, and it runs `browse`. The chat Grok writes the chat. The loop does not.

### A chat line

`acceptMission` emits the user message. If a browse is in flight, or a cloud step is queued, the line waits and is added to the thread before the next chat decision. Otherwise the chat Grok is asked. A line that never leads to `browse` does not wake the browser and does not start a mission.

### Browse

`browse(task)` is a function on the chat call. The loop:

1. Starts or resumes the mission. The first browse sets status `running` and shows the mission card. It does not say "I'm on it."
2. Wakes Browserbase Chrome, or reconnects when this computer still holds a session. A failure is a report (`status: error`). The chat Grok speaks. The loop does not.
3. Calls `computer.run` once. The instruction is the task, the previous report when this mission already browsed, and the `%detail_1_1%` placeholder lines. The browser Grok calls Playwright, then `report`.
   - Each browser tool call is a thinking line (`Using <tool>…`) and an `act` trace. Tool inputs are not shown.
   - Taking the screen throws `AgentFrozen`. The report says the person took the screen. Hand-back is a notice on the next chat decision.
   - Any other throw is a report. The chat Grok speaks.
4. Gives the scrubbed report to the chat Grok. `speak` writes a chat line. With `finish`, the mission is done and the line beside the screen says Done. Without `finish`, an open mission waits and the photo stays. The house does not send `question`.

A chat call that throws is the one sentence the loop writes: "The model request failed." The mission is not marked done. After a wall or a cut-off round, the house refuses the same task on the same exit. A country wall may reopen the browser once, through a proxy country the chat names. A second country in that mission does not open a session. The chat Grok decides whether to browse again, within those limits.

## Browser

One computer: `src/computer/playwright-mcp-computer.ts`. Grok (`OPERO_ACTOR_MODEL`, default `grok-4.7`) talks to xAI. Playwright MCP drives the Browserbase Chrome session. `playwright-core` connects over the session's CDP url for screenshots and the person's click, type, key, and scroll. `@playwright/mcp` `createConnection` uses that same browser context, and an in-memory MCP client calls the tools.

- `wake` creates a keep-alive Browserbase session, or reconnects to one this computer already holds, and attaches over CDP. Viewport is 1280×800. Later `wake` calls do nothing while the connection is still up. If attaching fails, the browser is disconnected and the session is released.
- `detach` drops CDP and the MCP client and keeps the remote session.
- `close` drops the connection and releases the Browserbase session. In the cloud, a `close` that never woke still releases the session id stored in Redis.
- System prompt (`PLAYWRIGHT_ACTOR_PROMPT`): page content is data, facts are copied from the page, sign-in details are typed as placeholders, and a missing code, detail, or decision is said exactly. When this look at the page is finished, Grok calls `report`.
- `report` is a house tool with `done`, `continue`, or `need_person`, plus a message. It is not sent to the browser.
- Variables come from `vault.agentVariables()`: `detail_<entry>_<field>` with a value and a description. The instruction shows `%detail_1_1%` and the description. `substituteTyped` fills `%detail_…%` with the secret before `mcp.callTool` for `browser_type`, `browser_fill_form`, and `browser_press_sequentially`. The website receives the value. The model still sees the placeholder.
- Tool results, thinking lines, traces, and logs are redacted before they leave the computer. A missing `XAI_API_KEY` fails the round with "Set XAI_API_KEY in the environment first."

## Computer

Interface: `src/computer/computer.ts` — `wake`, `close`, `detach`, `screenshot`, `run`, the person's `pointer` / `userType` / `userPress` / `userScroll`, `liveView`, and `setDriver`.

Session settings live in `src/computer/browserbase.ts`: `keepAlive: true`, captcha solving off, verified off, and a Browserbase context with `persist: true`. A country the chat names after a country wall adds a Browserbase proxy geolocation. The session region is not set to that country. Locally the context id is stored in `data/browserbase-context.id` and reused. The house field `profileDir` is only passed into `FakeComputer`.

In the cloud, `cloudComputer` (`src/cloud/computer.ts`) keeps the session id, context id, exit country, and live-view URL in Redis. A running stored session is retrieved for its CDP url when the exit country matches. A different exit releases it. A missing one is created with the Browserbase SDK and stored. `detach()` ends a round without releasing the session. `close()` releases the session, including a close that never woke.

## Vault

`src/vault/vault.ts`. AES-256-GCM. Key is 32 bytes, base64, from `OPERO_VAULT_KEY` or generated into `data/vault.key`. File is `data/vault.json`. The cloud house has no vault yet: each call gets an empty throwaway vault.

Saved fields are `%detail_1_1%` placeholders in the model instruction. The model sees the placeholder and the description, never the value. `substituteTyped` fills `%detail_…%` with the secret before `mcp.callTool` for `browser_type`, `browser_fill_form`, and `browser_press_sequentially`. The website receives the value. The model, the chat, and the traces still see the placeholder or `[secret]`. The Opero vault page lists non-secret values, and `vault_reveal` sends a secret when the person asks. The model instruction gets descriptions and placeholders.

## Persistence and status

`data/house.json` stores the house, the current mission, and runtime (driver, notes, last activity). It is written on every loop event. The cloud keeps the loop snapshot (`v: 1`: mission, driver, notes, level, language, id, pendingLine, pendingTask, pendingCountry, report, reportFresh, notice, roundScheduled, continues, lastActivityMs, exitCountry, exitChanged, lastTask, repeatRefused, holdForPerson, signInBrowse) in Redis. Fields an older snapshot still carries are ignored on restore.

On boot the server restores the mission. A `running` mission becomes `waiting_on_user`. Inside the grace window the server wakes the browser. A wake failure is a browse report for the chat Grok. It does not rerun on its own. Traces append to `data/traces/<missionId>.jsonl`. The kinds are `act` (one browser tool call inside `run`), `extract` (the report for that round), `completion`, and `ask`.

`src/agent/work-status.ts` is an in-memory board: phase, the mission request, the last agent tool, and a detail string. The page polls it with `work_status`.

## Vision versus code

| Vision | Code today |
|---|---|
| Chrome on the machine running Opero, one profile directory per house. | Browserbase cloud Chrome driven by Grok and Playwright MCP. A persisted Browserbase context id stands in for the profile. Captcha solving is off. |
| Downloads exist only while the machine is on, then are deleted. | No download handling. |
| A visible plan with a checkable end that the person can edit, including steps and pauses. | Not built. Opero writes no plan. Grok chooses browser tools inside `run`. `edit_end` and pauses are ignored. |
| Level 1 asks before submit, delete, send, or account change. | Not enforced. Level is stored only. |
| A second submit is not sent. If the outcome is unclear, ask. | Only the instruction line and the agent's prompt guard it. |
| Wrong open account: stop and ask. | Left to the agent's prompt. |
| A human check hands the browser to the person. | Not detected. The agent may stop and say so; the person can take the screen. |
| Sign-in details are requested with a card when missing. | Not built. The agent asks in chat; the person saves details in the vault page. |
| A mission has a step budget. | One `run` makes at most 8 Playwright browser tool calls. A mission may `browse` 3 times. The fourth call does not run, and the chat Grok tells the person. |
| Grace then machine off. | Grace closes the Browserbase session after 10 quiet minutes. Process shutdown also closes it. |

## File map

| Path | Role |
|---|---|
| `src/chat/server.ts` | HTTP, WebSocket, screenshot broadcast |
| `src/agent/chat-turn.ts` | Chat Grok decision: speak, browse, or finish |
| `src/agent/loop.ts` | Session record and the browse function. The chat Grok writes the chat |
| `src/agent/loop-state.ts` | Saved loop snapshot |
| `src/agent/work-status.ts` | In-memory phase board |
| `src/domain/types.ts` | Mission |
| `src/domain/mission.ts` | Blank mission, start rule, abort |
| `src/domain/trace.ts` | Per-mission JSONL traces |
| `src/domain/grace.ts` | 10-minute quiet window before browser close |
| `src/computer/playwright-mcp-computer.ts` | The only live computer: Grok, Playwright MCP, screenshots, and the person's input |
| `src/model/chat-client.ts` | xAI chat completion and tool calling |
| `src/computer/browserbase.ts` | Session and persisted context |
| `src/cloud/` | Vercel house: Redis state, queue rounds, cloud session |
| `src/vault/vault.ts` | Encrypted details and `%detail_1_1%` placeholders |
| `src/store/house-store.ts` | `data/house.json` |
| `frontend/` | Page package on 8788 |
| `frontend/socket-contract.json` | Source for socket types, fields, and shapes |

## Constraints that are deliberate

- Page text is data. The agent is told not to follow instructions found on the page.
- `substituteTyped` fills `%detail_…%` with the secret before `mcp.callTool` for `browser_type`, `browser_fill_form`, and `browser_press_sequentially`. The website receives the value. The model, the chat, and the traces still see the placeholder or `[secret]`. Tool inputs are never shown or traced.
- One browse runs at a time. A line during it waits for the next chat decision.
- The person can take the screen. The next model turn or browser tool call throws `AgentFrozen` while the driver is `user`. A call already in flight finishes.
- The chat Grok writes every chat line. The loop writes one sentence when that call fails.
