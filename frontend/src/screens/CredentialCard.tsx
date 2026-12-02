import { useI18n } from "../i18n/I18nProvider"
import { Icon } from "../components/Icon"
import "./CredentialCard.css"

type CredentialCardProps = {
  onSave(): void
  onSkip(): void
  onCollapse(): void
}

/** Glass sign-in card — fixture-friendly stub until Wave 6 wire. */
export default function CredentialCard({ onSave, onSkip, onCollapse }: CredentialCardProps) {
  const { t } = useI18n()

  return (
    <article className="credential-card lg" data-testid="credential-card">
      <div className="credential-card__header">
        <Icon name="lock" size={20} />
        <div className="credential-card__copy">
          <h2 className="credential-card__title type-title-s--chat">
            {t("computer.signingIn")}
          </h2>
          <p className="credential-card__why type-small">{t("computer.signingInWhy")}</p>
        </div>
        <button
          type="button"
          className="credential-card__collapse"
          aria-label={t("a11y.close")}
          onClick={onCollapse}
        >
          <Icon name="chevron-down" size={20} />
        </button>
      </div>
      <p className="credential-card__stub type-body" aria-hidden>
        ••••••
      </p>
      <div className="credential-card__actions">
        <button type="button" className="credential-card__save" onClick={onSave}>
          Save
        </button>
        <button type="button" className="credential-card__skip" onClick={onSkip}>
          Skip
        </button>
      </div>
    </article>
  )
}