/* Static app-shell service worker.
 * Never caches authenticated API / Supabase / PocketBase responses or any financial data.
 */
const CACHE_PREFIX = "qadr-shell-";
const CACHE_VERSION = "qadr-shell-v6";
const BRAND_NAME = "Sifr"; // Written by `npm run brand`.
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

function isStaticShellPath(pathname) {
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_/") ||
    pathname.startsWith("/pb/")
  ) {
    return false;
  }
  return (
    pathname === "/" ||
    pathname === "/index.html" ||
    pathname === "/manifest.webmanifest" ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/icons/")
  );
}

/** Only the app itself is kept as the offline copy, never a page like /privacy. */
function isAppShellNavigation(pathname) {
  return pathname === "/" || pathname === "/index.html";
}

/**
 * Every built script, style and font, listed at build time (vite.config.ts),
 * so pages the person hasn't opened yet still work offline.
 */
function precacheBuildAssets(cache) {
  return fetch("/precache.json", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : []))
    .then((files) =>
      Promise.all(
        (Array.isArray(files) ? files : [])
          .filter((f) => typeof f === "string" && f.startsWith("/assets/"))
          .map((f) =>
            cache.match(f).then((hit) => hit || cache.add(f).catch(() => undefined)),
          ),
      ),
    )
    .catch(() => undefined);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) =>
        cache.addAll(SHELL_ASSETS).then(() => precacheBuildAssets(cache)),
      ),
  );
});

/** Network first for the page, but don't keep a slow connection waiting. */
const NAVIGATION_TIMEOUT_MS = 3500;

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                k.startsWith(CACHE_PREFIX) &&
                k !== CACHE_VERSION,
            )
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.has("authorization")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first, falling back to cached shell HTML.
  if (request.mode === "navigate") {
    const appShell = isAppShellNavigation(url.pathname);
    const cachedShell = () =>
      caches.match("/index.html").then((cached) => cached || caches.match("/"));
    const network = fetch(request).then((response) => {
      if (response && response.ok && response.type === "basic" && appShell) {
        const copy = response.clone();
        // A fresh page may be a new build: keep its parts that load on demand
        // ready for offline use too, not only the ones opened so far.
        const saving = caches
          .open(CACHE_VERSION)
          .then((cache) => cache.put("/index.html", copy).then(() => precacheBuildAssets(cache)))
          .catch(() => undefined);
        try {
          event.waitUntil(saving);
        } catch {
          // The event already finished; the copy still completes in the background.
        }
      }
      return response;
    });
    const attempts = [network];
    if (appShell) {
      // On a slow connection, open the saved app; the network copy still updates the cache.
      attempts.push(
        new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS)).then(() =>
          cachedShell().then((cached) => cached || network),
        ),
      );
    }
    event.respondWith(Promise.race(attempts).catch(() => cachedShell()));
    return;
  }

  // Only cache known static shell assets; never cache API or dynamic data.
  if (!isStaticShellPath(url.pathname)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === "basic") {
          const copy = response.clone();
          caches
            .open(CACHE_VERSION)
            .then((cache) => cache.put(request, copy));
        }
        return response;
      });
    }),
  );
});

function parsePushPayload(event) {
  const fallback = {
    title: BRAND_NAME,
    body: "You have a new financial alert.",
    url: "/?settings=notifications",
    tag: "qadr-alert",
  };
  if (!event || !event.data) return fallback;
  try {
    const parsed = event.data.json();
    if (parsed && typeof parsed === "object") {
      return {
        title:
          typeof parsed.title === "string" && parsed.title.trim()
            ? parsed.title.trim().slice(0, 120)
            : fallback.title,
        body:
          typeof parsed.body === "string" && parsed.body.trim()
            ? parsed.body.trim().slice(0, 240)
            : fallback.body,
        url:
          typeof parsed.url === "string" && parsed.url.startsWith("/")
            ? parsed.url
            : fallback.url,
        tag:
          typeof parsed.tag === "string" && parsed.tag.trim()
            ? parsed.tag.trim().slice(0, 64)
            : fallback.tag,
      };
    }
  } catch {
    try {
      const text = event.data.text();
      if (typeof text === "string" && text.trim()) {
        return {
          ...fallback,
          body: text.trim().slice(0, 240),
        };
      }
    } catch {
      // Ignore malformed push payload
    }
  }
  return fallback;
}

self.addEventListener("push", (event) => {
  const payload = parsePushPayload(event);
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: payload.tag,
      data: { url: payload.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  const targetPath = rawUrl.startsWith("/") ? rawUrl : "/";
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            return client.focus().then((focused) => {
              if (focused && "navigate" in focused && focused.url !== targetUrl) {
                return focused.navigate(targetUrl).catch(() => focused);
              }
              return focused;
            });
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});

