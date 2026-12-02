import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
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