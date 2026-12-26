// Descriptive retention measurements, not a pass/fail memory budget.
// Run from the checkout with node scripts/benchmark-history.mjs.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import PDFLib from '../vendor/pdf-lib.min.js';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium } = await import('@playwright/test');
const pressure = process.argv.includes('--pressure');
const openOnly = process.argv.includes('--open-only');
const fromDisk = process.argv.includes('--from-disk');
assert(!openOnly || pressure, 'Usa --open-only con --pressure per la serie di controllo.');
const rounds = pressure ? 10 : 5, count = 120;
const viewport = { width: 1440, height: 1000 };
const execute = promisify(execFile);

// Generate different JPEG trend charts in a disposable page, never in the measured tab.
async function report(browser) {
  const builder = await browser.newPage();
  let charts;
  try {
    charts = await builder.evaluate(total => {
      const canvas = document.createElement('canvas');
      canvas.width = 840;
      canvas.height = 220;
      const ctx = canvas.getContext('2d');
      return Array.from({ length: total }, (_, n) => {
        ctx.fillStyle = '#f2f5fb';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#d1ddee';
        ctx.lineWidth = 1;
        for (let y = 30; y <= 190; y += 40) {
          ctx.beginPath(); ctx.moveTo(20, y); ctx.lineTo(820, y); ctx.stroke();
        }
        for (const [k, color] of ['#218576', '#344fbd'].entries()) {
          ctx.beginPath();
          ctx.strokeStyle = color;
          ctx.lineWidth = 4;
          for (let i = 0; i <= 80; i++) {
            ctx.lineTo(20 + i * 10, 140 - i + 34 * Math.sin((i + n) / (5 + k)) + (i * 13 + n * 17 + k) % 29);
          }
          ctx.stroke();
        }
        return canvas.toDataURL('image/jpeg', .90).split(',')[1];
      });
    }, count);
  } finally { await builder.close(); }
  const doc = await PDFLib.PDFDocument.create();
  const fixed = new Date('2026-01-01T00:00:00Z');
  doc.setCreationDate(fixed);
  doc.setModificationDate(fixed);
  const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const head = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  for (let n = 0; n < count; n++) {
    const sheet = doc.addPage([595, 842]);
    const chart = await doc.embedJpg(Buffer.from(charts[n], 'base64'));
    sheet.drawText(`Rapporto mensile   /   Sede ${n + 1}`, { x: 42, y: 765, font: head, size: 23 });
    sheet.drawImage(chart, { x: 42, y: 605, width: 510, height: 134 });
    sheet.drawText('Reparto                         Ordini del periodo                                    Totale', { x: 42, y: 572, font: head, size: 12 });
    let total = 0;
    for (let i = 1; i <= 24; i++) {
      const quantity = 50 + ((n + 7) * (i + 11) * 31) % 395;
      const y = 570 - i * 20;
      total += quantity;
      sheet.drawText(`Reparto ${i}`, { x: 42, y, font, size: 10 });
      sheet.drawRectangle({ x: 170, y, width: quantity * .55, height: 8, color: PDFLib.rgb(.14, .30, .71) });
      sheet.drawText(String(quantity), { x: 454, y, font, size: 10 });
    }
    sheet.drawText(`Ordini registrati   ${total}`, { x: 42, y: 48, size: 13, font: head });
  }
  return { name: 'Rendiconto.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

// Runtime.queryObjects performs a collection. Release the remote array immediately
// and return only primitive counts, never handles to the objects under observation.
async function census(cdp, expression, fn) {
  const objectGroup = 'history-census';
  try {
    const { result } = await cdp.send('Runtime.evaluate', { expression, objectGroup });
    const { objects } = await cdp.send('Runtime.queryObjects', { prototypeObjectId: result.objectId, objectGroup });
    const answer = await cdp.send('Runtime.callFunctionOn', {
      objectId: objects.objectId, functionDeclaration: fn.toString(), returnByValue: true,
    });
    assert(!answer.exceptionDetails, 'Conteggio degli oggetti non riuscito');
    return answer.result.value;
  } finally { await cdp.send('Runtime.releaseObjectGroup', { objectGroup }); }
}

// Dedicated PDF.js workers have a separate V8 isolate. Dispatch CDP commands to
// that target explicitly instead of treating the page's heap as a process total.
async function workerHeap(control, targetId) {
  const { sessionId } = await control.send('Target.attachToTarget', { targetId, flatten: false });
  let id = 0;
  function send(method) {
    id++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => fail(new Error('CDP worker timeout ' + method)), 10000);
      function cleanup() {
        clearTimeout(timeout);
        control.off('Target.receivedMessageFromTarget', receive);
      }
      function fail(error) { cleanup(); reject(error); }
      function receive(event) {
        if (event.sessionId !== sessionId) return;
        const message = JSON.parse(event.message);
        if (message.id !== id) return;
        if (message.error) return fail(new Error(message.error.message));
        cleanup();
        resolve(message.result);
      }
      control.on('Target.receivedMessageFromTarget', receive);
      control.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method }) }).catch(fail);
    });
  }
  try {
    await send('HeapProfiler.collectGarbage');
    return await send('Runtime.getHeapUsage');
  } finally { await control.send('Target.detachFromTarget', { sessionId }); }
}

// Optional, noisy OS counter for this Chromium instance only. Private committed
// pages are not resident memory. They must not be added to the CDP figures.
async function privateBytes(control) {
  const unavailable = { chromiumPrivate: null, rendererPrivate: null };
  if (process.platform !== 'win32') return unavailable;
  const { processInfo } = await control.send('SystemInfo.getProcessInfo');
  const ids = processInfo.map(p => p.id);
  assert(ids.every(n => Number.isSafeInteger(n) && n > 0));
  const command = `Get-Process -Id ${ids.join(',')} -ErrorAction Stop |
    Select-Object Id, PrivateMemorySize64 | ConvertTo-Json -Compress`;
  try {
    const { stdout } = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
      { windowsHide: true, timeout: 5000 });
    const sizes = new Map([].concat(JSON.parse(stdout)).map(p => [p.Id, p.PrivateMemorySize64]));
    const sum = processes => processes.reduce((total, p) => total + sizes.get(p.id), 0);
    return {
      chromiumPrivate: sum(processInfo) || null,
      rendererPrivate: sum(processInfo.filter(p => p.type === 'renderer')) || null,
    };
  } catch { return unavailable; }
}

async function sample(page, cdp, control) {
  // Give asynchronous thumbnail renders, dialog teardown and worker destruction
  // a chance to finish. All stages except the empty tab use the same scroll position.
  await page.evaluate(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.waitForFunction(() => {
    if (!document.querySelector('#wsError').hidden) throw new Error(document.querySelector('#wsErrorMessage').textContent);
    return !document.querySelector('dialog[open], #versionPaper canvas') &&
      [...document.querySelectorAll('[data-page]')].every(card => card.getBoundingClientRect().top > innerHeight + 600 ||
        (!card.hasAttribute('data-loading') && card.querySelector('canvas').width > 0));
  });
  await page.waitForTimeout(200);
  const { targetInfos } = await control.send('Target.getTargets');
  const workers = targetInfos.filter(t => t.type === 'worker' && t.url.endsWith('/pdf.worker.min.mjs'));
  assert(workers.length <= 1);
  const worker = workers.length ? await workerHeap(control, workers[0].targetId) : null;
  const pdfs = await census(cdp, 'PDFLib.PDFDocument.prototype', function () { return this.length; });
  const files = await census(cdp, 'File.prototype', function () { return this.map(file => file.size); });
  const canvases = await census(cdp, 'HTMLCanvasElement.prototype', function () {
    return { count: this.length, detached: this.filter(canvas => !canvas.isConnected).length };
  });
  await cdp.send('HeapProfiler.collectGarbage');
  const heap = await cdp.send('Runtime.getHeapUsage');
  const dom = await cdp.send('Memory.getDOMCounters');
  return {
    heap: heap.usedSize, backing: heap.backingStorageSize, workerHeap: worker?.usedSize || 0,
    workerBacking: worker?.backingStorageSize || 0, ...await privateBytes(control),
    pdfs, files: files.length, fileBytes: files.reduce((total, size) => total + size, 0),
    workers: workers.length, canvases: canvases.count, detachedCanvases: canvases.detached,
    nodes: dom.nodes, listeners: dom.jsEventListeners,
  };
}

// Separate diagnostic series. No heap censuses while documents are open.
// Simulate pressure in this disposable Chromium instance only.
async function pressureCheck(page, cdp, control) {
  async function snapshot() {
    await page.waitForTimeout(500);
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    return {
      heap: usedSize, backing: backingStorageSize, ...await privateBytes(control),
      nodes, listeners: jsEventListeners, fonts: await page.evaluate(() => document.fonts.size),
    };
  }
  const cleared = await snapshot();
  await control.send('Memory.simulatePressureNotification', { level: 'critical' });
  return { cleared, afterPressure: await snapshot() };
}

async function history(page, length) {
  await page.locator('#wsHistory').click();
  assert.equal(await page.locator('[data-version]').count(), length);
  await page.locator('#versionPaper canvas').waitFor();
  if (length > 1) {
    await page.locator('[data-version="0"]').click();
    await page.locator('#versionPaper canvas').waitFor();
  }
}

async function clear(page) {
  await page.locator('.flow-files > summary').click();
  await page.locator('#clearQueue').click();
  await page.locator('#homeUpload').waitFor();
  assert.equal(await page.locator('[data-page], #fileList .file-name').count(), 0);
}

async function run(page, file, measure) {
  const results = { empty: await measure() };
  await page.locator('#wsFiles').setInputFiles(file);
  await page.locator('#wsHistory:enabled').waitFor();
  await page.locator('#wsSummary').filter({ hasText: `${count} pagine` }).waitFor();
  if (openOnly) {
    await page.locator('[data-position="0"]:not([data-loading])').waitFor();
    return clear(page);
  }
  results.open = await measure();

  await page.locator('#flowAllTools').click();
  await page.locator('#toolSearch').fill('filigrana');
  await page.locator('[data-tool="watermark"] strong').click();
  await page.locator('[data-option="text"]').fill('BOZZA');
  await page.locator('#runTool').click();
  await page.locator('#wsTitle').filter({ hasText: 'Rendiconto-filigrana.pdf' }).waitFor();
  await page.locator('#wsHistory:enabled').waitFor();
  await history(page, 2);
  await page.locator('#versionsClose').click();
  results.applied = await measure();

  // Exercise public UI handlers, one separate edit per frame. The first 60 cards
  // are mounted lazily. Each version still contains all 120 page descriptors.
  await page.evaluate(async () => {
    for (let i = 0; i < 49; i++) {
      const selector = '[data-position="' + i + '"]';
      document.querySelector(selector).click();
      document.querySelector('[data-edit="rotate"]').click();
      document.querySelector(selector).click();
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  });
  await history(page, 51);
  await page.locator('#versionsClose').click();
  results.full = await measure();

  await history(page, 51);
  await page.locator('#versionsClear').click();
  await page.locator('#versionsDiscard').click();
  await page.locator('#wsHistoryDialog').waitFor({ state: 'hidden' });
  await history(page, 1);
  assert.equal(await page.locator('#versionsList strong').innerText(), 'Documento attuale');
  await page.locator('#versionsClose').click();
  assert.equal(await page.locator('#wsUndo').isDisabled(), true);
  assert.equal(await page.locator('#wsRedo').isDisabled(), true);
  assert.equal(await page.locator('#wsTitle').innerText(), 'Rendiconto-filigrana.pdf');
  assert.equal(await page.locator('[data-page] canvas[data-rotation="90"]').count(), 49);
  results.purged = await measure();

  await clear(page);
  results.cleared = await measure();
  return results;
}

function medians(samples) {
  return Object.fromEntries(Object.keys(samples[0]).map(stage => {
    const summary = {};
    for (const key of Object.keys(samples[0][stage])) {
      const values = samples.map(sample => sample[stage][key]).sort((a, b) => a - b);
      const middle = Math.floor(values.length / 2);
      summary[key] = values.includes(null) ? null : (values[middle] + values[values.length - 1 - middle]) / 2;
    }
    return [stage, summary];
  }));
}

const browser = await chromium.launch();
const { origin, server } = await verification.startStaticServer();
let directory, filename;
try {
  const file = await report(browser);
  if (fromDisk) {
    const dist = fileURLToPath(new URL('../dist/', import.meta.url));
    await mkdir(dist, { recursive: true });
    directory = await mkdtemp(join(dist, 'history-input-'));
    filename = join(directory, file.name);
    await writeFile(filename, file.buffer, { flag: 'wx' });
  }
  const page = await browser.newPage({ viewport, locale: 'it-IT', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const cdp = await page.context().newCDPSession(page);
  const control = await browser.newBrowserCDPSession();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.context().route(/^https?:/, route => {
    const request = route.request();
    if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
    errors.push(request.url());
    return route.abort();
  });
  await page.goto(origin);
  await page.locator('#visualWorkspace[data-flow="ready"]').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  const samples = [];
  for (let i = 0; i <= rounds; i++) {
    const stages = await run(page, filename || file, () => pressure ? undefined : sample(page, cdp, control));
    const result = pressure ? await pressureCheck(page, cdp, control) : stages;
    assert.deepEqual(errors, []);
    if (i) samples.push(result);
    const phase = i ? `Prova ${i}/${rounds}` : 'Riscaldamento';
    if (pressure) {
      console.error(phase + ' · byte privati dopo pressione ' + result.afterPressure.chromiumPrivate);
    } else {
      const held = [result.full, result.purged, result.cleared].map(r => r.pdfs + '/' + r.files);
      console.error(phase + ' · PDF/file ' + held.join(' → '));
    }
  }
  console.log(JSON.stringify({
    measuredAt: new Date().toISOString(), chromium: browser.version(), node: process.version, viewport, pressure, openOnly, fromDisk,
    platform: process.platform, osRelease: os.release(), arch: process.arch, cpu: os.cpus()[0]?.model,
    ramGiB: Math.round(os.totalmem() / 2 ** 30), pages: count, inputBytes: file.buffer.length,
    sha256: createHash('sha256').update(file.buffer).digest('hex'), rounds, medians: medians(samples), samples,
  }, null, 2));
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
  if (filename) await unlink(filename);
  if (directory) await rmdir(directory);
}
