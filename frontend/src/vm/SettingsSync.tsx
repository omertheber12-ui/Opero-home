import { useEffect } from "react"
import { useI18n } from "../i18n/I18nProvider"
import type { Locale } from "../i18n/catalog"
import { useSocketState } from "./socketStore.tsx"

/** Apply house `settings` language to the page i18n layer. */
export default function SettingsSync() {
  const { setLocale } = useI18n()
  const { settingsLanguage } = useSocketState()

  useEffect(() => {
    if (settingsLanguage === "he" || settingsLanguage === "en") {
      setLocale(settingsLanguage satisfies Locale)
    }
  }, [settingsLanguage, setLocale])

  return null
}