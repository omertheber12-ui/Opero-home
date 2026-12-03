import { logCloud, type CloudLogInput } from "./cloud-log.js"

export type SessionLogger = (input: CloudLogInput) => void

export function createCachedOpener<T>(opts: {
  launch: () => Promise<T>
  log?: SessionLogger
}): () => Promise<T> {
  let opening: Promise<T> | null = null
  const log = opts.log ?? logCloud
  return () => {
    opening ??= opts.launch().catch((err) => {
      opening = null
      log({
        level: "error",
        where: "computer.session",
        message: "Browserbase session create failed",
        err,
      })
      throw err
    })
    return opening
  }
}
