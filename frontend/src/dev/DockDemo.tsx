import { useState } from "react"
import Dock, { type DockSlot } from "../components/Dock"

export default function DockDemo() {
  const [active, setActive] = useState<DockSlot>("chat")
  const [pending, setPending] = useState(true)

  return (
    <div style={{ minHeight: "100dvh", padding: 16 }}>
      <h1 style={{ margin: "0 0 16px", fontSize: 18 }}>Dock demo</h1>
      <label style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input
          type="checkbox"
          checked={pending}
          onChange={(e) => setPending(e.target.checked)}
        />
        Pending dot
      </label>
      <Dock active={active} pending={pending} onNavigate={setActive} />
    </div>
  )
}