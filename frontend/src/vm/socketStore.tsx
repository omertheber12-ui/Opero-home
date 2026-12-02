import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import {
  foldSocketMessages,
  initialSocketStore,
  reduceSocketMessage,
  type InboundMessage,
  type SocketStoreState,
} from "./socketState.ts"

export type SocketStoreApi = {
  getState(): SocketStoreState
  subscribe(listener: () => void): () => void
  apply(message: InboundMessage): void
  setConnected(connected: boolean): void
  setUserName(name: string): void
}

function createSocketStore(seed?: SocketStoreState): SocketStoreApi {
  let state = seed ?? initialSocketStore()
  const listeners = new Set<() => void>()

  const notify = () => {
    for (const listener of listeners) listener()
  }

  return {
    getState() {
      return state
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    apply(message) {
      state = reduceSocketMessage(state, message)
      notify()
    },
    setConnected(connected) {
      if (state.connected === connected) return
      state = { ...state, connected }
      notify()
    },
    setUserName(name) {
      if (state.userName === name) return
      state = { ...state, userName: name }
      notify()
    },
  }
}

const SocketStoreContext = createContext<SocketStoreApi | null>(null)

export function SocketStoreProvider({
  children,
  initialMessages,
  userName,
}: {
  children: ReactNode
  initialMessages?: InboundMessage[]
  userName?: string
}) {
  const api = useMemo(() => {
    const seed = initialSocketStore(userName ?? "")
    const state = initialMessages?.length
      ? foldSocketMessages(initialMessages, seed)
      : seed
    return createSocketStore(state)
  }, [initialMessages, userName])

  return (
    <SocketStoreContext.Provider value={api}>{children}</SocketStoreContext.Provider>
  )
}

export function useSocketStore(): SocketStoreApi | null {
  return useContext(SocketStoreContext)
}

export function useSocketState(): SocketStoreState {
  const api = useSocketStore()
  if (!api) {
    return initialSocketStore()
  }
  return useSyncExternalStore(api.subscribe, api.getState, api.getState)
}