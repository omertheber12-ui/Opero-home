import { useState } from "react"
import { useI18n } from "../i18n/I18nProvider"
import { Icon } from "../components/Icon"
import type { ApprovalCardProps } from "../vm/types.ts"
import "./ApprovalCard.css"

export default function ApprovalCard({ item, onApprove, onDecline }: ApprovalCardProps) {
  const { t } = useI18n()
  const [approved, setApproved] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleApprove = () => {
    setSaving(true)
    window.setTimeout(() => {
      setSaving(false)
      setApproved(true)
      onApprove(item.id)
    }, 400)
  }

  if (approved) {
    return (
      <div className="approval-card approval-card--approved lg" data-testid="approval-approved">
        <Icon name="check-circle" size={18} />
        <span className="type-body">{t("approval.approved")}</span>
        <span className="approval-card__title type-title-s--chat">{item.title}</span>
      </div>
    )
  }

  return (
    <article className="approval-card lg" data-testid="approval-card">
      <h2 className="approval-card__title type-title-s--chat">{item.title}</h2>
      <p className="approval-card__detail type-body">{item.detail}</p>
      {item.savingText ? (
        <p className="approval-card__saving type-small">
          <bdi>{item.savingText}</bdi>
        </p>
      ) : null}
      {saving ? (
        <p className="approval-card__saving-chip type-label" data-testid="approval-saving">
          {t("approval.saving")}
        </p>
      ) : (
        <div className="approval-card__actions">
          <button
            type="button"
            className="approval-card__approve"
            onClick={handleApprove}
          >
            {t("approval.approve")}
          </button>
          <button
            type="button"
            className="approval-card__decline"
            onClick={() => onDecline(item.id)}
          >
            {t("common.notNow")}
          </button>
        </div>
      )}
    </article>
  )
}