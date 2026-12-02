import { useI18n } from "../i18n/I18nProvider"
import type { MissionCardProps } from "../vm/types.ts"
import "./MissionCard.css"

export default function MissionCard({ mission, onWatch }: MissionCardProps) {
  const { t } = useI18n()

  return (
    <article className="mission-card lg" data-testid="mission-card">
      <p className="mission-card__eyebrow type-eyebrow">{t("mission.working")}</p>
      <h2 className="mission-card__title type-title-s--chat">{mission.title}</h2>
      {mission.summary ? (
        <p className="mission-card__summary type-body">
          <bdi>{mission.summary}</bdi>
        </p>
      ) : null}
      <button type="button" className="mission-card__watch" onClick={onWatch}>
        {t("mission.watch")}
      </button>
    </article>
  )
}