/* MindForge service worker: opens the app, and maps opened recently, without a connection.
 *
 * Built by the `serviceWorker` plugin in vite.config.ts, which fills in the version and the
 * list of the build's files. Data from the API is cached per browser and cleared when you
 * sign out (the page posts "clear-data") or when the server says the session has ended.
 */
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const APP_CACHE = `mf-app-${VERSION}`;
const DATA_CACHE = "mf-data";
const RUNTIME_CACHE = "mf-runtime";
const MAX_DATA_ENTRIES = 80;

// GET requests kept for offline use: who you are, your map list and recently opened maps.
const DATA_ROUTES = [
  /^\/api\/auth\/me$/,
  /^\/api\/config$/,
  /^\/api\/maps$/,
  /^\/api\/folders$/,
  /^\/api\/maps\/[^/]+$/,
  /^\/api\/maps\/[^/]+\/sheets$/,
  /^\/api\/sheets\/[^/]+$/,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("mf-app-") && k !== APP_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "clear-data") event.waitUntil(caches.delete(DATA_CACHE));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(navigation(req));
  } else if (url.pathname.startsWith("/api/")) {
    if (DATA_ROUTES.some((r) => r.test(url.pathname))) event.respondWith(data(req));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(req, APP_CACHE));
  } else if (url.pathname.startsWith("/stickers/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(req, RUNTIME_CACHE));
  }
});

/** Pages: the network first; offline, the cached app shell (it routes on its own). */
async function navigation(req) {
  try {
    return await fetch(req);
  } catch (err) {
    const shell = await caches.match("/index.html", { cacheName: APP_CACHE });
    if (shell) return shell;
    throw err;
  }
}

/** Built files never change under a name, so a cached copy is always right. */
async function cacheFirst(req, cacheName) {
  const cached = await caches.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) {
    const cache = await caches.open(cacheName);
    await cache.put(req, res.clone());
  }
  return res;
}

/** API data: the network first, so it's never stale online; the last copy when offline. */
async function data(req) {
  let res;
  try {
    res = await fetch(req);
  } catch (err) {
    const cached = await caches.match(req, { cacheName: DATA_CACHE });
    if (cached) return cached;
    throw err;
  }
  if (res.status === 401) {
    // Signed out (or the session ended): nothing of this account stays behind.
    await caches.delete(DATA_CACHE);
  } else if (res.ok) {
    const cache = await caches.open(DATA_CACHE);
    await cache.delete(req); // re-add, so the newest entries are last
    await cache.put(req, res.clone());
    const keys = await cache.keys();
    await Promise.all(
      keys.slice(0, Math.max(0, keys.length - MAX_DATA_ENTRIES)).map((k) => cache.delete(k)),
    );
  }
  return res;
}
