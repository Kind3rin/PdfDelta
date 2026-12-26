// Synthetic scans only. Each pair uses one identical PDF and fresh browser
// processes. The control bypasses only prepareScan(), without touching source files.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { release } from 'node:os';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import PDFLib from '../vendor/pdf-lib.min.js';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium } = await import('@playwright/test');
const count = Number(process.argv[2] ?? 36);
assert(Number.isInteger(count) && count >= 1 && count <= 108, 'Usa da 1 a 108 pagine per lingua.');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => readFile(new URL('../' + path, import.meta.url));
const round = value => Number(value.toFixed(2));
const source = (await read('ocr-document.mjs')).toString();
const controlSource = source.replace('const prepared = prepareScan(canvas);',
  'const prepared = { canvas, angle: 0, inverse: null };');
assert.notEqual(source, controlSource, 'Controllare la preparazione delle scansioni prima della prova.');

const letters = {
  ita: [
    ['Consegna dei materiali', 'Il deposito aprirà alle 08:15 di lunedì.', 'Verificate la quantità di scatole prima del ritiro.'],
    ['Conferma del preventivo', 'La nuova tariffa include anche il trasporto.', 'Il saldo sarà dovuto al termine dei lavori.'],
    ['Rimborso del viaggio', 'La richiesta è stata approvata dalla segreteria.', 'Conservate i biglietti fino a fine mese.'],
    ['Iscrizione al laboratorio', 'La sessione inizierà mercoledì alle 14:30.', 'È prevista una pausa dopo la prima attività.'],
    ['Prenotazione della sala', 'Riceverete le chiavi all’ingresso della biblioteca.', 'La struttura è accessibile anche dal cortile.'],
    ['Rinnovo del servizio', 'Le condizioni resteranno valide per dodici mesi.', 'Chi ha già risposto può ignorare questo avviso.'],
  ],
  eng: [
    ['Delivery of supplies', 'The warehouse opens at 08:15 on Monday.', 'Check the number of boxes before collection.'],
    ['Confirmation of quotation', 'The revised price includes transport.', 'The balance is due once the work is complete.'],
    ['Travel reimbursement', 'The office has approved your request.', 'Keep your tickets until the end of the month.'],
    ['Workshop registration', 'The session starts at 14:30 on Wednesday.', 'There will be a break after the first activity.'],
    ['Room reservation', 'Collect the keys at the library entrance.', 'The room is also accessible from the courtyard.'],
    ['Service renewal', 'These conditions apply for twelve months.', 'If you have already replied, disregard this notice.'],
  ],
};

function reference(language, i) {
  const it = language === 'ita';
  const form = i % 6, block = Math.floor(i / 6);
  const [title, first, second] = letters[language][form];
  const dpi = [90, 150, 300][block % 3];
  const quality = block % 6 < 3 ? 0.85 : 0.32;
  const angle = [0, -3, 5, 0, 3, -5][form];
  const code = ['AC', 'BZ', 'HN', 'PQ', 'VS', 'TR'][form] + '-' + (451730 + 127 * i);
  const serial = '00' + (842710 + 263 * i);
  const date = (12 + i % 16) + '/0' + (1 + i % 9) + '/2034';
  const money = n => new Intl.NumberFormat(it ? 'it-IT' : 'en-US', {
    minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always',
  }).format(n / 100);
  const total = money(174235 + 3067 * i), deposit = money(8506 + 379 * i);
  const lines = it ? [
    title, 'Riferimento ' + code, 'Data ' + date, 'Gentile cliente,', first, second,
    'Confermiamo di aver ricevuto la vostra richiesta.',
    'Controllate i dati e gli importi qui indicati.',
    'Numero pratica ' + serial, 'Importo totale EUR ' + total, 'Acconto EUR ' + deposit,
    'Per chiarimenti, citate il riferimento della pratica.',
    'Grazie per la collaborazione.', 'Ufficio amministrativo',
  ] : [
    title, 'Reference ' + code, 'Date ' + date, 'Dear customer,', first, second,
    'We confirm that we have received your request.',
    'Check the details and amounts listed below.',
    'Case number ' + serial, 'Total amount EUR ' + total, 'Deposit EUR ' + deposit,
    'For enquiries, please quote the case reference.',
    'Thank you for your assistance.', 'Administration office',
  ];
  return { number: i + 1, dpi, quality, angle, lines, fields: { code, serial, date, total, deposit } };
}

function distance(expected, actual) {
  const row = Uint32Array.from({ length: expected.length + 1 }, (_, i) => i);
  for (const token of actual) {
    let diagonal = row[0]++;
    for (let i = 1; i < row.length; i++) {
      const previous = row[i];
      row[i] = Math.min(row[i - 1] + 1, previous + 1, diagonal + Number(token !== expected[i - 1]));
      diagonal = previous;
    }
  }
  return row.at(-1);
}

const normalize = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
function score(expected, text) {
  const truth = normalize(expected.lines.join(' ')), observed = normalize(text);
  const tokens = observed ? observed.split(' ') : [];
  const failures = Object.keys(expected.fields).filter(key => !tokens.includes(expected.fields[key]));
  return {
    words: truth.split(' ').length, characters: [...truth].length,
    wordErrors: distance(truth.split(' '), tokens), characterErrors: distance([...truth], [...observed]),
    failures,
  };
}
assert.equal(distance('abc', 'aXbd'), 2);
assert.equal(distance(['a', 'b'], []), 2);
const probe = reference('ita', 0);
assert.deepEqual(score(probe, probe.lines.join('\n')).failures, []);
assert.deepEqual(score(probe, probe.lines.join(' ').replace('1.742,35', '1.742,85')).failures, ['total']);

function summary(results) {
  const sum = name => results.reduce((total, item) => total + item[name], 0);
  const failures = name => results.filter(item => item.failures.includes(name)).length;
  return {
    pages: results.length, readMs: sum('ms'), words: sum('words'), characters: sum('characters'),
    wordErrors: sum('wordErrors'), characterErrors: sum('characterErrors'),
    wer: round(100 * sum('wordErrors') / sum('words')),
    cer: round(100 * sum('characterErrors') / sum('characters')),
    wrongAmounts: failures('total') + failures('deposit'),
    wrongReferences: failures('code') + failures('serial'), wrongDates: failures('date'),
    completePages: results.filter(item => !item.failures.length).length,
  };
}

async function localPage(browser, origin, control = false, pdf) {
  const page = await browser.newPage({ locale: 'it-IT', serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.context().route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin || request.method() !== 'GET' || url.search) {
      errors.push('Richiesta inattesa ' + url.origin);
      return route.abort();
    }
    if (pdf && url.pathname === '/sample.pdf') return route.fulfill({ contentType: 'application/pdf', body: pdf });
    if (control && url.pathname === '/ocr-document.mjs') {
      return route.fulfill({ contentType: 'text/javascript', body: controlSource });
    }
    return route.continue();
  });
  await page.goto(origin + '/privacy.html');
  return { page, errors };
}

async function fixture(origin, language) {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await localPage(browser, origin);
    await page.evaluate(async () => document.fonts.add(
      await new FontFace('OCR', 'url(./vendor/fonts/manrope-variable.ttf)').load()));
    const pdf = await PDFLib.PDFDocument.create({ updateMetadata: false });
    const pages = [];
    for (let i = 0; i < count; i++) {
      const sample = reference(language, i);
      const encoded = await page.evaluate(({ lines, dpi, quality, angle }) => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(595 * dpi / 72);
        canvas.height = Math.round(842 * dpi / 72);
        const context = canvas.getContext('2d');
        context.fillStyle = '#f4f4f4';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.translate(canvas.width / 2, canvas.height / 2);
        context.scale(canvas.width / 595, canvas.height / 842);
        context.rotate(angle * Math.PI / 180);
        context.fillStyle = '#424242';
        context.font = '11px OCR';
        const matrix = context.getTransform();
        lines.forEach((text, index) => {
          const x = -204, y = -312 + index * 44;
          const bounds = context.measureText(text);
          for (const dx of [-bounds.actualBoundingBoxLeft, bounds.actualBoundingBoxRight]) {
            for (const dy of [-bounds.actualBoundingBoxAscent, bounds.actualBoundingBoxDescent]) {
              const point = matrix.transformPoint({ x: x + dx, y: y + dy });
              if (point.x < 0 || point.x > canvas.width || point.y < 0 || point.y > canvas.height) {
                throw Error('Testo sintetico fuori pagina.');
              }
            }
          }
          context.fillText(text, x, y);
        });
        const data = canvas.toDataURL('image/jpeg', quality);
        canvas.width = canvas.height = 0;
        return data;
      }, sample);
      assert(encoded.startsWith('data:image/jpeg;base64,'));
      // pdf-lib reads its DataView from offset zero. Avoid pooled Node buffers.
      const jpeg = Uint8Array.from(Buffer.from(encoded.split(',')[1], 'base64'));
      assert.equal(jpeg[0] * 256 + jpeg[1], 0xffd8);
      const image = await pdf.embedJpg(jpeg);
      pdf.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
      pages.push({ ...sample, width: image.width, height: image.height, jpegHash: sha(jpeg) });
    }
    assert.deepEqual(errors, []);
    const input = Buffer.from(await pdf.save());
    return { input, inputHash: sha(input), language, pages };
  } finally { await browser.close(); }
}

// A page CDP session sees only the main V8 isolate. Query each live dedicated
// worker as well, including the OCR worker's reported backing stores.
async function workerUsage(control, targetId) {
  const { sessionId } = await control.send('Target.attachToTarget', { targetId, flatten: false });
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(null), 3000);
      function finish(result, error) {
        clearTimeout(timer);
        control.off('Target.receivedMessageFromTarget', receive);
        control.off('Target.detachedFromTarget', detached);
        if (error) reject(error);
        else resolve(result);
      }
      function detached(event) { if (event.sessionId === sessionId) finish(null); }
      function receive(event) {
        if (event.sessionId !== sessionId) return;
        const message = JSON.parse(event.message);
        if (message.id === 1) finish(message.result, message.error);
      }
      control.on('Target.receivedMessageFromTarget', receive);
      control.on('Target.detachedFromTarget', detached);
      control.send('Target.sendMessageToTarget', {
        sessionId, message: JSON.stringify({ id: 1, method: 'Runtime.getHeapUsage' }),
      }).catch(error => finish(null, error));
    });
  } finally { await control.send('Target.detachFromTarget', { sessionId }).catch(() => {}); }
}

async function rendererIds(control) {
  const { processInfo } = await control.send('SystemInfo.getProcessInfo');
  return processInfo.filter(p => p.type === 'renderer').map(p => p.id).sort((a, b) => a - b);
}

// Optional Windows cross-check. Do not add process private bytes to V8 figures.
// Only the renderer processes of the isolated benchmark browser are observed.
async function rendererSampler(control) {
  if (process.platform !== 'win32') return async () => null;
  const ids = await rendererIds(control);
  if (!ids.length || !ids.every(n => Number.isSafeInteger(n) && n > 0)) return async () => null;
  const command = `
    $ErrorActionPreference = 'Stop'
    while ($true) {
      $total = (Get-Process -Id ${ids.join(',')} | Measure-Object -Property PrivateMemorySize64 -Sum).Sum
      [Console]::WriteLine([long] $total)
      Start-Sleep -Milliseconds 250
    }`;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const samples = [];
  const lines = createInterface({ input: child.stdout });
  await new Promise(resolve => {
    const timeout = setTimeout(resolve, 4000);
    const ready = () => { clearTimeout(timeout); resolve(); };
    child.on('error', ready);
    child.once('exit', ready);
    lines.on('line', line => {
      if (Number(line) > 0) { samples.push(Number(line)); ready(); }
    });
  });
  return async () => {
    const running = child.exitCode === null && !child.killed;
    if (running) child.kill();
    lines.close();
    if (!running || !samples.length || String(await rendererIds(control)) !== String(ids)) return null;
    return { processes: ids.length, samples: samples.length, first: samples[0], peak: Math.max(...samples), last: samples.at(-1) };
  };
}

async function startMonitor(browser, page) {
  const cdp = await page.context().newCDPSession(page);
  const control = await browser.newBrowserCDPSession();
  let active = true, dropped = 0, stage = 'ready';
  const samples = [];
  const stopRenderer = await rendererSampler(control);
  const start = performance.now();
  const usage = data => ({ heap: data.usedSize, backing: data.backingStorageSize, bytes: data.usedSize + data.backingStorageSize });
  async function sample() {
    const time = Math.round(performance.now() - start);
    const { targetInfos } = await control.send('Target.getTargets');
    const workers = targetInfos.filter(t => t.type === 'worker');
    const readings = await Promise.all(workers.map(t => workerUsage(control, t.targetId).catch(() => null)));
    const main = usage(await cdp.send('Runtime.getHeapUsage'));
    const record = { time, stage, main, bytes: main.bytes };
    for (const [index, result] of readings.entries()) {
      if (!result) { dropped++; continue; }
      const name = workers[index].url.endsWith('/ocr/worker.min.js') ? 'ocr' : 'pdf';
      record[name] = usage(result);
      record.bytes += record[name].bytes;
    }
    samples.push(record);
  }
  await sample();
  const polling = (async () => {
    while (active) {
      await delay(250);
      if (active) await sample();
    }
  })();
  return {
    stage(next) { stage = next; },
    async stop() {
      active = false;
      const privateBytes = await stopRenderer();
      await polling;
      await sample();
      const peak = key => Math.max(...samples.map(s => key ? s[key]?.bytes || 0 : s.bytes));
      return {
        observations: samples.length, dropped, ocrSamples: samples.filter(s => s.ocr).length,
        first: samples[0], last: samples.at(-1), peak: peak(), mainPeak: peak('main'),
        ocrPeak: peak('ocr'), pdfPeak: peak('pdf'), privateBytes, samples,
      };
    },
  };
}

async function run(origin, fixture, prepared) {
  const { language, input, inputHash, pages } = fixture;
  const browser = await chromium.launch();
  const label = language + (prepared ? ' corretto' : ' originale');
  try {
    const { page, errors } = await localPage(browser, origin, !prepared, input);
    await page.addScriptTag({ url: origin + '/vendor/pdf-lib.min.js' });
    const info = await page.evaluate(async () => {
      window.engine = await import('./pdf-engine.mjs');
      window.ocrDocument = await import('./ocr-document.mjs');
      const buffer = await (await fetch('/sample.pdf')).arrayBuffer();
      window.sample = new File([buffer], 'sintetico.pdf', { type: 'application/pdf' });
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    });
    assert.equal(info, inputHash);
    const monitor = await startMonitor(browser, page);
    let result, memory;
    try {
      await page.exposeFunction('markStage', stage => {
        monitor.stage(stage);
        if (stage === 'export' || typeof stage === 'number' && stage % 6 === 0) {
          console.error(label, stage, '/', pages.length);
        }
      });
      result = await page.evaluate(async language => {
        const { loadTask, releaseReaders } = window.engine;
        const { readScans, addTextLayer } = window.ocrDocument;
        const { signal } = new AbortController();
        const started = performance.now();
        const reader = await loadTask({ data: new Uint8Array(await window.sample.arrayBuffer()) }).promise;
        const ready = performance.now();
        const elapsed = [];
        const entries = await readScans(reader, {
          pages: Array.from({ length: reader.numPages }, (_, i) => i + 1), language, signal,
          progress() {},
          onPage(entry) {
            if (entry.existing) throw Error('Il PDF sintetico contiene testo.');
            elapsed.push(Math.round(performance.now() - ready));
            void window.markStage(entry.number);
          },
        });
        const read = performance.now();
        await window.markStage('export');
        const output = await addTextLayer(window.sample, entries, signal);
        const written = performance.now();
        await releaseReaders();
        window.output = output;
        return {
          openMs: Math.round(ready - started), readMs: Math.round(read - ready),
          exportMs: Math.round(written - read), outputBytes: output.size,
          results: entries.map(({ number, text, angle, confidence }, i) => ({
            number, text, angle, confidence, ms: elapsed[i] - (elapsed[i - 1] || 0),
          })),
        };
      }, language);
    } finally { memory = await monitor.stop(); }
    assert.equal(result.results.length, pages.length);
    if (!prepared) assert(result.results.every(entry => entry.angle === 0), 'Controllo con angolo diverso da zero.');
    assert(memory.ocrSamples > 0 && memory.pdfPeak > 0, 'Worker non campionati, aumentare il numero di pagine.');
    const readable = await page.evaluate(async () => {
      const { loadTask, releaseReaders } = window.engine;
      const out = await loadTask({ data: new Uint8Array(await window.output.arrayBuffer()) }).promise;
      let withText = 0;
      for (let n = 1; n <= out.numPages; n++) {
        const page = await out.getPage(n);
        if ((await page.getTextContent()).items.some(item => item.str?.trim())) withText++;
        page.cleanup();
      }
      const pages = out.numPages;
      await releaseReaders();
      return { pages, withText };
    });
    assert.equal(readable.pages, pages.length);
    assert.deepEqual(errors, []);
    const results = result.results.map((entry, i) => ({ ...entry, ...score(pages[i], entry.text) }));
    const byDpi = Object.fromEntries([...new Set(pages.map(p => p.dpi))].map(dpi =>
      [dpi, summary(results.filter((_, i) => pages[i].dpi === dpi))]));
    const all = summary(results);
    console.error(label, 'WER', all.wer, 'CER', all.cer, 'worker', memory.ocrSamples, 'campioni');
    return { ...result, results, summary: all, byDpi, readable, memory, browser: browser.version() };
  } finally { await browser.close(); }
}

const components = {};
for (const file of ['ocr-document.mjs', 'ocr-engine.mjs', 'scan-geometry.mjs', 'pdf-engine.mjs',
  'vendor/pdf-lib.min.js', 'vendor/pdfjs/build/pdf.min.mjs', 'vendor/pdfjs/build/pdf.worker.min.mjs',
  'vendor/fonts/manrope-variable.ttf', 'vendor/ocr/ita.traineddata.gz', 'vendor/ocr/eng.traineddata.gz',
  'vendor/ocr/tesseract-core-simd-lstm.js', 'vendor/ocr/tesseract-core-simd-lstm.wasm', 'vendor/ocr/worker.min.js']) {
  const data = await read(file);
  components[file] = { bytes: data.length, sha256: sha(data) };
}
const report = {
  startedAt: new Date().toISOString(), platform: process.platform, arch: process.arch,
  os: release(), node: process.version, count, components, runs: {},
};
const { server, origin } = await verification.startStaticServer();
try {
  for (const language of ['ita', 'eng']) {
    const corpus = await fixture(origin, language);
    const { pages, inputHash, input } = corpus;
    console.error(language, input.length, 'byte', inputHash);
    const pair = { inputBytes: input.length, inputHash, pages };
    for (const prepared of language === 'ita' ? [false, true] : [true, false]) {
      pair[prepared ? 'prepared' : 'raw'] = await run(origin, corpus, prepared);
    }
    const deltas = pair.prepared.results.map((entry, i) => entry.wordErrors - pair.raw.results[i].wordErrors);
    pair.pagesByWordErrors = {
      better: deltas.filter(n => n < 0).length,
      same: deltas.filter(n => n === 0).length,
      worse: deltas.filter(n => n > 0).length,
    };
    report.runs[language] = pair;
  }
  console.log(JSON.stringify(report, null, 2));
} finally { await new Promise(resolve => server.close(resolve)); }
