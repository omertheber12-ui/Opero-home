# Run the house on Railway

The house is the Node server in `src/chat/server.ts`. On Railway it runs behind an access code, so only a page that knows the code can use it.

## Steps

1. In Railway, create a project from the GitHub repo `omertheber12-ui/Opero-home`. Use the branch `feat/cloud-house` for now, and `main` later.
2. Add a volume to the service and mount it at `/data`. The house keeps its thread, settings and vault there.
3. Set these variables on the service:
   - `HOST=0.0.0.0` so the house accepts outside connections.
   - `OPERO_DATA_DIR=/data`
   - `OPERO_ACCESS_CODE` is the code the page must send. Make one with `openssl rand -hex 24`, which gives 48 characters. Allowed characters are letters, digits, `-` and `_`, up to 64. On a public address the house refuses to start without a code, or with one shorter than 24 characters.
   - `XAI_API_KEY` is the Grok key.
   - `BROWSERBASE_API_KEY` and `BROWSERBASE_PROJECT_ID` are the Browserbase key and project.
   - `OPERO_VAULT_KEY` is 32 random bytes in base64. Make one with `openssl rand -base64 32`. A new key means the cloud vault starts empty, because the local vault cannot be opened with it.
   Railway sets `PORT` by itself.
4. Under Networking, generate a public domain.
5. The page connects to `wss://<domain>` and sends the access code as the WebSocket subprotocol pair `["opero-access", code]`. The page change for this is separate. The code is entered once on the device and is never put in the URL.
6. Check the house with `curl https://<domain>/`. It answers with a small health JSON. The health answer is open on purpose, because Railway uses it as the health check.

## Notes

- A socket with a missing or wrong code is closed with code 4401 before anything is sent.
- There is no rate limiting, so the code must be long and random. Do not choose a short or memorable one.
- Keep the access code secret. The house never prints it.
