# Opero Home

Local house agent: give a mission, Grok drives Browserbase Chrome through Playwright MCP, and the page shows chat, the mission card, a live screen, and Vault.

## Quick start

```bash
npm install
npm run dev
```

In a second terminal:

```bash
npm run dev:page
```

Open [http://127.0.0.1:8788](http://127.0.0.1:8788). The house socket and health JSON stay on [http://127.0.0.1:8787](http://127.0.0.1:8787). Message types and field shapes live in [frontend/socket-contract.json](frontend/socket-contract.json). [frontend/CONTRACT.md](frontend/CONTRACT.md) explains the boundary. `npm run lanes` fails a diff that mixes the page and the house, or that edits the contract inside a feature change.

Live mode needs `XAI_API_KEY` in the environment (or an existing `data/xai.key` on this machine) and `BROWSERBASE_API_KEY`. The only live computer is Grok (`OPERO_ACTOR_MODEL`, default `grok-4.7`) plus Playwright MCP on Browserbase Chrome. There is no `COMPUTER` switch. `MODEL=fake` uses `FakeComputer` and does not open a browser.

Optional: create a gitignored `.env.local` with `XAI_API_KEY` and `BROWSERBASE_API_KEY` (and optionally `BROWSERBASE_PROJECT_ID`).

### Demo without Grok or Chrome

```bash
MODEL=fake npm run dev
```

Still start the page with `npm run dev:page` and open 8788.

### Tests

```bash
npm test
```

Runs the house suite, then the frontend suite (`npm test --prefix frontend`).

## Environment

| Variable | Purpose |
|----------|---------|
| `XAI_API_KEY` | Grok / xAI key |
| `BROWSERBASE_API_KEY` | Cloud Chrome. Required for live browsing |
| `BROWSERBASE_PROJECT_ID` | Optional. The key identifies the project when this is unset |
| `OPERO_ACTOR_MODEL` | Grok model for the Playwright computer. Default `grok-4.7` |
| `OPERO_VAULT_KEY` | Auto-generated into `data/vault.key` when unset |
| `PORT` | House bind port. Default `8787` (health + WebSocket) |
| `MODEL` | `live` (default) uses Grok and Playwright MCP. `fake` uses `FakeComputer` |

## Notes

- Live browsing opens Chrome at Browserbase and attaches over CDP. It does not launch Chrome on this Mac.
- One mission round wakes that browser and calls the computer once. Grok calls Playwright MCP browser tools, then `report` with done, continue, or need_person. The house loop posts the user line, "I'm on it.", questions, and the report. A later message is a note on the next instruction. Grok does not own the chat.
- Open **Vault** in the header to save a detail. The model sees `%detail_1_1%` and the description. The value is filled in for `browser_type`, `browser_fill_form`, and `browser_press_sequentially`, and chat redacts it.
- The person can take the screen and click, type, and scroll. Handing it back resumes the agent.
- Secrets under `data/` and `.env.local` stay local and are gitignored.
