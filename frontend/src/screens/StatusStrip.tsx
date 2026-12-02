import { useI18n } from "../i18n/I18nProvider"
import type { StatusStripProps } from "../vm/types.ts"
import "./StatusStrip.css"

export default function StatusStrip({ mission, onWatch }: StatusStripProps) {
  const { t } = useI18n()

  return (
    <button
      type="button"
      className="status-strip lg"
      data-testid="status-strip"
      onClick={onWatch}
    >
      <span className="status-strip__dot pulse-dot" aria-hidden />
      <span className="status-strip__text type-label">{mission.title}</span>
      <span className="status-strip__watch type-label">{t("mission.watch")}</span>
    </button>
  )
}