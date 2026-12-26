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
  await expect(page.locator('#wsExport')).toBeEnabled();
  await expect(page.locator('[data-position="0"]:not([data-loading])')).toBeVisible();
}

async function download(page, selector, filename) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  expect(file.suggestedFilename()).toEqual(filename);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await file.path()));
  return pdf.getPages().map(p => [p.getWidth(), p.getRotation().angle]);
}

test('merge has one action and reorders entire files, including edits and undo', async ({ page }) => {
  const name = 'Contratto-' + 'A'.repeat(90) + '.pdf';
  await open(page, [await input(name, [270, 320]), await input('Allegato.pdf', [380])]);
  const rows = page.locator('#wsMerge li');
  await expect(page.locator('#wsTitle')).toHaveText('Documenti-uniti.pdf');
  await expect(page.locator('#wsSummary')).toHaveText('2 PDF · 3 pagine');
  await expect(page.locator('#wsExport')).toHaveText('Unisci e scarica');
  await expect(page.locator('#runTool')).toBeHidden();
  await expect(rows).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.locator('[data-page]').nth(1).click();
  await page.locator('[data-edit="rotate"]').click();
  await rows.first().locator('[data-move="1"]').click();
  await expect(rows.locator('span')).toHaveText(['Allegato.pdf', name]);
  await expect(rows.locator('small')).toHaveText(['Pagina 1', 'Pagine 2–3']);
  await expect(rows.last().locator('[data-move="-1"]')).toBeFocused();
  await page.locator('#wsUndo').click();
  await expect(rows.locator('span')).toHaveText([name, 'Allegato.pdf']);
  await page.locator('#wsRedo').click();
  expect(await download(page, '#wsExport', 'Documenti-uniti.pdf')).toEqual([[380, 0], [270, 0], [320, 90]]);
  await page.locator('#mergeCompare').click();
  await expect(page.locator('.cmp-labels span')).toHaveText(['Allegato.pdf', name]);
});

test('moving an interleaved run joins adjacent pages without losing the third file', async ({ page }) => {
  await open(page, [await input('A.pdf', [210, 220]), await input('B.pdf', [300]), await input('C.pdf', [400])]);
  await page.locator('[data-page]').nth(1).click();
  await page.locator('[data-edit="right"]').click();
  const labels = page.locator('#wsMerge li span');
  await expect(labels).toHaveText(['A.pdf', 'B.pdf', 'A.pdf', 'C.pdf']);
  await page.locator('#wsMerge li').nth(1).locator('[data-move="-1"]').click();
  await expect(labels).toHaveText(['B.pdf', 'A.pdf', 'C.pdf']);
  await expect(page.locator('#mergeCompare')).toBeHidden();
  expect(await download(page, '#wsExport', 'Documenti-uniti.pdf')).toEqual([[300, 0], [210, 0], [220, 0], [400, 0]]);
  await page.locator('#wsUndo').click();
  await expect(labels).toHaveText(['A.pdf', 'B.pdf', 'A.pdf', 'C.pdf']);
});

test('starting with one PDF asks for the second before presenting a merge action', async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || local.origin);
  const [firstPicker] = await Promise.all([
    page.waitForEvent('filechooser'), page.locator('[data-home-tool="merge"]').click(),
  ]);
  await firstPicker.setFiles(await input('Uno.pdf', [250]));
  await expect(page.locator('#wsStatus')).toContainText('Aggiungi il secondo PDF');
  await expect(page.locator('#runTool')).toBeHidden();
  const [dialog] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#wsImport').click()]);
  await dialog.setFiles(await input('Due.pdf', [350]));
  await expect(page.locator('#wsMerge li')).toHaveCount(2);
  expect(await download(page, '#wsExport', 'Documenti-uniti.pdf')).toEqual([[250, 0], [350, 0]]);
});
