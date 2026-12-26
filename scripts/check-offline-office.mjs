import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from '../vendor/jszip.min.js';
import PDFLib from '../vendor/pdf-lib.min.js';

async function extract(page, data) {
  return page.evaluate(async bytes => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(bytes), owner: 'workspace' });
    try {
      const reader = await task.promise, text = [];
      for (let index = 1; index <= reader.numPages; index++) {
        const sheet = await reader.getPage(index);
        text.push((await sheet.getTextContent()).items.map(item => item.str).join(' ').replace(/\s+/g, ' '));
      }
      return text;
    } finally { await task.destroy(); }
  }, [...data]);
}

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
  const contents = [];
  for (const [name, count] of expected) {
    const bytes = await zip.file(name).async('uint8array');
    const pdf = await PDFLib.PDFDocument.load(bytes);
    assert.equal(pdf.getPageCount(), count);
    contents.push(...await extract(page, bytes));
  }
  assert.match(contents[0], /Pagina\s*1\s*di\s*1/);
  assert.match(contents[1], /4\.990,00/);
  assert.doesNotMatch(contents[1], /Nota interna/);
  assert.match(contents[3], /Ore per settimana/);
  assert.match(contents[3], /S1 S2 S3 S4 S5 S6/);
  const [united] = await Promise.all([page.waitForEvent('download'), page.tap('#officeJoin')]);
  assert.deepEqual(await extract(page, await readFile(await united.path())), contents);
  await page.tap('#officeOpen');
  await page.waitForFunction(() => document.querySelectorAll('#wsMerge li').length === 3);
  const [merged] = await Promise.all([page.waitForEvent('download'), page.tap('#wsExport')]);
  const file = await readFile(await merged.path());
  const pdf = await PDFLib.PDFDocument.load(file);
  assert.equal(pdf.getPageCount(), 4);
  assert.ok(pdf.getPage(2).getWidth() > pdf.getPage(2).getHeight());
  assert.deepEqual(await extract(page, file), contents);
  console.log('Offline · Word, Excel e PowerPoint → piè di pagina, area di stampa e grafico nei 3 PDF e nelle 4 pagine unite');
}
