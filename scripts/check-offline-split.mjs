import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from '../vendor/jszip.min.js';
import PDFLib from '../vendor/pdf-lib.min.js';

// Called after disconnecting the browser. The dossier uses the very same
// PDF import path as local documents. Reopen and reorder the actual outputs.
export async function checkOfflineSplit(page, base) {
  const response = await page.goto(new URL('?demo=dividi&fbclid=offline', base).href);
  assert.ok(response.fromServiceWorker());
  await page.tap('#splitOutline');
  await page.locator('#splitGrid canvas').first().waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#splitSave')]);
  const zip = await JSZip.loadAsync(await readFile(await download.path()), { checkCRC32: true });
  const chapters = [['Proposta.pdf', 3], ['Preventivo.pdf', 1], ['Nota spese.pdf', 2]];
  assert.deepEqual(Object.keys(zip.files), chapters.map(([name]) => name));
  const parts = [];
  for (const [name, count] of chapters) {
    const buffer = await zip.file(name).async('nodebuffer');
    const pdf = await PDFLib.PDFDocument.load(buffer);
    assert.equal(pdf.getPageCount(), count);
    parts.push({ name, buffer, mimeType: 'application/pdf' });
  }
  await page.tap('#splitClose');
  await page.tap('.flow-files > summary');
  await page.tap('#clearQueue');
  await page.waitForSelector('#homeUpload');
  await page.locator('#wsFiles').setInputFiles(parts);
  await page.locator('#wsMerge li').nth(1).locator('[data-move="-1"]').tap();
  const [merged] = await Promise.all([page.waitForEvent('download'), page.tap('#wsExport')]);
  const bytes = await readFile(await merged.path());
  assert.equal(merged.suggestedFilename(), 'Documenti-uniti.pdf');
  const first = await page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const text = await (await reader.getPage(1)).getTextContent();
      return { pages: reader.numPages, text: text.items.map(item => item.str).join(' ') };
    } finally { await task.destroy(); }
  }, [...bytes]);
  assert.equal(first.pages, 6);
  assert.match(first.text, /Preventivo/);
  console.log('Offline · 6 pagine → ZIP con 3 capitoli → PDF riordinato di 6 pagine');
}
