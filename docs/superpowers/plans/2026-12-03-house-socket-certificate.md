# House socket certificate

> Source of truth for frame shapes: `docs/superpowers/plans/2026-12-03-home-chat-from-zero.md` (`ClientFrame`, `ViewState`, and the reply-before-plan order in Task 10). This file is only how the page and the house talk. It is not a second design. House roles stay as named in the house plan.

**Goal:** Lock the websocket frames both sides speak for Home and Chat.

**Scope:** One socket. House sends `ViewState`. Page sends `ClientFrame`. Vault and Account get no frames.

---

```mermaid
flowchart LR
  page[Page] -->|mission steer answer driver| house[House]
  house -->|state| page
```

## Frames the house sends (house → page)

One outgoing shape: `ViewState`. Field names:

| Field | Shape |
| --- | --- |
| `type` | `"state"` |
| `greeting` | `string` |
| `homeLine` | `string` |
| `needs` | `{ title: string; body: string; actions: Array<"approve" \| "not-now" \| "review"> } \| null` |
| `now` | `{ step: number; total: number; line: string; site: string } \| null` |
| `today` | `string[]` |
| `next` | `string` |
| `thread` | `Array<{ role: "user" \| "agent"; text: string }>` |
| `plan` | `{ end: string; steps: Array<{ id: string; text: string; done: boolean }>; current: number } \| null` |
| `phase` | `"idle" \| "running" \| "waiting" \| "signing-in"` |
| `driver` | `"user" \| "agent"` |
| `screen` | `{ hidden: boolean; image: string \| null }` |

Every push is a full `ViewState` JSON object. Screen polls and connect also send this same shape.

## Frames the house expects (page → house)

One incoming union: `ClientFrame`. Variants:

| `type` | Fields |
| --- | --- |
| `mission` | `text: string` |
| `steer` | `text: string` |
| `answer` | `action: "approve" \| "not-now" \| "review"` |
| `driver` | `who: "user" \| "agent"` |

`review` is a valid `answer` action. The house accepts it and leaves state unchanged (the page may turn Review into a `mission` instead).

## Order

On `mission` or `steer`:

1. Append the person line to `thread`.
2. Get the conversation reply and append it to `thread`.
3. Publish `ViewState` so the reply is visible on the page.
4. Then run the planner.
5. Then start the worker. The first reply does not wait for the worker.

On connect, send current `ViewState` once. While not idle, poll the screen and send `ViewState` again with updated `screen` (and `signing-in` cover when the password field is up).

## When a field is missing

- Frame is not JSON: ignore. Keep the socket open.
- JSON with unknown or missing `type`: ignore. Keep the socket open.
- Known `type` but a required field is missing or the wrong kind (`text` on `mission`/`steer`, `action` on `answer`, `who` on `driver`): ignore that frame. Do not change state.
- `answer` with `action: "review"`: no state change (fall through).
- `answer` with `action: "approve"` when there is no current plan: no worker start.
- Outgoing `ViewState` always includes every field above. Use empty strings, empty arrays, or `null` — do not omit keys.

## What the house will not send

- No Vault frames and no Account frames.
- No separate socket types for conversation, planner, worker, checker, HomeAgent, or session-log. Those stay inside the house.
- No `steer` or `answer` from the house (page → house only).
- No vault values, API keys, or secret text on any field.
- No second house→page message type besides `ViewState` (`type: "state"`).
