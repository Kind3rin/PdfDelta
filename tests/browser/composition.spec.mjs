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

async function source(page, label, count) {
  const doc = await PDFLib.PDFDocument.create();
  const png = await page.evaluate(red => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let seed = 41;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = seed * 16807 % 2147483647;
      const tone = 100 + seed % 155;
      pixels.data.set(red ? [tone, 40, 20, 255] : [20, 40, tone, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL();
  }, label === 'A');
  const image = await doc.embedPng(png);
  for (let i = 1; i <= count; i++) {
    const sheet = doc.addPage([340, 480]);
    sheet.drawText(label + i, { x: 30, y: 440, size: 18 });
    sheet.drawImage(image, { x: 42, y: 144, width: 256, height: 192 });
    if (i === 8) sheet.setRotation(PDFLib.degrees(90));
  }
  return { name: label + '.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
  return readFile(await file.path());
}

// The former 490235a loop, applied to the same inputs and output order.
async function singlePageCopies(inputs, expected) {
  const sources = await Promise.all(inputs.map(file => PDFLib.PDFDocument.load(file.buffer)));
  const doc = await PDFLib.PDFDocument.create();
  for (const [label, rotation] of expected) {
    const [page] = await doc.copyPages(sources[label[0] === 'A' ? 0 : 1], [Number(label.slice(1)) - 1]);
    page.setRotation(PDFLib.degrees(rotation));
    doc.addPage(page);
  }
  return doc.save();
}

async function imageCount(bytes) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  const subtype = PDFLib.PDFName.of('Subtype');
  return doc.context.enumerateIndirectObjects().filter(([, object]) =>
    object instanceof PDFLib.PDFRawStream && object.dict.get(subtype) === PDFLib.PDFName.of('Image')).length;
}

test('interleaved and repeated pages keep independent rotations and share each source image', async ({ page }) => {
  const inputs = [await source(page, 'A', 8), await source(page, 'B', 8)];
  await page.locator('#wsFiles').setInputFiles(inputs);
  await expect(page.locator('[data-page]')).toHaveCount(16);
  await page.locator('[data-page]').nth(7).click();
  await page.locator('[data-edit="right"]').click();
  await page.locator('[data-edit="duplicate"]').click();
  await page.locator('[data-edit="rotate"]').click();
  const bytes = await download(page);
  const expected = [
    ['A1', 0], ['A2', 0], ['A3', 0], ['A4', 0], ['A5', 0], ['A6', 0], ['A7', 0], ['B1', 0],
    ['A8', 90], ['A8', 180], ['B2', 0], ['B3', 0], ['B4', 0], ['B5', 0], ['B6', 0], ['B7', 0], ['B8', 90],
  ];
  const actual = await page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(atob(data), c => c.charCodeAt(0)), owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const result = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const sheet = await pdf.getPage(n);
        const text = (await sheet.getTextContent()).items.map(item => item.str).join('').trim();
        const canvas = document.createElement('canvas');
        const viewport = sheet.getViewport({ scale: .5 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const [r, , b] = ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data;
        result.push([text, sheet.rotate, r > b ? 'A' : b > r ? 'B' : 'missing']);
        sheet.cleanup();
      }
      return result;
    } finally { await task.destroy(); }
  }, bytes.toString('base64'));
  expect(actual).toEqual(expected.map(([label, rotation]) => [label, rotation, label[0]]));
  const before = await singlePageCopies(inputs, expected);
  console.log('Composition (bytes)', { inputs: inputs.map(f => f.buffer.length), before: before.length, after: bytes.length });
  expect(await imageCount(before)).toBe(17);
  expect(await imageCount(bytes)).toBe(2);
  expect(bytes.length).toBeLessThan(before.length / 4);
});

test('export yields to cancellation before finishing the copy and leaves the document usable', async ({ page }) => {
  await page.locator('#wsFiles').setInputFiles(await source(page, 'A', 90));
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  const downloads = [];
  page.on('download', file => downloads.push(file));
  // A separate browser task must actually be able to interrupt the copy.
  await page.evaluate(() => {
    const status = document.getElementById('wsStatus');
    const observer = new MutationObserver(() => {
      if (!status.textContent.startsWith('Preparazione pagina ')) return;
      observer.disconnect();
      setTimeout(() => {
        window.interruptedAt = status.textContent;
        document.getElementById('wsCancel').click();
      }, 0);
    });
    observer.observe(status, { childList: true });
  });
  await page.locator('#wsExport').click();
  await expect(page.locator('#wsStatus')).toContainText('Operazione annullata');
  const progress = await page.evaluate(() => window.interruptedAt);
  expect(progress).toMatch(/^Preparazione pagina \d+ di 90$/);
  expect(Number(progress.split(' ')[2])).toBeLessThan(90);
  expect(downloads).toHaveLength(0);
  const pdf = await PDFLib.PDFDocument.load(await download(page));
  expect(pdf.getPageCount()).toBe(90);
  expect(pdf.getPage(0).getRotation().angle).toBe(90);
  expect(downloads).toHaveLength(1);
});
