// Fixed synthetic input only. Output is descriptive JSON, never a quality gate.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { release } from 'node:os';
import { fileURLToPath } from 'node:url';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const browserName = process.argv[2] ?? 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(browserName), 'Scegli chromium, firefox o webkit.');
const playwright = await import('@playwright/test');
const lines = [
  'Lettera di consegna 7826',
  'Ordine del 14 aprile 2026',
  'Oggetto: conferma appuntamento',
  'Le attività inizieranno giovedì alle 9:30.',
  'Nel pomeriggio il gruppo sarà in città.',
  'Prenotazioni entro lunedì alle 18:00.',
  'Ingresso: secondo cancello, settore 17.',
  'Costo previsto per ciascun partecipante: 35 euro.',
  'Il punto di ritrovo è indicato nella mappa.',
  'Raccomandiamo di arrivare in anticipo.',
  'Portare con sé un documento di identità.',
  'Per favore, controllare quantità e importi.',
  'Riferimento della pratica: 25461987.',
  'Ringraziamo per la collaborazione.',
];
const angles = [0, 1, 3, -3, 6];
const qualities = [0.95, 0.50, 0.30, 0.15];
const reference = lines.join(' ').split(/\s+/);
assert.equal(reference.length, 76);

function distance(expected, actual) {
  let previous = Array.from({ length: expected.length + 1 }, (_, i) => i);
  for (const word of actual) {
    const row = [previous[0] + 1];
    for (let i = 1; i <= expected.length; i++) {
      row.push(Math.min(row[i - 1] + 1, previous[i] + 1, previous[i - 1] + Number(word !== expected[i - 1])));
    }
    previous = row;
  }
  return previous.at(-1);
}
assert.equal(distance(['a', 'b', 'c'], ['a', 'X', 'b', 'd']), 2);
assert.equal(distance(reference, []), reference.length);
assert.equal(distance(reference, reference), 0);

function score({ text, confidence }) {
  const edits = distance(reference, text.trim() ? text.trim().split(/\s+/) : []);
  return { edits, werPercent: Number((100 * edits / reference.length).toFixed(2)), confidence, text };
}

function summary(cases) {
  const delta = cases.map(c => c.after.edits - c.before.edits);
  return {
    before: cases.reduce((sum, c) => sum + c.before.edits, 0),
    after: cases.reduce((sum, c) => sum + c.after.edits, 0),
    improved: delta.filter(value => value < 0).length,
    unchanged: delta.filter(value => value === 0).length,
    worse: delta.filter(value => value > 0).length,
    maxAngleError: Number(Math.max(...cases.map(c => Math.abs(c.measuredAngle - c.angle))).toFixed(2)),
  };
}

async function sample(page, angle, quality) {
  return page.evaluate(async ({ lines, angle, quality }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 780;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#eee';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#555';
    ctx.font = '20px OCR';
    ctx.save();
    ctx.translate(390, 512);
    ctx.rotate(angle * Math.PI / 180);
    const matrix = ctx.getTransform();
    lines.forEach((line, i) => {
      const x = -324, y = -402 + 62 * i;
      const metrics = ctx.measureText(line);
      for (const dx of [-metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxRight]) {
        for (const dy of [-metrics.actualBoundingBoxAscent, metrics.actualBoundingBoxDescent]) {
          const point = matrix.transformPoint({ x: x + dx, y: y + dy });
          if (point.x < 0 || point.x > canvas.width || point.y < 0 || point.y > canvas.height) {
            throw Error('Il testo supera i bordi della pagina sintetica.');
          }
        }
      }
      ctx.fillText(line, x, y);
    });
    ctx.restore();
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (jpeg?.type !== 'image/jpeg') throw Error('Codifica JPEG non disponibile.');
    const digest = await crypto.subtle.digest('SHA-256', await jpeg.arrayBuffer());
    const jpegSha256 = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const image = await createImageBitmap(jpeg);
    ctx.drawImage(image, 0, 0);
    image.close();

    // Both workers receive the same decoded image, one before preprocessing.
    const { prepareScan } = await import('./scan-geometry.mjs');
    const raw = await window.rawOcr.recognize(canvas);
    const prepared = prepareScan(canvas);
    if (!Number.isFinite(prepared.angle)) throw Error('Angolo non valido.');
    const corrected = await window.preparedOcr.recognize(prepared.canvas);
    return {
      jpegSha256, jpegBytes: jpeg.size, measuredAngle: prepared.angle,
      raw: { text: raw.text, confidence: raw.confidence },
      corrected: { text: corrected.text, confidence: corrected.confidence },
    };
  }, { lines, angle, quality });
}

async function measure(browser, origin) {
  const context = await browser.newContext({ locale: 'it-IT', serviceWorkers: 'block' });
  const errors = [];
  context.on('weberror', event => errors.push(event.error().message));
  await context.route(/^https?:/, route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin && request.method() === 'GET' && !url.search) return route.continue();
    errors.push('Richiesta inattesa durante la prova.');
    return route.abort();
  });
  const page = await context.newPage();
  try {
    await page.goto(origin + '/privacy.html');
    await page.evaluate(async () => {
      const { createOcr } = await import('./ocr-engine.mjs');
      const font = await new FontFace('OCR', 'url(./vendor/fonts/manrope-variable.ttf)').load();
      document.fonts.add(font);
      window.rawOcr = await createOcr({ language: 'ita' });
      window.preparedOcr = await createOcr({ language: 'ita' });
    });
    const cases = [];
    for (const angle of angles) {
      for (const quality of qualities) {
        const { raw, corrected, ...input } = await sample(page, angle, quality);
        const before = score(raw);
        const after = score(corrected);
        cases.push({ angle, quality, ...input, before, after });
        console.error(angle + '° · JPEG ' + quality + ' · stima ' + input.measuredAngle.toFixed(2) +
          '° · errori ' + before.edits + ' → ' + after.edits);
      }
    }
    assert.deepEqual(errors, []);
    return cases;
  } finally {
    await page.evaluate(() => { window.rawOcr?.terminate(); window.preparedOcr?.terminate(); });
    await context.close();
  }
}

const hashes = {};
for (const path of ['ocr-engine.mjs', 'scan-geometry.mjs', 'vendor/fonts/manrope-variable.ttf',
  'vendor/ocr/ita.traineddata.gz', 'vendor/ocr/tesseract-core-simd-lstm.wasm', 'vendor/ocr/worker.min.js']) {
  const bytes = await readFile(new URL('../' + path, import.meta.url));
  hashes[path] = createHash('sha256').update(bytes).digest('hex');
}
const browser = await playwright[browserName].launch();
try {
  const { server, origin } = await verification.startStaticServer();
  try {
    const cases = await measure(browser, origin);
    console.log(JSON.stringify({
      measuredAt: new Date().toISOString(), browser: browserName, version: browser.version(),
      platform: process.platform, arch: process.arch, os: release(), node: process.version,
      hashes, lines, referenceWords: reference.length, summary: summary(cases), cases,
    }, null, 2));
  } finally { await new Promise(resolve => server.close(resolve)); }
} finally { await browser.close(); }
