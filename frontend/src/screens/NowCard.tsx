import { useI18n } from "../i18n/I18nProvider"
import type { CatalogKey } from "../i18n/catalog"
import type { ComputerThumbProps, NowCardProps } from "../vm/types.ts"
import ComputerThumb from "./ComputerThumb"
import "./NowCard.css"

function missionEyebrowKey(status: NowCardProps["mission"]["status"]): CatalogKey {
  if (status === "waiting") return "now.waiting"
  if (status === "running") return "mission.working"
  return "now.eyebrow"
}

type NowCardViewProps = NowCardProps & {
  thumb: Pick<ComputerThumbProps, "streamSrc" | "hidden">
}

export default function NowCard({ mission, onWatch, thumb }: NowCardViewProps) {
  const { t } = useI18n()
  const eyebrowKey = missionEyebrowKey(mission.status)
  const stepLabel = t("now.step", { n: mission.currentIndex + 1 })

  return (
    <article className="now-card" data-testid="now-card">
      <p
        className={`now-card__eyebrow type-eyebrow${
          mission.status === "waiting" ? " now-card__eyebrow--waiting" : ""
        }`}
        data-testid="now-eyebrow"
      >
        {t(eyebrowKey)}
      </p>
      <h2 className="now-card__title type-title-card">{mission.title}</h2>
      {mission.summary ? (
        <p className="now-card__summary type-body">
          <bdi>{mission.summary}</bdi>
        </p>
      ) : null}
      <p className="now-card__step type-label">{stepLabel}</p>
      <div className="now-card__progress" aria-hidden>
        {mission.steps.map((step, index) => (
          <span
            key={`${index}-${step.text}`}
            className={`now-card__segment now-card__segment--${step.status}`}
          />
        ))}
      </div>
      <ComputerThumb
        streamSrc={thumb.streamSrc}
        hidden={thumb.hidden}
        size="card"
        onPress={onWatch}
      />
      <button type="button" className="now-card__watch" onClick={onWatch}>
        {t("now.watch")}
      </button>
      {mission.host ? (
        <p className="now-card__host type-small">
          <bdi>{mission.host}</bdi>
        </p>
      ) : null}
    </article>
  )
}