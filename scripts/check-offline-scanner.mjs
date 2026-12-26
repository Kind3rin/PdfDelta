import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import PDFLib from '../vendor/pdf-lib.min.js';

export async function checkOfflineScanner(page, base) {
  const response = await page.goto(new URL('?demo=scanner&fbclid=offline', base).href);
  assert.ok(response.fromServiceWorker());
  await page.waitForSelector('.scanner-crop-frame');
  await page.waitForSelector('#scanWait', { state: 'hidden' });
  assert.equal(await page.locator('#scanStrip button').count(), 2);
  assert.match(await page.locator('#scanTip').textContent(), /Bordi rilevati/);
  await page.tap('#scanResult');
  await page.waitForSelector('.scan-sheet canvas');
  await page.tap('#scanRotate');
  const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#scanSave')]);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await download.path()));
  assert.equal(pdf.getPageCount(), 2);
  const [order, receipt] = pdf.getPages().map(sheet => sheet.getWidth() / sheet.getHeight());
  assert.ok(order > 1.3 && order < 1.55 && receipt > .47 && receipt < .63);
  console.log('Offline · scanner → due foto raddrizzate → ordine orizzontale e ricevuta verticale');
}
