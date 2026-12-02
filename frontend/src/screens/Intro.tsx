import { useCallback, useEffect, useRef, useState } from "react"
import { useI18n } from "../i18n/I18nProvider"
import { useReducedMotion } from "../hooks/useReducedMotion"
import "./Intro.css"

const introVideoSrc = new URL("../../assets/opero-intro.mp4", import.meta.url).href

export default function Intro() {
  const { t } = useI18n()
  const reducedMotion = useReducedMotion()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [ended, setEnded] = useState(reducedMotion)
  const [soundHint, setSoundHint] = useState(false)
  const [muted, setMuted] = useState(false)

  const goHome = useCallback(() => {
    window.location.hash = "#home"
  }, [])

  const playFromStart = useCallback((unmuted: boolean) => {
    const video = videoRef.current
    if (!video) return
    video.muted = !unmuted
    setMuted(!unmuted)
    setEnded(false)
    setSoundHint(false)
    video.currentTime = 0
    void video.play().catch(() => setEnded(true))
  }, [])

  useEffect(() => {
    if (reducedMotion) return
    const video = videoRef.current
    if (!video) return
    video.muted = false
    setMuted(false)
    void video.play().catch(() => {
      video.muted = true
      setMuted(true)
      setSoundHint(true)
      void video.play().catch(() => setEnded(true))
    })
  }, [reducedMotion])

  const onVideoEnded = () => setEnded(true)

  const onSoundToggle = () => {
    const video = videoRef.current
    if (!video) return
    const nextMuted = !video.muted
    video.muted = nextMuted
    setMuted(nextMuted)
    if (!nextMuted && (video.ended || ended)) {
      playFromStart(true)
    }
  }

  const onBackdropClick = () => {
    if (!soundHint) return
    playFromStart(true)
  }

  return (
    <section
      id="intro"
      className="intro"
      data-testid="intro-screen"
      aria-label="Opero intro"
    >
      {!reducedMotion ? (
        <video
          ref={videoRef}
          className="intro__video"
          src={introVideoSrc}
          playsInline
          preload="auto"
          onEnded={onVideoEnded}
        />
      ) : null}
      {soundHint ? (
        <button
          type="button"
          className="intro__sound-hint"
          aria-label={t("intro.soundOn")}
          onClick={onBackdropClick}
        />
      ) : null}
      <div className="intro__controls">
        <button
          type="button"
          className="intro__btn intro__btn--round"
          aria-label={muted ? t("intro.soundOn") : t("intro.soundOff")}
          onClick={onSoundToggle}
        >
          ♪
        </button>
        <a
          id="intro-skip"
          className="intro__btn"
          href="#home"
          onClick={goHome}
        >
          {t("intro.skip")}
        </a>
      </div>
      {ended ? (
        <div className="intro__end">
          <p className="intro__tagline">{t("intro.tagline")}</p>
          <div className="intro__actions">
            {!reducedMotion ? (
              <button
                type="button"
                className="intro__btn"
                onClick={() => playFromStart(true)}
              >
                {t("intro.play")}
              </button>
            ) : null}
            <a
              id="intro-enter"
              className="intro__btn intro__btn--primary"
              href="#home"
              onClick={goHome}
              data-testid="intro-enter"
            >
              {t("intro.enter")}
            </a>
          </div>
        </div>
      ) : null}
    </section>
  )
}