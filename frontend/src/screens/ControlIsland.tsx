import { useI18n } from "../i18n/I18nProvider"
import type { MissionVM } from "../vm/types.ts"
import "./Computer.css"

type ControlIslandProps = {
  expanded: boolean
  userDriving: boolean
  signin: boolean
  handoverSpin: boolean
  mission: MissionVM
  onPress(): void
}

export default function ControlIsland({
  expanded,
  userDriving,
  signin,
  handoverSpin,
  mission,
  onPress,
}: ControlIslandProps) {
  const { t } = useI18n()
  const statusKey = signin
    ? "computer.signingInIsland"
    : userDriving
      ? "computer.youInControl"
      : "computer.operoInControl"

  const step = mission.steps[mission.currentIndex]
  const stepLabel = step
    ? t("now.step", { n: mission.currentIndex + 1 })
    : mission.title

  return (
    <button
      type="button"
      className={`computer-island lgd computer-island--${expanded ? "expanded" : "dot"}${
        userDriving ? " computer-island--you" : " computer-island--opero"
      }${handoverSpin ? " computer-island--spin" : ""}`}
      data-testid="computer-island"
      onClick={onPress}
      aria-label={t("a11y.showControls")}
      aria-expanded={expanded}
    >
      <span className="computer-island__orb" aria-hidden />
      {expanded ? (
        <span className="computer-island__copy">
          <span className="computer-island__status type-label">{t(statusKey)}</span>
          {!signin && stepLabel ? (
            <span className="computer-island__step type-small">
              <bdi>{stepLabel}</bdi>
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  )
}