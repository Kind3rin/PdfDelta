import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });

test('mixed OCR preserves native text, crop, rotation and pixels without adding a second OCR layer', async ({ page }) => {
  test.setTimeout(90000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  const check = await page.evaluate(async () => {
    const asset = path => new URL(path, document.getElementById('entry').src).href;
    const { readScans, addTextLayer } = await import(asset('./ocr-document.mjs'));
    const { loadTask } = await import(asset('./pdf-engine.mjs'));
    const { PDFDocument, degrees } = window.PDFLib;
    const signal = new AbortController().signal;
    const font = await new FontFace('MixedScan', 'url(' + asset('./vendor/fonts/manrope-variable.ttf') + ')').load();
    document.fonts.add(font);
    const doc = await PDFDocument.create();
    async function image(width, height, labels) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = 'black';
      ctx.font = '48px MixedScan';
      for (const [label, y] of labels) ctx.fillText(label, 48, y);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      canvas.width = canvas.height = 0;
      return doc.embedPng(await png.arrayBuffer());
    }

    // The title and footer both lie *inside* the full-page image's bounds.
    const first = doc.addPage([400, 500]);
    first.drawImage(await image(800, 1000, [['STUDIO LAGUNA', 310], ['Conferma ordine', 440], ['Lettera del mese', 570]]),
      { x: 0, y: 0, width: 400, height: 500 });
    first.drawText('RIEPILOGO', { x: 24, y: 450, size: 23 });
    first.drawText('Pagina 15', { x: 260, y: 32, size: 17 });
    // Simulate an earlier OCR run that only covered the scan's last line.
    // The correction deliberately differs from the original ink. A string
    // comparison alone cannot prevent a second layer over the same line.
    const lib = window.PDFLib;
    const fontRef = await doc.embedFont(lib.StandardFonts.Helvetica);
    const resource = first.node.newFontDictionary(fontRef.name, fontRef.ref);
    first.pushOperators(lib.pushGraphicsState(), lib.beginText(), lib.setFontAndSize(resource, 25),
      lib.setTextRenderingMode(lib.TextRenderingMode.Invisible), lib.setTextMatrix(1, 0, 0, 1, 24, 215),
      lib.showText(fontRef.encodeText('Lettera revisionata')), lib.endText(), lib.popGraphicsState());
    // An inset bitmap with a native note beside it, in a rotated CropBox.
    const second = doc.addPage([650, 540]);
    second.setCropBox(51, 27, 540, 480);
    second.setRotation(degrees(90));
    second.drawImage(await image(700, 450, [['FATTURA', 115], ['PAGAMENTO', 225], ['CONSEGNA', 335]]),
      { x: 351, y: 37, width: 350, height: 225, rotate: degrees(90) });
    second.drawText('NOTA', { x: 251, y: 397, size: 18, rotate: degrees(90) });
    const third = doc.addPage([430, 500]);
    third.drawText('Documento nativo', { x: 32, y: 400 });
    third.drawRectangle({ x: 40, y: 280, width: 230, height: 60 });
    const file = new File([await doc.save()], 'misto.pdf', { type: 'application/pdf' });

    async function render(pdfPage) {
      const viewport = pdfPage.getViewport({ scale: 2 });
      const paper = document.createElement('canvas');
      paper.width = viewport.width;
      paper.height = viewport.height;
      const ctx = paper.getContext('2d');
      await pdfPage.render({ canvasContext: ctx, viewport }).promise;
      const pixels = ctx.getImageData(0, 0, paper.width, paper.height).data;
      paper.width = paper.height = 0;
      return { viewport, pixels };
    }
    const defaults = { pages: [1, 2, 3], language: 'ita', signal, progress() {} };
    const source = loadTask({ data: await file.arrayBuffer() });
    const original = [], summary = {};
    let entries;
    try {
      const pdf = await source.promise;
      const skipped = await readScans(pdf, defaults);
      summary.defaultPreserved = skipped.every(entry => entry.existing && !entry.words.length);
      for (const number of defaults.pages) original.push(await render(await pdf.getPage(number)));
      entries = await readScans(pdf, { ...defaults, mixed: true });
      summary.entries = entries.map(({ mixed, existing, nativeText, words, text }) =>
        ({ mixed, existing, nativeText, text, words: words.map(word => word.text) }));
      const word = entries[0].words.find(value => value.text.toUpperCase() === 'STUDIO');
      if (!word) return summary;
      word.text = 'RITIRO';
      word.edited = true;
      summary.corrected = entries[0].text;
    } finally { await source.destroy(); }
    const copy = await addTextLayer(file, entries, signal);
    const reopened = loadTask({ data: await copy.arrayBuffer() });
    try {
      const pdf = await reopened.promise;
      summary.output = [];
      for (const number of defaults.pages) {
        const sheet = await pdf.getPage(number);
        const { viewport, pixels } = await render(sheet);
        const { items } = await sheet.getTextContent();
        const before = original[number - 1].pixels;
        const invoice = items.find(item => item.str.trim().toUpperCase() === 'FATTURA');
        summary.output.push({
          equal: pixels.length === before.length && pixels.every((value, i) => value === before[i]),
          text: items.map(item => item.str).join(' '), rotation: sheet.rotate, crop: sheet.view,
          invoice: invoice && viewport.convertToViewportPoint(...invoice.transform.slice(4)),
        });
      }
      const again = await readScans(pdf, { ...defaults, mixed: true });
      summary.repeat = again.map(entry => ({ existing: entry.existing, words: entry.words.map(w => w.text) }));
      return summary;
    } finally { await reopened.destroy(); }
  });
  expect(check.defaultPreserved).toBe(true);
  const [whole, inset, native] = check.entries;
  expect(whole.mixed, whole.text).toBe(true);
  expect(whole.nativeText).toContain('RIEPILOGO');
  expect(whole.text).toContain('Lettera revisionata');
  expect(whole.text).toMatch(/^RIEPILOGO[\s\S]*STUDIO LAGUNA[\s\S]*Pagina 15$/);
  expect(whole.words.join(' ')).not.toMatch(/RIEPILOGO|Pagina|15|Lettera|mese|revisionata/i);
  expect(check.corrected).toMatch(/^RIEPILOGO[\s\S]*RITIRO LAGUNA[\s\S]*Pagina 15$/);
  expect(inset.mixed, inset.text).toBe(true);
  expect(inset.text).toContain('NOTA');
  expect(inset.words).not.toContain('NOTA');
  expect(inset.words).toContain('FATTURA');
  expect(native.existing).toBe(true);
  expect(native.words).toEqual([]);
  expect(check.output.every(entry => entry.equal)).toBe(true);
  expect(check.output[0].text.match(/RITIRO/g)).toHaveLength(1);
  expect(check.output[0].text.match(/RIEPILOGO/g)).toHaveLength(1);
  expect(check.output[0].text.match(/Pagina 15/g)).toHaveLength(1);
  expect(check.output[0].text.match(/Lettera/g)).toHaveLength(1);
  expect(check.output[0].text).toContain('revisionata');
  expect(check.output[0].text).not.toContain('STUDIO');
  expect(check.output[1].rotation).toBe(90);
  expect(check.output[1].crop).toEqual([51, 27, 591, 507]);
  expect(check.output[1].text.match(/NOTA/g)).toHaveLength(1);
  // The bitmap begins at (20, 150) at 2x. The first baseline is (48, 115)
  // inside it. Allow a small bearing from the font and rasterizer.
  const [x, y] = check.output[1].invoice;
  expect(Math.abs(x - 68)).toBeLessThan(9);
  expect(Math.abs(y - 265)).toBeLessThan(6);
  expect(check.output[2].text).toBe('Documento nativo');
  expect(check.repeat).toEqual(Array(3).fill({ existing: true, words: [] }));
  expect(errors).toEqual([]);
});
