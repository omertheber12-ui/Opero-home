import type { Fact } from "../shared/types.js"
import type { ProjectFiles } from "./files.js"

export class HomeAgent {
  constructor(
    private files: ProjectFiles,
    private now: () => number,
  ) {}

  async routine(): Promise<string[]> {
    let facts: Fact[] = []
    try {
      const parsed: unknown = JSON.parse(await this.files.read("facts.json"))
      if (Array.isArray(parsed)) facts = parsed as Fact[]
    } catch {
      facts = []
    }
    const lines = facts.map((fact) => fact.evidence).filter((line) => line.trim()).slice(0, 3)
    await this.files.write("conclusions.json", JSON.stringify(lines))
    await this.log("routine", "wrote conclusions")
    return lines
  }

  async log(tool: string, outcome: string): Promise<void> {
    const name = "logs/home.jsonl"
    let prior = ""
    try {
      prior = await this.files.read(name)
    } catch {
      prior = ""
    }
    const line = JSON.stringify({ agent: "home", at: this.now(), tool, outcome })
    await this.files.write(name, `${prior}${line}\n`)
  }
}
