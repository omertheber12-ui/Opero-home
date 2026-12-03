import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, join } from "node:path"

export type ProjectFiles = {
  read(name: string): Promise<string>
  write(name: string, body: string): Promise<void>
}

function assertName(name: string): void {
  if (isAbsolute(name) || name.includes("..")) throw new Error("project file escapes the folder")
}

export function directoryFiles(root: string): ProjectFiles {
  return {
    async read(name) {
      assertName(name)
      return readFile(join(root, name), "utf8")
    },
    async write(name, body) {
      assertName(name)
      const path = join(root, name)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, body)
    },
  }
}
