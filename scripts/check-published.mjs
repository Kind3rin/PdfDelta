// Opt-in check against the two published sites. Uses clean, disposable browser
// profiles, synthetic examples and read-only GETs, with no account or user file.
import { checkOfflineSplit } from './check-offline-split.mjs';
import { checkOfflineMaps, checkOfflineProtection } from './check-offline-protection.mjs';
import { checkOfflineCompression } from './check-offline-compression.mjs';
import { checkOfflineScanner } from './check-offline-scanner.mjs';
import { checkOfflineOffice } from './check-offline-office.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import PDFLib from '../vendor/pdf-lib.min.js';

const dist = name => fileURLToPath(new URL('../dist/' + name, import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= dist('playwright-browsers');
const { chromium, devices, expect } = await import('@playwright/test');
const targets = new Map([
  ['vercel', 'https://pdfdelta.vercel.app/'],
  ['pages', 'https://kind3rin.github.io/PdfDelta/'],
]);
const names = process.argv.length > 2 ? process.argv.slice(2) : [...targets.keys()];
for (const name of names) assert.ok(targets.has(name), 'Scegli vercel o pages.');
const build = (await readFile(dist('site/sw.js'), 'utf8')).match(/const BUILD = '(assets-[a-f0-9]+)'/)[1];
await mkdir(dist('published'), { recursive: true });

async function check(browser, name) {
  const base = targets.get(name);
  const context = await browser.newContext({
    ...devices['Pixel 7'], viewport: { width: 393, height: 751 }, deviceScaleFactor: 1.5,
    locale: 'it-IT', acceptDownloads: true, serviceWorkers: 'allow', reducedMotion: 'reduce',
  });
  const errors = [];
  context.on('request', request => {
    if (!/^https?:/.test(request.url())) return;
    if (request.method() !== 'GET' || !request.url().startsWith(base)) errors.push(request.url());
  });
  context.on('response', r => { if (!r.ok() && r.status() >= 400) errors.push([r.status(), r.url()]); });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('pageerror', error => errors.push(error.message));
    const visit = async (demo = '') => {
      const url = new URL('?fbclid=release-check', base);
      if (demo) url.searchParams.set('demo', demo);
      const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      assert.equal(response.status(), 200);
      assert.equal(page.url(), url.href);
      await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready', { timeout: 30000 });
      await expect(page.locator('#bootNotice')).toHaveCount(0);
      assert.equal(await page.locator('#entry').evaluate(node => node.src), base + build + '/bootstrap.mjs');
      return response;
    };
    const shot = view => page.screenshot({
      path: dist('published/' + name + '-' + view + '.png'), scale: 'css', animations: 'disabled',
    });
    const startupHeaders = new Map();
    page.on('response', response => {
      if (response.fromServiceWorker()) return;
      const path = response.url().slice((base + build + '/').length);
      if (['bootstrap.mjs', 'startup.mjs', 'styles.css', 'vendor/fonts/manrope-variable.woff2'].includes(path)) {
        startupHeaders.set(path, response.headers()['cache-control']);
      }
    });
    const first = await visit();
    assert.equal(first.fromServiceWorker(), false);
    await expect(page.locator('[data-home-tool]')).toHaveCount(16);
    await expect(page.locator('.home-grid')).toHaveCSS('display', 'grid');
    await page.evaluate(() => document.fonts.ready);
    assert.equal(startupHeaders.size, 4, 'Modulo iniziale, stile e carattere della versione');
    if (name === 'vercel') {
      for (const [asset, value] of startupHeaders) assert.equal(value, 'no-cache', 'Verifica cache di ' + asset);
    }
    assert.ok(await page.evaluate(() => [...document.fonts].some(font => font.family.includes('Manrope') && font.status === 'loaded')));
    console.log(name, 'Cache-Control', { html: first.headers()['cache-control'], ...Object.fromEntries(startupHeaders) });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot('home');
    const cache = 'pdfdelta-static-' + build;
    // Poll the resolved boolean. The page can be interactive long before
    // the initial installation controls the tab and can cache OCR downloads.
    await expect.poll(() => page.evaluate(async ({ base, cache }) => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.active?.state !== 'activated' ||
          navigator.serviceWorker.controller !== registration.active || !(await caches.has(cache))) return false;
      return (await (await caches.open(cache)).match(base))?.status === 200;
    }, { base, cache }), { timeout: 120000, message: 'Attivazione della cache offline' }).toBe(true);
    const resources = () => page.evaluate(async key =>
      (await (await caches.open(key)).keys()).map(request => request.url), cache);
    const initial = await resources();
    assert.ok(initial.every(url => !url.includes('/vendor/ocr/') && !url.endsWith('manrope-variable.ttf')));
    for (const asset of [...startupHeaders.keys(), 'preferences.mjs', 'vendor/fonts/OFL-Manrope.txt']) {
      assert.ok(initial.includes(base + build + '/' + asset), 'Risorsa mancante nella cache offline ' + asset);
    }
    await visit('misto');
    await expect(page.locator('#ocrMixed')).toBeChecked();
    await page.tap('#ocrStart');
    await page.waitForSelector('#ocrReview');
    await shot('review');
    const installed = await resources();
    assert.ok(installed.some(url => url.endsWith('/ita.traineddata.gz')));
    assert.ok(installed.every(url => !url.includes('?') && !/\.pdf$/i.test(url)));
    await context.setOffline(true);
    assert.ok((await visit('misto')).fromServiceWorker());
    await page.tap('#ocrStart');
    await page.tap('#ocrReview');
    await page.locator('#ocrCorrection').fill('PROVA24');
    await page.tap('#ocrConfirm');
    await page.tap('#ocrDiscard');
    await page.tap('#ocrApply');
    await page.waitForSelector('#ocr', { state: 'detached' });
    await page.tap('#wsFind');
    await page.locator('#wsQuery').fill('PROVA24');
    await expect(page.locator('#wsMatches')).toHaveText('1 / 1', { timeout: 15000 });
    await shot('offline');
    await page.tap('#wsReaderClose');
    const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#wsExport')]);
    const file = await readFile(await download.path());
    const pdf = await PDFLib.PDFDocument.load(file);
    assert.equal(pdf.getPageCount(), 2);
    await checkOfflineSplit(page, base);
    await checkOfflineOffice(page, base);
    await checkOfflineProtection(page, base);
    await checkOfflineScanner(page, base);
    await checkOfflineCompression(page, base);
    await shot('compression');
    await checkOfflineMaps(page);
    assert.deepEqual(errors, []);
    console.log(name, build, '· avvio, OCR offline e ricerca verificati · PDF di 2 pagine,', file.length, 'byte');
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  for (const name of names) await check(browser, name);
} finally { await browser.close(); }
