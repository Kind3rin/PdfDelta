// Synthetic fixtures shared by the browser tests and this local benchmark.
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { release } from 'node:os';
import PDFLib from '../vendor/pdf-lib.min.js';
import verification from '../verify-local.js';

const { PDFDocument, PDFName, PDFString, PDFRawStream, rgb } = PDFLib;

// One-component baseline JPEG fixture. Each 8 x 8 block has just a DC
// coefficient. A normal browser canvas encoder produces three components.
function grayJpeg(width, height) {
  const bytes = [255, 216];
  const word = n => [n >> 8, n & 255];
  const segment = (marker, data) => bytes.push(255, marker, ...word(data.length + 2), ...data);
  segment(219, [0, ...Array(64).fill(1)]);
  segment(192, [8, ...word(height), ...word(width), 1, 1, 17, 0]);
  segment(196, [0, 0, 0, 0, 12, ...Array(12).fill(0), ...Array.from({ length: 12 }, (_, i) => i),
    16, 1, ...Array(15).fill(0), 0]);
  segment(218, [1, 1, 0, 0, 63, 0]);
  let bits = 0, count = 0, previous = 0;
  function write(value, n) {
    bits = (bits << n) | value;
    count += n;
    while (count >= 8) {
      count -= 8;
      const byte = (bits >> count) & 255;
      bytes.push(byte);
      if (byte === 255) bytes.push(0);
    }
  }
  for (let y = 0; y < height; y += 8) {
    for (let x = 0; x < width; x += 8) {
      const value = y % 176 < 24 && x > 112 && x < width - 112 ? 32 : 238 + ((x + y) % 24) / 8;
      const dc = 8 * (value - 128), diff = dc - previous;
      const length = 32 - Math.clz32(Math.abs(diff));
      write(length, 4);
      write(diff < 0 ? diff + (1 << length) - 1 : diff, length);
      write(0, 1);
      previous = dc;
    }
  }
  if (count) write((1 << (8 - count)) - 1, 8 - count);
  bytes.push(255, 217);
  return Uint8Array.from(bytes);
}

export function filtered(data, width, height, predictor) {
  const result = new Uint8Array((width + 1) * height);
  let index = 0;
  for (let row = 0; row < height; row++) {
    const type = predictor === 15 ? row % 5 : predictor - 10;
    result[index++] = type;
    for (let x = 0; x < width; x++) {
      const i = row * width + x;
      const left = x ? data[i - 1] : 0;
      const top = row ? data[i - width] : 0;
      const corner = row && x ? data[i - width - 1] : 0;
      let prediction = 0;
      if (type === 1) prediction = left;
      if (type === 2) prediction = top;
      if (type === 3) prediction = Math.floor((left + top) / 2);
      if (type === 4) {
        const p = left + top - corner;
        prediction = left;
        if (Math.abs(p - top) < Math.abs(p - prediction)) prediction = top;
        if (Math.abs(p - corner) < Math.abs(p - prediction)) prediction = corner;
      }
      result[index++] = data[i] - prediction;
    }
  }
  return result;
}

async function letter(page, width, height) {
  const base64 = await page.evaluate(async ({ width, height }) => {
    await document.fonts.load('17px Manrope');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.scale(width / 512, height / 640);
    ctx.fillStyle = '#efefef';
    ctx.fillRect(0, 0, 512, 640);
    ctx.fillStyle = '#222';
    ctx.font = 'bold 22px Manrope';
    ctx.fillText('Riepilogo delle consegne', 38, 53);
    ctx.font = '15px Manrope';
    for (let i = 0; i < 13; i++) {
      ctx.fillText('Articolo ' + (81032 + i) + '     Materiale per la mostra', 38, 100 + 35 * i);
      ctx.fillText((36 + 2 * i) + ',00', 411, 100 + 35 * i);
    }
    for (let i = 0; i < 8; i++) {
      const v = 12 + i * 32;
      ctx.fillStyle = 'rgb(' + v + ', ' + v + ', ' + v + ')';
      ctx.fillRect(40 + i * 54, 565, 54, 34);
    }
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const bytes = new Uint8Array(width * height);
    for (let i = 0; i < bytes.length; i++) bytes[i] = pixels[4 * i];
    const reader = new FileReader();
    const result = new Promise(resolve => { reader.onload = () => resolve(reader.result.split(',')[1]); });
    reader.readAsDataURL(new Blob([bytes]));
    return result;
  }, { width, height });
  return Buffer.from(base64, 'base64');
}

export async function grayScan(page, { predictor = 1, width = 1024, height = 1280, pages = 1, jpeg = false, array = false } = {}) {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const clean = jpeg ? null : await letter(page, width, height);
  const ctx = pdf.context;
  for (let p = 0; p < pages; p++) {
    const sheet = pdf.addPage([512, 704]);
    const dict = { Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceGray', Width: width,
      Height: height, BitsPerComponent: 8, Filter: jpeg ? 'DCTDecode' : 'FlateDecode' };
    let bytes;
    if (jpeg) bytes = grayJpeg(width, height);
    else {
      const pixels = new Uint8Array(clean);
      let seed = 41 + p;
      for (let i = 0; i < pixels.length; i++) {
        seed = (seed * 16807) % 2147483647;
        pixels[i] = Math.max(0, Math.min(255, pixels[i] + seed % 13 - 6));
      }
      if (predictor !== 1) dict.DecodeParms = { Predictor: predictor, Columns: width, Colors: 1, BitsPerComponent: 8 };
      bytes = deflateSync(predictor === 1 ? pixels : filtered(pixels, width, height, predictor));
      if (array) {
        dict.Filter = [dict.Filter];
        if (dict.DecodeParms) dict.DecodeParms = [dict.DecodeParms];
      }
    }
    const ref = ctx.register(ctx.stream(bytes, dict));
    const label = sheet.node.newXObject('Scan', ref);
    sheet.node.addContentStream(ctx.register(ctx.flateStream('q 512 0 0 640 0 0 cm ' + label + ' Do Q\n')));
    sheet.drawRectangle({ x: 16, y: 655, width: 52, height: 30, color: rgb(0.08, 0.43, 0.81) });
    sheet.drawText('Protocollo ' + (71820 + p), { x: 88, y: 666, size: 15 });
    sheet.node.addAnnot(ctx.register(ctx.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [86, 656, 242, 685], Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://example.invalid/' + p) },
    })));
  }
  return Buffer.from(await pdf.save());
}

export async function checkCopy(page, before, after) {
  // Reopen both files. Measure only the scan area for error, and check the
  // coloured swatch, selectable heading and link separately on every page.
  const metrics = await page.evaluate(async ([original, copy]) => {
    const tasks = [original, copy].map(b64 => pdfjsLib.getDocument({
      data: Uint8Array.from(atob(b64), c => c.charCodeAt(0)), owner: 'workspace',
    }));
    async function render(reader, n) {
      const sheet = await reader.getPage(n);
      const canvas = document.createElement('canvas');
      const viewport = sheet.getViewport({ scale: 1 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      await sheet.render({ canvasContext: ctx, viewport }).promise;
      const text = (await sheet.getTextContent()).items.map(item => item.str).join('');
      const links = (await sheet.getAnnotations()).map(link => link.url);
      const color = [...ctx.getImageData(40, 30, 1, 1).data];
      const data = ctx.getImageData(0, 64, 512, 640).data;
      canvas.width = canvas.height = 0;
      sheet.cleanup();
      return { data, details: { text, links, color } };
    }
    try {
      const [a, b] = await Promise.all(tasks.map(t => t.promise));
      if (a.numPages !== b.numPages) throw Error('Numero di pagine cambiato.');
      let error = 0, square = 0, tint = 0, dark = 0;
      for (let n = 1; n <= a.numPages; n++) {
        const before = await render(a, n), after = await render(b, n);
        const { text, color, links } = after.details;
        if (JSON.stringify(before.details) !== JSON.stringify(after.details) ||
            text !== 'Protocollo ' + (71819 + n) || links[0] !== 'https://example.invalid/' + (n - 1) ||
            color[2] < color[0] + 100) throw Error('Testo, link o colore alterato.');
        for (let i = 0; i < before.data.length; i += 4) {
          const delta = after.data[i] - before.data[i];
          error += Math.abs(delta);
          square += delta * delta;
          tint = Math.max(tint, Math.abs(after.data[i] - after.data[i+1]), Math.abs(after.data[i] - after.data[i+2]));
          if (after.data[i] < 80) dark++;
        }
      }
      const pixels = a.numPages * 512 * 640;
      return { pages: a.numPages, mae: error / pixels, psnr: 10 * Math.log10(255 ** 2 * pixels / square), tint, dark };
    } finally { await Promise.all(tasks.map(task => task.destroy())); }
  }, [before.toString('base64'), after.toString('base64')]);
  const pdf = await PDFDocument.load(after);
  const streams = pdf.context.enumerateIndirectObjects().filter(([, obj]) =>
    obj instanceof PDFRawStream && obj.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Image'));
  assert.equal(streams.length, metrics.pages);
  for (const [, stream] of streams) {
    const jpg = await PDFLib.JpegEmbedder.for(Uint8Array.from(stream.getContents()));
    assert.equal(String(stream.dict.lookup(PDFName.of('Filter'))), '/DCTDecode');
    assert.equal(String(stream.dict.lookup(PDFName.of('ColorSpace'))), '/' + jpg.colorSpace);
    assert(!stream.dict.has(PDFName.of('DecodeParms')));
  }
  return metrics;
}

async function measure(page, bytes) {
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(b64 => {
    window.input = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'sintetico.pdf', { type: 'application/pdf' });
  }, bytes.toString('base64'));
  async function compress(method) {
    return page.evaluate(async method => {
      const { compressPdf } = await import(new URL('./pdf-compress.mjs', document.querySelector('#entry').src).href);
      const signal = new AbortController().signal;
      const encode = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
      const started = performance.now();
      const saved = await compressPdf(window.input, { method, quality: 0.72, scale: 1.1 },
        { signal, update() {}, async step() {} }, null, encode);
      const elapsedMs = Math.round(performance.now() - started);
      window.output = saved;
      return { bytes: saved?.length || window.input.size, elapsedMs };
    }, method);
  }
  const structure = await compress('structure');
  await cdp.send('HeapProfiler.collectGarbage');
  const samples = [];
  async function sample() {
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    samples.push(usedSize + backingStorageSize);
  }
  await sample();
  const interval = setInterval(() => sample().catch(() => {}), 100);
  let auto;
  try { auto = await compress('auto'); }
  finally { clearInterval(interval); }
  await sample();
  await cdp.detach();
  const output = await page.evaluate(() => new Promise((resolve, reject) => {
    if (!window.output) return reject(new Error('Nessuna riduzione'));
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.readAsDataURL(new Blob([window.output]));
  }));
  const metrics = await checkCopy(page, bytes, Buffer.from(output, 'base64'));
  assert(auto.bytes < structure.bytes && metrics.mae < 8 && metrics.tint <= 2 && metrics.dark > 500);
  return { input: bytes.length, structure, auto, ...metrics,
    pageV8: { observations: samples.length, initial: samples[0], peak: Math.max(...samples) } };
}

async function main() {
  process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
  const { chromium } = await import('@playwright/test');
  const browser = await chromium.launch();
  const { server, origin } = await verification.startStaticServer();
  try {
    console.log(JSON.stringify({ platform: process.platform, arch: process.arch, os: release(), node: process.version,
      browser: browser.version() }));
    for (const options of [{ predictor: 1 }, { predictor: 15 }, { jpeg: true, width: 2048, height: 2560 },
      { predictor: 15, width: 1680, height: 2100, pages: 4 }]) {
      const page = await browser.newPage({ serviceWorkers: 'block' });
      await page.context().route('**/*', route =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await page.goto(origin);
      await page.locator('#visualWorkspace[data-flow="ready"]').waitFor({ state: 'attached' });
      const bytes = await grayScan(page, options);
      console.log(JSON.stringify({ options, ...await measure(page, bytes) }));
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
