import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });

async function visit(page, demo = '') {
  const url = new URL(process.env.PDFDELTA_TEST_URL || site.origin);
  url.searchParams.set('fbclid', 'prova-foto');
  if (demo) url.searchParams.set('demo', demo);
  await page.goto(url.href);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
}

async function current(page, expected) {
  await expect(page.locator('#scanWait')).toBeHidden({ timeout: 35000 });
  await expect(page.locator('#scanIndex')).toHaveText(expected);
  await expect(page.locator('#scanSave')).toBeEnabled();
}

async function exportPdf(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#scanSave').click()]);
  expect(file.suggestedFilename()).toBe('Scansione.pdf');
  const bytes = await readFile(await file.path());
  const pdf = await PDFLib.PDFDocument.load(bytes);
  expect(pdf.getTitle()).toBe('Scansione');
  expect(pdf.getCreator()).toBe('PdfDelta');
  return pdf.getPages().map(sheet => [Math.round(sheet.getWidth()), Math.round(sheet.getHeight())]);
}

async function photo(page, name, mimeType = 'image/jpeg') {
  const data = await page.evaluate(type => {
    const canvas = document.createElement('canvas');
    canvas.width = 750; canvas.height = 1000;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#48321C';
    ctx.fillRect(0,0,750,1000);
    ctx.fillStyle = 'white';
    ctx.fillRect(117,90,520,812);
    ctx.fillStyle = '#202020';
    ctx.font = '44px sans-serif';
    ctx.fillText('ALLEGATO 034',145,175);
    ctx.fillStyle = '#DF3044';
    ctx.fillRect(145,232,240,54);
    return canvas.toDataURL(type, .9).split(',')[1];
  }, mimeType);
  return { name, mimeType, buffer: Buffer.from(data, 'base64') };
}

test('photo scan straightens two sample sheets, rotates, reorders, restores and exports a real A4 PDF', async ({ page }) => {
  test.setTimeout(110_000);
  const external = [];
  page.on('request', r => {
    if (/^https?:/.test(r.url()) && (r.method() !== 'GET' || new URL(r.url()).origin !== new URL(process.env.PDFDELTA_TEST_URL || site.origin).origin)) external.push(r.method());
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await visit(page, 'scanner');
  await page.locator('.scanner-crop-frame').waitFor();
  await current(page, 'Pagina 1 di 2');
  await expect(page.locator('#scanTip')).toContainText('Bordi rilevati');
  await expect(page.locator('.scanner-crop-handle')).toHaveCount(4);
  await page.locator('.scanner-crop-handle').first().press('Shift+ArrowRight');
  await page.locator('#scanAuto').click();
  await page.locator('#scanRotate').click();
  await expect(page.locator('.scan-sheet canvas')).toBeVisible();
  expect(await page.locator('.scan-sheet').evaluate(el => el.clientWidth > el.clientHeight)).toBe(true);
  await page.locator('#scanRight').click();
  await current(page, 'Pagina 2 di 2');
  await page.locator('#scanRemove').click();
  await current(page, 'Pagina 1 di 1');
  await page.locator('#scanUndo').click();
  await current(page, 'Pagina 2 di 2');
  await expect(page.locator('#scanTip')).toContainText('90°');
  await page.locator('[data-filter="gray"]').click();
  await page.locator('#scanFormat').selectOption('a4');
  await page.locator('#scanClose').click();
  await expect(page.locator('#scanExit')).toBeVisible();
  await page.locator('#scanStay').click();
  expect(await exportPdf(page)).toEqual([[595,842],[842,595]]);
  await page.locator('#scanOpen').click();
  await expect(page.locator('#scanner')).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator('#wsTitle')).toHaveText('Scansione.pdf');
  await expect(page.locator('[data-page]')).toHaveCount(2);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('native camera input, mixed valid and damaged photos, dismiss, reset, undo and OCR hand-off', async ({ page }) => {
  await visit(page);
  if (page.viewportSize().width < 580) await page.locator('#homeScan').click();
  else await page.locator('[data-home-tool="scan-to-pdf"]').click();
  await expect(page.locator('#scanCamera')).toHaveAttribute('capture', 'environment');
  const image = await photo(page, 'Spese.jpg');
  const invalid = { name: 'guasta.png', mimeType: 'image/png', buffer: Buffer.from('not a photo') };
  await page.locator('#scanInput').setInputFiles([invalid, image]);
  await current(page, 'Pagina 1 di 1');
  await expect(page.locator('#scanNotice')).toContainText('Foto non leggibile');
  await page.locator('#scanDismiss').click();
  await page.locator('#scanRemove').click();
  await expect(page.locator('#scanPick')).toBeVisible();
  await page.evaluate(() => {
    document.getElementById('scanUndo').click();
    document.getElementById('scanStop').click();
  });
  await expect(page.locator('#scanNotice')).toContainText('Operazione annullata');
  await expect(page.locator('#scanPick')).toBeVisible();
  await page.locator('#scanUndo').click();
  await current(page, 'Pagina 1 di 1');
  await page.locator('#scanCamera').setInputFiles(await photo(page, 'Scatto.png', 'image/png'));
  await current(page, 'Pagina 2 di 2');
  await page.locator('#scanWhole').click();
  await page.locator('#scanAuto').click();
  await page.locator('#scanOcr').click();
  await expect(page.locator('#ocrStart')).toBeEnabled();
  await expect(page.locator('#ocr .ocr-filename')).toHaveText('Scansione.pdf');
  await page.locator('#ocrClose').click();
  await expect(page.locator('[data-page]')).toHaveCount(2);
});

test('scanner can append to a rotated PDF and undo back to the original workspace', async ({ page }) => {
  await visit(page, 'proposta');
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('.brand').click();
  await page.locator('[data-home-tool="scan-to-pdf"]').click();
  await page.locator('#scanInput').setInputFiles(await photo(page, 'Allegato.jpg'));
  await current(page, 'Pagina 1 di 1');
  await expect(page.locator('#scanOpen')).toHaveText('Aggiungi al PDF');
  await page.locator('#scanOpen').click();
  await expect(page.locator('[data-page]')).toHaveCount(4);
  await page.locator('#wsUndo').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await file.path()));
  expect(pdf.getPages().map(p => p.getRotation().angle)).toEqual([90,0,0]);
});

test('scanner rejects 21 inputs before reading, aborts a batch without partial results and keeps the original photo', async ({ page }) => {
  await visit(page);
  const image = await photo(page, 'Originale.jpg');
  await page.locator('#wsFiles').setInputFiles(image);
  await page.locator('#quickScan').click();
  await current(page, 'Pagina 1 di 1');
  const extra = Array.from({length:20}, (_,n) => ({...image,name:n+'.jpg'}));
  await page.locator('#scanInput').setInputFiles(extra);
  await expect(page.locator('#scanNotice')).toContainText('20 foto');
  await page.locator('#scanDismiss').click();
  await page.locator('#scanInput').setInputFiles(extra.slice(0,14));
  await page.locator('#scanStop').click();
  await expect(page.locator('#scanNotice')).toContainText('annullata');
  await current(page, 'Pagina 1 di 1');
  await page.locator('#scanDismiss').click();
  await page.locator('#scanClose').click();
  await page.locator('#scanDiscard').click();
  await expect(page.locator('#quickScan')).toBeVisible();
  await expect(page.locator('#fileList')).toContainText('Originale.jpg');
});

// EXIF orientation 6 displays the stored image rotated 90 degrees clockwise.
// Include an identifiable JPEG comment. The exported JPEG comes from pixels.
function withOrientation(bytes) {
  const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
  const comment = Buffer.from('private-photo-comment');
  const header = Buffer.from([255, 254, 0, comment.length + 2]);
  return Buffer.concat([bytes.subarray(0, 2), exif, header, comment, bytes.subarray(2)]);
}

test('camera orientation matches saved pixels and the original photo comment is absent', async ({ page }) => {
  await visit(page);
  await page.locator('[data-home-tool="scan-to-pdf"]').click();
  const file = await photo(page, 'Foto-privata.jpg');
  file.buffer = withOrientation(file.buffer);
  await page.locator('#scanCamera').setInputFiles(file);
  await current(page, 'Pagina 1 di 1');
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('#scanSave')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#scanOcr')).toBeInViewport({ ratio: 1 });
  await page.locator('#scanWhole').click();
  await page.locator('[data-filter="original"]').click();
  const sheet = page.locator('.scan-sheet canvas');
  await expect(sheet).toBeVisible();
  expect(await sheet.evaluate(canvas => canvas.width / canvas.height)).toBeCloseTo(4/3, 2);
  const [fileOut] = await Promise.all([page.waitForEvent('download'), page.locator('#scanSave').click()]);
  const data = await readFile(await fileOut.path());
  expect(data.includes(Buffer.from('private-photo-comment'))).toBe(false);
  expect(data.includes(Buffer.from('Foto-privata.jpg'))).toBe(false);
  // Inspect the embedded JPEG independently of the compositor. WebKitGTK
  // returned a different pixel on the PDF.js canvas for a download whose
  // native-size JPEG, PDFium and Poppler agreed at (740, 225).
  const doc = await PDFLib.PDFDocument.load(data);
  const resources = doc.getPage(0).node.Resources().lookup(PDFLib.PDFName.of('XObject'));
  const images = resources.entries().map(([, ref]) => doc.context.lookup(ref));
  expect(images).toHaveLength(1);
  expect(images[0].dict.lookup(PDFLib.PDFName.of('Filter')).toString()).toBe('/DCTDecode');
  const read = await page.evaluate(async ({ encoded, jpeg }) => {
    const source = new Image();
    source.src = 'data:image/jpeg;base64,' + jpeg;
    await source.decode();
    const canvas = document.createElement('canvas');
    canvas.width = source.naturalWidth;
    canvas.height = source.naturalHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0);
    const rgb = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
    const task = pdfjsLib.getDocument({ data: Uint8Array.from(atob(encoded), c => c.charCodeAt(0)), owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const front = await pdf.getPage(1);
      const viewport = front.getViewport({ scale: 1 });
      const ops = await front.getOperatorList();
      const matrix = new DOMMatrix();
      const painted = [];
      for (const [i, op] of ops.fnArray.entries()) {
        if (op === pdfjsLib.OPS.transform) matrix.multiplySelf(new DOMMatrix(ops.argsArray[i]));
        if (op === pdfjsLib.OPS.paintImageXObject) {
          painted.push([matrix.a / viewport.width, matrix.b, matrix.c, matrix.d / viewport.height, matrix.e, matrix.f]);
        }
      }
      return { ratio: viewport.width / viewport.height, rotation: viewport.rotation, painted,
        size: [canvas.width, canvas.height], marker: rgb(740, 225), paper: rgb(370, 225) };
    } finally { await task.destroy(); }
  }, { encoded: data.toString('base64'), jpeg: Buffer.from(images[0].getContents()).toString('base64') });
  expect(read.ratio).toBeCloseTo(4/3, 2);
  expect(read.rotation).toBe(0);
  expect(read.painted).toEqual([[1, 0, 0, 1, 0, 0]]);
  expect(read.size).toEqual([1000, 750]);
  const [r, g, b] = read.marker;
  expect(r, JSON.stringify(read)).toBeGreaterThan(165);
  expect(Math.max(g, b)).toBeLessThan(120);
  expect(Math.min(...read.paper)).toBeGreaterThan(225);
});

test('rejects unsupported, huge or malformed photos before decoding and offers a fresh choice', async ({ page }) => {
  await visit(page);
  await page.locator('[data-home-tool="scan-to-pdf"]').click();
  const fake = Buffer.from('89504e470d0a1a0a0000000d494844520000300000003000', 'hex');
  await page.locator('#scanInput').setInputFiles({ name: 'Gigante.png', mimeType: 'image/png', buffer: fake });
  await expect(page.locator('#scanNotice')).toContainText('50 megapixel');
  await page.locator('#scanDismiss').click();
  await page.locator('#scanInput').setInputFiles({ name: 'HTML.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<html><body>prova</body></html>') });
  await expect(page.locator('#scanNotice')).toContainText('Foto non leggibile');
  await page.locator('#scanDismiss').click();
  await page.evaluate(() => { window.createImageBitmap = async () => { throw new Error('Legacy decoder'); }; });
  await page.locator('#scanInput').setInputFiles(await photo(page, 'Nuova.png', 'image/png'));
  await current(page, 'Pagina 1 di 1');
  await expect(page.locator('.scanner-crop-frame')).toBeVisible();
});
