import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import verification from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function sheet(title) {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([360, 480]).drawText(title, { x: 25, y: 430, size: 15 });
  return { name: title + '.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function image(page, color) {
  const url = await page.evaluate(fill => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL();
  }, color);
  return { name: color + '.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') };
}

async function open(page, mixed = false) {
  const a = await sheet('Primo'), b = await sheet('Secondo');
  const files = mixed ? [await image(page, 'red'), a, await image(page, 'blue'), b] : [a, b];
  const choosing = page.waitForEvent('filechooser');
  await page.locator('#homeUpload').click();
  await (await choosing).setFiles(files);
  await expect(page.locator('[data-page]')).toHaveCount(2);
  await expect(page.locator('#wsExport')).toBeEnabled();
}

// Inspect the actual download, independent of the displayed page count and file list.
async function inspectDownload(page) {
  await expect(page.locator('#fileList li')).toHaveCount(1);
  const downloading = page.waitForEvent('download');
  await page.locator('#wsExport').click();
  const bytes = await readFile(await (await downloading).path());
  return page.evaluate(async data => {
    const task = pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const pages = [];
      for (let i = 1; i <= reader.numPages; i++) {
        const sheet = await reader.getPage(i);
        const text = (await sheet.getTextContent()).items.map(item => item.str).join(' ').trim();
        const canvas = document.createElement('canvas');
        const viewport = sheet.getViewport({ scale: .25 });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const pixel = ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
        pages.push({ text, angle: sheet.rotate, rgb: [...pixel.slice(0, 3)] });
      }
      return pages;
    } finally { await task.destroy(); }
  }, [...bytes]);
}

test('editor signs the second source and exports both without first requiring a page edit', async ({ page }) => {
  await open(page);
  await page.locator('[data-flow-tool="edit-pdf"]').click();
  await expect(page.locator('#editorPageInfo')).toHaveText('1 / 2');
  await page.locator('#editorNext').click();
  await expect(page.locator('#editorPageInfo')).toHaveText('2 / 2');
  await page.locator('[data-editor-mode="signature"]').click();
  await page.locator('#editorTextInput').fill('Studio Delta');
  await page.locator('#editorInkCanvas').click();
  await expect(page.locator('#editorUndoInsertion')).toBeEnabled();
  await page.locator('#editorSave').click();
  const sheets = await inspectDownload(page);
  expect(sheets).toHaveLength(2);
  expect(sheets[0].text).toBe('Primo');
  expect(sheets[1].text).toContain('Secondo');
  expect(sheets[1].text).toContain('Studio Delta');
});

test('mixed merge respects image slots and the rotation of the first PDF', async ({ page }) => {
  await open(page, true);
  await expect(page.locator('#fileList .file-name')).toHaveText([/^red\.png/, /^Primo\.pdf/, /^blue\.png/, /^Secondo\.pdf/]);
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('[data-flow-tool="merge-mixed"]').click();
  await page.locator('#runTool').click();
  expect(await inspectDownload(page)).toMatchObject([
    { rgb: [255, 0, 0] }, { text: 'Primo', angle: 90 },
    { rgb: [0, 0, 255] }, { text: 'Secondo', angle: 0 },
  ]);
});

for (const tool of ['reorder-pages', 'nup', 'booklet']) {
  test(`${tool} uses all opened PDFs`, async ({ page }) => {
    await open(page);
    await page.locator('#flowAllTools').click();
    await page.locator(`[data-tool="${tool}"] strong`).click();
    if (tool === 'reorder-pages') await page.locator('[data-option="order"]').fill('2,1');
    await page.locator('#runTool').click();
    const sheets = await inspectDownload(page);
    const text = sheets.map(sheet => sheet.text).join(' ').replace(/\s+/g, ' ');
    expect(text).toBe(tool === 'reorder-pages' ? 'Secondo Primo' : 'Primo Secondo');
  });
}
