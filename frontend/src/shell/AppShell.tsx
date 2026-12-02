import type { ReactNode } from "react"
import { useSyncExternalStore } from "react"
import Dock from "../components/Dock"
import { usePending } from "../vm/usePending"
import Ambient from "./Ambient"
import {
  getChatKeyboardState,
  subscribeChatKeyboard,
} from "./chatKeyboard"
import { dockActiveFromRoute } from "./dockActive"
import { dockVisible, navigateDock } from "./dockNavigate"
import { useHashRoute } from "./router"
import Computer from "../screens/Computer"
import { useComputerOverlay } from "./useComputerOverlay"
import { useHouseComputerHandlers } from "../vm/houseShell.tsx"
import "./shell.css"

type AppShellProps = {
  children: ReactNode
}

export default function AppShell({ children }: AppShellProps) {
  const route = useHashRoute()
  const computerOpen = useComputerOverlay()
  const { orbPending } = usePending(route === "home")
  const computerHandlers = useHouseComputerHandlers()
  const keyboard = useSyncExternalStore(
    subscribeChatKeyboard,
    getChatKeyboardState,
    getChatKeyboardState,
  )
  const dockHidden =
    !dockVisible(route, computerOpen) ||
    (route === "chat" && keyboard.open)

  return (
    <div className="app-shell-backdrop">
      <div className="app-shell-phone">
        <Ambient />
        <div
          className="app-shell-content app-shell-safe-top app-shell-safe-bottom app-shell-safe-x"
        >
          {children}
        </div>
        <Dock
          active={dockActiveFromRoute(route, computerOpen)}
          pending={orbPending}
          hidden={dockHidden}
          onNavigate={navigateDock}
        />
        <div className="app-shell-fade" aria-hidden />
        {computerOpen ? (
          <Computer
            onTakeOver={computerHandlers.onTakeOver}
            onGiveBack={computerHandlers.onGiveBack}
            onRemoteInput={computerHandlers.onRemoteInput}
            mapStreamClick={computerHandlers.mapStreamClick}
          />
        ) : null}
      </div>
    </div>
  )
}