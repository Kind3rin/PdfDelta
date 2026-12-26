import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from '../vendor/jszip.min.js';
import PDFLib from '../vendor/pdf-lib.min.js';

export async function checkOfflineOffice(page, base) {
  const response = await page.goto(new URL('?demo=office&fbclid=offline', base).href);
  assert.ok(response.fromServiceWorker());
  await page.waitForFunction(() => document.getElementById('officeSummary')?.textContent.includes('3 di 3'));
  await page.waitForSelector('#officeSheet canvas');
  const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#officeSave')]);
  assert.equal(download.suggestedFilename(), 'Documenti-Office.zip');
  const zip = await JSZip.loadAsync(await readFile(await download.path()), { checkCRC32: true });
  const expected = [['Proposta-Forma.pdf', 1], ['Calcolo-Forma.pdf', 1], ['Presentazione-Forma.pdf', 2]];
  assert.deepEqual(Object.keys(zip.files), expected.map(([name]) => name));
  for (const [name, count] of expected) {
    const pdf = await PDFLib.PDFDocument.load(await zip.file(name).async('uint8array'));
    assert.equal(pdf.getPageCount(), count);
  }
  await page.tap('#officeOpen');
  await page.waitForFunction(() => document.querySelectorAll('#wsMerge li').length === 3);
  const [merged] = await Promise.all([page.waitForEvent('download'), page.tap('#wsExport')]);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await merged.path()));
  assert.equal(pdf.getPageCount(), 4);
  assert.ok(pdf.getPage(2).getWidth() > pdf.getPage(2).getHeight());
  console.log('Offline · Word, Excel e PowerPoint → 3 PDF nello ZIP → 4 pagine unite');
}
