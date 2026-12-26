import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import PDFLib from '../vendor/pdf-lib.min.js';

export async function checkOfflineCompression(page, base) {
  const response = await page.goto(new URL('?demo=compressione&fbclid=offline', base).href);
  assert.ok(response.fromServiceWorker());
  await page.waitForSelector('#compressionDialog[data-state=fits] .compression-preview[data-ready]');
  assert.equal(await page.locator('.cp-sheet canvas').count(), 2);
  await page.tap('[data-preview=next]');
  await page.waitForSelector('.compression-preview[data-ready]');
  assert.equal(await page.inputValue('[data-preview=page]'), '2');
  const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#ctDownload')]);
  const bytes = await readFile(await download.path());
  assert.ok(bytes.length > 0 && bytes.length <= 500000);
  const pdf = await PDFLib.PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 2);
  assert.ok(pdf.getPages().every(page => page.getWidth() === 595 && page.getHeight() === 842));
  console.log('Offline · Atlante alpino → due pagine A4 ·', bytes.length, 'byte su 500.000');
}
