import { useCallback, useState } from "react"
import Composer from "../components/Composer"
import { NotImplementedError } from "../components/composerMachine"
import { useI18n } from "../i18n/I18nProvider"
import type { MissionVM } from "../vm/types.ts"
import "./Computer.css"

type PlanSheetProps = {
  open: boolean
  mission: MissionVM
  onClose(): void
  onGoalEdit(goal: string): void
  onPlanMessage(input: { text: string; files: File[]; voice?: Blob }): void
}

export default function PlanSheet({
  open,
  mission,
  onClose,
  onGoalEdit,
  onPlanMessage,
}: PlanSheetProps) {
  const { t } = useI18n()
  const [goalDraft, setGoalDraft] = useState(mission.goal)

  const onSend = useCallback(
    (input: { text: string; files: File[] }) => {
      onPlanMessage(input)
    },
    [onPlanMessage],
  )

  const onVoice = useCallback(() => {
    throw new NotImplementedError("voice")
  }, [])

  if (!open) return null

  return (
    <section
      className="plan-block computer-plan sheet lg"
      data-testid="computer-plan"
      aria-labelledby="computer-plan-title"
    >
      <header className="computer-plan__head">
        <h2 id="computer-plan-title" className="computer-plan__title type-title-s">
          {mission.title || t("plan.goal")}
        </h2>
        <button
          type="button"
          className="computer-plan__close"
          onClick={onClose}
          aria-label={t("a11y.hidePlan")}
        >
          ×
        </button>
      </header>
      <label className="computer-plan__goal-label type-eyebrow" htmlFor="computer-plan-goal">
        {t("plan.goal")}
      </label>
      <input
        id="computer-plan-goal"
        className="computer-plan__goal type-input"
        value={goalDraft}
        onChange={(e) => setGoalDraft(e.target.value)}
        onBlur={() => {
          if (goalDraft !== mission.goal) onGoalEdit(goalDraft)
        }}
      />
      <ol className="computer-plan__steps">
        {mission.steps.map((step, index) => (
          <li
            key={`${index}-${step.text}`}
            className={`computer-plan__step computer-plan__step--${step.status}`}
          >
            <span className="type-label">{t("now.step", { n: index + 1 })}</span>
            <span className="type-body">{step.text}</span>
          </li>
        ))}
      </ol>
      <div className="computer-plan__composer">
        <Composer
          tone="dark"
          placeholder={t("composer.plan")}
          onSend={onSend}
          onVoice={onVoice}
        />
      </div>
    </section>
  )
}