import { expect, test } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });

async function open(page) {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
}

test('synthetic camera images retain the paper corners, readable lines and totals after detection', async ({ page }, info) => {
  const unexpected = [], origin = new URL(process.env.PDFDELTA_TEST_URL || site.origin).origin;
  page.on('pageerror', error => unexpected.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && (url.origin !== origin || request.method() !== 'GET' || request.postDataBuffer())) {
      unexpected.push(request.method() + ' ' + url.origin + url.pathname);
    }
  });
  await open(page);
  const report = await page.evaluate(async () => {
    const module = filename => import(new URL(filename, document.querySelector('#entry').src).href);
    const { scannerExample, scannerTruth } = await module('scanner-demo.mjs');
    const { decodePhoto, preparePhoto, release } = await module('scanner-files.mjs');
    const { detectPaper, rectify } = await module('scanner-engine.mjs');
    const { createOcr } = await module('ocr-engine.mjs');
    const signal = new AbortController().signal;
    const start = performance.now();
    const files = await scannerExample({ signal });
    const ms = Math.round(performance.now() - start);
    const reader = await createOcr({ signal, language: 'ita' });
    const photos = [];
    try {
      for (const [index, file] of files.entries()) {
        const source = await decodePhoto(file, signal);
        const full = await detectPaper(source, { signal });
        const queued = await preparePhoto(file, signal);
        const corrected = await rectify(source, queued.corners, { signal, filter: 'color' });
        try {
          const { text } = await reader.recognize(corrected);
          const errors = corners => corners.map(({ x, y }, i) => {
            const expected = scannerTruth[index][i];
            return Math.hypot((x - expected.x) * source.width, (y - expected.y) * source.height);
          });
          photos.push({
            name: file.name, size: file.size, type: file.type, signature: [...new Uint8Array(await file.slice(0, 3).arrayBuffer())],
            dimensions: [source.width, source.height], detected: full.detected && queued.detected,
            fullPx: errors(full.corners), previewPx: errors(queued.corners), text,
          });
        } finally { release(source); release(queued.thumbnail); release(corrected); }
      }
    } finally { reader.terminate(); }
    return { ms, photos };
  });
  await info.attach('scanner-example', { contentType: 'application/json', body: Buffer.from(JSON.stringify(report, null, 2)) });
  expect(report.photos.map(p => p.name)).toEqual(['Ordine-Forma.jpg', 'Ricevuta-Forma.jpg']);
  for (const photo of report.photos) {
    expect(photo.type).toBe('image/jpeg');
    expect(photo.signature).toEqual([255, 216, 255]);
    expect(photo.dimensions).toEqual([1350, 1800]);
    expect(photo.detected).toBe(true);
    for (const errors of [photo.fullPx, photo.previewPx]) {
      expect(errors).toHaveLength(4);
      expect(Math.max(...errors)).toBeLessThan(18);
    }
    const compact = photo.text.toLowerCase().replace(/\s/g, '');
    expect(compact).toContain('4.990,00');
    const labels = ['ricercaestrategia', 'identitàvisiva', 'segnaletica', 'stampaeaffissioni', 'formatidigitali'];
    expect(labels.filter(label => compact.includes(label)).length).toBeGreaterThanOrEqual(4);
  }
  expect(unexpected).toEqual([]);
});

test('camera example can be cancelled both before starting and while drawing the sheets', async ({ page }) => {
  await open(page);
  const errors = await page.evaluate(async () => {
    const { scannerExample } = await import(new URL('scanner-demo.mjs', document.querySelector('#entry').src).href);
    const outcomes = [];
    for (const immediate of [true, false]) {
      const controller = new AbortController();
      if (immediate) controller.abort();
      else setTimeout(() => controller.abort(), 5);
      try {
        await scannerExample({ signal: controller.signal });
        outcomes.push('completed');
      } catch (error) { outcomes.push(error.name); }
    }
    return outcomes;
  });
  expect(errors).toEqual(['AbortError', 'AbortError']);
});
