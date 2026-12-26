// Exercise the real split dialog and its single-file download at the page limit.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import PDFLib from '../vendor/pdf-lib.min.js';
import local from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium, devices } = await import('@playwright/test');
const browser = await chromium.launch();
const { server, origin } = await local.startStaticServer();
try {
  const page = await browser.newPage({
    ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, serviceWorkers: 'block',
  });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.context().route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin);
  const doc = await PDFLib.PDFDocument.create();
  for (let n = 1; n <= 1000; n++) {
    doc.addPage([180 + n / 10, 450]).drawText('Pagina ' + n, { x: 20, y: 380, size: 12 });
  }
  const buffer = Buffer.from(await doc.save());
  await page.locator('[data-home-tool="split"]').tap();
  const start = Date.now();
  await page.locator('#wsFiles').setInputFiles({ name: 'Annate.pdf', buffer, mimeType: 'application/pdf' });
  await page.locator('#splitGrid canvas').first().waitFor();
  console.log({ browser: browser.version(), inputBytes: buffer.length, openMs: Date.now() - start });
  for (const fraction of [0, .5, 1]) {
    const grid = page.locator('#splitPages');
    await grid.evaluate((el, f) => { el.scrollTop = el.scrollHeight * f; }, fraction);
    const target = fraction === 1 ? 999 : fraction === .5 ? 500 : 0;
    await grid.locator('.split-page').nth(target).locator('canvas').waitFor();
    await page.waitForTimeout(650);
    const stats = await grid.locator('canvas').evaluateAll(nodes => ({
      count: nodes.length, canvasBytes: nodes.reduce((sum, node) => sum + node.width * node.height * 4, 0),
    }));
    console.log({ fraction, ...stats });
    assert(stats.count > 0 && stats.count < 20);
  }
  await page.locator('#splitSwitch').tap();
  const button = page.locator('#splitRows .split-result:last-child button');
  await button.scrollIntoViewIfNeeded();
  const requested = Date.now();
  const [file] = await Promise.all([page.waitForEvent('download'), button.tap()]);
  const elapsed = Date.now() - requested;
  const bytes = await readFile(await file.path());
  const out = await PDFLib.PDFDocument.load(bytes);
  assert.equal(out.getPageCount(), 1);
  assert.equal(out.getPage(0).getWidth(), 280);
  assert.equal(file.suggestedFilename(), 'Annate-1000.pdf');
  console.log({ filename: file.suggestedFilename(), bytes: bytes.length, downloadMs: elapsed });
  await page.locator('#splitClose').tap();
  await page.locator('#splitDialog').waitFor({ state: 'detached' });
  assert.equal(await page.locator('#splitGrid canvas').count(), 0);
  assert.equal(await page.locator('#wsSummary').textContent(), '1000 pagine');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
