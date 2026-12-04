import Browserbase from "@browserbasehq/sdk"
import { logCloud } from "./cloud-log.js"

/** Resolve the Browserbase live-view URL for an open session. */
export async function fetchLiveViewUrl(sessionId: string, apiKey: string): Promise<string | null> {
  if (!sessionId || !apiKey) return null
  try {
    const client = new Browserbase({ apiKey })
    const urls = await client.sessions.debug(sessionId)
    return urls.debuggerFullscreenUrl || urls.debuggerUrl || null
  } catch (err) {
    logCloud({
      level: "warn",
      where: "computer.liveView",
      message: "Browserbase live-view fetch failed",
      err,
    })
    return null
  }
}
