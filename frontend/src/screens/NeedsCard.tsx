import { useI18n } from "../i18n/I18nProvider"
import type { NeedsCardProps } from "../vm/types.ts"
import "./NeedsCard.css"

export default function NeedsCard({ item, onReview, onNotNow }: NeedsCardProps) {
  const { t } = useI18n()

  return (
    <article className="needs-card lg needs-glow" data-testid="needs-card">
      <p className="needs-card__eyebrow type-eyebrow">{t("needs.eyebrow")}</p>
      <h2 className="needs-card__title type-title-s">{item.title}</h2>
      <p className="needs-card__detail type-body">{item.detail}</p>
      {item.savingText ? (
        <p className="needs-card__saving type-small">
          <bdi>{item.savingText}</bdi>
        </p>
      ) : null}
      <div className="needs-card__actions">
        <button
          type="button"
          className="needs-card__review"
          onClick={() => onReview(item.id)}
        >
          {t("needs.review")}
        </button>
        <button
          type="button"
          className="needs-card__not-now"
          onClick={() => onNotNow(item.id)}
        >
          {t("common.notNow")}
        </button>
      </div>
    </article>
  )
}