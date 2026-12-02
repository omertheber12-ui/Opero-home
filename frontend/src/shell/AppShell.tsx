import type { ReactNode } from "react"
import Ambient from "./Ambient"
import "./shell.css"

type AppShellProps = {
  children: ReactNode
}

export default function AppShell({ children }: AppShellProps) {
  return (
    <div className="app-shell-backdrop">
      <div className="app-shell-phone">
        <Ambient />
        <div
          className="app-shell-content app-shell-safe-top app-shell-safe-bottom app-shell-safe-x"
        >
          {children}
        </div>
        <div className="app-shell-fade" aria-hidden />
      </div>
    </div>
  )
}