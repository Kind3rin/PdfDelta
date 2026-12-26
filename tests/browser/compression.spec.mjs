import { test, expect } from '@playwright/test';
import verification from '../../verify-local.js';

let server;
test.beforeAll(async () => { server = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => server.server.close(resolve)); });

test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || server.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.evaluate(async () => {
    window.bridge = (await import(new URL('./app.js', document.getElementById('entry').src).href)).workspaceBridge;
    window.outputs = [];
    window.addEventListener('pdfdelta-output', e => outputs.push(e.detail));
  });
});

async function openFile(page, withImages) {
  await page.evaluate(async rich => {
    const doc = await PDFLib.PDFDocument.create();
    const sheet = doc.addPage([400, 600]);
    sheet.drawText('Testo selezionabile', { x: 30, y: 545 });
    if (rich) {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 400;
      const context = canvas.getContext('2d');
      const pixels = context.createImageData(600, 400);
      let seed = 41;
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        pixels.data.set([80 + (seed % 166), 35, 40, 255], i);
      }
      context.putImageData(pixels, 0, 0);
      const image = async type => (await new Promise(resolve => canvas.toBlob(resolve, type, 1))).arrayBuffer();
      const jpg = await doc.embedJpg(await image('image/jpeg'));
      const png = await doc.embedPng(await image('image/png'));
      sheet.drawImage(jpg, { x: 50, y: 280, width: 300, height: 200 });
      sheet.drawImage(png, { x: 50, y: 50, width: 300, height: 200 });
      const field = doc.getForm().createTextField('campo');
      field.setText('Valore');
      field.addToPage(sheet, { x: 50, y: 500, width: 200, height: 24 });
      doc.setTitle('Archivio');
      await doc.attach(new TextEncoder().encode('Nota'), 'nota.txt');
    }
    window.original = new File([await doc.save()], 'documento.pdf', { type: 'application/pdf' });
    bridge.addFiles([original]);
  }, withImages);
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsTitle')).toHaveText('documento.pdf');
  await expect(page.locator('#wsExport')).toBeEnabled();
}

test('automatic compression shrinks both RGB images and preserves text, fields and attachments', async ({ page }) => {
  await openFile(page, true);
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await expect(page.locator('[data-option="method"]')).toHaveValue('auto');
  await page.locator('#runTool').click();
  await expect(page.locator('#wsTitle')).toHaveText('documento-compresso.pdf');
  await expect(page.locator('#wsExport')).toBeEnabled();
  await expect(page.locator('#wsStatus')).toContainText('Risparmio');
  const result = await page.evaluate(async () => {
    const file = bridge.getFiles()[0];
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await PDFLib.PDFDocument.load(bytes);
    const images = doc => doc.context.enumerateIndirectObjects()
      .filter(([, obj]) => obj instanceof PDFLib.PDFRawStream &&
        obj.dict.lookup(PDFLib.PDFName.of('Subtype')) === PDFLib.PDFName.of('Image'))
      .map(([, image]) => image.getContentsSize());
    const before = images(await PDFLib.PDFDocument.load(await original.arrayBuffer()));
    const after = images(pdf);
    const task = pdfjsLib.getDocument({ data: bytes.slice(), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const sheet = await reader.getPage(1);
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 600;
      const context = canvas.getContext('2d');
      await sheet.render({ canvasContext: context, viewport: sheet.getViewport({ scale: 1 }) }).promise;
      return {
        summary: outputs[0].summary,
        smaller: file.size < original.size,
        shrunk: before.length === 2 && after.length === 2 && after.every((size, i) => size < before[i]),
        red: [200, 425].every(y => context.getImageData(200, y, 1, 1).data[1] < 100),
        title: pdf.getTitle(), field: pdf.getForm().getTextField('campo').getText(),
        text: (await sheet.getTextContent()).items.map(item => item.str).join(' '),
        note: new TextDecoder().decode(await reader.getAttachmentContent('nota.txt')),
      };
    } finally { await task.destroy(); }
  });
  expect(result).toMatchObject({
    smaller: true, shrunk: true, red: true, title: 'Archivio', field: 'Valore',
    text: expect.stringContaining('Testo selezionabile'), note: 'Nota',
    summary: expect.stringMatching(/→.+Risparmio/),
  });
});

test('explicit raster mode preserves physical size and produces a visible, image-only PDF', async ({ page }) => {
  await openFile(page, true);
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('[data-option="method"]').selectOption('raster');
  await page.locator('#runTool').click();
  await expect(page.locator('#wsStatus')).toContainText('Pagine convertite in immagini');
  const result = await page.evaluate(async () => {
    const file = bridge.getFiles()[0];
    const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const sheet = await reader.getPage(1);
      const viewport = sheet.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const context = canvas.getContext('2d');
      await sheet.render({ canvasContext: context, viewport }).promise;
      const [r, g] = context.getImageData(200, 425, 1, 1).data;
      return {
        smaller: file.size < original.size, red: r > g + 40,
        width: viewport.width, height: viewport.height,
        textItems: (await sheet.getTextContent()).items.length,
        annotations: (await sheet.getAnnotations()).length,
      };
    } finally { await task.destroy(); }
  });
  expect(result).toEqual({ smaller: true, red: true, width: 400, height: 600, textItems: 0, annotations: 0 });
});

test('a larger raster candidate neither downloads nor replaces the original', async ({ page }) => {
  const downloads = [];
  page.on('download', download => downloads.push(download));
  await openFile(page, false);
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('[data-option="method"]').selectOption('raster');
  await expect(page.locator('#toolOptions .option-note')).toContainText('Perderai testo');
  await page.locator('#runTool').click();
  await expect(page.locator('#resultPanel')).toContainText('Nessuna riduzione');
  await expect(page.locator('#wsExport')).toBeEnabled();
  expect(await page.evaluate(() => outputs.length === 1 && outputs[0].blob === original &&
    outputs[0].unchanged && !outputs[0].apply && bridge.getFiles()[0] === original)).toBe(true);
  expect(downloads).toEqual([]);
});

test('cancelling JPG export keeps edits, the source and undo history', async ({ page }) => {
  await openFile(page, false);
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await expect(page.locator('#wsUndo')).toBeEnabled();
  await page.evaluate(() => {
    // Hold a real encoder call to give even fast machines time to cancel.
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.resumeEncoding = () => encode.apply(this, args);
      HTMLCanvasElement.prototype.toBlob = encode;
    };
  });
  await page.locator('[data-flow-tool="pdf-to-jpg"]').click();
  await page.locator('#runTool').click();
  await expect(page.locator('.tool-progress[open]')).toBeVisible();
  await expect(page.locator('#toolProgressLabel')).toContainText('Pagina 1 di 1');
  await page.waitForFunction(() => !!window.resumeEncoding);
  await page.locator('#toolCancel').click();
  await page.evaluate(() => window.resumeEncoding());
  await expect(page.locator('#resultPanel')).toContainText('Operazione annullata');
  await expect(page.locator('#wsUndo')).toBeEnabled();
  await expect(page.locator('.tool-progress')).toHaveCount(0);
  expect(await page.evaluate(() => !outputs.length && bridge.getFiles()[0] === original)).toBe(true);
  const landscape = () => page.locator('[data-page] canvas').first().evaluate(c => c.width > c.height);
  await expect.poll(landscape).toBe(true);
  await page.locator('#wsUndo').click();
  await expect.poll(landscape).toBe(false);
});

test('ZIP export retains independent files with colliding normalized names', async ({ page }) => {
  await page.evaluate(async () => {
    const files = [];
    for (const [name, width] of [['copia a.pdf', 300], ['copia-a.pdf', 450]]) {
      const doc = await PDFLib.PDFDocument.create();
      doc.addPage([width, 500]).drawText(name);
      files.push(new File([await doc.save()], name, { type: 'application/pdf' }));
    }
    bridge.addFiles(files);
  });
  await expect(page.locator('[data-page]')).toHaveCount(2);
  await expect(page.locator('#wsExport')).toBeEnabled();
  const widths = await page.evaluate(async () => {
    bridge.selectTool('split');
    await bridge.run();
    const zip = await JSZip.loadAsync(outputs[0].blob, { checkCRC32: true });
    const result = [];
    for (const item of Object.values(zip.files)) {
      const doc = await PDFLib.PDFDocument.load(await item.async('uint8array'));
      result.push(doc.getPage(0).getWidth());
    }
    return result;
  });
  expect(widths).toEqual([300, 450]);
});
