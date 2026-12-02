import react from "@vitejs/plugin-react"
import { cpSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig, type Plugin } from "vite"

const root = fileURLToPath(new URL(".", import.meta.url))

/** Copy PWA shell files and static assets beside the Vite bundle. */
function copyPwaShell(): Plugin {
  return {
    name: "copy-pwa-shell",
    closeBundle() {
      const out = resolve(root, "dist")
      for (const file of ["sw.js", "manifest.webmanifest"]) {
        cpSync(resolve(root, file), resolve(out, file))
      }
      cpSync(resolve(root, "assets"), resolve(out, "assets"), { recursive: true })
    },
  }
}

export default defineConfig({
  plugins: [react(), copyPwaShell()],
  root: ".",
  build: {
    outDir: "dist",
  },
  server: {
    host: "127.0.0.1",
    port: 8788,
  },
  preview: {
    host: "127.0.0.1",
    port: 8788,
  },
})