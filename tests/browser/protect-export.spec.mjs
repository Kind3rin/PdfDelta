import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import PDFLib from '../../vendor/pdf-lib.min.js';
import JSZip from '../../vendor/jszip.min.js';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });

async function pdf(index, signed = false) {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([310 + index, 500]).drawText('Scheda ' + index, { x: 25, y: 460 });
  if (signed) doc.catalog.set(PDFLib.PDFName.of('Perms'), doc.context.obj({ DocMDP: { Type: 'Sig', ByteRange: [0, 100, 120, 400] } }));
  return { name: index < 3 ? (index === 1 ? 'Piano.pdf' : 'PIANO.pdf') : 'Scheda ' + index + '.pdf',
    mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function submit(page, password) {
  await page.locator('#protectPassword').fill(password);
  await page.locator('#protectConfirm').fill(password);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#protectSubmit').click()]);
  return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) };
}

async function read(page, bytes, password) {
  return page.evaluate(async ({ bytes, password }) => {
    const data = Uint8Array.from(atob(bytes), x => x.charCodeAt(0));
    const locked = pdfjsLib.getDocument({ data: data.slice(), owner: 'workspace' });
    try {
      if (!await locked.promise.then(() => false, e => e.name === 'PasswordException' && e.code === 1)) {
        throw new Error('Il PDF non richiede la password');
      }
    } finally { await locked.destroy(); }
    const task = pdfjsLib.getDocument({ data, password, owner: 'workspace' });
    const pages = [];
    try {
      const doc = await task.promise;
      for (let i = 1; i <= doc.numPages; i++) {
        const sheet = await doc.getPage(i);
        pages.push([(await sheet.getTextContent()).items.map(item => item.str).join(''), sheet.rotate]);
      }
    } finally { await task.destroy(); }
    return pages;
  }, { bytes: bytes.toString('base64'), password });
}

test('ten separate protected PDFs keep all names, edits and content, then export one protected merge', async ({ page }) => {
  test.setTimeout(110_000);
  const url = process.env.PDFDELTA_TEST_URL || site.origin;
  const unexpected = [];
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(url).origin)) {
      unexpected.push(request.method() + ' ' + request.resourceType());
    }
  });
  await page.goto(url);
  await page.locator('[data-home-tool="protect"]').click();
  const inputs = await Promise.all(Array.from({ length: 10 }, (_, n) => pdf(n + 1)));
  await page.locator('#wsFiles').setInputFiles(inputs);
  await expect(page.locator('#protectSummary')).toContainText('10');
  await page.locator('#protectCancel').click();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('#quickProtect').click();
  const secret = randomUUID();
  const archive = await submit(page, secret);
  expect(archive.name).toBe('PdfDelta-protetti.zip');
  const zip = await JSZip.loadAsync(archive.buffer, { checkCRC32: true });
  const entries = Object.values(zip.files);
  expect(entries).toHaveLength(10);
  expect(entries.slice(0, 2).map(item => item.name)).toEqual(['Piano-protetto.pdf', 'PIANO-protetto-2.pdf']);
  const expected = entries.map((_, n) => ['Scheda ' + (n + 1), n ? 0 : 90]);
  for (const [i, entry] of entries.entries()) {
    expect(await read(page, await entry.async('nodebuffer'), secret)).toEqual([expected[i]]);
  }
  await page.locator('#wsOtherFormats').click();
  await page.locator('[data-export-tool="protect"]').click();
  const second = randomUUID();
  const joined = await submit(page, second);
  expect(joined.name).toEqual('Documenti-uniti-protetto.pdf');
  expect(await read(page, joined.buffer, second)).toEqual(expected);
  await page.locator('#wsExport').click();
  await page.locator('#saveCancel').click();
  await expect(page.locator('[data-page]')).toHaveCount(10);
  expect(unexpected).toEqual([]);
});

test('same name, size and timestamp keep both PDFs and the renamed protected merge', async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await page.locator('#homeUpload').waitFor();
  await page.evaluate(async () => {
    const files = new DataTransfer();
    for (const n of [1, 2]) {
      const doc = await PDFLib.PDFDocument.create();
      doc.addPage([310, 500]).drawText('Scheda ' + n, { x: 25, y: 460 });
      const bytes = await doc.save();
      files.items.add(new File([bytes, ' '.repeat(4000 - bytes.length)], 'Rata.pdf',
        { type: 'application/pdf', lastModified: 10 }));
    }
    const input = document.getElementById('wsFiles');
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.locator('#wsSummary')).toHaveText('2 PDF · 2 pagine');
  await page.locator('#wsRename').click();
  await page.locator('#wsFilename').fill('Pagamenti');
  await page.locator('#wsFilename').press('Enter');
  await page.locator('#wsOtherFormats').click();
  await page.locator('[data-export-tool="protect"]').click();
  const password = randomUUID();
  const joined = await submit(page, password);
  expect(joined.name).toBe('Pagamenti-protetto.pdf');
  expect(await read(page, joined.buffer, password)).toEqual([['Scheda 1', 0], ['Scheda 2', 0]]);
});

test('a signed original still stops protection after a page edit, without partial downloads', async ({ page }) => {
  const downloads = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await page.locator('#homeUpload').waitFor();
  await page.locator('#wsFiles').setInputFiles([await pdf(1), await pdf(2, true)]);
  await page.locator('[data-page]').last().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('#quickProtect').click();
  await expect(page.locator('#wsErrorMessage')).toContainText('Firma digitale');
  await expect(page.locator('#protectDialog')).toHaveCount(0);
  await expect(page.locator('#wsUndo')).toBeEnabled();
  expect(downloads).toEqual([]);
});
