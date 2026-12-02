import type { CatalogKey } from "../i18n/catalog"
import { useI18n } from "../i18n/I18nProvider"
import { Icon } from "./Icon"
import { OperoOrb } from "./marks/OperoOrb"
import "./Dock.css"

export type DockSlot = "home" | "computer" | "chat" | "vault" | "profile"

export type DockProps = {
  active: DockSlot
  pending: boolean
  hidden?: boolean
  onNavigate: (slot: DockSlot) => void
}

type SideSlot = Exclude<DockSlot, "chat">

const SIDE_SLOTS: { slot: SideSlot; icon: "home" | "computer" | "vault" | "profile" }[] = [
  { slot: "home", icon: "home" },
  { slot: "computer", icon: "computer" },
  { slot: "vault", icon: "vault" },
  { slot: "profile", icon: "profile" },
]

const SIDE_A11Y: Record<SideSlot, CatalogKey> = {
  home: "a11y.home",
  computer: "a11y.computer",
  vault: "a11y.vault",
  profile: "a11y.profile",
}

function SideButton({
  slot,
  icon,
  active,
  onNavigate,
}: {
  slot: SideSlot
  icon: "home" | "computer" | "vault" | "profile"
  active: DockSlot
  onNavigate: DockProps["onNavigate"]
}) {
  const { t } = useI18n()
  const isActive = active === slot
  return (
    <button
      type="button"
      className={`dock-slot${isActive ? " is-active" : ""}`}
      data-dock-slot={slot}
      aria-label={t(SIDE_A11Y[slot])}
      aria-current={isActive ? "page" : undefined}
      onClick={() => onNavigate(slot)}
    >
      <Icon name={icon} active={icon === "home" && isActive} size={24} />
    </button>
  )
}

export default function Dock({ active, pending, hidden, onNavigate }: DockProps) {
  const { t } = useI18n()

  if (hidden) return null

  const orbLabel = pending ? t("a11y.orbPending") : t("a11y.orb")
  const chatActive = active === "chat"

  return (
    <nav
      id="tab-bar"
      className="dock lg"
      aria-label={t("a11y.dock")}
    >
      {SIDE_SLOTS.slice(0, 2).map(({ slot, icon }) => (
        <SideButton key={slot} slot={slot} icon={icon} active={active} onNavigate={onNavigate} />
      ))}
      <button
        type="button"
        className={`dock-slot dock-slot--orb${chatActive ? " is-active" : ""}`}
        data-dock-slot="chat"
        aria-label={orbLabel}
        aria-current={chatActive ? "page" : undefined}
        onClick={() => onNavigate("chat")}
      >
        <OperoOrb
          pending={pending}
          className={`dock-orb${chatActive ? " dock-orb--active" : ""}`}
        />
      </button>
      {SIDE_SLOTS.slice(2).map(({ slot, icon }) => (
        <SideButton key={slot} slot={slot} icon={icon} active={active} onNavigate={onNavigate} />
      ))}
    </nav>
  )
}