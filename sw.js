importScripts('./vendor/pdfjs-assets.js');
const CACHE_PREFIX = "pdfdelta-static-";
const CACHE_NAME = `${CACHE_PREFIX}v60`;
const ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./styles.css",
  "./app.js",
  "./workspace-reader.mjs",
  "./icons.mjs",
  "./paper.svg",
  "./delta.svg",
  "./demo.mjs",
  "./tool-progress.mjs",
  "./pdf-compress.mjs",
  "./editor-renderer.mjs",
  "./editor-geometry.mjs",
  "./editor-history.mjs",
  "./pdf-unlock.mjs",
  "./pdf-unlock-worker.mjs",
  "./vendor/qpdf/qpdf.mjs",
  "./vendor/qpdf/qpdf.wasm",
  "./tool-catalog.mjs",
  "./bootstrap.mjs",
  "./pdf-engine.mjs",
  "./workspace.mjs",
  "./workspace-flow.mjs",
  "./home.mjs",
  "./account.mjs",
  "./account-config.mjs",
  "./account-preferences.mjs",
  "./vendor/account-client.mjs",
  "./workspace-model.mjs",
  "./workspace.css",
  "./vendor/fonts/manrope-variable.ttf",
  "./vendor/pdfjs-assets.js",
  "./manifest.webmanifest",
  "./app-192.png",
  "./app-512.png",
  "./vendor/pdf-lib.min.js",
  "./vendor/jszip.min.js",
  "./vendor/qrcode-generator.js",
  "./vendor/THIRD_PARTY.md",
  ...self.PDFJS_ASSETS,
];
const ASSET_URLS = new Set(ASSETS.map((asset) => new URL(asset, self.registration.scope).href));

self.addEventListener("install", (event) => {
  const freshAssets = ASSETS.map(asset => new Request(new URL(asset, self.registration.scope), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(freshAssets)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  // Cache only the application shell, never documents or other applications.
  const assetUrl = new URL(event.request.url);
  assetUrl.hash = '';
  if (!ASSET_URLS.has(assetUrl.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(event.request);
      // Keep each deployed shell coherent: activation switches the entire version.
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response.status === 200 && response.type === "basic" && !response.redirected) {
          try {
            await cache.put(event.request, response.clone());
          } catch {
            // Storage quota must not prevent an online response from being served.
          }
        }
        return response;
      } catch {
        return new Response("Risorsa non disponibile offline. Riconnettiti e riprova.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }
    })()
  );
});
