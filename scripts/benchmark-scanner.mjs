// Compare two production PDF paths on the same pair of synthetic JPEGs. No
// user files or remote URLs are accepted. This is a measurement, not a gate.
import assert from 'node:assert/strict';
import { release } from 'node:os';
import { fileURLToPath } from 'node:url';
import local from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const browserName = process.argv[2] || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(browserName), 'Scegli chromium, firefox o webkit.');
const playwright = await import('@playwright/test');

const rows = [
  ['Ricerca e strategia', '12', '65,00', '780,00'],
  ['Identità visiva', '24', '80,00', '1.920,00'],
  ['Segnaletica', '16', '70,00', '1.120,00'],
  ['Stampa e affissioni', '10', '65,00', '650,00'],
  ['Formati digitali', '8', '65,00', '520,00'],
];
const labels = rows.map(([label]) => label).join(' ');
// Alphabetic tokens in print order, including stationery, dates, and footer.
// Numeric fields and the currency symbol are scored separately.
const reference = [
  'Studio Forma SF Ordine Festival Forma Data ordine Progetto Consegna aprile Identità visiva maggio ' +
    'Attività Ore Tariffa Importo ' + labels + ' Totale ordine STUDIO FORMA Documento di esempio',
  'Studio Forma Ricevuta R maggio Ordine SF Importo ' + labels + ' Totale Pagamento Bonifico F Esempio senza valore fiscale',
];
const digits = text => text.replace(/\D/g, '');
const amounts = rows.map(row => row.at(-1));
const numericReference = [
  digits(['026', 2026, 8, 2026, 20, 2026, ...rows.flatMap(row => row.slice(1)), '4.990,00', '01 01'].join(' ')),
  digits(['026', 27, 2026, '026', ...amounts, '4.990,00', '026 270526 01'].join(' ')),
];
const words = text => text.normalize('NFC').toLowerCase().match(/\p{L}+/gu) || [];
function distance(expected, actual) {
  let prev = Array.from({ length: expected.length + 1 }, (_, i) => i);
  for (const token of actual) {
    const row = [prev[0] + 1];
    expected.forEach((value, i) => row.push(Math.min(row[i] + 1, prev[i + 1] + 1, prev[i] + Number(value !== token))));
    prev = row;
  }
  return prev.at(-1);
}
function score({ text, angle, confidence }, index) {
  const expected = words(reference[index]);
  // Only ignore spaces around decimal and thousands separators. Never turn
  // separate cells ("12 65,00") into one figure ("1265,00").
  const lines = text.split('\n').map(line => line.replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2'));
  const numbers = line => line.match(/\d+(?:[.,]\d+)*/g) || [];
  const recognized = lines.flatMap(numbers);
  let labelHits = 0, numberHits = 0, completeRows = 0;
  for (const [label, hours, rate, amount] of rows) {
    const labelIn = line => words(line).join(' ').includes(label.toLowerCase());
    const cells = index === 0 ? [hours, rate, amount] : [amount];
    const candidates = lines.filter(labelIn);
    if (candidates.length) labelHits++;
    // Count exact formatted tokens independently of the words, each at most
    // once (e.g. "65,00" is expected three times on the first page).
    for (const cell of cells) {
      const position = recognized.indexOf(cell);
      if (position === -1) continue;
      recognized.splice(position, 1);
      numberHits++;
    }
    if (candidates.some(line => numbers(line).join('|') === cells.join('|'))) completeRows++;
  }
  const totalLine = lines.find(line => /\btotale\b/i.test(line) && numbers(line).includes('4.990,00'));
  return {
    words: expected.length, wordEdits: distance(expected, words(text)),
    digits: numericReference[index].length, digitEdits: distance([...numericReference[index]], [...digits(text)]),
    labelHits, numberHits,
    completeRows, total: !!totalLine, euro: !!totalLine?.includes('€'), angle, confidence, text,
  };
}
function summarize(result) {
  const pages = result.pages.map(score);
  const sum = key => pages.reduce((n, p) => n + Number(p[key]), 0);
  return {
    ...result,
    combined: {
      words: sum('words'), edits: sum('wordEdits'), werPercent: +(sum('wordEdits') * 100 / sum('words')).toFixed(2),
      digits: sum('digits'), digitEdits: sum('digitEdits'), digitErrorPercent: +(sum('digitEdits') * 100 / sum('digits')).toFixed(2),
      labelsOf10: sum('labelHits'), numbersOf20: sum('numberHits'), rowsOf10: sum('completeRows'),
      totalsOf2: sum('total'), totalsWithEuroOf2: sum('euro'),
    },
    pages,
  };
}

const site = await local.startStaticServer();
let browser;
try {
  browser = await playwright[browserName].launch();
  const context = await browser.newContext({ serviceWorkers: 'block', locale: 'it-IT' });
  const rejected = [];
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (['blob:', 'data:'].includes(url.protocol)) return route.continue();
    if (url.origin === site.origin && request.method() === 'GET' && !request.postDataBuffer()) return route.continue();
    rejected.push(request.method() + ' ' + url.origin);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', error => rejected.push(error.message));
  await page.goto(site.origin);
  await page.waitForSelector('#visualWorkspace[data-flow="ready"]', { state: 'attached' });
  const { images, scanner, ...samples } = await page.evaluate(async () => {
    const { workspaceBridge } = await import('./app.js');
    const { scannerExample, scannerTruth } = await import('./scanner-demo.mjs');
    const { preparePhoto, release, createScan } = await import('./scanner-files.mjs');
    const { readScans } = await import('./ocr-document.mjs');
    const { loadTask } = await import('./pdf-engine.mjs');
    const signal = new AbortController().signal;
    const now = () => performance.now();
    const ms = start => Math.round(now() - start);
    const start = now();
    const files = await scannerExample({ signal });
    const generationMs = ms(start);
    const sources = [];
    for (const file of files) {
      const bitmap = await createImageBitmap(file);
      sources.push({ name: file.name, size: file.size, width: bitmap.width, height: bitmap.height });
      bitmap.close();
    }

    // Capture the real "Immagini in PDF" result before the workspace spends
    // time building thumbnails. Do not reproduce its layout in the benchmark.
    workspaceBridge.replaceFiles(files);
    workspaceBridge.selectTool('images-to-pdf');
    let standard;
    window.addEventListener('pdfdelta-output', event => {
      event.stopImmediatePropagation();
      if (event.detail.filename === 'pdfdelta-immagini.pdf') standard = event.detail.blob;
    }, { once: true, capture: true });
    const before = now();
    await workspaceBridge.run();
    const imagesMs = ms(before);
    if (!standard) throw new Error('Immagini in PDF non ha prodotto il documento atteso.');

    const items = [], begin = now();
    for (const file of files) items.push(await preparePhoto(file, signal));
    const preparationMs = ms(begin);
    const pdf = await createScan(items, { signal });
    const scanMs = ms(begin);
    for (const [i, item] of items.entries()) {
      release(item.thumbnail);
      const source = sources[i];
      source.detected = item.detected;
      source.cornerErrorsPx = item.corners.map(({ x, y }, j) => {
        const point = scannerTruth[i][j];
        return +Math.hypot((x - point.x) * source.width, (y - point.y) * source.height).toFixed(3);
      });
    }
    async function recognize(blob, conversionMs) {
      const started = now();
      const task = loadTask({ data: await blob.arrayBuffer(), owner: 'workspace' });
      try {
        const reader = await task.promise;
        if (reader.numPages !== 2) throw new Error('Il PDF deve contenere due pagine.');
        const scans = await readScans(reader, { pages: [1, 2], language: 'ita', signal, progress() {} });
        if (scans.some(scan => scan.existing)) throw new Error('Testo già presente prima del riconoscimento.');
        const pages = scans.map(({ text, confidence, angle }) => ({ text, confidence, angle }));
        return { pdfBytes: blob.size, conversionMs, ocrMs: ms(started), pages };
      } finally { await task.destroy(); }
    }
    return {
      generationMs, sources, images: await recognize(standard, imagesMs),
      scanner: { ...await recognize(pdf, scanMs), preparationMs },
    };
  });
  assert.deepEqual(rejected, [], 'Richieste non consentite o errori nel browser.');
  console.log(JSON.stringify({
    engine: browserName, version: browser.version(), os: [process.platform, release(), process.arch].join(' '),
    ...samples, images: summarize(images), scanner: summarize(scanner),
  }, null, 2));
} finally {
  await browser?.close();
  await new Promise(resolve => site.server.close(resolve));
}
