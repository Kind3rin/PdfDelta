import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.evaluate(async () => {
    const url = new URL('./split-engine.mjs', document.getElementById('entry').src);
    window.split = (await import(url.href)).splitDocument;
  });
});

test('real byte caps preserve shared resources, original ink, crop, rotation and text', async ({ page }) => {
  const check = await page.evaluate(async () => {
    const { PDFDocument, PDFName, PDFPageLeaf, PDFRawStream, degrees, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    // Two noisy PNGs dominate the actual size. Pages 1–3 share one stream,
    // pages 4–6 share the other. The scan is never used as the output page.
    async function pattern(seed) {
      const sheet = document.createElement('canvas');
      sheet.width = 180;
      sheet.height = 140;
      const ctx = sheet.getContext('2d');
      const pixels = ctx.createImageData(sheet.width, sheet.height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        pixels.data.set([seed & 255, (seed >> 8) & 255, (seed >> 16) & 255, 255], i);
      }
      ctx.putImageData(pixels, 0, 0);
      const png = await new Promise(resolve => sheet.toBlob(resolve, 'image/png'));
      return doc.embedPng(await png.arrayBuffer());
    }
    const scans = [await pattern(17), await pattern(47)];
    for (let i = 0; i < 6; i++) {
      const sheet = doc.addPage([340, 465]);
      sheet.drawImage(scans[Math.floor(i / 3)], { x: 30, y: 120, width: 270, height: 210 });
      sheet.drawRectangle({ x: 40, y: 220, width: 105, height: 138, opacity: .43, color: rgb(.1, .2, .8) });
      sheet.drawLine({ start: { x: 44, y: 115 }, end: { x: 268, y: 329 }, thickness: 4, color: rgb(.6, 0, .1) });
      sheet.drawText('Lettera ' + (i + 1), { x: 35, y: 390, size: 20 });
      sheet.setCropBox(17 + i, 26, 300, 410);
      sheet.setRotation(degrees((i % 4) * 90));
    }
    const key = name => PDFName.of(name);
    // An in-group link should target the actual output page. An out-of-group
    // destination must not smuggle an extra page or its bitmap into the PDF.
    const destinations = [1, 3].map((index, i) => doc.context.register(doc.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [36, 90 + 15 * i, 80, 100 + 15 * i],
      Border: [0, 0, 0], Dest: [doc.getPage(index).ref, 'Fit'],
    })));
    doc.getPage(0).node.set(key('Annots'), doc.context.obj(destinations));
    const data = await doc.save();
    const file = new File([data], 'condivise.pdf', { type: 'application/pdf' });
    const groups = [{ start: 1, end: 3 }, { start: 4, end: 6 }];
    const manual = await split(file, { groups });
    const maxBytes = Math.max(...manual.map(part => part.blob.size));
    const fractions = [];
    const parts = await split(file, { maxBytes, progress: (_, fraction) => fractions.push(fraction) });
    const smaller = await split(file, { maxBytes: maxBytes - 1 });
    const pages = [], details = [];
    const images = pdf => pdf.context.enumerateIndirectObjects()
      .filter(([, obj]) => obj instanceof PDFRawStream && obj.dict.get(key('Subtype')) === key('Image'))
      .map(([, obj]) => obj.getContents());
    const initialImages = images(await PDFDocument.load(data));
    const same = (a, b) => a.length === b.length && a.every((byte, i) => b[i] === byte);
    async function render(pdf, number) {
      const sheet = await pdf.getPage(number);
      const viewport = sheet.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await sheet.render({ canvasContext: ctx, viewport }).promise;
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      canvas.width = canvas.height = 0;
      const text = (await sheet.getTextContent()).items.map(item => item.str).join(' ');
      return { pixels, text, view: sheet.view, rotate: sheet.rotate };
    }
    const original = pdfjsLib.getDocument({ data: data.slice(), owner: 'workspace' });
    try {
      const before = await original.promise;
      for (const { start, end, blob } of parts) {
        const pdf = await PDFDocument.load(await blob.arrayBuffer());
        const pictures = images(pdf);
        const info = {
          start, end, size: blob.size, type: blob.type,
          sheets: pdf.context.enumerateIndirectObjects().filter(([, obj]) => obj instanceof PDFPageLeaf).length,
          intact: pictures.length === 1 && initialImages.some(picture => same(picture, pictures[0])),
        };
        if (start === 1) {
          const annots = pdf.getPage(0).node.lookup(key('Annots'));
          info.internalLink = annots.lookup(0).lookup(key('Dest')).get(0) === pdf.getPage(1).ref;
        }
        details.push(info);
        const task = pdfjsLib.getDocument({ data: await blob.arrayBuffer(), owner: 'workspace' });
        try {
          const after = await task.promise;
          for (let i = 1; i <= after.numPages; i++) {
            const source = await render(before, start + i - 1);
            const result = await render(after, i);
            pages.push({ same: same(source.pixels, result.pixels), text: result.text,
              geometry: source.rotate === result.rotate && same(source.view, result.view) });
          }
        } finally { await task.destroy(); }
      }
    } finally { await original.destroy(); }
    return {
      maxBytes, original: file.size, details, pages,
      smaller: smaller.map(part => ({ start: part.start, end: part.end, size: part.blob.size })),
      progress: fractions[0] === 0 && fractions.at(-1) === 1 &&
        fractions.every((value, i) => value >= 0 && value <= 1 && (!i || value >= fractions[i - 1])),
    };
  });
  expect(check.progress).toBe(true);
  expect(check.original).toBeGreaterThan(check.maxBytes);
  expect(check.details).toMatchObject([
    { start: 1, end: 3, type: 'application/pdf', sheets: 3, intact: true, internalLink: true },
    { start: 4, end: 6, type: 'application/pdf', sheets: 3, intact: true },
  ]);
  expect(Math.max(...check.details.map(part => part.size))).toBe(check.maxBytes);
  expect(check.pages).toEqual(Array.from({ length: 6 }, (_, index) =>
    ({ same: true, geometry: true, text: 'Lettera ' + (index + 1) })));
  expect(check.smaller.length).toBeGreaterThan(2);
  expect(check.smaller.every(part => part.size < check.maxBytes)).toBe(true);
  expect(check.smaller.flatMap(({ start, end }) => Array.from({ length: end - start + 1 }, (_, i) => start + i)))
    .toEqual([1, 2, 3, 4, 5, 6]);
});

test('splitting validates coverage, identifies oversized pages and signatures, and supports cancellation', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const doc = await PDFLib.PDFDocument.create();
    doc.addPage();
    const heavy = doc.addPage();
    for (let i = 0; i < 100; i++) heavy.drawText('Riga ' + i, { x: 100, y: 810 - i * 7, size: 6 });
    doc.addPage();
    const bytes = await doc.save();
    const file = new File([bytes], 'prova.pdf', { type: 'application/pdf' });
    async function attempt(input, options) {
      try { await split(input, options); }
      catch (error) { return { code: error.code, name: error.name, page: error.page, bytes: error.bytes, message: error.message }; }
      return {};
    }
    const range = (start, end) => ({ start, end });
    const groups = [range(1, 1), range(2, 2), range(3, 3)];
    const parts = await split(file, { groups });
    const standalone = await split(file, { groups, only: 1 });
    if (standalone.length !== 1 || standalone[0].start !== 2 || standalone[0].end !== 2 ||
      standalone[0].blob.size !== parts[1].blob.size) throw Error('Estratto un gruppo diverso da quello richiesto');
    for (const only of [-1, 0.5, 3, '1']) {
      if ((await attempt(file, { groups, only })).code !== 'INVALID_GROUPS') throw Error('Indice non valido');
    }
    const cap = Math.max(parts[0].blob.size, parts[2].blob.size);
    const failed = await attempt(file, { maxBytes: cap });
    const errors = [];
    for (const invalid of [[], [range(1, 1), range(3, 3)], [range(1, 2), range(2, 3)],
      [range(2, 3)], [range(1, 2)], [range(1, 4)], [range(1, 1.5)], [null]]) {
      errors.push((await attempt(file, { groups: invalid })).code);
    }
    const limits = [];
    for (const maxBytes of [0, -1, 1.5, '5000', Infinity]) limits.push((await attempt(file, { maxBytes })).code);
    const abort = new AbortController();
    const cancelled = await attempt(file, { groups, signal: abort.signal, progress(_, fraction) { if (fraction) abort.abort(); } });
    const preCancelled = await attempt(file, { groups, signal: abort.signal });
    const whole = await split(file, { maxBytes: file.size });
    const copy = new Uint8Array(await whole[0].blob.arrayBuffer());
    // A synthetic signature dictionary exercises detection, not validation.
    doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 20, 40, 100] }));
    const signed = new File([await doc.save()], 'firma.pdf', { type: 'application/pdf' });
    const signature = await attempt(signed, { groups });
    return { failed, expected: parts[1].blob.size, errors, limits, signature, cancelled, preCancelled,
      untouched: whole.length === 1 && copy.length === bytes.length && bytes.every((v, i) => v === copy[i]) };
  });
  expect(results.failed).toMatchObject({ code: 'PAGE_TOO_LARGE', page: 2, bytes: results.expected });
  expect(results.failed.message).toContain('pagina 2');
  expect(results.errors).toEqual(Array(8).fill('INVALID_GROUPS'));
  expect(results.limits).toEqual(Array(5).fill('INVALID_LIMIT'));
  expect(results.untouched).toBe(true);
  expect(results.signature.code).toBe('DIGITAL_SIGNATURE');
  expect(results.cancelled.name).toBe('AbortError');
  expect(results.preCancelled.name).toBe('AbortError');
});
