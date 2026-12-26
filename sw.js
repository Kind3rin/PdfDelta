// The build puts all dependent assets under the same content-addressed URL.
// In development the directory is empty and modules are served from the root.
const BUILD = '';
// The production build combines 168 small character maps into a single
// offline download. Development uses the individual files as before.
const CMAP_SIZES = [];
const ASSET_ROOT = BUILD ? './' + BUILD + '/' : './';
importScripts(ASSET_ROOT + 'vendor/pdfjs-assets.js');
const CACHE_PREFIX = "pdfdelta-static-";
const CACHE_NAME = CACHE_PREFIX + (BUILD || 'v71');
const PAGES = [
  "./",
  "./index.html",
  "./privacy.html",
];
const STATIC = [
  "./manifest.webmanifest",
  "./app-192.png",
  "./app-512.png",
];
const BUNDLE = [
  "./studio.mjs",
  "./studio-touch.mjs",
  "./studio-touch.css",
  "./studio-form-writer.mjs",
  "./studio-fields.mjs",
  "./studio-fields.css",
  "./studio-demo.mjs",
  "./studio-sheet.mjs",
  "./studio-icons.mjs",
  "./studio-marks.mjs",
  "./studio-signature.mjs",
  "./studio.css",
  "./studio-signature.css",
  "./vendor/fonts/caveat-latin-600-normal.woff2",
  "./vendor/fonts/OFL-Caveat.txt",
  "./vendor/PHOSPHOR-LICENSE.txt",
  "./styles.css",
  "./app.js",
  "./workspace-reader.mjs",
  "./workspace-comparison.mjs",
  "./comparison-pixels.mjs",
  "./comparison-report.mjs",
  "./comparison-text.mjs",
  "./workspace-history.mjs",
  "./comparison.css",
  "./reader-search.css",
  "./icons.mjs",
  "./studio-paper.svg",
  "./tool-search.mjs",
  "./stationery.mjs",
  "./delta.svg",
  "./demo.mjs",
  "./tool-progress.mjs",
  "./pdf-compress.mjs",
  "./compression-target.mjs",
  "./compression-demo.mjs",
  "./compression-dialog.mjs",
  "./compression-dialog.css",
  "./compression-preview.mjs",
  "./compression-preview.css",
  "./office-import.mjs",
  "./office-package.mjs",
  "./office-dialog.mjs",
  "./office-examples.mjs",
  "./office-results.mjs",
  "./import-xlsx-print.mjs",
  "./import-docx-headers.mjs",
  "./import-pptx-chart.mjs",
  "./import-docx.mjs",
  "./import-xlsx.mjs",
  "./import-pptx.mjs",
  "./office-dialog.css",
  "./office-export.mjs",
  "./office-page.mjs",
  "./office-tables.mjs",
  "./office-xlsx.mjs",
  "./office-docx.mjs",
  "./office-pptx.mjs",
  "./ocr.mjs",
  "./ocr-document.mjs",
  "./ocr-mixed.mjs",
  "./ocr-review.mjs",
  "./ocr-engine.mjs",
  "./scan-geometry.mjs",
  "./ocr.css",
  "./redaction.mjs",
  "./redaction.css",
  "./workflow.mjs",
  "./workflow-model.mjs",
  "./workflow.css",
  "./editor-renderer.mjs",
  "./editor-geometry.mjs",
  "./editor-history.mjs",
  "./scanner-engine.mjs",
  "./scanner-files.mjs",
  "./scanner-crop.mjs",
  "./scanner-crop.css",
  "./scanner-demo.mjs",
  "./scanner.mjs",
  "./scanner.css",
  "./pdf-protect.mjs",
  "./pdf-protect-worker.mjs",
  "./protect-dialog.mjs",
  "./protect-dialog.css",
  "./protect-export.mjs",
  "./password-dialog.mjs",
  "./password-dialog.css",
  "./pdf-unlock.mjs",
  "./pdf-unlock-worker.mjs",
  "./vendor/qpdf/qpdf.mjs",
  "./vendor/qpdf/qpdf.wasm",
  "./tool-catalog.mjs",
  "./bootstrap.mjs",
  "./startup.mjs",
  "./preferences.mjs",
  "./pdf-engine.mjs",
  "./workspace.mjs",
  "./workspace-flow.mjs",
  "./workspace-merge.mjs",
  "./split.mjs",
  "./split-engine.mjs",
  "./split-preview.mjs",
  "./split-preview.css",
  "./split.css",
  "./home.mjs",
  "./workspace-model.mjs",
  "./workspace.css",
  "./vendor/fonts/manrope-variable.woff2",
  "./vendor/fonts/OFL-Manrope.txt",
  "./vendor/pdfjs-assets.js",
  "./vendor/pdf-lib.min.js",
  "./vendor/jszip.min.js",
  "./vendor/qrcode-generator.js",
  "./vendor/THIRD_PARTY.md",
  ...self.PDFJS_ASSETS,
];
const ASSETS = [...PAGES, ...STATIC, ...BUNDLE.map(path => ASSET_ROOT + path.slice(2))];
const ASSET_URLS = new Set(ASSETS.map((asset) => new URL(asset, self.registration.scope).href));
const CMAP_PACK = new URL(ASSET_ROOT + 'vendor/pdfjs/cmaps.bin', self.registration.scope).href;
const cmaps = new Map();
let packSize = 0;
const INSTALL_ASSETS = CMAP_SIZES.length ? [CMAP_PACK, ...ASSETS.filter(path => {
  if (!path.endsWith('.bcmap')) return true;
  const length = CMAP_SIZES[cmaps.size];
  cmaps.set(new URL(path, self.registration.scope).href, [packSize, packSize + length]);
  packSize += length;
  return false;
})] : ASSETS;

// Optional OCR downloads are fetched and cached only when the user requests them.
for (const name of ['worker.min.js', 'tesseract-core-simd-lstm.js', 'tesseract-core-simd-lstm.wasm', 'ita.traineddata.gz', 'eng.traineddata.gz']) {
  ASSET_URLS.add(new URL(ASSET_ROOT + 'vendor/ocr/' + name, self.registration.scope).href);
}
const PAGE_URLS = new Set(PAGES.map(path => new URL(path, self.registration.scope).href));
const VERSIONED_ROOT = /^assets-[0-9a-f]{16}$/.test(BUILD) && new URL(ASSET_ROOT, self.registration.scope).href;
const cacheMode = url => VERSIONED_ROOT && url.startsWith(VERSIONED_ROOT) ? 'default' : 'reload';

function cacheable(response, url) {
  if (response.status !== 200 || response.type !== 'basic' || response.redirected) return false;
  const html = /^text\/html\b/i.test(response.headers?.get('Content-Type') || '');
  return html === PAGE_URLS.has(url);
}

// Each release installs in its own cache. Keep writes bounded and retry only
// the failed URL. A widespread outage should not double the request count.
async function installShell() {
  const existing = await caches.has(CACHE_NAME);
  const cache = await caches.open(CACHE_NAME);
  const urls = INSTALL_ASSETS.map(path => new URL(path, self.registration.scope).href);
  if (existing) {
    // A development update can reuse the active name. In that case the
    // browser's atomic addAll must leave all previous entries intact on error.
    return cache.addAll(urls.map(url => new Request(url, {
      cache: cacheMode(url), mode: 'same-origin', redirect: 'error',
    })));
  }
  const controller = new AbortController();
  let next = 0, retries = 2, failure;
  async function load(url, retry = false) {
    const request = new Request(url, {
      cache: retry ? 'reload' : cacheMode(url),
      mode: 'same-origin', redirect: 'manual', signal: controller.signal,
    });
    const response = await fetch(request).catch(() => null);
    if (response && cacheable(response, url)) {
      // Deployment can change while a tab installs. Never attach HTML that
      // points to another module tree to this release's offline cache.
      if (BUILD && PAGE_URLS.has(url) && !(await response.clone().text()).includes(BUILD + '/styles.css')) {
        throw Error('Versione della pagina non coerente');
      }
      return cache.put(request, response);
    }
    // The new HTML can reach one edge before its versioned assets do.
    const propagating = response?.status === 404 && VERSIONED_ROOT && url.startsWith(VERSIONED_ROOT);
    const temporary = propagating || !response || [408, 429].includes(response.status) || response.status >= 500;
    const after = response?.headers?.get('Retry-After');
    const wait = !after ? 300 : /^\d+$/.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now();
    if (!temporary || retry || !retries || failure || wait > 2000) throw Error('Risorsa offline non disponibile');
    retries--;
    await new Promise(resolve => setTimeout(resolve, Math.max(300, wait || 0)));
    controller.signal.throwIfAborted();
    return load(url, true);
  }
  async function run() {
    try {
      while (!failure && next < urls.length) await load(urls[next++]);
    } catch (error) {
      failure ||= error;
      controller.abort();
    }
  }
  await Promise.all(Array.from({ length: 8 }, run));
  if (failure) {
    // Wait for pending puts to settle before discarding the failed release.
    await caches.delete(CACHE_NAME);
    throw failure;
  }
}

self.addEventListener("install", event => {
  event.waitUntil(installShell().then(() => self.skipWaiting()));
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
  // Only app pages may reuse offline HTML. Keep the original URL in the
  // address bar without persisting search parameters in Cache Storage.
  if (event.request.mode === 'navigate') {
    assetUrl.search = '';
    if (!PAGE_URLS.has(assetUrl.href)) return;
    event.respondWith((async () => {
      try {
        // A shared link can be fresh in the HTTP cache for minutes after a
        // deploy. Always request the current HTML. Assets remain cache-first.
        const response = await fetch(event.request, { cache: 'no-store' });
        if (response.status < 500 && response.status !== 429) return response;
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(assetUrl.href) || response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return await cache.match(assetUrl.href) || Response.error();
      }
    })());
    return;
  }
  if (!ASSET_URLS.has(assetUrl.href)) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const range = cmaps.get(assetUrl.href);
      if (range) {
        const packed = await cache.match(CMAP_PACK);
        if (packed) {
          const blob = await packed.blob();
          if (blob.size === packSize) return new Response(blob.slice(...range, 'application/octet-stream'));
        }
      }
      const cached = await cache.match(event.request);
      // Keep each deployed shell coherent: activation switches the entire version.
      if (cached) return cached;
      try {
        const response = await fetch(event.request, { cache: cacheMode(assetUrl.href) });
        if (cacheable(response, assetUrl.href)) {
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
