import { dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const binDir = dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  root: binDir,
  test: {
    include: ["phone-context.test.mjs"],
  },
})