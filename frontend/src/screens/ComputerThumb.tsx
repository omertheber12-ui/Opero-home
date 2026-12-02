import { useI18n } from "../i18n/I18nProvider"
import type { ComputerThumbProps } from "../vm/types.ts"
import "./ComputerThumb.css"

export default function ComputerThumb({
  streamSrc,
  hidden,
  size,
  onPress,
}: ComputerThumbProps) {
  const { t } = useI18n()

  if (hidden) return null

  const src = typeof streamSrc === "string" ? streamSrc : undefined

  return (
    <button
      type="button"
      className={`computer-thumb computer-thumb--${size}`}
      onClick={onPress}
      aria-label={t("now.watch")}
    >
      {src ? (
        <img className="computer-thumb__img" src={src} alt="" />
      ) : (
        <div className="computer-thumb__placeholder lgd" aria-hidden />
      )}
      <span className="computer-thumb__shade" aria-hidden />
    </button>
  )
}