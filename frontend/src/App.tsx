import { useEffect, useSyncExternalStore } from "react"
import ComposerDemo from "./dev/ComposerDemo"
import DockDemo from "./dev/DockDemo"
import HomeDemo from "./dev/HomeDemo"
import StyleGuide from "./dev/StyleGuide"
import { I18nProvider } from "./i18n/I18nProvider"
import ChatDemo from "./dev/ChatDemo"
import ComputerDemo from "./dev/ComputerDemo"
import Account from "./screens/Account"
import Chat from "./screens/Chat"
import Home from "./screens/Home"
import Intro from "./screens/Intro"
import Vault from "./screens/Vault"
import AppShell from "./shell/AppShell"
import { forceIntroIfNeeded } from "./lib/introBootstrap"
import { ensureCanonicalHash, isDevHash, useHashRoute } from "./shell/router"
import SettingsSync from "./vm/SettingsSync"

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

function useLocationHash() {
  return useSyncExternalStore(subscribe, getHash, getServerHash)
}

function PhoneApp() {
  const route = useHashRoute()

  return (
    <>
      <SettingsSync />
      <AppShell>
        <main data-route={route}>
          {route === "intro" ? <Intro /> : null}
          {route === "home" ? <Home /> : null}
          {route === "chat" ? <Chat /> : null}
          {route === "vault" ? <Vault /> : null}
          {route === "account" ? <Account /> : null}
        </main>
      </AppShell>
    </>
  )
}

export default function App() {
  const hash = useLocationHash()

  useEffect(() => {
    forceIntroIfNeeded()
  }, [])

  useEffect(() => {
    if (!isDevHash(hash)) ensureCanonicalHash()
  }, [hash])

  if (hash === "#dev/tokens") {
    return (
      <I18nProvider>
        <StyleGuide />
      </I18nProvider>
    )
  }

  if (hash === "#dev/composer") {
    return (
      <I18nProvider>
        <AppShell>
          <ComposerDemo />
        </AppShell>
      </I18nProvider>
    )
  }

  if (hash === "#dev/dock") {
    return (
      <I18nProvider>
        <AppShell>
          <DockDemo />
        </AppShell>
      </I18nProvider>
    )
  }

  if (hash === "#dev/home") {
    return (
      <I18nProvider>
        <AppShell>
          <HomeDemo />
        </AppShell>
      </I18nProvider>
    )
  }

  if (hash === "#dev/computer") {
    return (
      <I18nProvider>
        <AppShell>
          <ComputerDemo />
        </AppShell>
      </I18nProvider>
    )
  }

  if (hash === "#dev/chat") {
    return (
      <I18nProvider>
        <AppShell>
          <ChatDemo />
        </AppShell>
      </I18nProvider>
    )
  }

  return (
    <I18nProvider>
      <PhoneApp />
    </I18nProvider>
  )
}