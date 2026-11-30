/* anatoRove Service Worker — App Shell + Explicit Offline Study Pack Support
 * Policy:
 *  - Cache only the lightweight app shell & static assets automatically.
 *  - NEVER auto-download veterinary diagram plates; plates are explicitly cached
 *    into named `anatorove-pack-*` caches when the student downloads a study pack.
 */

const SHELL_CACHE = "anatorove-shell-v7";
const PACK_CACHE_PREFIX = "anatorove-pack-";
const SPECIMEN_CACHE = "anatorove-specimens-v1";
const SHELL_ROUTES = [
  "/",
  "/atlas",
  "/body-map",
  "/parts",
  "/practice",
  "/settings",
  "/downloads",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icons/logo-light.png",
  "/icons/logo-dark.png",
  "/icons/icon-16.png",
  "/icons/icon-32.png",
  "/icons/icon-48.png",
  "/icons/icon-96.png",
  "/icons/icon-144.png",
  "/icons/icon-180.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.allSettled(
        SHELL_ROUTES.map(async (url) => {
          try {
            const res = await fetch(url, { cache: "reload" });
            if (res.ok) {
              await cache.put(url, res);
            }
          } catch {
            // Allow install to succeed even if a single route fails in dev
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter(
            (name) =>
              name.startsWith("anatorove-shell-") && name !== SHELL_CACHE
          )
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

async function matchInPackCaches(request) {
  const names = await caches.keys();
  const packCaches = names.filter((n) => n.startsWith(PACK_CACHE_PREFIX));
  for (const name of packCaches) {
    const cache = await caches.open(name);
    const match = await cache.match(request, { ignoreVary: true });
    if (match) return match;
  }
  return null;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept Next.js dev hot-reload streams or hot-update chunks
  if (
    url.pathname.includes("webpack-hmr") ||
    url.pathname.includes("hot-update")
  ) {
    return;
  }

  // Never cache or intercept private authenticated PDF study routes or auth APIs
  if (
    url.pathname.startsWith("/api/study/") ||
    url.pathname.startsWith("/api/auth/") ||
    url.pathname.startsWith("/study/")
  ) {
    return;
  }

  // 1. Diagram media assets: serve from explicitly downloaded pack caches if present,
  //    otherwise fetch from network WITHOUT silently auto-caching unselected packs.
  if (url.pathname.startsWith("/api/assets/diagrams/")) {
    event.respondWith(
      (async () => {
        const cached = await matchInPackCaches(request);
        if (cached) return cached;
        try {
          return await fetch(request);
        } catch {
          return new Response("Offline: download this study pack to view this diagram offline.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
    return;
  }

  // 1b. Isolated specimen vector bundles: network-first with per-specimen cache fallback
  //     so specimens opened online remain available offline across reloads (never auto-prefetched).
  if (url.pathname.startsWith("/api/specimens/")) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SPECIMEN_CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          const cached =
            (await cache.match(request, { ignoreVary: true })) ||
            (await matchInPackCaches(request));
          if (cached) return cached;
          return new Response(
            JSON.stringify({
              offline: true,
              error:
                "Offline: download or update this study pack to view specimen diagrams offline.",
            }),
            {
              status: 503,
              headers: { "Content-Type": "application/json; charset=utf-8" },
            }
          );
        }
      })()
    );
    return;
  }

  // 2. JSON API endpoints: network-first; when offline return structured 503 so
  //    client cleanly uses verified IndexedDB offline study packs.
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          return new Response(
            JSON.stringify({ offline: true, error: "Network unavailable" }),
            {
              status: 503,
              headers: { "Content-Type": "application/json; charset=utf-8" },
            }
          );
        }
      })()
    );
    return;
  }

  // 3. Static JS/CSS/font/icon bundles: network-first with shell cache fallback
  //    so fresh builds never collide with stale cached chunk hashes.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          const cached = await cache.match(request);
          if (cached) return cached;
          return new Response("Offline static asset unavailable", { status: 503 });
        }
      })()
    );
    return;
  }

  // 4. Document navigations & RSC requests: network-first, fall back to cached route or root shell.
  if (
    request.mode === "navigate" ||
    request.headers.get("accept")?.includes("text/html") ||
    request.headers.get("RSC") === "1"
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        try {
          const response = await fetch(request);
          if (response.ok && request.mode === "navigate") {
            cache.put(url.pathname, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          const exact = await cache.match(url.pathname);
          if (exact) return exact;
          const byReq = await cache.match(request);
          if (byReq) return byReq;
          const root = await cache.match("/");
          if (root) return root;
          return new Response(
            "<!doctype html><html><body style='font-family:sans-serif;padding:24px'><h1>anatoRove is offline</h1><p>Reconnect once to finish caching the app shell, then open your downloaded study packs offline.</p></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
  }
});
