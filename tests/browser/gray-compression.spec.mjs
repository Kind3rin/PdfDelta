import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { grayScan, checkCopy, filtered } from '../../scripts/benchmark-grayscale.mjs';
import verification from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

for (const [label, options] of [
  ['Flate', {}],
  ['Flate with all five PNG filters', { predictor: 15, array: true }],
  ['single-component JPEG', { jpeg: true, width: 2560, height: 3200 }],
]) {
  test('automatic compression preserves rendered grays, text, colour and links for ' + label, async ({ page }) => {
    const input = await grayScan(page, options);
    await page.locator('#wsFiles').setInputFiles({ name: 'scansione.pdf', mimeType: 'application/pdf', buffer: input });
    await page.locator('#studioPages').click();
    await expect(page.locator('#wsExport')).toBeEnabled();
    await page.locator('[data-flow-tool="compress-scan"]').click();
    await expect(page.locator('[data-option="method"]')).toHaveValue('auto');
    await page.locator('#runTool').click();
    await expect(page.locator('#wsTitle')).toHaveText('scansione-compresso.pdf');
    await expect(page.locator('#wsExport')).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
    const output = await readFile(await download.path());
    expect(output.length).toBeLessThan(input.length * 0.9);
    const metrics = await checkCopy(page, input, output);
    expect(metrics.mae).toBeLessThan(8);
    expect(metrics.tint).toBeLessThanOrEqual(2);
    expect(metrics.dark).toBeGreaterThan(500);
  });
}

test('all PNG predictors restore every sample before encoding, oversized JPEG candidates are discarded', async ({ page }) => {
  const width = 251, height = 201;
  let seed = 41;
  const raw = Buffer.alloc(width * height);
  for (let i = 0; i < raw.length; i++) raw[i] = (seed = (seed * 16807) % 2147483647) & 255;
  const inputs = [10, 11, 12, 13, 14, 15].map(predictor =>
    Buffer.from(filtered(raw, width, height, predictor)).toString('base64'));
  const result = await page.evaluate(async ({ width, height, expected, inputs }) => {
    const { compressPdf } = await import(new URL('./pdf-compress.mjs', document.querySelector('#entry').src).href);
    const doc = await PDFLib.PDFDocument.create({ updateMetadata: false });
    doc.addPage();
    const ctx = doc.context;
    for (const [i, bytes] of inputs.entries()) {
      ctx.register(ctx.flateStream(Uint8Array.from(atob(bytes), c => c.charCodeAt(0)), {
        Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceGray', Width: width, Height: height,
        BitsPerComponent: 8, DecodeParms: { Predictor: 10 + i, Columns: width },
      }));
    }
    const input = new File([await doc.save()], 'predittori.pdf', { type: 'application/pdf' });
    const raw = atob(expected);
    let count = 0;
    const encode = async canvas => {
      const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
      for (let i = 0; i < raw.length; i++) {
        const value = raw.charCodeAt(i);
        if (data[i * 4] !== value || data[i * 4 + 1] !== value || data[i * 4 + 2] !== value || data[i * 4 + 3] !== 255) {
          throw Error('Pixel non ricostruito alla posizione ' + i);
        }
      }
      count++;
      return new Blob([data], { type: 'image/jpeg' });
    };
    const copy = await compressPdf(input, { method: 'auto', quality: 0.72, scale: 1.1 },
      { signal: new AbortController().signal, update() {}, async step() {} }, null, encode);
    return { count, unchanged: copy === null };
  }, { width, height, expected: raw.toString('base64'), inputs });
  expect(result).toEqual({ count: 6, unchanged: true });
});

test('opacity masks, colour-managed files and malformed or unsupported scans skip lossy encoding', async ({ page }) => {
  const calls = await page.evaluate(async () => {
    const { compressPdf } = await import(new URL('./pdf-compress.mjs', document.querySelector('#entry').src).href);
    const { PDFDocument } = PDFLib;
    const raw = new Uint8Array(256 * 192);
    let seed = 41;
    for (let i = 0; i < raw.length; i++) raw[i] = (seed = (seed * 16807) % 2147483647) & 255;
    const progress = { signal: new AbortController().signal, update() {}, async step() {} };
    async function count(scenario) {
      const doc = await PDFDocument.create();
      const page = doc.addPage();
      const ctx = doc.context;
      const image = (extra = {}, pixels = raw) => {
        const stream = ctx.flateStream(pixels, { Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceGray',
          BitsPerComponent: 8, Width: 256, Height: 192, ...extra });
        if (stream.getContentsSize() < 16384) throw Error('Fixture troppo piccola');
        return ctx.register(stream);
      };
      if (scenario === 'managed') {
        page.node.set(PDFLib.PDFName.of('Resources'), ctx.obj({ ColorSpace: { DefaultGray: 'DeviceGray' } }));
        image();
      } else if (scenario === 'group') {
        page.node.set(PDFLib.PDFName.of('Resources'), ctx.obj({ ExtGState: { GS1: { SMask: { S: 'Luminosity' } } } }));
        image();
      } else {
        image({ SMask: image() });
        image({ Mask: image() });
        image({ Decode: [1, 0] });
        image({ BitsPerComponent: 16 });
        image({ ColorSpace: 'DeviceCMYK' });
        image({ DecodeParms: { Predictor: 2, Columns: 256 } });
        image({ DecodeParms: { Predictor: 15, Columns: 128 } });
        image({ DecodeParms: { Predictor: 15, Columns: 256, Colors: 3 } });
        image({ Height: 191 });
        image({ Height: 193 });
        const rows = new Uint8Array(257 * 192);
        for (let y = 0; y < 192; y++) rows.set(raw.subarray(y * 256, (y + 1) * 256), y * 257 + 1);
        image({ DecodeParms: { Predictor: 12, Columns: 256 } }, rows);
        rows[257 * 191] = 5;
        image({ DecodeParms: { Predictor: 15, Columns: 256 } }, rows);
      }
      const input = new File([await doc.save()], 'controllo.pdf', { type: 'application/pdf' });
      let count = 0;
      await compressPdf(input, { method: 'auto', quality: 0.72, scale: 1.1 }, progress, null,
        async () => { count++; return new Blob(); });
      return count;
    }
    return [await count('managed'), await count('group'), await count('images')];
  });
  expect(calls).toEqual([0, 0, 0]);
});
