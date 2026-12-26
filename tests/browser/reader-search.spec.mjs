import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => {
  await new Promise(resolve => {
    site.server.close(resolve);
    site.server.closeAllConnections();
  });
});
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function load(page, bytes) {
  await page.locator('#wsFiles').setInputFiles({ name: 'prova.pdf', mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsFind')).toBeEnabled();
  await expect(page.locator('#wsFind')).toBeVisible();
}
async function verifyHighlight(page, vertical) {
  const shape = page.locator('#wsReader .current-hit').first();
  await expect(shape).toBeVisible();
  await expect.poll(() => shape.evaluate(mark => {
    const canvas = document.querySelector('#wsReader canvas');
    const box = mark.getBoundingClientRect();
    const sheet = canvas.getBoundingClientRect();
    const x = Math.floor((box.left - sheet.left) / sheet.width * canvas.width);
    const y = Math.floor((box.top - sheet.top) / sheet.height * canvas.height);
    const width = Math.ceil(box.width / sheet.width * canvas.width);
    const height = Math.ceil(box.height / sheet.height * canvas.height);
    const pixels = canvas.getContext('2d').getImageData(x, y, width, height).data;
    let ink = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 140) ink++;
    return { vertical: height > width, overlapsText: ink > 15 };
  })).toEqual({ vertical, overlapsText: true });
}

test('search accent-insensitive phrases through cropped and rotated pages, zoom and clean up', async ({ page }, info) => {
  const pdf = await PDFLib.PDFDocument.create();
  pdf.addPage([400, 600]).drawText('Indice');
  for (let i = 0; i < 2; i++) {
    const sheet = pdf.addPage([400, 600]);
    sheet.setCropBox(22, 38, 350, 520);
    sheet.drawText('Città', { x: 65, y: 440, size: 22 });
    sheet.drawText('è sul mare', { x: 125, y: 440, size: 22 });
  }
  await load(page, await pdf.save());
  await page.locator('[data-page]').nth(1).click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('#wsFind').click();
  const field = page.locator('#wsQuery');
  await expect(field).toBeFocused();
  await field.fill('CITTA    E SUL MARE');
  await expect(page.locator('#wsMatches')).toHaveText('1 / 2');
  await expect(page.locator('#wsReaderCount')).toHaveText('2 / 3');
  await verifyHighlight(page, true);
  await page.locator('#wsReader').getByRole('button', { name: 'Ingrandisci', exact: true }).click();
  await expect(page.locator('#wsReaderZoom')).toHaveText('125%');
  await expect(page.locator('#wsReader .ws-reader-stage[aria-busy]')).toHaveCount(0);
  await verifyHighlight(page, true);
  await field.press('Enter');
  await expect(page.locator('#wsMatches')).toHaveText('2 / 2');
  await verifyHighlight(page, false);
  await page.locator('#wsPrevMatch').click();
  await verifyHighlight(page, true);
  await info.attach('reader-highlight', { body: await page.screenshot(), contentType: 'image/png' });
  await field.press('Escape');
  await expect(page.locator('#wsSearch')).toBeHidden();
  await expect(page.locator('#wsReader')).toBeVisible();
  await page.keyboard.press('Control+f');
  await expect(field).toBeFocused();
  await field.fill('zzzz');
  await expect(page.locator('#wsFindNote')).toContainText('Nessun risultato');
  await page.locator('#wsReaderClose').click();
  await expect(field).toHaveValue('');
  await expect(page.locator('#wsFind')).toBeFocused();
  await expect(page.locator('.ws-reader-matches')).toHaveCount(0);
  await page.locator('.page-expand').first().click();
  await page.keyboard.press('/');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  expect(await page.locator('#wsReader').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('amounts with OCR spacing keep precise highlights without merging separate lines or columns', async ({ page }) => {
  const pdf = await PDFLib.PDFDocument.create();
  const sheet = pdf.addPage([600, 750]);
  const draw = (text, x, y) => sheet.drawText(text, { x, y, size: 20 });
  draw('4.990, 00 EUR + 100,10', 40, 665);
  draw('Totale 4 . 990 , 00 EUR', 40, 590);
  draw('Totale 4.990,00 EUR', 40, 520);
  draw('4.990,', 40, 445);
  draw('00 EUR', 320, 445);
  draw('4.990,', 40, 365);
  draw('00 EUR', 40, 320);
  draw('4.990,01 EUR', 40, 240);
  await load(page, await pdf.save());
  await page.locator('#wsFind').click();
  const field = page.locator('#wsQuery');
  await field.fill('4.990,00');
  const matches = page.locator('#wsMatches');
  await expect(matches).toHaveText('1 / 3');
  await verifyHighlight(page, false);
  await page.locator('#wsNextMatch').click();
  await expect(matches).toHaveText('2 / 3');
  await verifyHighlight(page, false);
  await field.fill('4. 990, 00 EUR');
  await expect(matches).toHaveText('1 / 3');
  await field.fill('4.990,00 EUR + 100,10');
  await expect(matches).toHaveText('1 / 1');
  await verifyHighlight(page, false);
  await field.fill('4.990,02');
  await expect(matches).toHaveText('0');
  await field.fill('4.990,01');
  await expect(matches).toHaveText('1 / 1');
  await verifyHighlight(page, false);
});

test('search follows edited order and reaches pages beyond the thumbnail limit', async ({ page }) => {
  const pdf = await PDFLib.PDFDocument.create();
  for (let index = 0; index < 62; index++) {
    pdf.addPage([340, 500]).drawText(index === 0 || index === 61 ? 'Riscontro' : 'Altra pagina');
  }
  await load(page, await pdf.save());
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="duplicate"]').click();
  await page.locator('[data-edit="right"]').click();
  await expect(page.locator('[data-page]')).toHaveCount(60);
  await page.locator('#wsFind').click();
  await page.locator('#wsQuery').fill('Altra pagina');
  await page.locator('#wsQuery').fill('Riscontro');
  await expect(page.locator('#wsMatches')).toHaveText('1 / 3');
  await page.locator('#wsNextMatch').click();
  await expect(page.locator('#wsReaderCount')).toHaveText('3 / 63');
  await page.locator('#wsNextMatch').click();
  await expect(page.locator('#wsReaderCount')).toHaveText('63 / 63');
  await verifyHighlight(page, false);
  await page.locator('#wsNextMatch').click();
  await expect(page.locator('#wsReaderCount')).toHaveText('1 / 63');
});

test('scans offer local OCR and downloaded OCR layer remains searchable after a fresh import', async ({ page }, info) => {
  const scan = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 500;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 60px Arial';
    ctx.fillStyle = '#000';
    ctx.fillText('Documento di prova', 60, 160);
    const doc = await window.PDFLib.PDFDocument.create();
    const image = await doc.embedPng(canvas.toDataURL());
    doc.addPage([500, 250]).drawImage(image, { x: 0, y: 0, width: 500, height: 250 });
    return [...await doc.save()];
  });
  await load(page, scan);
  await page.locator('#wsFind').click();
  await page.locator('#wsQuery').fill('documento');
  await expect(page.locator('#wsFindNote')).toContainText('Nessun testo');
  await page.locator('#wsFindNote button').click();
  await expect(page.locator('#ocr')).toBeVisible();
  if (info.project.name !== 'chromium-desktop') return;
  await page.locator('#ocrStart').click();
  await page.locator('#ocrApply').click();
  await expect(page.locator('#ocr')).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
  const output = await readFile(await file.path());
  await page.reload();
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await load(page, output);
  await page.locator('#wsFind').click();
  await page.locator('#wsQuery').fill('documento di prova');
  await expect(page.locator('#wsMatches')).toHaveText('1 / 1');
  await verifyHighlight(page, false);
});
