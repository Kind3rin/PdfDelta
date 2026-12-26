// node scripts/benchmark-compression-target.mjs [rounds=3] [chromium|firefox|webkit]
// Local sources, fresh context per document and round. JSON goes to stdout.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import PDFLib from '../vendor/pdf-lib.min.js';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const playwright = await import('@playwright/test');
const rounds = Number(process.argv[2] ?? 3);
const engines = ['chromium', 'firefox', 'webkit'];
assert(Number.isInteger(rounds) && rounds >= 1 && rounds <= 10, 'Indicare da 1 a 10 ripetizioni.');
assert(!process.argv[3] || engines.includes(process.argv[3]), 'Browser sconosciuto.');
const viewport = { width: 390, height: 844 };

// All engines receive the same report. Each illustrated page has a different
// RGB chart, with fine paper grain, plus selectable identifiers and amounts.
async function report() {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.08, .16, .24);
  const references = [];
  for (let i = 0; i < 10; i++) {
    const sheet = pdf.addPage([595, 842]);
    const code = 'REP-' + (2031001 + i);
    const text = (value, x, y, size = 12, font = regular) =>
      sheet.drawText(value, { x, y, font, size, color: ink });
    const money = n => n.toLocaleString('it-IT', { minimumFractionDigits: 2 }) + ' EUR';
    const plan = Array.from({ length: 12 }, (_, j) => 3000 + (i * 73 + j * 137) % 500 * 10);
    const spent = plan.map((n, j) => n + (i * 19 + j * 51) % 801 - 405);
    const total = spent.reduce((sum, n) => sum + n, 0);
    references.push([code, money(total)]);
    text('STUDIO FORMA     /     DATI SIMULATI', 42, 790, 11, bold);
    text(code, 440, 790);
    text('Produzione del reparto ' + (i + 1), 42, 728, 28, bold);
    text('Piano in blu e consuntivo in arancio per le prime dodici settimane', 42, 690);
    const width = 1224, height = 600;
    const pixels = Buffer.alloc(width * height * 3);
    let seed = 891 + i;
    for (let x = 0; x < width; x++) {
      const period = Math.floor(x / 102), left = x % 102;
      const actual = left >= 51;
      const value = (actual ? spent : plan)[period];
      for (let y = 0; y < height; y++) {
        const bar = left >= 13 && left < 89 && y >= height - value / 15;
        const fill = bar ? (actual ? [229, 88, 42] : [25, 82, 171]) :
          (y % 100 < 3 ? [180, 193, 205] : [241, 244, 246]);
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const grain = (seed >>> 24) % 13 - 6;
        const pos = (y * width + x) * 3;
        for (let channel = 0; channel < 3; channel++) pixels[pos + channel] = fill[channel] + grain;
      }
    }
    const ctx = pdf.context;
    const image = ctx.register(ctx.stream(deflateSync(pixels), {
      Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceRGB', Width: width,
      Height: height, BitsPerComponent: 8, Filter: 'FlateDecode',
    }));
    const label = sheet.node.newXObject('Grafico', image);
    sheet.node.addContentStream(ctx.register(ctx.flateStream('q 510 0 0 250 42 407 cm ' + label + ' Do Q\n')));
    const row = (cells, y, font) => cells.forEach((v, j) => text(v, [42, 157, 303, 451][j], y, 11, font));
    row(['Settimana', 'Piano', 'Consuntivo', 'Scostamento'], 367, bold);
    spent.forEach((value, j) => row([String(j + 1), money(plan[j]), money(value), money(value - plan[j])], 342 - j * 21));
    text('Totale consuntivo', 42, 61, 15, bold);
    text(money(total), 303, 61, 15, bold);
  }
  const buffer = Buffer.from(await pdf.save());
  assert(buffer.length >= 3_000_000);
  return { name: 'Produzione.pdf', buffer, references };
}

// Observe the application's own transitions. Do not include initial import,
// preview rendering, file I/O or output verification in the compression time.
function observeDialog() {
  const samples = window.compressionSamples = [];
  let active;
  new MutationObserver(() => {
    const state = document.getElementById('compressionDialog')?.dataset.state;
    if (state === 'working') {
      active ??= { start: performance.now(), attempts: 0 };
      const attempt = document.getElementById('ctStatus').textContent.match(/Prova (\d+)/);
      if (attempt) active.attempts = Math.max(active.attempts, Number(attempt[1]));
    } else if (active && state) {
      samples.push({ state, attempts: active.attempts, ms: Math.round(performance.now() - active.start) });
      active = null;
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] });
}

async function inspect(page, bytes, references) {
  const pdf = await PDFLib.PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), references.length);
  const pages = await page.evaluate(async base64 => {
    const task = window.pdfjsLib.getDocument({
      data: Uint8Array.from(atob(base64), c => c.charCodeAt(0)), isEvalSupported: false,
    });
    const results = [];
    try {
      const reader = await task.promise;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      for (let n = 1; n <= reader.numPages; n++) {
        const sheet = await reader.getPage(n);
        const text = (await sheet.getTextContent()).items.map(item => item.str).join(' ');
        const viewport = sheet.getViewport({ scale: 1 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await sheet.render({ canvasContext: context, viewport }).promise;
        // Crop strictly inside the pictures, so text alone cannot pass.
        const data = context.getImageData(50, 245, 495, 175).data;
        let colored = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (Math.abs(data[i] - data[i + 2]) > 50) colored++;
        }
        results.push({ text, width: canvas.width, height: canvas.height, colored: 4 * colored / data.length });
        sheet.cleanup();
      }
      return results;
    } finally { await task.destroy(); }
  }, bytes.toString('base64'));
  assert.equal(pages.length, references.length);
  pages.forEach(({ text, width, height, colored }, i) => {
    assert.deepEqual([width, height], [595, 842]);
    for (const token of references[i]) assert(text.includes(token), 'Testo assente a pagina ' + (i + 1) + ': ' + token);
    assert(colored > .02, 'Figura assente a pagina ' + (i + 1));
  });
  return Math.min(...pages.map(p => p.colored));
}

async function measure(browser, origin, source, round) {
  const engine = browser.browserType().name();
  const ctx = await browser.newContext({
    viewport, isMobile: engine !== 'firefox', hasTouch: true, deviceScaleFactor: 2,
    locale: 'it-IT', acceptDownloads: true, serviceWorkers: 'block', reducedMotion: 'reduce',
  });
  const errors = [];
  let workers = 0;
  try {
    ctx.setDefaultTimeout(90_000);
    ctx.on('weberror', event => errors.push(event.error().message));
    await ctx.route(/^https?:/, route => {
      const request = route.request();
      if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
      errors.push(request.method() + ' ' + request.url());
      return route.abort();
    });
    await ctx.routeWebSocket(/.*/, ws => { errors.push('WebSocket ' + ws.url()); return ws.close(); });
    const page = await ctx.newPage();
    page.on('worker', worker => { if (worker.url().endsWith('/pdf.worker.min.mjs')) workers++; });
    await page.addInitScript(observeDialog);
    const demo = !source.buffer;
    await page.goto(origin + (demo ? '/?demo=compressione' : '/'), { waitUntil: 'domcontentloaded' });
    if (!demo) {
      await page.locator('#visualWorkspace[data-flow=ready]').waitFor({ state: 'attached' });
      await page.locator('[data-home-tool="compress-scan"]').tap();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#flowOpen').tap()]);
      await chooser.setFiles({ name: source.name, mimeType: 'application/pdf', buffer: source.buffer });
      await page.locator('#wsCompressionTarget').tap();
      await page.locator('#ctPreview [data-preview="more"]:enabled').waitFor();
    }
    const dialog = page.locator('#compressionDialog');
    await dialog.waitFor();
    assert.equal(await dialog.locator('#ctName').innerText(), source.name);
    const workspaceBytes = () => page.evaluate(async () => {
      const { workspaceBridge } = await import(new URL('./app.js', document.getElementById('entry').src).href);
      return workspaceBridge.getFiles()[0].size;
    });
    const original = await workspaceBytes();
    const exact = async id => Number((await dialog.locator(id).getAttribute('title')).replace(/\D/g, ''));
    assert.equal(await exact('#ctBefore'), original);
    if (!demo) assert.equal(original, source.buffer.length);
    const outputs = [];
    for (const kb of [500, 200]) {
      // The public demo automatically starts the first 500 KB calculation.
      if (!demo || kb !== 500) await dialog.locator('[data-limit="' + kb + '"]').tap();
      await page.waitForFunction(count => window.compressionSamples.length > count, outputs.length);
      const sample = await page.evaluate(() => window.compressionSamples.at(-1));
      const message = await dialog.locator('#ctStatus').innerText();
      assert(['fits', 'miss'].includes(sample.state), message);
      assert(sample.attempts >= 1 && sample.attempts <= 5);
      await dialog.locator('.cp-after:enabled').waitFor();
      assert.equal(await dialog.locator('.cp-sheet canvas').count(), 2);
      const [download] = await Promise.all([page.waitForEvent('download'), dialog.locator('#ctDownload').tap()]);
      assert.equal(await download.failure(), null);
      const bytes = await readFile(await download.path());
      assert.equal(await exact('#ctAfter'), bytes.length);
      assert(bytes.length > 0 && bytes.length < original);
      const fits = bytes.length <= kb * 1000;
      assert.equal(sample.state, fits ? 'fits' : 'miss');
      assert.match(message, fits ? /Entro il limite/ : /Limite superato/);
      outputs.push({ bytes, metrics: { engine, round, file: source.name, original, limitBytes: kb * 1000,
        outputBytes: bytes.length, pages: source.references.length, ...sample } });
    }
    // Record all observed PDF.js worker starts, including the workspace and
    // previews, before the independent checks can create any readers.
    const workspaceAndDialogWorkers = workers;
    await dialog.locator('#ctApply').tap();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(title => document.getElementById('wsTitle').textContent === title,
      source.name.replace(/\.pdf$/, '-compresso.pdf'));
    assert.equal(await workspaceBytes(), outputs.at(-1).bytes.length);
    await page.locator('#wsFind').tap();
    await page.locator('#wsQuery').fill(source.references.at(-1)[0]);
    await page.locator('#wsMatches').filter({ hasText: /^1 \/ [1-9]/ }).waitFor();
    for (const output of outputs) {
      output.metrics.minColorFraction = await inspect(page, output.bytes, source.references);
    }
    assert.deepEqual(errors, []);
    return { engine, version: browser.version(), round, file: source.name, workspaceAndDialogWorkers,
      results: outputs.map(o => o.metrics) };
  } finally { await ctx.close(); }
}

function medians(runs) {
  const groups = new Map();
  for (const row of runs.flatMap(run => run.results)) {
    const key = [row.engine, row.file, row.limitBytes].join('/');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row.ms);
  }
  return Object.fromEntries([...groups].map(([key, ms]) => {
    ms.sort((a, b) => a - b);
    return [key, Math.round((ms[Math.floor((ms.length - 1) / 2)] + ms[Math.floor(ms.length / 2)]) / 2)];
  }));
}

const sources = [
  { name: 'Atlante alpino.pdf', references: [['Atlante alpino', 'Una guida al colore'], ['La luce sulle rocce', 'Il riflesso']] },
  await report(),
];
const { origin, server } = await verification.startStaticServer();
const runs = [];
try {
  for (const name of process.argv[3] ? [process.argv[3]] : engines) {
    const browser = await playwright[name].launch();
    try {
      for (let round = 1; round <= rounds; round++) {
        for (const source of round % 2 ? sources : sources.slice().reverse()) {
          const run = await measure(browser, origin, source, round);
          runs.push(run);
          console.error(name, round, source.name, run.results.map(r => [r.state, r.outputBytes, r.ms]));
        }
      }
    } finally { await browser.close(); }
  }
  console.log(JSON.stringify({
    measuredAt: new Date().toISOString(), node: process.version, os: os.platform() + ' ' + os.release(),
    cpu: os.cpus()[0].model, viewport, deviceScaleFactor: 2, rounds, medianMs: medians(runs), runs,
  }, null, 2));
} finally {
  server.closeAllConnections();
  server.close();
}
