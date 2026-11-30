import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { afterEach, describe, expect, it } from "vitest"
import { WebSocket, WebSocketServer } from "ws"
import { ACCESS_PROTOCOL, guardConnection, selectAccessProtocol } from "../src/chat/access.js"

const CODE = "house-code-1"
let server: Server | undefined
let wss: WebSocketServer | undefined

async function start(expected: string | undefined): Promise<string> {
  server = createServer((_q, r) => r.end("ok"))
  wss = new WebSocketServer({ server, handleProtocols: selectAccessProtocol })
  wss.on("connection", (socket, request) => {
    if (!guardConnection(socket, request, expected)) return
    socket.send("secret thread")
  })
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve))
  return `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
}

function open(url: string, protocols?: string[]) {
  const socket = new WebSocket(url, protocols)
  const messages: string[] = []
  socket.on("message", (data) => messages.push(String(data)))
  const closed = new Promise<number>((resolve) => socket.on("close", (code) => resolve(code)))
  const opened = new Promise<void>((resolve) => socket.on("open", resolve))
  const firstMessage = new Promise<string>((resolve) => socket.once("message", (data) => resolve(String(data))))
  socket.on("error", () => {})
  return { socket, messages, closed, opened, firstMessage }
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

afterEach(async () => {
  const w = wss
  const s = server
  wss = undefined
  server = undefined
  w?.clients.forEach((c) => c.terminate())
  if (w) await new Promise((r) => w.close(r))
  if (s) await new Promise((r) => s.close(r))
})

describe("access code on a real socket", () => {
  it("closes a client with no protocol and sends nothing", async () => {
    const c = open(await start(CODE))
    expect(await c.closed).toBe(4401)
    expect(c.messages).toEqual([])
  })
  it("closes a client with the wrong code", async () => {
    const c = open(await start(CODE), [ACCESS_PROTOCOL, "wrong-code-1"])
    expect(await c.closed).toBe(4401)
    expect(c.messages).toEqual([])
  })
  it("keeps a client with the right code open and sends data", async () => {
    const c = open(await start(CODE), [ACCESS_PROTOCOL, CODE])
    expect(await c.firstMessage).toBe("secret thread")
    expect(c.socket.readyState).toBe(WebSocket.OPEN)
    expect(c.socket.protocol).toBe(ACCESS_PROTOCOL)
    c.socket.close()
  })
  it("finds the code when other protocols come first", async () => {
    const c = open(await start(CODE), ["x", ACCESS_PROTOCOL, CODE])
    expect(await c.firstMessage).toBe("secret thread")
    c.socket.close()
  })
  it("rejects a client that offers only another protocol", async () => {
    const c = open(await start(CODE), ["something-else"])
    await c.closed
    await pause(100)
    expect(c.messages).toEqual([])
    expect(c.socket.protocol).toBe("")
  })
  it("lets anyone in when no code is configured", async () => {
    const c = open(await start(undefined))
    expect(await c.firstMessage).toBe("secret thread")
    c.socket.close()
  })
})
