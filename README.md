# Opero Home

Local house agent: give a mission, Grok plans it, Playwright drives Browserbase Chrome, and the page shows chat, plan, a live screen, and Vault.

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

Live mode needs `XAI_API_KEY` in the environment (or an existing `data/xai.key` on this machine). The default computer is Grok plus Playwright MCP on Browserbase, so live mode needs `XAI_API_KEY` and `BROWSERBASE_API_KEY`. `COMPUTER=stagehand` uses the old Stagehand computer until it is removed.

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
| `OPERO_PLANNER_MODEL` | Default `grok-4.7` |
| `OPERO_ACTOR_MODEL` | Default `grok-4.7` |
| `OPERO_VAULT_KEY` | Auto-generated into `data/vault.key` when unset |
| `PORT` | House bind port. Default `8787` (health + WebSocket) |
| `MODEL` | `live` (default) or `fake` |

## Notes

- Live browsing opens Chrome at Browserbase and attaches over CDP. It does not launch Chrome on this Mac. Network routing through your IP is a separate later knob.
- Each turn the actor gets a numbered list of visible controls and clicks by number. Typing moves the pointer and enters one character at a time. Pixel clicks are fallback only.
- The finish gate posts only page-grounded lines to chat. A paraphrased `done` is recovered from the page or nudged to click/scroll/copy — not accepted as a summary.
- Open **Vault** in the header to save a detail by the case it fits. The value is never shown in chat or sent to the model.
- If a site asks for a person (Google, Cloudflare, or a security verification page), Opero pauses and sends the Browserbase live view. Finish the check there, or take control of the Computer picture, then press I'm done.
- Secrets under `data/` and `.env.local` stay local and are gitignored.
