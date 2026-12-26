import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import verification from '../../verify-local.js';

let local;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { local = await verification.startStaticServer(); });
test.afterAll(async () => {
  await new Promise(resolve => {
    local.server.close(resolve);
    local.server.closeAllConnections();
  });
});

async function input(name, widths) {
  const pdf = await PDFLib.PDFDocument.create();
  for (const width of widths) {
    pdf.addPage([width, 500]).drawText(`Pagina ${width}`, { x: 45, y: 440 });
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}

async function open(page, files) {
  await page.goto(process.env.PDFDELTA_TEST_URL || local.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.locator('#wsFiles').setInputFiles(files);
  if (!Array.isArray(files) || files.length === 1) await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await expect(page.locator('[data-position="0"]:not([data-loading])')).toBeVisible();
}

async function download(page, selector, filename) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  expect(file.suggestedFilename()).toEqual(filename);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await file.path()));
  return pdf.getPages().map(p => [p.getWidth(), p.getRotation().angle]);
}

test('duplicate, rotate and download selected pages independently of the whole PDF', async ({ page }) => {
  await open(page, await input('originale.pdf', [250, 300, 350]));
  const tiles = page.locator('[data-page]');
  await tiles.first().click();
  await tiles.last().click();
  await page.locator('[data-edit="duplicate"]').click();
  await expect(tiles).toHaveCount(5);
  await expect(page.locator('[data-page][aria-pressed=true]')).toHaveCount(2);
  await expect(tiles.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles.nth(4)).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-edit="rotate"]').click();

  await page.locator('#wsRename').click();
  await page.locator('#wsFilename').fill('Piano/2026.PDF');
  await page.locator('#wsFilename').press('Enter');
  await expect(page.locator('#wsTitle')).toHaveText('Piano-2026.pdf');
  await page.locator('#wsRename').click();
  await page.locator('#wsFilename').fill('da scartare');
  await page.locator('#wsFilename').press('Escape');
  expect(await download(page, '#wsExportSelection', 'Piano-2026-selezione.pdf')).toEqual([[250, 90], [350, 90]]);
  expect(await download(page, '#wsExport', 'Piano-2026.pdf')).toEqual([[250, 0], [250, 90], [300, 0], [350, 0], [350, 90]]);
  await page.locator('#wsUndo').click();
  await page.locator('#wsUndo').click();
  await expect(tiles).toHaveCount(3);
  await page.locator('#wsRedo').click();
  await expect(tiles).toHaveCount(5);
  expect(await download(page, '#wsExport', 'Piano-2026.pdf')).toEqual([[250, 0], [250, 0], [300, 0], [350, 0], [350, 0]]);
});

test('preview respects rotation and rapid navigation, releases the canvas and restores focus', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page, await input('lettura.pdf', [250, 300, 350]));
  const first = page.locator('[data-page]').first();
  await first.click();
  await page.locator('[data-edit="rotate"]').click();
  const reader = page.locator('#wsReader');
  const canvas = reader.locator('canvas');
  const expand = page.locator('.page-expand').first();
  if (testInfo.project.use.hasTouch) await expand.tap();
  else await first.press('Enter');
  await expect(reader).toBeVisible();
  await expect(canvas).toHaveAttribute('aria-label', 'Pagina 1');
  expect(await canvas.evaluate(c => c.width > c.height && c.clientWidth > 200)).toBe(true);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(canvas).toHaveAttribute('aria-label', 'Pagina 2');
  const fitWidth = await canvas.evaluate(c => c.clientWidth);
  await reader.getByRole('button', { name: 'Ingrandisci', exact: true }).click();
  await expect.poll(() => canvas.evaluate(c => c.clientWidth)).toBeGreaterThan(fitWidth);
  await page.locator('#wsReaderZoom').click();
  await expect.poll(() => canvas.evaluate(c => c.clientWidth)).toEqual(fitWidth);
  expect(await reader.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await testInfo.attach('reader', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await expect(reader).toBeHidden();
  await expect(canvas).toHaveCount(0);
  await expect(testInfo.project.use.hasTouch ? expand : first).toBeFocused();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('range, source removal and undo keep document and tool inputs in sync', async ({ page }) => {
  await open(page, [await input('uno.pdf', [250, 300]), await input('due.pdf', [350])]);
  const tiles = page.locator('[data-page]');
  await tiles.first().click();
  await tiles.nth(1).click({ modifiers: ['Shift'] });
  await expect(page.locator('[data-page][aria-pressed=true]')).toHaveCount(2);
  await page.locator('[data-edit="remove"]').click();
  await expect(tiles).toHaveCount(1);
  await expect(page.locator('#fileList')).not.toContainText('uno.pdf');
  await page.locator('#wsUndo').click();
  await expect(tiles).toHaveCount(3);
  await expect(page.locator('#fileList')).toContainText('uno.pdf');
  await tiles.first().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('[data-remove-file="1"]').evaluate(button => button.click());
  await expect(tiles).toHaveCount(2);
  expect(await download(page, '#wsExport', 'uno.pdf')).toEqual([[250, 90], [300, 0]]);
  await page.locator('#wsUndo').click();
  await expect(tiles).toHaveCount(3);
  expect(await download(page, '#wsExport', 'Documenti-uniti.pdf')).toEqual([[250, 90], [300, 0], [350, 0]]);
});

test('before and after show two different drawings after applying a watermark', async ({ page }) => {
  await open(page, await input('confronto.pdf', [320]));
  const compare = page.locator('#wsCompare');
  await expect(compare).toBeDisabled();
  await page.evaluate(async () => {
    const { workspaceBridge } = await import(new URL('./app.js', document.getElementById('entry').src).href);
    workspaceBridge.selectTool('watermark');
    await workspaceBridge.run();
  });
  await expect(compare).toBeEnabled();
  await compare.click();
  await expect(page.locator('#wsPreview')).toBeVisible();
  await expect(page.locator('#wsPreview[aria-busy]')).toHaveCount(0);
  const counts = await page.locator('#wsPreview canvas').evaluateAll(canvases => canvases.map(canvas => {
    const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0;
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i] - rgba[i + 1] > 10) red++;
    return red;
  }));
  expect(counts[0]).toBe(0);
  expect(counts[1]).toBeGreaterThan(100);
  await page.locator('#wsClosePreview').click();
  await page.locator('#wsUndo').click();
  await expect(compare).toBeDisabled();
});

test('long documents recycle offscreen thumbnails and repaint when revisited', async ({ page }) => {
  await open(page, await input('lungo.pdf', Array(75).fill(320)));
  const cards = page.locator('[data-page]');
  await expect(cards).toHaveCount(60);
  await page.locator('#wsMore').click();
  await expect(cards).toHaveCount(75);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(page.locator('[data-position="74"]:not([data-loading])')).toBeVisible();
  await expect.poll(() => cards.first().locator('canvas').evaluate(canvas => canvas.width)).toBe(0);
  await cards.first().scrollIntoViewIfNeeded();
  await expect(page.locator('[data-position="0"]:not([data-loading])')).toBeVisible();
  expect(await cards.first().locator('canvas').evaluate(canvas => canvas.width)).toBeGreaterThan(0);
});
