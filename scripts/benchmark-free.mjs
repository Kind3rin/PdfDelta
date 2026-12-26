// Exercise the public UI locally. Only generated PDFs and same-origin assets.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import PDFLib from '../vendor/pdf-lib.min.js';
import JSZip from '../vendor/jszip.min.js';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium, devices } = await import('@playwright/test');
const marker = n => 'Lotto ' + String(n + 1).padStart(3, '0');

async function fixtures(browser) {
  const page = await browser.newPage();
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    let seed = 41;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = seed * 16807 % 2147483647;
      pixels.data.set([80 + seed % 166, 35, 40, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  await page.close();
  const files = [];
  for (let i = 0; i < 50; i++) {
    const pdf = await PDFLib.PDFDocument.create();
    pdf.setAuthor('Archivio');
    pdf.setTitle(marker(i));
    pdf.setCreationDate(new Date('2026-01-01T00:00:00Z'));
    pdf.setModificationDate(new Date('2026-01-01T00:00:00Z'));
    const sheet = pdf.addPage([400, 600]);
    sheet.drawText(marker(i), { x: 50, y: 545 });
    sheet.drawImage(await pdf.embedPng(png), { x: 50, y: 280, width: 300, height: 200 });
    files.push({ name: marker(i) + '.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  }
  return files;
}

async function validate(page, bytes, expected) {
  const texts = await page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(atob(data), c => c.charCodeAt(0)), owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const result = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const sheet = await pdf.getPage(n);
        const text = await sheet.getTextContent();
        result.push(text.items.map(item => item.str).join('').trim());
        const canvas = document.createElement('canvas');
        const viewport = sheet.getViewport({ scale: .25 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const [r, g, b] = ctx.getImageData(50, 60, 1, 1).data;
        if (r <= g || r <= b) throw Error('Immagine assente a pagina ' + n);
        sheet.cleanup();
      }
      return result;
    } finally { await task.destroy(); }
  }, bytes.toString('base64'));
  assert.deepEqual(texts, expected);
}

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  return readFile(await file.path());
}

async function run(browser, origin, inputs, settings) {
  const context = await browser.newContext({ ...settings, locale: 'it-IT', serviceWorkers: 'block' });
  context.setDefaultTimeout(45000);
  const errors = [];
  context.on('weberror', evt => errors.push(evt.error().message));
  await context.route(/^https?:/, route => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
    errors.push(request.method() + ' ' + request.url());
    return route.abort();
  });
  const size = files => files.reduce((total, file) => total + file.buffer.length, 0);
  try {
    const page = await context.newPage();
    let workers = 0;
    page.on('worker', worker => { if (worker.url().includes('pdf.worker')) workers++; });
    await page.goto(origin);
    await page.locator('#visualWorkspace[data-flow="ready"]').waitFor({ state: 'attached' });
    const files = inputs.slice(0, 30);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#homeUpload').click()]);
    const start = performance.now();
    await chooser.setFiles(files);
    await page.locator('#wsExport:enabled').waitFor();
    assert.equal(await page.locator('[data-page]').count(), files.length);
    assert.equal(workers, 1, 'Un solo worker PDF.js per le anteprime del lotto');
    assert.equal(await page.locator('.flow-files').evaluate(el => el.open), false);
    const pdf = await download(page, '#wsExport');
    const mergeWorkers = workers;
    const mergeMs = Math.round(performance.now() - start);
    await validate(page, pdf, files.map((_, i) => marker(i)));
    await page.close();
    const batch = await context.newPage();
    let batchWorkers = 0;
    batch.on('worker', worker => { if (worker.url().includes('pdf.worker')) batchWorkers++; });
    await batch.goto(origin);
    await batch.locator('#homeWorkflow').click();
    const started = performance.now();
    await batch.locator('#wfFiles').setInputFiles(inputs);
    await batch.locator('#wfRun').click();
    await batch.waitForFunction(count => {
      if (document.querySelector('#wfQueue [data-state="failed"]')) throw Error(document.querySelector('#wfQueue').innerText);
      return document.querySelectorAll('#wfQueue [data-state="done"]').length === count;
    }, inputs.length, { timeout: 120000 });
    const zipBytes = await download(batch, '#wfZip');
    const batchMs = Math.round(performance.now() - started);
    assert.equal(batchWorkers, 1, 'Un solo worker PDF.js per la compressione del lotto');
    const compressionWorkers = batchWorkers;
    const zip = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
    const names = Object.keys(zip.files);
    assert.equal(names.length, inputs.length);
    let outputBytes = 0;
    for (const [i, name] of names.entries()) {
      assert.equal(name, marker(i) + '-elaborato.pdf');
      const bytes = await zip.file(name).async('nodebuffer');
      const doc = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
      assert.equal(doc.getAuthor(), undefined);
      assert.equal(doc.getTitle(), undefined);
      assert.ok(bytes.length < inputs[i].buffer.length);
      await validate(batch, bytes, [marker(i)]);
      outputBytes += bytes.length;
    }
    assert.deepEqual(errors, []);
    return {
      merge: { count: files.length, workers: mergeWorkers, inputBytes: size(files), outputBytes: pdf.length, mergeMs },
      batch: { count: names.length, workers: compressionWorkers, inputBytes: size(inputs), outputBytes, zipBytes: zipBytes.length, batchMs },
    };
  } finally { await context.close(); }
}

const browser = await chromium.launch();
try {
  const files = await fixtures(browser);
  const { server, origin } = await verification.startStaticServer();
  try {
    console.error('Desktop · unione, automazioni e verifica degli output');
    const desktop = await run(browser, origin, files, { viewport: { width: 1440, height: 1000 } });
    console.error('Pixel 7 simulato · unione, automazioni e verifica degli output');
    const mobile = await run(browser, origin, files, devices['Pixel 7']);
    console.log(JSON.stringify({ date: new Date().toISOString(), chromium: browser.version(), os: os.platform(),
      cpu: os.cpus()[0].model, desktop, mobile }, null, 2));
  } finally { await new Promise(resolve => server.close(resolve)); }
} finally { await browser.close(); }
