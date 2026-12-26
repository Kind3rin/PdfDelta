import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });
const url = () => new URL('?fbclid=studio', process.env.PDFDELTA_TEST_URL || site.origin).href;

async function pdf(width) {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([width, 500]);
  return { name: width + '.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

test('one tap chooses both PDFs before the PDF engine finishes loading', async ({ page }) => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/pdf-lib.min.js', async route => { await gate; await route.continue(); });
  try {
    await page.goto(url(), { waitUntil: 'domcontentloaded' });
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-home-tool="merge"]').click()]);
    expect(chooser.isMultiple()).toBe(true);
    expect(await chooser.element().getAttribute('accept')).toBe('.pdf');
    await chooser.setFiles([await pdf(260), await pdf(210)]);
    await expect(page.locator('#engineWait')).toBeVisible();
    release();
    await expect(page.locator('#wsMerge[open] li')).toHaveCount(2);
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
    const result = await PDFLib.PDFDocument.load(await readFile(await file.path()));
    expect(result.getPages().map(p => p.getWidth())).toEqual([260, 210]);
  } finally { release(); }
});

test('Enter in a size search opens the picker once and carries the file limit to download', async ({ page }) => {
  await page.goto(url());
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  const search = page.locator('#homeSearch');
  await search.fill('riduci a 200 kb');
  const first = page.locator('[data-home-tool]').first();
  await expect(first).toContainText('200 KB');
  await expect(first).toContainText('Seleziona PDF');
  await expect(first).toBeInViewport({ ratio: .95 });
  expect((await first.boundingBox()).y).toBeLessThan(280);
  await expect(page.locator('#homeUpload')).toBeHidden();
  let prompts = 0;
  page.on('filechooser', () => prompts++);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), search.press('Enter')]);
  const buffer = Buffer.from(await page.evaluate(async () => {
    const { createCompressionDemo } = await import(new URL('./compression-demo.mjs', document.getElementById('entry').src).href);
    const file = await createCompressionDemo();
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.readAsDataURL(file);
    });
  }), 'base64');
  expect(buffer.length).toBeGreaterThan(200000);
  await chooser.setFiles({ name: 'Allegato.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.locator('#ctValue')).toHaveValue('200');
  await expect(page.locator('#ctUnit')).toHaveValue('KB');
  await expect(page.locator('#compressionDialog')).toHaveAttribute('data-state', 'fits', { timeout: 30000 });
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#ctDownload').click()]);
  const bytes = await readFile(await file.path());
  expect(bytes.length).toBeLessThanOrEqual(200000);
  expect((await PDFLib.PDFDocument.load(bytes)).getPageCount()).toBe(2);
  expect(prompts).toBe(1);
});

test('list preference, shortcuts and conversion direction survive layout changes', async ({ page }) => {
  await page.goto(url());
  await page.locator('.view-switch [aria-label="Elenco"]').click();
  await expect(page.locator('.home-grid')).toHaveClass(/as-list/);
  await page.reload();
  await expect(page.locator('.view-switch [aria-label="Griglia"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.view-switch [aria-label="Elenco"]').click();
  const search = page.locator('#homeSearch');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('da word a pdf');
  await expect(page.locator('[data-home-tool]').first()).toHaveAttribute('data-home-tool', 'office-to-pdf');
  await search.fill('pdf in word');
  await search.press('ArrowDown');
  await expect(page.locator('[data-home-tool="pdf-to-word"]')).toBeFocused();
  await search.fill('0,2 MB');
  await expect(page.locator('[data-home-tool]').first()).toContainText('0,2 MB');
  await search.press('Escape');
  await page.locator('#themeToggle').click();
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#141519');
  for (const width of [320, 390, 580, 760, 940, 941, 1280]) {
    await page.setViewportSize({ width, height: 768 });
    await expect(page.locator('.home-grid')).toHaveClass(/as-list/);
    await expect(page.locator(width > 940 ? '.topbar #homeSearch' : '#toolHome #homeSearch')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.locator('.view-switch [aria-label="Griglia"]').click();
  await expect(page.locator('.stationery')).toHaveCount(4);
});

test('pages and primary controls stay in view when changing tools', async ({ page }) => {
  await page.goto(url());
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  const first = page.locator('[data-page]').first();
  await expect(first).toBeInViewport({ ratio: .7 });
  await expect(page.locator('#wsExport:enabled')).toBeInViewport();
  await page.locator('[data-flow-tool="compress-scan"]').click();
  const run = page.locator('#runTool:enabled');
  await expect(run).toBeInViewport({ ratio: .95 });
  if (page.viewportSize().width < 768) {
    await expect(page.locator('.ws-dock #runTool')).toBeVisible();
    await expect(page.locator('.ws-dock #wsExport')).toHaveCount(0);
  }
  await page.locator('#dismissTool').click();
  await expect(page.locator('#wsExport')).toBeInViewport();
  await expect(first).toBeInViewport({ ratio: .7 });
});
