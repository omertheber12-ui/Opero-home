import type { BrowserPort } from "./worker.js"

export type SessionLike = {
  goto(url: string): Promise<unknown>
  url(): string
  text(): Promise<string>
  act(instruction: string): Promise<unknown>
  extract(instruction: string): Promise<string>
  passwordVisible(): Promise<boolean>
  liveUrl(): string | null
  /** Open the cloud session if needed (for live-view + password checks). */
  ensure(): Promise<void>
}

export type LivePort = BrowserPort & {
  passwordVisible(): Promise<boolean>
  liveUrl(): string | null
  ensure(): Promise<void>
}

export function portFromSession(session: SessionLike): LivePort {
  return {
    async goto(url) {
      await session.goto(url)
      return { url: session.url(), text: await session.text() }
    },
    async act(instruction) {
      await session.act(instruction)
      return { url: session.url(), text: await session.text() }
    },
    async extract(instruction) {
      const quote = await session.extract(instruction)
      return { url: session.url(), text: await session.text(), quote }
    },
    passwordVisible: () => session.passwordVisible(),
    liveUrl: () => session.liveUrl(),
    ensure: () => session.ensure(),
  }
}
