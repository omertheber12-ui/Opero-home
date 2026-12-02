import type { ReactNode } from "react"
import { useSyncExternalStore } from "react"
import Dock from "../components/Dock"
import { useI18n } from "../i18n/I18nProvider"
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
import { setComputerOverlayOpen } from "./computerOverlay"
import { useComputerOverlay } from "./useComputerOverlay"
import { useHouseComputerHandlers } from "../vm/houseShell.tsx"
import { useChatVM } from "../vm/useChatVM.ts"
import { useHomeVM } from "../vm/useHomeVM.ts"
import VerifySurface from "./VerifySurface"
import "./shell.css"

type AppShellProps = {
  children: ReactNode
}

export default function AppShell({ children }: AppShellProps) {
  const { locale } = useI18n()
  const route = useHashRoute()
  const computerOpen = useComputerOverlay()
  const { orbPending } = usePending(route === "home")
  const computerHandlers = useHouseComputerHandlers()
  const chat = useChatVM()
  const home = useHomeVM()
  const keyboard = useSyncExternalStore(
    subscribeChatKeyboard,
    getChatKeyboardState,
    getChatKeyboardState,
  )
  const dockHidden =
    !dockVisible(route, computerOpen) ||
    (route === "chat" && keyboard.open)
  const watchLabel = locale === "he" ? "צפייה במסך מלא" : "Watch full screen"
  const missionText = chat.mission?.title ?? "—"
  const endLabel = locale === "he" ? "סיום" : "End"
  const live =
    route === "home" ? home.connection === "live" : chat.connection === "live"
  const connText =
    locale === "he" ? (live ? "מחובר" : "לא מחובר") : live ? "Live" : "Offline"
  const readyBadge = live
    ? locale === "he"
      ? "מוכן"
      : "Ready"
    : locale === "he"
      ? "לא מוכן"
      : "Not ready"
  const missionPlaceholder = locale === "he" ? "תנו משימה…" : "Give a mission…"
  const sendLabel = locale === "he" ? "שליחה" : "Send"
  const insuranceLabel = locale === "he" ? "בדיקת הביטוח" : "Check my insurance"

  return (
    <div className="app-shell-backdrop">
      <div className="app-shell-phone">
        <Ambient />
        <div
          className="app-shell-content app-shell-safe-top app-shell-safe-bottom app-shell-safe-x"
        >
          {children}
        </div>
        <VerifySurface
          missionText={missionText}
          thinking={chat.thinking ? "…" : null}
          endLabel={endLabel}
          connText={connText}
          readyBadge={readyBadge}
          missionPlaceholder={missionPlaceholder}
          sendLabel={sendLabel}
          insuranceLabel={insuranceLabel}
          includeComposerHooks={route !== "chat"}
          onOpenComputer={() => setComputerOverlayOpen(true)}
        />
        <button
          type="button"
          id="watch-open"
          className="sr-only"
          onClick={() => setComputerOverlayOpen(true)}
        >
          {watchLabel}
        </button>
        <Dock
          active={dockActiveFromRoute(route, computerOpen)}
          pending={orbPending}
          hidden={dockHidden}
          onNavigate={navigateDock}
        />
        <div className="app-shell-fade" aria-hidden />
        <Computer
          open={computerOpen}
          onTakeOver={computerHandlers.onTakeOver}
          onGiveBack={computerHandlers.onGiveBack}
          onRemoteInput={computerHandlers.onRemoteInput}
          mapStreamClick={computerHandlers.mapStreamClick}
        />
      </div>
    </div>
  )
}
