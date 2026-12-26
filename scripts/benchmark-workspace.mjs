// Local, end-to-end benchmark. Timings are descriptive, never pass/fail thresholds.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import PDFLib from '../vendor/pdf-lib.min.js';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium } = await import('@playwright/test');
const viewport = { width: 1440, height: 1000 };
const rounds = 5;

// Fixed dates, page geometry and content. Each page carries a unique ID and total.
async function report(name, count) {
  const pdf = await PDFLib.PDFDocument.create();
  const date = new Date('2026-01-01T00:00:00Z');
  pdf.setCreationDate(date);
  pdf.setModificationDate(date);
  const font = await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const markers = [];
  for (let n = 1; n <= count; n++) {
    const page = pdf.addPage([595, 842]);
    const title = `Rendiconto ${name}-${String(n).padStart(3, '0')}`;
    page.drawText(title, { x: 48, y: 765, font, size: 23 });
    let total = 0;
    for (let row = 1; row <= 20; row++) {
      const units = 1 + (n * 17 + row * 7) % 100;
      total += units;
      const y = 714 - row * 28;
      page.drawText(`Reparto ${row}`, { x: 48, y, font, size: 11 });
      page.drawRectangle({ x: 155, y, width: 3 * units, height: 9, color: PDFLib.rgb(.15, .29, .75) });
      page.drawText(String(units), { x: 500, y, font, size: 11 });
    }
    const footer = `Totale rilevato ${total}`;
    page.drawText(footer, { x: 48, y: 70, font, size: 14 });
    markers.push({ title, footer, rotation: 0 });
  }
  const buffer = Buffer.from(await pdf.save());
  return { file: { name: name + '.pdf', mimeType: 'application/pdf', buffer }, markers };
}

async function open(page, origin, files) {
  await page.goto(origin);
  await page.locator('#visualWorkspace[data-flow="ready"]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  const choosing = page.waitForEvent('filechooser');
  await page.locator('#homeUpload').click();
  const input = await choosing;
  const start = performance.now();
  await input.setFiles(files);
  await page.waitForFunction(() => {
    if (!document.querySelector('#wsError').hidden) throw new Error(document.querySelector('#wsErrorMessage').textContent);
    const cards = document.querySelectorAll('#visualWorkspace[aria-busy="false"] [data-page]');
    return document.querySelector('#wsExport:enabled') && cards.length >= 2 &&
      [cards[0], cards[1]].every(card => !card.hasAttribute('data-loading') && card.querySelector('canvas')?.height > 0);
  });
  const elapsed = performance.now() - start;
  assert.equal(await page.locator('#wsError').isVisible(), false);
  return elapsed;
}

async function verify(page, bytes, expected) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), expected.length);
  assert.deepEqual(doc.getPages().map(p => p.getRotation().angle), expected.map(p => p.rotation));
  // PDF.js parses the downloaded bytes independently of the library that wrote the file.
  const texts = await page.evaluate(async data => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const task = window.pdfjsLib.getDocument({ data: bytes, owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const result = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const content = await (await pdf.getPage(n)).getTextContent();
        result.push(content.items.map(item => item.str).join(' '));
      }
      return result;
    } finally { await task.destroy(); }
  }, bytes.toString('base64'));
  assert.equal(texts.length, expected.length);
  expected.forEach(({ title, footer }, i) => {
    assert.ok(texts[i].includes(title) && texts[i].includes(footer), `Contenuto errato a pagina ${i + 1}: ${title}`);
  });
}

async function measure(browser, origin, inputs) {
  const context = await browser.newContext({ viewport, locale: 'it-IT', reducedMotion: 'reduce', serviceWorkers: 'block' });
  context.setDefaultTimeout(30_000);
  const errors = [];
  context.on('weberror', event => errors.push(event.error().message));
  await context.route(/^https?:/, route => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
    errors.push(`Richiesta inattesa: ${request.method()} ${request.url()}`);
    return route.abort();
  });
  try {
    const page = await context.newPage();
    const importMs = await open(page, origin, inputs.map(input => input.file));
    const expected = inputs.flatMap(input => input.markers);
    const [first] = expected.splice(0, 1);
    expected.splice(1, 0, { ...first, rotation: 90 });
    await page.locator('[data-page]').first().click();
    await page.locator('[data-edit="rotate"]').click();
    await page.locator('[data-edit="right"]').click();
    await page.waitForFunction(() => {
      const card = document.querySelectorAll('[data-page]')[1];
      const second = card?.querySelector('canvas');
      return second && !card.hasAttribute('data-loading') && second.width > second.height;
    });

    const downloading = page.waitForEvent('download');
    const start = performance.now();
    await page.locator('#wsExport').click();
    const download = await downloading;
    const bytes = await readFile(await download.path());
    const exportMs = performance.now() - start;
    assert.match(download.suggestedFilename(), /\.pdf$/i);
    await page.close();

    const fresh = await context.newPage();
    const reopenMs = await open(fresh, origin, {
      name: download.suggestedFilename(), mimeType: 'application/pdf', buffer: bytes,
    });
    assert.equal(await fresh.locator('[data-page] canvas').nth(1).evaluate(c => c.width > c.height), true);
    await verify(fresh, bytes, expected);
    assert.deepEqual(errors, []);
    return { importMs, exportMs, reopenMs, outputBytes: bytes.length };
  } finally { await context.close(); }
}

async function run(browser, origin) {
  const cases = [];
  for (const sizes of [[3], [48, 48]]) {
    const inputs = await Promise.all(sizes.map((count, i) => report('Serie' + (i + 1), count)));
    console.error(`${sizes.join(' + ')} pagine · riscaldamento`);
    await measure(browser, origin, inputs);
    const samples = [];
    for (let i = 0; i < rounds; i++) {
      samples.push(await measure(browser, origin, inputs));
      console.error(`${sizes.join(' + ')} pagine · prova ${i + 1}/${rounds} superata`);
    }
    const median = {};
    for (const key of ['importMs', 'exportMs', 'reopenMs']) {
      const sorted = samples.map(sample => sample[key]).sort((a, b) => a - b);
      median[key] = Math.round(sorted[Math.floor(rounds / 2)]);
    }
    cases.push({ pagesPerFile: sizes, inputBytes: inputs.map(input => input.file.buffer.length), median, samples });
  }
  console.log(JSON.stringify({
    measuredAt: new Date().toISOString(), chromium: browser.version(), node: process.version,
    platform: process.platform, osRelease: os.release(), arch: process.arch, cpu: os.cpus()[0]?.model,
    logicalCpus: os.cpus().length, ramGiB: Math.round(os.totalmem() / 2 ** 30), viewport, rounds, cases,
  }, null, 2));
}

const browser = await chromium.launch();
try {
  const { server, origin } = await verification.startStaticServer();
  try { await run(browser, origin); }
  finally { await new Promise(resolve => server.close(resolve)); }
} finally { await browser.close(); }
