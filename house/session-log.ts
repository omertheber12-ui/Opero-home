import { BROWSERBASE_API_ORIGIN } from "./config.js"
import type { ProjectFiles } from "./files.js"

export async function browserbaseSessionLogs(sessionId: string, apiKey: string): Promise<string> {
  const response = await fetch(`${BROWSERBASE_API_ORIGIN}/v1/sessions/${sessionId}/logs`, {
    headers: { "X-BB-API-Key": apiKey },
  })
  if (!response.ok) throw new Error(`Browserbase logs ${response.status}`)
  return response.text()
}

export async function saveSessionLogs(input: {
  sessionId: string
  apiKey: string
  files: ProjectFiles
  fetchLogs: (sessionId: string, apiKey: string) => Promise<string>
}): Promise<void> {
  const body = await input.fetchLogs(input.sessionId, input.apiKey)
  await input.files.write(`logs/browser/${input.sessionId}.json`, body)
}
