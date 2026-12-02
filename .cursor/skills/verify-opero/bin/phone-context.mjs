/** Fixed phone frame for every Opero verification drive. Matches design/docs/PHONE-APP.md. */
export const OPERO_PHONE_LABEL = "iPhone 14 (390×844)"

export const OPERO_PHONE_CONTEXT = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  // Chromium still runs the page; UA + flags make CSS/touch behave like a phone.
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
}