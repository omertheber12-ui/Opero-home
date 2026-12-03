# Page socket certificate

> Taken from the Home / Chat / computer screens in `docs/superpowers/plans/2026-12-03-page-home-chat.md` and the Home-Chat + handoff PDFs. This file is only how the page and the house talk. It is not a second design. Stage 3 reconciles field names with the house certificate.

**Goal:** Lock the websocket frames the page sends and expects for Home, Chat, and the computer.

**Scope:** One socket. Page sends `ClientFrame`. House sends `ViewState`. Vault and Account get no frames. Dock only changes the local route. Not-built screens say exactly: `This screen is not built yet`.

---

```mermaid
flowchart LR
  page[Page] -->|mission steer answer driver| house[House]
  house -->|state jpeg| page
```

## Frames I send (page → house)

One outgoing union: `ClientFrame`. Variants and field names:

| Screen action | Frame |
| --- | --- |
| Composer send on Home / Chat, or insurance prompt | `{ type: "mission", text: string }` |
| Plan chips or "Change the plan…" on the computer | `{ type: "steer", text: string }` |
| Chat "Approve" | `{ type: "answer", action: "approve" }` |
| Home / Chat "Not now" | `{ type: "answer", action: "not-now" }` |
| Home "Review with Opero" | `{ type: "answer", action: "review" }` |
| Computer "Take over" | `{ type: "driver", who: "user" }` |
| Computer "Give back to Opero" | `{ type: "driver", who: "agent" }` |

`text` and `action` / `who` are always present on a frame I send. I do not send empty `text`.

## Frames I expect (house → page)

One incoming shape: `ViewState` with `type: "state"`. Field names I draw from:

| Field | Shape | Screen use |
| --- | --- | --- |
| `type` | `"state"` | Accept only this house→page type |
| `greeting` | `string` | Home / empty Chat hello |
| `homeLine` | `string` | Home headline |
| `needs` | `{ title: string; body: string; actions: Array<"approve" \| "not-now" \| "review"> } \| null` | Needs / approval card |
| `now` | `{ step: number; total: number; line: string; site: string } \| null` | Now card, status strip, computer step row |
| `today` | `string[]` | Home activity list |
| `next` | `string` | Home "Next up" |
| `thread` | `Array<{ role: "user" \| "agent"; text: string }>` | Chat bubbles |
| `plan` | `{ end: string; steps: Array<{ id: string; text: string; done: boolean }>; current: number } \| null` | Mission card / plan sheet |
| `phase` | `"idle" \| "running" \| "waiting" \| "signing-in"` | Running vs signing cover |
| `driver` | `"user" \| "agent"` | Take over vs give back |
| `screen` | `{ hidden: boolean; image: string \| null }` | Jpeg stream / thumb; when `hidden` is true, hide jpeg and show signing-in |

Every push is a full `ViewState` JSON object. Connect and later screen polls use the same shape. The jpeg is `screen.image` (base64, no data-URL prefix).

## Order

After I send `mission` or `steer`:

1. I expect a `ViewState` where `thread` already holds the person line and the agent reply.
2. That reply is visible before `plan` appears or updates for the run.
3. Later pushes may add or revise `plan`, `now`, `today`, `needs`, and `screen` while the worker runs.
4. The first reply must not wait for the worker or the jpeg.

On connect I wait for one full `ViewState` before drawing house-backed screens.

## When a field is missing

- Frame is not JSON: ignore. Keep the socket open.
- JSON whose `type` is not `"state"`: ignore. Keep the socket open.
- Known `type: "state"` but a field is missing or the wrong kind: treat that field as empty — empty string, empty array, or `null` — and keep drawing the rest. Do not close the socket.
- `needs` null or incomplete: no needs / approval card.
- `now` null: no Now card, status strip, or computer step line.
- `plan` null: no mission card / plan sheet.
- `thread` missing or empty: empty Chat.
- `screen.image` null and `screen.hidden` false: computer shows a connecting fallback, not a jpeg.
- `screen.hidden` true: never paint jpeg; show the signing-in cover; Take over stays disabled.
- I never send a `ClientFrame` with a missing required field.

## What I will not send

- No Vault frames and no Account frames. Dock Vault / Account only changes the local route to the not-built screen (`This screen is not built yet`).
- No frames for dock Home / Chat / Computer, Watch, close computer, plan open / close, or attach / mic (those stay local or dead).
- No house→page types from the page.
- No vault values, passwords, API keys, or secret text on any field.
- No second page→house message type besides `mission`, `steer`, `answer`, and `driver`.
