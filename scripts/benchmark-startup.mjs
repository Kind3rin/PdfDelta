// Compare local production builds. One cold browser for the catalogue and
// another for the immediate demo, so exercising filters cannot warm the PDF path.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import PDFLib from '../vendor/pdf-lib.min.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium } = await import('@playwright/test');
const viewport = { width: 393, height: 751 };
const conditions = { viewport, deviceScaleFactor: 2, latencyMs: 115, bytesPerSecond: 250_000, cpuRate: 4 };
const rounds = 3;
const types = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.png': 'image/png',
  '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.webp': 'image/webp',
};

async function serve(directory) {
  // Precompress outside the measurement and only serve files of this build.
  const files = new Map();
  async function collect(path) {
    for (const entry of await readdir(join(directory, path), { withFileTypes: true })) {
      const name = path + entry.name;
      if (entry.isDirectory()) await collect(name + '/');
      if (!entry.isFile()) continue;
      const type = types[extname(name)] || 'application/octet-stream';
      const bytes = await readFile(join(directory, name));
      const text = type.startsWith('text/') || type.endsWith('json') || type.endsWith('+xml');
      const data = text ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : bytes;
      files.set('/' + name, { type, data, text });
    }
  }
  await collect('');
  assert.ok(files.has('/index.html'), 'Build mancante in ' + directory);
  const release = [...files.keys()].find(name => name.endsWith('/bootstrap.mjs'))?.split('/')[1];
  assert.match(release, /^assets-/);
  const requests = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    const asset = files.get(path === '/' ? '/index.html' : path);
    if (req.method !== 'GET' || !asset) return res.writeHead(404).end();
    const { type, text, data } = asset;
    requests.push({ path, bytes: data.length });
    res.writeHead(200, {
      'Content-Type': type, 'Content-Length': data.length,
      ...(text && { 'Content-Encoding': 'br' }),
    });
    res.end(data);
  });
  await new Promise((resolve, reject) => server.on('error', reject).listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { directory, release, server, origin, requests, samples: [] };
}

// Runs before the app. Both clocks are relative to the same navigation.
function markStartup() {
  performance.setResourceTimingBufferSize(1024);
  const marks = window.startupMarks = {};
  const watch = new MutationObserver(() => {
    if (document.querySelector('#visualWorkspace[data-flow="ready"]')) {
      marks.engine = performance.now();
      watch.disconnect();
    }
  });
  watch.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-flow'] });
  document.addEventListener('click', event => {
    if (event.isTrusted && event.target.closest('#homeDemo')) {
      marks.click = performance.now();
      requestAnimationFrame(frame);
    }
  }, true);
  function frame() {
    const ready = selector => {
      const node = document.querySelector(selector);
      return node && !node.closest('[inert]') && node.checkVisibility({ visibilityProperty: true });
    };
    if (!marks.catalog && ready('#homeSearch:enabled') && ready('.home-filters select:enabled') &&
        ready('[data-home-tool="merge"]:enabled') && ready('#homeDemo:enabled')) marks.catalog = performance.now();
    if (marks.click && ready('#wsExport:enabled') &&
        document.querySelectorAll('#visualWorkspace[aria-busy="false"] #wsPages [data-page]').length === 3 &&
        document.querySelectorAll('#wsPages [data-page]:not([data-loading]) canvas').length === 3) {
      marks.pages = performance.now();
    }
    if (!marks.catalog || (marks.click && !marks.pages)) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

async function catalog(page) {
  await page.waitForFunction(() => window.startupMarks?.catalog);
  const search = page.locator('#homeSearch');
  await search.fill('Unisci PDF');
  await page.waitForFunction(() => document.querySelector('[data-home-tool="merge"]') &&
    !document.querySelector('[data-home-tool="split"]'));
  const searchResultMs = await page.evaluate(() => performance.now());
  await page.locator('.home-filters select').selectOption('Privacy');
  await page.waitForFunction(() => document.querySelector('[data-home-tool="protect"]') &&
    !document.querySelector('[data-home-tool="merge"]'));
  const filterResultMs = await page.evaluate(() => performance.now());
  assert.equal(await search.inputValue(), '');
  await page.locator('[data-group="Popolari"]').tap();
  await page.locator('[data-home-tool="merge"]').waitFor();
  await page.waitForFunction(() => window.startupMarks.engine);
  const phases = await page.evaluate(() => {
    const { catalog, engine } = window.startupMarks;
    const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
    function completed(time) {
      const done = entries.filter(entry => entry.responseEnd > 0 && entry.responseEnd <= time && entry.encodedBodySize);
      return { bytes: done.reduce((sum, entry) => sum + entry.encodedBodySize, 0), requests: done.length };
    }
    const first = completed(catalog), full = completed(engine);
    return { catalogMs: catalog, catalogBytes: first.bytes, catalogRequests: first.requests,
      engineMs: engine, engineBytes: full.bytes, engineRequests: full.requests };
  });
  return { ...phases, searchResultMs, filterResultMs };
}

async function demo(page, requests) {
  // Send a real touchscreen gesture as soon as the button is hit-testable.
  // Locator.tap() would additionally wait for two stable animation frames.
  const point = await page.waitForFunction(() => {
    if (!window.startupMarks?.catalog) return;
    const button = document.querySelector('#homeDemo');
    const box = button.getBoundingClientRect();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    if (button.contains(document.elementFromPoint(x, y))) return { x, y };
  });
  const { x, y } = await point.jsonValue();
  await page.touchscreen.tap(x, y);
  await page.waitForFunction(() => window.startupMarks.pages);
  const downloading = page.waitForEvent('download');
  await page.locator('#wsExport').tap();
  const file = await downloading;
  const bytes = await readFile(await file.path());
  const { click, engine, catalog, pages, end } = await page.evaluate(() =>
    ({ ...window.startupMarks, end: performance.now() }));
  const demoBytes = requests.reduce((sum, item) => sum + item.bytes, 0);
  const demoRequests = requests.length;
  const slowest = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(item => item.name.startsWith(location.origin + '/'))
    .sort((a, b) => b.duration - a.duration).slice(0, 6)
    .map(item => ({ path: new URL(item.name).pathname, startMs: Math.round(item.startTime),
      endMs: Math.round(item.responseEnd), bytes: item.encodedBodySize })));
  assert.ok(click && engine && pages > click);
  assert.match(file.suggestedFilename(), /\.pdf$/i);
  assert.equal((await PDFLib.PDFDocument.load(bytes)).getPageCount(), 3);
  // Validate actual downloaded bytes with a separate reader after stopping the clock.
  const titles = await page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.fromBase64(data), owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const texts = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const content = await (await pdf.getPage(i)).getTextContent();
        texts.push(content.items.map(item => item.str).join(' '));
      }
      return texts;
    } finally { await task.destroy(); }
  }, bytes.toString('base64'));
  ['Proposta di progetto', 'Obiettivi e attività', 'Tempi e consegne'].forEach((title, index) =>
    assert.ok(titles[index].includes(title), 'Titolo non trovato a pagina ' + (index + 1)));
  return { tapDelayMs: click - catalog, clickMs: click, demoEngineMs: engine, clickToPagesMs: pages - click,
    pagesMs: pages, clickToDownloadMs: end - click, downloadMs: end, demoBytes, demoRequests, pdfBytes: bytes.length, slowest };
}

async function measure(site, scenario) {
  site.requests.length = 0;
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport, deviceScaleFactor: conditions.deviceScaleFactor, isMobile: true, hasTouch: true,
      acceptDownloads: true, locale: 'it-IT', serviceWorkers: 'block',
    });
    const errors = [];
    context.setDefaultTimeout(45_000);
    context.on('weberror', event => errors.push(event.error().message));
    context.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    context.on('response', response => { if (!response.ok()) errors.push(response.status() + ' ' + response.url()); });
    context.on('requestfailed', req => errors.push(req.failure().errorText + ' ' + req.url()));
    await context.route(/^https?:/, route => {
      const req = route.request();
      if (new URL(req.url()).origin === site.origin && req.method() === 'GET') return route.continue();
      errors.push('Richiesta inattesa ' + req.method() + ' ' + req.url());
      return route.abort();
    });
    await context.routeWebSocket(/.*/, ws => { errors.push('WebSocket ' + ws.url()); return ws.close(); });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: conditions.cpuRate });
    await cdp.send('Network.emulateNetworkConditionsByRule', { matchedNetworkConditions: [{
      urlPattern: '', latency: conditions.latencyMs,
      downloadThroughput: conditions.bytesPerSecond, uploadThroughput: conditions.bytesPerSecond,
    }] });
    await page.addInitScript(markStartup);
    await page.goto(site.origin, { waitUntil: 'commit' });
    const result = await scenario(page, site.requests).catch(error => {
      console.error(errors);
      throw error;
    });
    assert.deepEqual(errors, []);
    return { ...result, chromium: browser.version() };
  } finally { await browser.close(); }
}

const paths = process.argv.slice(2);
if (!paths.length) paths.push('dist/baseline-290', 'dist/site');
assert.ok(paths.length <= 2, 'Passare una o due directory di build');
const sites = [];
try {
  for (const path of paths) sites.push(await serve(path));
  for (let round = 1; round <= rounds; round++) {
    for (const site of round % 2 ? sites : sites.slice().reverse()) {
      const { chromium, ...first } = await measure(site, catalog);
      const { chromium: version, slowest, ...second } = await measure(site, demo);
      assert.equal(chromium, version);
      const sample = { ...first, ...second };
      site.chromium = chromium;
      site.samples.push({ ...sample, slowest });
      console.error(site.release, round + '/' + rounds, JSON.stringify(sample));
    }
  }
  const builds = sites.map(({ directory, release, chromium, samples }) => {
    const median = {};
    for (const key of Object.keys(samples[0])) {
      if (typeof samples[0][key] !== 'number') continue;
      median[key] = Math.round(samples.map(item => item[key]).sort((a, b) => a - b)[Math.floor(rounds / 2)]);
    }
    return { directory, release, chromium, median, samples, errors: [] };
  });
  console.log(JSON.stringify({
    measuredAt: new Date().toISOString(), node: process.version, os: os.platform() + ' ' + os.release(),
    cpu: os.cpus()[0].model, logicalCpus: os.cpus().length, ramGiB: Math.round(os.totalmem() / 2 ** 30),
    rounds, conditions, builds,
  }, null, 2));
} finally {
  for (const { server } of sites) await new Promise(resolve => server.close(resolve));
}
