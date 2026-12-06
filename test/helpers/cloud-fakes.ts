import { FakeComputer } from "../../src/computer/computer.js"
import { BROWSER_PAGE_NOT_OPEN } from "../../src/config.js"

/**
 * A FakeComputer shaped like the cloud browser: each function call starts detached, user
 * input fails until `wake()`, `detach()` drops the connection, and `close()` releases only
 * a session it is connected to (an unwoken close does nothing).
 */
export class CloudFakeComputer extends FakeComputer {
  private connected(): void {
    if (!this.awake) throw new Error(BROWSER_PAGE_NOT_OPEN)
  }

  override async detach(): Promise<void> {
    await super.detach()
    this.awake = false
  }

  override async close(): Promise<void> {
    if (!this.awake) {
      this.calls.push("close:unwoken")
      return
    }
    await super.close()
  }

  override async pointer(x: number, y: number): Promise<void> {
    this.connected()
    await super.pointer(x, y)
  }

  override async userScroll(direction: "up" | "down"): Promise<void> {
    this.connected()
    await super.userScroll(direction)
  }

  override async userType(text: string): Promise<void> {
    this.connected()
    await super.userType(text)
  }

  override async userPress(key: string): Promise<void> {
    this.connected()
    await super.userPress(key)
  }
}
