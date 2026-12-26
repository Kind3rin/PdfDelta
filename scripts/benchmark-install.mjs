// Compare two built static sites. No external traffic or document imports.
// node scripts/benchmark-install.mjs dist/previous dist/current [rounds] [delay-ms]
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const [before, after, roundsArg = '4', delayArg = '25'] = process.argv.slice(2);
const rounds = Number(roundsArg), delay = Number(delayArg);
if (!before || !after || !Number.isInteger(rounds) || rounds < 1 || !Number.isInteger(delay) || delay < 0) {
  throw Error('Uso: node scripts/benchmark-install.mjs BUILD_PRIMA BUILD_DOPO [ripetizioni] [ritardo-ms]');
}
process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium } = await import('@playwright/test');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const cmap = name => name.endsWith('.bcmap') || name.endsWith('/cmaps.bin');

// Snapshot both builds in memory before timing anything. Only serve files on the allowlist.
async function snapshot(dir) {
  const root = resolve(dir), assets = new Map();
  const items = await readdir(root, { recursive: true, withFileTypes: true });
  for (const item of items) {
    if (!item.isFile()) continue;
    const file = join(item.parentPath, item.name);
    assets.set('/' + relative(root, file).split(sep).join('/'), await readFile(file));
  }
  const build = assets.get('/sw.js')?.toString().match(/const BUILD = ['"](assets-[^'"]+)/)?.[1];
  const maps = [...assets.keys()].filter(name => name.endsWith('.bcmap')).sort();
  assert(build && maps.length && assets.has('/index.html'), 'Build incompleta: ' + dir);
  assets.set('/', assets.get('/index.html'));
  return { dir, build, assets, probes: [maps[0], maps[Math.floor(maps.length / 2)], maps.at(-1)] };
}

async function measure(browser, snapshot, round) {
  const { build, assets, probes } = snapshot;
  const requests = [], errors = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1/').pathname);
    const data = assets.get(path);
    if (!data || req.method !== 'GET') {
      errors.push(req.method + ' ' + path);
      res.writeHead(404).end();
      return;
    }
    const entry = { path, bytes: data.length, complete: false };
    requests.push(entry);
    res.on('finish', () => { entry.complete = true; });
    setTimeout(() => {
      res.writeHead(200, {
        'Content-Type': types[extname(path === '/' ? '/index.html' : path)] || 'application/octet-stream',
        'Content-Length': data.length, 'Cache-Control': 'no-store', 'Content-Security-Policy': "connect-src 'self'",
      });
      res.end(data);
    }, delay);
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'it-IT', serviceWorkers: 'allow' });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await ctx.newPage();
    page.on('pageerror', error => errors.push(error.message));
    ctx.on('request', request => {
      if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== origin) errors.push('Origine esterna');
    });
    // Both timestamps use the document's navigation time origin. SW.ready
    // alone may resolve while activation and clients.claim() are still pending.
    await page.addInitScript(() => {
      const timing = window.installTiming = {};
      const observer = new MutationObserver(() => {
        if (document.getElementById('visualWorkspace')?.dataset.flow !== 'ready') return;
        if (!document.getElementById('homeUpload')?.getClientRects().length) return;
        timing.homeMs = performance.now();
        observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-flow'] });
      const sw = navigator.serviceWorker;
      const active = () => {
        if (sw.controller?.state === 'activated') timing.activatedMs ??= performance.now();
      };
      sw.addEventListener('controllerchange', active);
      sw.ready.then(registration => {
        registration.active?.addEventListener('statechange', active);
        active();
      });
    });
    await page.goto(origin + '/?fbclid=install-test', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.installTiming.homeMs && window.installTiming.activatedMs);
    const timing = await page.evaluate(() => window.installTiming);
    const cache = await page.evaluate(async () => {
      const names = await caches.keys(), stored = [];
      for (const name of names) stored.push(...await (await caches.open(name)).keys());
      return { names, entries: stored.length, query: stored.some(entry => new URL(entry.url).search) };
    });
    assert(cache.names.includes('pdfdelta-static-' + build));
    assert(!cache.query, 'URL con parametri nella cache');
    assert(requests.every(entry => entry.complete));
    const totals = list => ({ get: list.length, bytes: list.reduce((sum, item) => sum + item.bytes, 0) });
    const online = totals(requests);
    const cmaps = totals(requests.filter(item => cmap(item.path)));
    const bundles = requests.filter(item => item.path.endsWith('/cmaps.bin')).length;

    // Change the query string so HTTP cache reuse cannot substitute for a real offline navigation.
    await ctx.setOffline(true);
    const response = await page.goto(origin + '/?fbclid=offline-test', { waitUntil: 'domcontentloaded' });
    assert(response?.ok() && response.fromServiceWorker(), 'La navigazione offline richiede il service worker');
    await page.waitForFunction(() => window.installTiming.homeMs && navigator.serviceWorker.controller);
    const replies = await page.evaluate(async paths => {
      const data = [];
      for (const path of paths) {
        const res = await fetch(path);
        if (!res.ok) throw Error('CMap offline non disponibile');
        data.push(Array.from(new Uint8Array(await res.arrayBuffer())));
      }
      return data;
    }, probes);
    for (const [i, path] of probes.entries()) assert(Buffer.from(replies[i]).equals(assets.get(path)), 'CMap errata: ' + path);
    assert.equal(requests.length, online.get, 'Richieste di rete dopo il passaggio offline');
    assert.deepEqual(errors, []);
    return { round, ...timing, ...online, cmapGET: cmaps.get, cmapBytes: cmaps.bytes, bundles, cacheEntries: cache.entries,
      offlineHome: true, verifiedOfflineMaps: probes.length };
  } finally {
    await ctx.close();
    server.close();
    server.closeAllConnections();
  }
}

function summarize(results) {
  const metrics = ['homeMs', 'activatedMs', 'get', 'bytes', 'cmapGET', 'cmapBytes', 'bundles', 'cacheEntries'];
  return Object.fromEntries(metrics.map(key => {
    const values = results.map(row => row[key]).sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
    return [key, { min: values[0], median, max: values.at(-1) }];
  }));
}

const builds = [await snapshot(before), await snapshot(after)];
const browser = await chromium.launch({ args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
try {
  const series = builds.map(({ dir, build, probes }) => ({ dir, build, probes, results: [] }));
  for (let round = 1; round <= rounds; round++) {
    for (const index of round % 2 ? [0, 1] : [1, 0]) {
      const result = await measure(browser, builds[index], round);
      series[index].results.push(result);
      console.error(series[index].build, JSON.stringify(result));
    }
  }
  for (const row of series) row.summary = summarize(row.results);
  console.log(JSON.stringify({ date: new Date().toISOString(), chromium: browser.version(), node: process.version,
    platform: process.platform, arch: process.arch, viewport: '1440x1000', delay, rounds, series }, null, 2));
} finally { await browser.close(); }
