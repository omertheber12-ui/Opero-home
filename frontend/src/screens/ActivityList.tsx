import { useId, useState } from "react"
import { Icon } from "../components/Icon"
import { useI18n } from "../i18n/I18nProvider"
import type { ActivityListProps } from "../vm/types.ts"
import "./ActivityList.css"

export default function ActivityList({ today, next, defaultOpen = false }: ActivityListProps) {
  const { t } = useI18n()
  const panelId = useId()
  const [open, setOpen] = useState(defaultOpen)

  return (
    <section className="activity-list lg" data-testid="activity-list">
      <button
        type="button"
        className="activity-list__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="type-eyebrow activity-list__label">{t("activity.today")}</span>
        <Icon
          name="chevron-down"
          size={20}
          className={`chevron activity-list__chevron${open ? " is-open" : ""}`}
        />
      </button>
      <div
        id={panelId}
        className={`activity-list__panel${open ? " activity-list__panel--open" : ""}`}
        hidden={!open}
      >
        {today.length === 0 ? (
          <p className="activity-list__empty type-small">{t("activity.empty")}</p>
        ) : (
          <ul className="activity-list__items">
            {today.map((item) => (
              <li key={`${item.time}-${item.text}`} className="activity-list__row">
                <time className="activity-list__time type-label">
                  <bdi>{item.time}</bdi>
                </time>
                <span className="activity-list__text type-small">{item.text}</span>
              </li>
            ))}
          </ul>
        )}
        {next ? (
          <div className="activity-list__next">
            <p className="activity-list__next-label type-eyebrow">{t("activity.next")}</p>
            <p className="activity-list__next-title type-title-s">{next.title}</p>
            <p className="activity-list__next-when type-small">
              <bdi>{next.when}</bdi>
            </p>
          </div>
        ) : null}
      </div>
    </section>
  )
}