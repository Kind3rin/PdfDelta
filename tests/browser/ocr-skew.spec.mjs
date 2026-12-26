import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });

test('deskewed OCR places invisible words on the original ink of a rotated, cropped scan', async ({ page }) => {
  await page.goto(site.origin + '/privacy.html');
  await page.addScriptTag({ url: site.origin + '/vendor/pdf-lib.min.js' });
  const check = await page.evaluate(async () => {
    const { readScans, addTextLayer } = await import('./ocr-document.mjs');
    const { loadTask } = await import('./pdf-engine.mjs');
    const { PDFDocument, degrees } = window.PDFLib;
    const font = await new FontFace('Scan', 'url(./vendor/fonts/manrope-variable.ttf)').load();
    document.fonts.add(font);
    // One word per band, alternating between left and right to exercise both axes.
    const labels = ['FATTURA', 'CONSEGNA', 'ORDINE', 'LETTERA', 'PAGAMENTO', 'CONFERMA'];
    const baseline = i => 150 + 150 * i;
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.translate(480, 540);
    ctx.rotate(5 * Math.PI / 180);
    ctx.font = '50px Scan';
    ctx.fillStyle = 'black';
    labels.forEach((text, i) => ctx.fillText(text, (i % 2 ? 440 : 100) - 480, baseline(i) - 540));
    const doc = await PDFDocument.create();
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const image = await doc.embedPng(await png.arrayBuffer());
    const sheet = doc.addPage([650, 540]);
    sheet.setCropBox(51, 27, 540, 480);
    sheet.setRotation(degrees(90));
    // Counter-rotate the embedded bitmap so the displayed page is skewed by 5°.
    sheet.drawImage(image, { x: 591, y: 27, width: 480, height: 540, rotate: degrees(90) });
    const file = new File([await doc.save()], 'sintetico.pdf', { type: 'application/pdf' });

    async function render(pdfPage) {
      const viewport = pdfPage.getViewport({ scale: 2 });
      const paper = document.createElement('canvas');
      paper.width = viewport.width;
      paper.height = viewport.height;
      const context = paper.getContext('2d');
      await pdfPage.render({ canvasContext: context, viewport }).promise;
      return { viewport, pixels: context.getImageData(0, 0, paper.width, paper.height).data };
    }

    const signal = new AbortController().signal;
    const source = loadTask({ data: await file.arrayBuffer() });
    let original, entries;
    try {
      const pdf = await source.promise;
      original = await render(await pdf.getPage(1));
      entries = await readScans(pdf, { pages: [1], language: 'ita', signal, progress() {} });
    } finally { await source.destroy(); }
    const output = await addTextLayer(file, entries, signal);
    const reopened = loadTask({ data: await output.arrayBuffer() });
    try {
      const result = await (await reopened.promise).getPage(1);
      const { viewport, pixels } = await render(result);
      const { items, styles } = await result.getTextContent();
      const matches = [];
      for (const item of items) {
        const label = item.str.trim().toUpperCase();
        const index = labels.indexOf(label);
        if (index < 0) continue;
        // Derive the baseline from the serialized PDF text matrix. Compare it
        // directly to dark pixels from the input, without using any OCR boxes
        // or the application's inverse transform as the expected answer.
        const [a, b, , , e, f] = item.transform;
        const [x0, y0] = viewport.convertToViewportPoint(e, f);
        const [x1, y1] = viewport.convertToViewportPoint(e + a, f + b);
        const theta = Math.atan2(y1 - y0, x1 - x0);
        const c = Math.cos(theta), s = Math.sin(theta);
        let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
        for (let y = baseline(index) - 90; y < baseline(index) + 55; y++) {
          for (let x = 0; x < viewport.width; x++) {
            if (original.pixels[4 * (y * viewport.width + x)] >= 128) continue;
            const dx = x + 0.5 - x0, dy = y + 0.5 - y0;
            const advance = c * dx + s * dy;
            const elevation = s * dx - c * dy;
            left = Math.min(left, advance);
            right = Math.max(right, advance);
            bottom = Math.min(bottom, elevation);
            top = Math.max(top, elevation);
          }
        }
        matches.push({
          label, angle: theta * 180 / Math.PI, left, bottom,
          right: right - item.width * viewport.scale,
          top: top - item.height * viewport.scale * styles[item.fontName].ascent,
        });
      }
      return {
        matches, angle: entries[0].angle, text: entries[0].text, rotation: result.rotate, crop: result.view,
        identical: pixels.length === original.pixels.length && pixels.every((value, i) => value === original.pixels[i]),
      };
    } finally { await reopened.destroy(); }
  });
  expect(check.rotation).toBe(90);
  expect(check.crop).toEqual([51, 27, 591, 507]);
  expect(check.identical).toBe(true);
  expect(Math.abs(check.angle - 5)).toBeLessThan(0.5);
  // Allow one recognition difference across rasterizers, retaining at least
  // one of the kerning-sensitive labels FATTURA and PAGAMENTO in every run.
  expect(new Set(check.matches.map(word => word.label)).size, check.text).toBeGreaterThanOrEqual(5);
  for (const word of check.matches) {
    expect(Math.abs(word.angle - 5), word.label).toBeLessThan(0.5);
    for (const edge of ['left', 'right', 'bottom', 'top']) {
      expect(Math.abs(word[edge]), word.label + ' ' + edge).toBeLessThan(6);
    }
  }
});
