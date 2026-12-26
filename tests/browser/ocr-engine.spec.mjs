import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import verification from '../../verify-local.js';

const policy = readFileSync(new URL('../../_headers', import.meta.url), 'utf8')
  .match(/Content-Security-Policy: (.+)/)[1];
const italian = ['Fattura numero 2845', 'La città è aperta ogni lunedì.', 'Costo totale 125 euro.'];
const english = ['Invoice number 2845', 'Payment is due on Monday.', 'Total amount 125 euros.'];
const fontPath = './vendor/fonts/manrope-variable.woff2';
let site;
test.beforeAll(async () => {
  site = await verification.startStaticServer();
  // Apply the host's CSP to worker responses too. A meta tag alone would miss this.
  site.server.prependListener('request', (_, response) => response.setHeader('Content-Security-Policy', policy));
});
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  // A page on the same origin without the application or its service worker.
  await page.goto(site.origin + '/privacy.html');
});

async function scan(page, lines, language) {
  const { result, blank, progress } = await page.evaluate(async ({ lines, language, fontPath }) => {
    const { createOcr } = await import('./ocr-engine.mjs');
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 380;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    const font = await new FontFace('OCR', `url(${fontPath}) format("woff2")`).load();
    document.fonts.add(font);
    ctx.font = '48px OCR';
    lines.forEach((line, i) => ctx.fillText(line, 54, 95 + i * 95));
    const progress = [];
    const engine = await createOcr({ language, onProgress: value => progress.push(value) });
    try {
      const result = await engine.recognize(canvas);
      const firstProgress = progress.slice();
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blank = await engine.recognize(canvas);
      return { result, blank, progress: firstProgress };
    } finally { engine.terminate(); }
  }, { lines, language, fontPath });
  expect(result.text.replace(/\s+/g, ' ')).toBe(lines.join(' '));
  expect(result.words.map(word => word.text).join(' ')).toBe(lines.join(' '));
  expect(result.confidence).toBeGreaterThan(70);
  expect(result.words[0].bbox.x0).toBeGreaterThanOrEqual(50);
  expect(result.words[0].bbox.x0).toBeLessThan(75);
  expect(result.words[0].bbox.y1).toBeLessThan(110);
  for (const { confidence, bbox: { x0, y0, x1, y1 } } of result.words) {
    expect(confidence >= 0 && confidence <= 100).toBe(true);
    expect(x0 >= 0 && x0 < x1 && x1 <= 1024 && y0 >= 0 && y0 < y1 && y1 <= 380).toBe(true);
  }
  expect(blank).toEqual({ text: '', confidence: 0, words: [] });
  expect(progress[0]).toBe(0);
  expect(progress.at(-1)).toBe(1);
  expect(progress.every(value => Number.isFinite(value) && value >= 0 && value <= 1)).toBe(true);
}

test('OCR keeps text and word positions in memory and loads only local assets', async ({ context, page, browserName }) => {
  const unexpected = [];
  context.on('request', request => {
    const url = new URL(request.url());
    if (url.origin !== site.origin || request.method() !== 'GET' || url.search || url.pathname.endsWith('/manrope-variable.ttf')) {
      unexpected.push(request.url());
    }
  });
  if (browserName === 'chromium') {
    await page.evaluate(async () => { await navigator.serviceWorker.register('./sw.js'); });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    expect(await page.evaluate(async path => (await caches.match(path))?.ok, fontPath)).toBe(true);
    expect(await page.evaluate(async () => !!await caches.match('./vendor/ocr/worker.min.js'))).toBe(false);
  }
  await scan(page, italian);
  if (browserName === 'chromium') {
    expect(await page.evaluate(async () => !!await caches.match('./vendor/ocr/eng.traineddata.gz'))).toBe(false);
  }
  await scan(page, english, 'eng');
  if (browserName === 'chromium') {
    await context.setOffline(true);
    await page.reload();
  }
  await scan(page, [italian[0], english[1]], 'ita+eng');
  expect(unexpected).toEqual([]);
  expect(await page.evaluate(async () => (await indexedDB.databases?.() ?? []).length)).toBe(0);
});

test('OCR rejects unknown models and releases the worker on cancellation', async ({ page }) => {
  const errors = await page.evaluate(async () => {
    const { createOcr } = await import('./ocr-engine.mjs');
    const early = new AbortController();
    const loading = createOcr({ signal: early.signal, onProgress: value => { if (value > 0) early.abort(); } });
    const name = error => error.name;
    const startup = await loading.catch(name);
    const alreadyAborted = await createOcr({ signal: early.signal }).catch(name);
    const unknown = await createOcr({ language: '../other' }).catch(error => error.message);
    const current = new AbortController();
    let reading = false;
    const engine = await createOcr({ signal: current.signal, onProgress: value => {
      if (reading && value < 1) current.abort();
    } });
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 700;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    ctx.font = '40px sans-serif';
    for (let i = 1; i < 10; i++) ctx.fillText('Una pagina da leggere', 30, 65 * i);
    reading = true;
    const recognition = await engine.recognize(canvas).catch(name);
    engine.terminate();
    const after = await engine.recognize(canvas).catch(name);
    return { startup, alreadyAborted, unknown, recognition, after };
  });
  expect(errors).toEqual({
    startup: 'AbortError', alreadyAborted: 'AbortError', unknown: 'Lingua OCR non disponibile.',
    recognition: 'AbortError', after: 'AbortError',
  });
});

test('OCR fails promptly when the WASM asset is missing', async ({ page }) => {
  test.setTimeout(15000);
  const omitWasm = request => {
    if (request.url.endsWith('.wasm')) request.url = '/missing.wasm';
  };
  site.server.prependListener('request', omitWasm);
  try {
    const message = await page.evaluate(async () => {
      const { createOcr } = await import('./ocr-engine.mjs');
      return createOcr().then(engine => { engine.terminate(); return 'loaded'; }, error => error.message);
    });
    expect(message).toContain('Impossibile avviare');
  } finally { site.server.off('request', omitWasm); }
});
