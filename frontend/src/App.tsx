import { useSyncExternalStore } from "react"
import StyleGuide from "./dev/StyleGuide"
import { I18nProvider } from "./i18n/I18nProvider"

function subscribe(onStoreChange: () => void) {
  window.addEventListener("hashchange", onStoreChange)
  return () => window.removeEventListener("hashchange", onStoreChange)
}

function getHash() {
  return window.location.hash
}

function getServerHash() {
  return ""
}

export default function App() {
  const hash = useSyncExternalStore(subscribe, getHash, getServerHash)

  return (
    <I18nProvider>
      {hash === "#dev/tokens" ? <StyleGuide /> : <main>Opero</main>}
    </I18nProvider>
  )
}