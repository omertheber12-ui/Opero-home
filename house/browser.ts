import type { BrowserPort } from "./worker.js"

export type SessionLike = {
  goto(url: string): Promise<unknown>
  url(): string
  text(): Promise<string>
  act(instruction: string): Promise<unknown>
  extract(instruction: string): Promise<string>
  passwordVisible(): Promise<boolean>
  shot(): Promise<Buffer>
}

export type LivePort = BrowserPort & {
  passwordVisible(): Promise<boolean>
  shot(): Promise<Buffer | null>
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
    async shot() {
      if (await session.passwordVisible()) return null
      return session.shot()
    },
  }
}
