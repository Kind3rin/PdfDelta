// UI only. Generated PDFs, local server, no outgoing browser connections.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import PDFLib from '../vendor/pdf-lib.min.js';
import JSZip from '../vendor/jszip.min.js';

const root = fileURLToPath(new URL('../', import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= join(root, 'dist/playwright-browsers');
const { chromium } = await import('@playwright/test');
const reference = '490235af3686e2faab465de3a4bfad5aa19255e9';
const baseline = process.argv.includes('--baseline');
const rounds = process.argv.includes('--smoke') ? 1 : 3;
const output = join(root, 'dist/journeys', (baseline ? 'baseline' : 'current') + (rounds === 1 ? '-smoke' : ''));
const viewports = { desktop: { width: 1440, height: 1000 }, mobile: { width: 390, height: 844 } };
const git = (...args) => promisify(execFile)('git', args, { cwd: root, encoding: 'buffer', maxBuffer: 32 << 20, windowsHide: true });

async function serve() {
  let dir = root;
  if (baseline) {
    dir = join(output, 'snapshot');
    const zip = await JSZip.loadAsync((await git('archive', '--format=zip', reference)).stdout);
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue;
      const path = resolve(dir, entry.name);
      assert(path.startsWith(dir + sep));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, await entry.async('nodebuffer'));
    }
  }
  const { default: verification } = await import(pathToFileURL(join(dir, 'verify-local.js')).href);
  return verification.startStaticServer();
}

async function fixtures(browser) {
  const page = await browser.newPage();
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(600, 400);
    let seed = 41;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = seed * 16807 % 2147483647;
      pixels.data.set([80 + seed % 166, 35, 40, 255], i);
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL().split(',')[1];
  }), 'base64');
  await page.close();
  async function fixture(name, numbers, photo = false) {
    const doc = await PDFLib.PDFDocument.create();
    doc.setCreationDate(new Date('2026-01-01T00:00:00Z'));
    doc.setModificationDate(new Date('2026-01-01T00:00:00Z'));
    for (const n of numbers) {
      const sheet = doc.addPage([595, 842]);
      sheet.drawRectangle({ x: 40, y: 720, width: 500, height: 70, color: PDFLib.rgb(.05, .2, .7) });
      sheet.drawText('Tavola ' + n, { x: 80, y: 740, size: 20, color: PDFLib.rgb(1, 1, 1) });
      if (photo) sheet.drawImage(await doc.embedPng(png), { x: 50, y: 280, width: 300, height: 200 });
    }
    return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
  }
  return {
    first: await fixture('Offerta.pdf', [1, 2]), second: await fixture('Allegato.pdf', [3, 4]),
    report: await fixture('Relazione.pdf', [1, 2, 3, 4, 5, 6]), photo: await fixture('Foto.pdf', [1], true),
  };
}

async function validate(page, bytes, numbers, task) {
  const doc = await PDFLib.PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), numbers.length);
  for (const sheet of doc.getPages()) {
    assert.equal(sheet.getRotation().angle, 0);
    assert.deepEqual(sheet.getSize(), { width: 595, height: 842 });
  }
  const pages = await page.evaluate(async data => {
    const load = window.pdfjsLib.getDocument({ data: Uint8Array.from(atob(data), c => c.charCodeAt(0)), owner: 'workspace' });
    try {
      const pdf = await load.promise;
      const result = [];
      for (let i = 1; i <= pdf.numPages; i++) {
        const sheet = await pdf.getPage(i);
        const text = (await sheet.getTextContent()).items.map(item => item.str).join(' ').replace(/\s+/g, ' ');
        const viewport = sheet.getViewport({ scale: .5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const [r, , b] = ctx.getImageData(28, 48, 1, 1).data;
        const [red, green, blue] = ctx.getImageData(100, 240, 1, 1).data;
        const body = ctx.getImageData(5, 80, 285, 330).data;
        result.push({ text, header: b > r + 50, photo: red > Math.max(green, blue) + 10,
          ink: body.some((channel, index) => index % 4 === 0 && channel < 180) });
        sheet.cleanup();
      }
      return result;
    } finally { await load.destroy(); }
  }, bytes.toString('base64'));
  assert.deepEqual(pages.map(item => item.text.match(/Tavola (\d+)/)?.[1]), numbers.map(String));
  assert(pages.every(item => item.header), 'Intestazione assente');
  if (task === 'compress') assert(pages[0].photo, 'Immagine assente');
  if (task === 'sign') {
    // The former editor wrote the name as text. Studio stamps a transparent
    // image instead. The ink check below reads the exported PDF in both cases.
    if (baseline) assert.match(pages[0].text, /Ada Esempio/);
    assert(pages[0].ink && !pages[1].ink, 'Firma non visibile o sulla pagina errata');
  }
  return pages.map(item => item.text);
}

async function inspect(page, bytes, task, files) {
  if (task === 'split') {
    const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
    const entries = Object.values(archive.files).filter(entry => !entry.dir);
    assert.equal(entries.length, 3);
    const parts = [];
    for (const [i, entry] of entries.entries()) {
      assert.match(entry.name, /\.pdf$/i);
      const text = await validate(page, await entry.async('nodebuffer'), [2 * i + 1, 2 * i + 2], task);
      parts.push({ name: entry.name, text });
    }
    return parts;
  }
  if (task === 'compress') assert(bytes.length < files.photo.buffer.length, 'Nessuna riduzione');
  const expected = { merge: [1, 2, 3, 4], extract: [2, 3], compress: [1], sign: [1, 2] };
  return validate(page, bytes, expected[task], task);
}

async function journey(browser, origin, files, kind, scenario, capture) {
  const mobile = kind === 'mobile';
  const context = await browser.newContext({ viewport: viewports[kind], isMobile: mobile, hasTouch: mobile,
    locale: 'it-IT', serviceWorkers: 'block', reducedMotion: 'reduce', acceptDownloads: true });
  const errors = [], actions = [], downloads = [];
  await context.route(/^https?:/, route => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
    errors.push(request.url());
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('download', file => downloads.push(file));
  const [task, shortcut] = scenario.split('-');
  const dir = join(output, kind, scenario);
  const control = selector => page.locator(selector);
  async function press(selector, label) {
    actions.push(label);
    if (mobile) await control(selector).tap();
    else await control(selector).click();
  }
  async function fill(selector, value) {
    actions.push('Digita ' + value);
    await control(selector).fill(value);
  }
  async function screenshot(name) {
    if (capture && rounds > 1) await page.screenshot({ path: join(dir, name + '.png') });
  }
  try {
    await mkdir(dir, { recursive: true });
    await page.goto(origin);
    await control('#visualWorkspace[data-flow="ready"]').waitFor({ state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
    const started = performance.now();
    if (!shortcut) {
      if (task === 'extract') await fill('#homeSearch', 'estrai pagine');
      if (task === 'split' && baseline) await fill('#homeSearch', 'dividi per range');
      const tool = { merge: 'merge', extract: 'extract-pages', split: baseline ? 'split-ranges' : 'split',
        compress: 'compress-scan', sign: 'edit-pdf' }[task];
      await press(`[data-home-tool="${tool}"]`, 'Scheda ' + tool);
    }
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'), press(shortcut ? '#homeUpload' : '#flowOpen', 'Apri selettore file'),
    ]);
    const inputs = { merge: [files.first, files.second], extract: [files.report], split: [files.report],
      compress: [files.photo], sign: [files.first] }[task];
    actions.push('Conferma ' + inputs.map(file => file.name).join(' + '));
    await chooser.setFiles(inputs);
    const directSplit = task === 'split' && !baseline;
    const usesTool = !shortcut && !directSplit && task !== 'sign' && !(task === 'merge' && !baseline);
    await control(usesTool ? '#runTool:enabled' : directSplit ? '#splitDialog[open]' :
      task === 'sign' ? (baseline ? '#editorInkCanvas' : '#studioSheet[aria-busy=false]') : '#wsExport:enabled').waitFor();
    await screenshot('opened');
    if (task === 'extract' && shortcut) {
      if (!baseline) await press('#studioPages','Pagine');
      await press('[data-position="1"]', 'Pagina 2');
      await press('[data-position="2"]', 'Pagina 3');
    } else if (task === 'extract') await fill('[data-option="ranges"]', '2-3');
    if (task === 'split') {
      if (baseline) await fill('[data-option="ranges"]', '1-2;3-4;5-6');
      else await fill('#splitCount', '2');
    }
    if (task === 'sign' && !baseline) {
      await press('#studioSign', 'Firma');
      await press('#studioSignatureType', 'Digita il nome');
      await fill('#studioSignatureName', 'Ada Esempio');
      await press('#studioSignatureConfirm', 'Inserisci firma');
      await control('#studioSelection').waitFor();
    } else if (task === 'sign') {
      await press('[data-editor-mode="signature"]', 'Firma');
      await fill('#editorTextInput', 'Ada Esempio');
      await press('#editorInkCanvas', 'Posiziona firma');
      await control('#editorUndoInsertion:enabled').waitFor();
      await press('#editorSave', 'Applica modifiche');
    }
    if (task !== 'split' && (usesTool || (baseline && task === 'sign'))) {
      if (usesTool) await press('#runTool', 'Applica strumento');
      const title = { merge: /unito\.pdf/i, extract: /estratto\.pdf/i, compress: /compresso\.pdf/i, sign: /firmato\.pdf/i }[task];
      await control('#wsTitle').filter({ hasText: title }).waitFor();
    }
    await screenshot('ready');
    const final = task === 'split' ? (baseline ? '#runTool' : '#splitSave') :
      task === 'extract' && shortcut ? '#wsExportSelection' : '#wsExport';
    const [download] = await Promise.all([page.waitForEvent('download'), press(final, 'Scarica')]);
    const file = await download.path();
    const elapsed = Math.round(performance.now() - started);
    const bytes = await readFile(file);
    const name = download.suggestedFilename();
    assert.match(name, task === 'split' ? /\.zip$/i : /\.pdf$/i);
    if (!baseline && task === 'merge') assert.equal(name, 'Documenti-uniti.pdf');
    const contents = await inspect(page, bytes, task, files);
    assert.deepEqual(errors, []);
    assert.equal(downloads.length, 1);
    if (capture) await writeFile(join(dir, task === 'split' ? 'output.zip' : 'output.pdf'), bytes);
    return { elapsed, actions, name, bytes: bytes.length, contents };
  } catch (error) {
    await page.screenshot({ path: join(dir, 'error.png') }).catch(() => {});
    console.error(kind, scenario, actions, errors);
    throw error;
  } finally { await context.close(); }
}

const { origin, server } = await serve();
let browser;
try {
  browser = await chromium.launch();
  const files = await fixtures(browser);
  const report = { revision: baseline ? reference : (await git('rev-parse', 'HEAD')).stdout.toString().trim() + ' + working tree',
    chromium: browser.version(), platform: process.platform, arch: process.arch, node: process.version, viewports, rounds,
    inputs: Object.values(files).map(({ name, buffer }) => ({ name, bytes: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex') })), results: [] };
  for (const kind of Object.keys(viewports)) {
    for (const scenario of ['merge', 'extract', 'split', 'compress', 'sign', 'merge-direct', 'extract-direct']) {
      const { actions, name, bytes, contents } = await journey(browser, origin, files, kind, scenario, true);
      const times = [];
      for (let i = 0; i < rounds; i++) {
        const run = await journey(browser, origin, files, kind, scenario, false);
        assert.deepEqual(run.actions, actions);
        assert.deepEqual(run.contents, contents);
        assert.equal(run.name, name);
        times.push(run.elapsed);
      }
      const medianMs = [...times].sort((a, b) => a - b)[Math.floor(rounds / 2)];
      report.results.push({ kind, scenario, actions, name, bytes, contents, times, medianMs });
      console.log(kind, scenario, actions.length, name, bytes, times, 'mediana', medianMs);
    }
  }
  await writeFile(join(output, 'results.json'), JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser?.close();
  server.close();
  server.closeAllConnections();
}
