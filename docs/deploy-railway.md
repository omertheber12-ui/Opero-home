# Run the house on Railway

The house is the Node server in `src/chat/server.ts`. There is no access code: until user sign-in lands, the house is open to anyone who knows its address.

## Steps

1. In Railway, create a project from the GitHub repo `omertheber12-ui/Opero-home`. Use the branch `feat/cloud-house` for now, and `main` later.
2. Add a volume to the service and mount it at `/data`. The house keeps its thread, settings and vault there.
3. Set these variables on the service:
   - `HOST=0.0.0.0` so the house accepts outside connections.
   - `OPERO_DATA_DIR=/data`
   - `XAI_API_KEY` is the Grok key.
   - `BROWSERBASE_API_KEY` and `BROWSERBASE_PROJECT_ID` are the Browserbase key and project.
   - `OPERO_VAULT_KEY` is 32 random bytes in base64. Make one with `openssl rand -base64 32`. A new key means the cloud vault starts empty, because the local vault cannot be opened with it.
   Railway sets `PORT` by itself.
4. Under Networking, generate a public domain.
5. The page connects to `wss://<domain>`. It sends no code and no subprotocol.
6. Check the house with `curl https://<domain>/`. It answers with a small health JSON. The health answer is open on purpose, because Railway uses it as the health check.

## Notes

- The house is open until sign-in lands. Anyone with the address can open a socket, read the thread and send missions. Share the address only with people you trust, and do not keep anything in the vault you would not want them to see.
- There is no rate limiting.
