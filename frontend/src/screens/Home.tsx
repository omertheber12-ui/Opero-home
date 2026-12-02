import { useCallback } from "react"
import { Wordmark } from "../components/marks/Wordmark"
import { useI18n } from "../i18n/I18nProvider"
import { setComputerOverlayOpen } from "../shell/computerOverlay"
import { useComputerVM } from "../vm/useComputerVM.ts"
import { useHomeVM } from "../vm/useHomeVM.ts"
import { usePending } from "../vm/usePending"
import ActivityList from "./ActivityList"
import { greetingCatalogKey, headlineCatalogKey } from "./homeCopy"
import "./Home.css"
import NeedsCard from "./NeedsCard"
import NowCard from "./NowCard"
import { useActivityDefaultOpen } from "./useActivityDefaultOpen"

export default function Home() {
  const { t, locale } = useI18n()
  const home = useHomeVM()
  const computer = useComputerVM()
  const { headline, showNeedsCard, items, notNow } = usePending(true)
  const activityDefaultOpen = useActivityDefaultOpen()

  const greetKey = greetingCatalogKey(new Date().getHours())
  const headlineKey = headlineCatalogKey(headline)
  const headlineText = headline > 1 ? t(headlineKey, { n: headline }) : t(headlineKey)

  const firstPending = showNeedsCard ? items[0] : undefined

  const onReview = useCallback((_id: string) => {
    window.location.hash = "#chat"
  }, [])

  const onNotNow = useCallback(() => {
    notNow()
  }, [notNow])

  const onWatch = useCallback(() => {
    setComputerOverlayOpen(true)
  }, [])

  const live = home.connection === "live"
  const connText =
    locale === "he" ? (live ? "מחובר" : "לא מחובר") : live ? "Live" : "Offline"

  return (
    <div className="home" data-testid="home-screen">
      <header className="home__header">
        <Wordmark />
        <div
          className={`home__status lg type-live${live ? "" : " home__status--offline"}`}
          dir="ltr"
        >
          <span
            className={`home__status-dot${live ? " pulse-dot" : ""}`}
            aria-hidden
          />
          <span>{t(live ? "status.live" : "status.offline")}</span>
        </div>
        <span id="conn-text" className="sr-only">
          {connText}
        </span>
      </header>

      <p className="home__greeting type-body-lg">
        {t(greetKey)}, {home.userName}
      </p>
      <p className="home__headline type-display-m">{headlineText}</p>

      <div className="home__stack">
        {firstPending ? (
          <NeedsCard item={firstPending} onReview={onReview} onNotNow={onNotNow} />
        ) : null}
        {home.mission ? (
          <NowCard
            mission={home.mission}
            onWatch={onWatch}
            thumb={{
              streamSrc: computer.streamSrc,
              hidden: computer.passwordOnScreen,
            }}
          />
        ) : null}
        <ActivityList
          today={home.today}
          next={home.next}
          defaultOpen={activityDefaultOpen}
        />
      </div>
    </div>
  )
}