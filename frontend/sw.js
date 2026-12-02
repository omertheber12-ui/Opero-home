const CACHE = "opero-shell-v4"
const SHELL = [
  "./",
  "./index.html",
  "./legacy/labels.js",
  "./pointer.js",
  "./config.mjs",
  "./connection.mjs",
  "./http-connection.mjs",
  "./read-frame.mjs",
  "./manifest.webmanifest",
  "./assets/opero-mark.svg",
  "./assets/opero-wordmark.svg",
  "./assets/opero-agent-face.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
]

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

// skipWaiting and clients.claim are safe here: scripts and pages are network-first,
// so a new worker never serves stale code to an open page.
self.addEventListener("fetch", (event) => {
  const { request } = event
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // The house API is live data: never cache it or answer it from here.
  if (url.pathname.startsWith("/api/")) return
  if (request.destination === "video" || request.headers.has("range")) return

  if (request.destination === "image") {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
              const copy = response.clone()
              event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)))
            }
            return response
          }),
      ),
    )
    return
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone()
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)))
        }
        return response
      })
      .catch(() => caches.match(request).then((cached) => cached || (request.mode === "navigate" ? caches.match("./index.html").then((r) => r || Response.error()) : Response.error()))),
  )
})
