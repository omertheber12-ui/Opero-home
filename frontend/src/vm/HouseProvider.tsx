import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react"
import { createConnection } from "../lib/connection.mjs"
import { resolveHouse, transportFor } from "../lib/config.mjs"
import { createHttpConnection } from "../lib/http-connection.mjs"
import { readFrame } from "../lib/read-frame.mjs"
import type { PageToHouseMessage } from "../lib/houseOutbound.ts"
import { savedUserName } from "../lib/userName.ts"
import type { InboundMessage } from "./socketState.ts"
import { SocketStoreProvider, useSocketStore } from "./socketStore.tsx"
import { fixturesEnabled } from "./useFixtures.ts"

export type HouseSend = (message: PageToHouseMessage) => boolean

const HouseSendContext = createContext<HouseSend | null>(null)

export function useHouseSend(): HouseSend | null {
  return useContext(HouseSendContext)
}

type ConnectionApi = {
  connect(): void
  reconnectNow(): void
  send(text: string): boolean
  isOpen(): boolean
}

function HouseLiveWire({ children }: { children: ReactNode }) {
  const store = useSocketStore()
  const connectionRef = useRef<ConnectionApi | null>(null)
  const sendRef = useRef<HouseSend>(() => false)

  sendRef.current = (message) => {
    const conn = connectionRef.current
    if (!conn) return false
    return conn.send(JSON.stringify(message))
  }

  const send = useCallback<HouseSend>((message) => sendRef.current(message), [])

  useEffect(() => {
    if (!store) return

    const params = new URLSearchParams(window.location.search)
    const houseUrl = resolveHouse(window.location, params)
    if (!houseUrl) return

    const onMessage = (event: { data: string }) => {
      const frame = readFrame(event.data)
      if (!frame) return
      store.apply(frame as InboundMessage)
    }

    const connection: ConnectionApi =
      transportFor(houseUrl) === "http"
        ? createHttpConnection({
            base: houseUrl,
            isHidden: () => document.visibilityState === "hidden",
            onOpen: () => store.setConnected(true),
            onClose: () => store.setConnected(false),
            onMessage,
          } as Parameters<typeof createHttpConnection>[0])
        : createConnection({
            url: houseUrl,
            isHidden: () => document.visibilityState === "hidden",
            onOpen: () => store.setConnected(true),
            onClose: () => store.setConnected(false),
            onMessage,
          } as Parameters<typeof createConnection>[0])

    connectionRef.current = connection
    connection.connect()

    const onVisible = () => {
      if (document.visibilityState === "visible") connection.reconnectNow()
    }
    const onOnline = () => connection.reconnectNow()

    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("online", onOnline)

    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("online", onOnline)
      connectionRef.current = null
      store.setConnected(false)
    }
  }, [store])

  return (
    <HouseSendContext.Provider value={send}>{children}</HouseSendContext.Provider>
  )
}

function HouseSendFixtureStub({ children }: { children: ReactNode }) {
  return (
    <HouseSendContext.Provider value={null}>{children}</HouseSendContext.Provider>
  )
}

export function HouseProvider({ children }: { children: ReactNode }) {
  const live = useMemo(
    () => (typeof window !== "undefined" ? !fixturesEnabled(true) : false),
    [],
  )
  const userName = savedUserName()

  return (
    <SocketStoreProvider userName={userName}>
      {live ? (
        <HouseLiveWire>{children}</HouseLiveWire>
      ) : (
        <HouseSendFixtureStub>{children}</HouseSendFixtureStub>
      )}
    </SocketStoreProvider>
  )
}