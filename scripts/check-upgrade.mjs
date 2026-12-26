// Run after npm run build. A cold browser or a second reload would miss this failure.
import { checkOfflineSplit } from './check-offline-split.mjs';
import { checkOfflineMaps, checkOfflineProtection } from './check-offline-protection.mjs';
import { checkOfflineCompression } from './check-offline-compression.mjs';
import { checkOfflineScanner } from './check-offline-scanner.mjs';
import { checkOfflineOffice } from './check-offline-office.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFLib from '../vendor/pdf-lib.min.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium, devices, expect } = await import('@playwright/test');
const site = fileURLToPath(new URL('../dist/site', import.meta.url));
const scope = '/PdfDelta/';
const legacyCache = 'pdfdelta-static-v59';
const stale = ['styles.css', 'workspace.css', 'bootstrap.mjs', 'pdf-engine.mjs', 'app.js',
  'home.mjs', 'startup.mjs', 'preferences.mjs', 'tool-catalog.mjs', 'workspace-flow.mjs', 'workspace-model.mjs', 'workspace.mjs'];

// Model the old exact-URL cache without pulling a prior commit into a shallow CI checkout.
// /?fbclid=... passes through to new HTML, but unversioned scripts and styles stay stale.
const legacyWorker = `
  const name = ${JSON.stringify(legacyCache)};
  const assets = ${JSON.stringify(stale)};
  self.addEventListener('install', event => event.waitUntil((async () => {
    const cache = await caches.open(name);
    for (const asset of assets) {
      const css = asset.endsWith('.css');
      await cache.put(asset, new Response(css ? 'body { display:none !important }' : 'throw Error("Legacy asset: ' + asset + '")',
        { headers: { 'Content-Type': css ? 'text/css' : 'text/javascript', 'X-Legacy': 'yes' } }));
    }
    await self.skipWaiting();
  })()));
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', event => {
    if (assets.some(file => new URL(file, self.registration.scope).href === event.request.url)) {
      event.respondWith(caches.match(event.request, { cacheName: name }));
    }
  });
`;
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml',
};
let legacy = true;
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (!pathname.startsWith(scope)) return res.writeHead(404).end();
    const name = pathname.slice(scope.length) || 'index.html';
    const file = resolve(site, name);
    if (!file.startsWith(site + sep)) return res.writeHead(403).end();
    const body = legacy && name === 'sw.js' ? legacyWorker
      : legacy && name === 'index.html' ? '<!doctype html><title>Old release</title>' : await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404).end(); }
});

async function home(page, url) {
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready', { timeout: 15_000 });
  await expect(page.locator('#bootNotice')).toHaveCount(0);
  await expect(page.locator('#homeTitle')).toBeVisible();
  await expect(page.locator('[data-home-tool]')).toHaveCount(16);
  await expect(page.locator('.home-grid')).toHaveCSS('display', 'grid');
  assert.equal(page.url(), url);
}

async function check(browser) {
  const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'it-IT', serviceWorkers: 'allow' });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const base = `http://127.0.0.1:${server.address().port}${scope}`;
  const url = base + '?fbclid=upgrade-test';
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.deepEqual(await page.evaluate(() => caches.keys()), [legacyCache]);
  assert.equal(await page.evaluate(async () => (await fetch('./bootstrap.mjs')).headers.get('X-Legacy')), 'yes');

  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.headers()['x-legacy']) errors.push('Obsolete response: ' + response.url());
  });
  legacy = false;
  const navigation = await page.goto(url);
  assert.equal(navigation.fromServiceWorker(), false);
  assert.deepEqual(errors, []);
  await home(page, url);
  await page.evaluate(() => document.fonts.ready);
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(e => e.name));
  const bundle = resources.find(u => u.endsWith('/bootstrap.mjs'))?.slice(base.length).split('/')[0];
  assert.match(bundle, /^assets-[0-9a-f]+$/, 'The page must load the packaged, versioned bootstrap');
  assert.ok(resources.includes(base + bundle + '/vendor/fonts/manrope-variable.woff2'));
  assert.ok(!resources.some(url => url.endsWith('/manrope-variable.ttf')));
  for (const asset of stale) {
    assert.ok(!resources.includes(base + asset), 'Unversioned resource: ' + asset);
    assert.ok(resources.includes(base + bundle + '/' + asset), 'Missing release resource: ' + asset);
  }

  await page.locator('#homeDemo').tap();
  await page.locator('#studioPages').tap();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  await expect(page.locator('#wsExport')).toBeEnabled();
  const downloading = page.waitForEvent('download');
  await page.locator('#wsExport').tap();
  const download = await downloading;
  assert.equal(await download.failure(), null);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await download.path()));
  assert.equal(pdf.getPageCount(), 3);

  await expect.poll(() => page.evaluate(async ({ old, current }) => {
    const registration = await navigator.serviceWorker.getRegistration();
    const names = await caches.keys();
    return registration?.active?.state === 'activated' && navigator.serviceWorker.controller === registration.active &&
      !names.includes(old) && names.includes(current);
  }, { old: legacyCache, current: 'pdfdelta-static-' + bundle }), {
    timeout: 25_000, message: 'The current service worker must control the page and retire the old cache',
  }).toBe(true);

  await context.setOffline(true);
  const offline = await page.reload();
  assert.equal(offline.fromServiceWorker(), true);
  await home(page, url);
  const keys = await page.evaluate(async () => {
    const entries = await Promise.all((await caches.keys()).map(async key => (await caches.open(key)).keys()));
    return entries.flat().map(request => request.url);
  });
  assert.ok(keys.includes(base) || keys.includes(base + 'index.html'));
  assert.deepEqual(keys.filter(key => new URL(key).search), [], 'Unexpected query in Cache Storage');
  await checkOfflineSplit(page, base);
  await checkOfflineOffice(page, base);
  await checkOfflineProtection(page, base);
  await checkOfflineScanner(page, base);
  await checkOfflineCompression(page, base);
  await checkOfflineMaps(page);
  assert.deepEqual(errors, []);
  console.log('Chromium mobile · legacy cache → tracked link → 16 tools → 3-page PDF → offline reload OK');
}

await readFile(resolve(site, 'index.html'));
const browser = await chromium.launch();
try {
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  await check(browser);
} finally {
  await browser.close();
  server.close();
}
