import type { PageControl } from "../mission-rules.js"

export class AgentFrozen extends Error {
  constructor() {
    super("AgentFrozen")
    this.name = "AgentFrozen"
  }
}

export type PageSnapshot = {
  id: string
  url: string
  text: string
  title: string
  headings: string[]
  controls: PageControl[]
}

export type Computer = {
  wake(): Promise<void>
  close(): Promise<void>
  /** Drop the connection but keep the remote browser session alive for the next wake(). */
  detach(): Promise<void>
  screenshot(): Promise<Buffer>
  screenshotForModel(secrets?: string[]): Promise<Buffer>
  pageText(): Promise<string>
  url(): Promise<string>
  snapshot(): Promise<PageSnapshot>
  act(instruction: string): Promise<void>
  extract(instruction: string): Promise<string>
  observe(instruction?: string): Promise<string>
  fillSecret(description: string, value: string): Promise<void>
  goto(url: string): Promise<void>
  click(x: number, y: number): Promise<void>
  clickRef(ref: number): Promise<void>
  pointer(x: number, y: number): Promise<void>
  type(text: string): Promise<void>
  typeRef(ref: number, text: string): Promise<void>
  press(key: string): Promise<void>
  scroll(direction: "up" | "down"): Promise<void>
  userType(text: string): Promise<void>
  userPress(key: string): Promise<void>
  userScroll(direction: "up" | "down"): Promise<void>
  fill(selector: string, text: string): Promise<void>
  cookies(): Promise<Array<{ name: string; value: string }>>
  liveView(): string
  /** Must be synchronous and side-effect-free; called on restore before wake. */
  setDriver(driver: "agent" | "user"): void
}
