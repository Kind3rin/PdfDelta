import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';
import PDFLib from '../../vendor/pdf-lib.min.js';
import { readFile } from 'node:fs/promises';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
const start = () => new URL('?fbclid=release', process.env.PDFDELTA_TEST_URL || site.origin).href;
const ready = page => expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');

async function blockEngine(page, url = start()) {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/(?:workspace\.css|pdf-lib\.min\.js|pdf\.min\.mjs)$/, async route => {
    await gate;
    await route.continue();
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#homeUpload')).toBeVisible();
  await expect(page.locator('#bootNotice')).toHaveCount(0);
  expect(await page.evaluate(() => Boolean(window.PDFLib || window.pdfjsLib))).toBe(false);
  return release;
}

test('catalog, preferences and file chooser work while the PDF engine is stalled', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const release = await blockEngine(page);
  try {
    const search = page.locator('#homeSearch');
    await search.fill('firma');
    await page.locator('[data-save="edit-pdf"]').click();
    await page.locator('#themeToggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('#navHelp').click();
    await expect(page.locator('#guide')).toBeVisible();
    await page.keyboard.press('Escape');
    const doc = await PDFLib.PDFDocument.create();
    doc.addPage([223, 437]);
    const input = page.waitForEvent('filechooser');
    await page.locator('#homeUpload').click();
    await (await input).setFiles({ name: 'prova.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
    await expect(page.locator('#engineWait')).toBeVisible();
    await expect(page.locator('#engineTitle')).toHaveText('prova.pdf');
    release();
    await ready(page);
    await expect(page.locator('#engineWait')).not.toBeVisible();
    await page.locator('#studioPages').click();
    await expect(page.locator('[data-page]')).toHaveCount(1);
    await expect(page.locator('#wsTitle')).toHaveText('prova.pdf');
    await expect(page.locator('#toolHome')).toHaveCount(1);
    await expect(search).toHaveValue('firma');
    await expect(page.locator('[data-save="edit-pdf"]')).toHaveAttribute('aria-pressed', 'true');
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
    const pdf = await PDFLib.PDFDocument.load(await readFile(await download.path()));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 223, height: 437 });
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('opening an example before startup uses the same worker through export', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let release, requests = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/pdf-lib.min.js', async route => { await gate; await route.continue(); });
  await page.route('**/pdf.worker.min.mjs', route => { requests++; return route.continue(); });
  try {
    await page.goto(start(), { waitUntil: 'domcontentloaded' });
    await page.locator('#homeDemo').click();
    await expect(page.locator('#engineWait')).toBeVisible();
    await expect.poll(() => requests).toBe(1);
    release();
    await page.locator('#studioPages').click();
    await expect(page.locator('[data-page]')).toHaveCount(3);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
    expect((await PDFLib.PDFDocument.load(await readFile(await download.path()))).getPageCount()).toBe(3);
    expect(requests).toBe(1);
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('a stalled reader can be cancelled and the next example downloaded once', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let release, requests = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/pdf\.worker\.min\.mjs$/, async route => {
    requests++;
    await gate;
    await route.continue();
  });
  try {
    await page.goto(start());
    await ready(page);
    await page.locator('#homeDemo').click();
    await expect(page.locator('#demoWait')).toBeVisible();
    await expect.poll(() => requests).toBe(1);
    await page.locator('#demoCancel').click();
    await expect(page.locator('#demoWait')).toBeHidden();
    await expect(page.locator('#homeDemo')).toBeFocused();
    await expect(page.locator('[data-page]')).toHaveCount(0);
    release();
    await page.locator('#homeDemo').click();
    await page.locator('#studioPages').click();
    await expect(page.locator('[data-page]')).toHaveCount(3);
    await expect(page.locator('#demoWait')).toBeHidden();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
    const pdf = await PDFLib.PDFDocument.load(await readFile(await download.path()));
    expect(pdf.getPageCount()).toBe(3);
    expect(requests).toBe(2);
    expect(errors).toEqual([]);
  } finally { release(); }
});

test('a queued tool keeps the query, focus and favorites without remounting home', async ({ page }) => {
  const release = await blockEngine(page);
  try {
    const search = page.locator('#homeSearch');
    await search.fill('unisci');
    await page.locator('[data-save="merge"]').click();
    await page.locator('[data-home-tool="merge"]').click();
    await expect(page.locator('#engineWait')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#engineWait')).toBeHidden();
    await search.focus();
    release();
    await ready(page);
    await expect(search).toHaveValue('unisci');
    await expect(search).toBeFocused();
    await expect(page.locator('[data-save="merge"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#visualWorkspace')).toBeHidden();
    await page.locator('[data-home-tool="merge"]').click();
    await expect(page.locator('#visualWorkspace')).toBeVisible();
  } finally { release(); }
});

test('cancel discards a pending shared example and a dropped file before opening another tool', async ({ page }) => {
  const release = await blockEngine(page, start() + '&demo=proposta');
  try {
    await page.locator('#engineCancel').click();
    await page.locator('#homeUpload').evaluate(button => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['invalid contents'], 'documento.pdf', { type: 'application/pdf' }));
      button.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    });
    await expect(page.locator('#engineTitle')).toHaveText('documento.pdf');
    await page.locator('#engineCancel').click();
    await page.locator('[data-home-tool="office-to-pdf"]').click();
    await expect(page.locator('#engineWait')).toBeVisible();
    release();
    await expect(page.locator('#officePick')).toBeVisible();
    await expect(page.locator('#wsError')).toBeHidden();
    await expect(page.locator('[data-page]')).toHaveCount(0);
    expect(await page.evaluate(() => document.getElementById('wsFiles').files.length)).toBe(0);
  } finally { release(); }
});

test('late stylesheet and library readiness recover without a second navigation', async ({page}) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Deliver the real files and hold their availability just past window.load.
  await page.addInitScript(() => {
    let ready = false;
    const sheet = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'sheet');
    Object.defineProperty(HTMLLinkElement.prototype, 'sheet', {
      ...sheet,
      get() {
        if (!ready && this.href.endsWith('/workspace.css')) return null;
        return sheet.get.call(this);
      },
    });
    let zip;
    Object.defineProperty(window, 'JSZip', {
      configurable: true, set(value) { zip = value; }, get() { return ready ? zip : undefined; },
    });
    window.addEventListener('load', () => setTimeout(() => { ready = true; }, 120));
  });
  await page.goto(start());
  await expect(page.locator('#homeUpload')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('#bootNotice')).toHaveCount(0);
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('missing catalog CSS offers retry and keeps the original query intact', async ({page}) => {
  await page.route('**/styles.css', route => route.abort());
  await page.goto(start());
  await expect(page.locator('#bootNotice.failed a')).toBeVisible({ timeout: 6500 });
  await expect(page.locator('#homeUpload')).toHaveCount(0);
  await page.unroute('**/styles.css');
  await page.locator('#bootNotice a').click();
  await expect(page.locator('#homeUpload')).toBeVisible();
  expect(page.url()).toBe(start());
});

test('missing workspace CSS keeps search usable and retries a queued action without reloading', async ({ page }) => {
  await page.route('**/workspace.css', route => route.abort());
  await page.goto(start());
  await expect(page.locator('#engineBanner')).toBeVisible();
  await page.locator('#homeSearch').fill('firma');
  await page.locator('#homeDemo').click();
  await expect(page.locator('#engineRetry')).toBeVisible();
  await page.unroute('**/workspace.css');
  await page.locator('#engineRetry').click();
  await page.locator('#studioPages').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  await expect(page.locator('#engineWait')).toBeHidden();
  expect(page.url()).toBe(start());
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
});

test('retry refetches interrupted entry, catalog and application modules on the same link', async ({ page }) => {
  // WebKit can retain failed modulepreload responses across page reloads.
  for (const file of ['bootstrap.mjs', 'startup.mjs', 'home.mjs', 'icons.mjs', 'app.js']) {
    const pattern = '**/' + file;
    await page.route(pattern, route => route.abort());
    const failed = page.waitForEvent('requestfailed', request => request.url().endsWith('/' + file));
    await page.goto(start());
    await failed;
    const retry = file === 'app.js' ? '#engineBanner button'
      : file === 'bootstrap.mjs' ? '#bootNotice a' : '#bootNotice.failed a';
    await expect(page.locator(retry)).toBeVisible();
    await page.unroute(pattern);
    await Promise.all([page.waitForResponse(response => response.url().endsWith('/' + file) && response.ok()),
      page.locator(retry).click()]);
    await ready(page);
    expect(page.url()).toBe(start());
    await expect(page.locator('#homeUpload')).toBeVisible();
    await expect(page.locator('#engineBanner')).toBeHidden();
  }
});

test('a failed reader module keeps the catalog and offers a reload on the original link', async ({ page }) => {
  await page.route('**/pdf.min.mjs', route => route.abort());
  await page.goto(start());
  await expect(page.locator('#engineBanner button')).toHaveText('Ricarica');
  await page.locator('#homeSearch').fill('unisci');
  await expect(page.locator('[data-home-tool="merge"]')).toBeVisible();
  await page.unroute('**/pdf.min.mjs');
  await page.locator('#engineBanner button').click();
  await ready(page);
  expect(page.url()).toBe(start());
  await expect(page.locator('#engineBanner')).toBeHidden();
});

test('a single 503 on the reader CSS and a library recovers with one retry', async ({ page }) => {
  const errors = [], requests = new Map();
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/\/(reader-search\.css|jszip\.min\.js)(\?.*)?$/, route => {
    const url = new URL(route.request().url());
    const file = url.pathname.split('/').pop();
    const count = (requests.get(file) || 0) + 1;
    requests.set(file, count);
    if (count === 1) return route.fulfill({
      status: 503, headers: { 'Retry-After': '0' }, contentType: 'text/html', body: 'Temporary outage',
    });
    return route.continue();
  });
  await page.goto(start());
  await expect(page.locator('#homeUpload')).toBeVisible();
  await ready(page);
  expect([...requests.keys()].sort()).toEqual(['jszip.min.js', 'reader-search.css']);
  expect([...requests.values()]).toEqual([2, 2]);
  expect(page.url()).toBe(start());
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  await page.locator('#wsFind').click();
  await page.locator('#wsQuery').fill('proposta');
  await expect(page.locator('#wsMatches')).toHaveText(/^1 \/ [1-9]/);
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  expect(errors).toEqual([]);
});
