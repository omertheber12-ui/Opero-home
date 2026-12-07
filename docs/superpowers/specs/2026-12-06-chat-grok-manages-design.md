# Chat Grok manages the mission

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

The chat Grok is the only speaker. A reply and a question are both its own message. The house loop does not offer say or ask.

`browse(task)` is a function on that call. It runs the browser Grok in `src/computer/playwright-mcp-computer.ts`, which has the Playwright MCP tools and `report`. The scrubbed report is the function result. The chat Grok then speaks, calls `browse` again, or calls `finish`.

`finish` writes nothing. It marks the mission done so the line beside the Computer panel says Done. A turn that ends in text with an open mission and no `finish` stays `waiting_on_user`, so the photo stays up. A turn that never calls `browse` does not wake the browser.

## What the server still does

The server on 8787 holds the socket, the vault, and the Chrome session. It is not an agent.

Inside `browse`:

- The instruction is the task, the previous report for this mission, and the `%detail_1_1%` placeholder lines. Vault values are filled only on type, fill, and press.
- Each Playwright call updates the italic line and the work status.
- The JPEG every second goes to the Computer panel while the mission is running or waiting. Neither Grok receives it.
- One browse runs at a time. A person line during it is added to the thread before the next decision.
- Taking the screen freezes the browser Grok. Hand-back is a notice on the next decision.
- The house does not cap how many times the chat Grok may browse. One browser run stops after 100 Playwright calls or 240 seconds, then the chat decides again.

The loop writes "The model request failed." only when the chat call itself throws. A wake failure or a thrown browser is a failed browse result.

## Models

Both use grok-4.7 through `src/model/chat-client.ts`. `OPERO_CHAT_MODEL` and `OPERO_ACTOR_MODEL` override them. `MODEL=fake` uses the scripted chat. The page and the socket contract stay. The house does not send `question` for this flow.
