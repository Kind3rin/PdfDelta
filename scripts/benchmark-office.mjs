// Make ten synthetic documents from the three local demos. Do not fetch
// documents or depend on an installation of Microsoft Office.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import JSZip from '../vendor/jszip.min.js';
import PDFLib from '../vendor/pdf-lib.min.js';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium, devices } = await import('@playwright/test');

async function fixtures(page) {
  const sources = await page.evaluate(async () => {
    const { officeExample } = await import(new URL('./office-examples.mjs', document.getElementById('entry').src).href);
    const examples = [];
    for (const ext of ['docx', 'xlsx', 'pptx']) {
      const file = await officeExample(ext, new AbortController().signal);
      examples.push({ ext, type: file.type, data: [...new Uint8Array(await file.arrayBuffer())] });
    }
    return examples;
  });
  const targets = [
    ['word/document.xml', 'Preventivo'],
    ['xl/workbook.xml', 'Preventivo Forma'],
    ['ppt/slides/slide1.xml', 'Festival Forma'],
  ];
  const files = [];
  for (let i = 0; i < 10; i++) {
    const { data, type, ext } = sources[i % sources.length];
    const [path, title] = targets[i % sources.length];
    const archive = await JSZip.loadAsync(Uint8Array.from(data));
    const xml = await archive.file(path).async('string');
    assert.ok(xml.includes(title));
    const label = 'Forma ' + String(i + 1).padStart(2, '0');
    archive.file(path, xml.replaceAll(title, label));
    const buffer = await archive.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    files.push({ label, input: { name: label + '.' + ext, mimeType: type, buffer }, pages: ext === 'pptx' ? 2 : 1 });
  }
  return files;
}

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  return readFile(await file.path());
}

async function inspect(page, bytes) {
  return page.evaluate(async input => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(input), owner: 'workspace' });
    const output = [];
    try {
      const pdf = await task.promise;
      for (let n = 1; n <= pdf.numPages; n++) {
        const sheet = await pdf.getPage(n);
        const text = (await sheet.getTextContent()).items.map(item => item.str).join(' ').replace(/\s+/g, ' ');
        output.push({ text, view: sheet.view });
      }
    } finally { await task.destroy(); }
    return output;
  }, [...bytes]);
}

async function check(browser, base, profile, name) {
  const ctx = await browser.newContext({ ...profile, serviceWorkers: 'block', acceptDownloads: true });
  const errors = [];
  ctx.on('request', request => {
    if (/^https?:/.test(request.url()) && (request.method() !== 'GET' || !request.url().startsWith(base))) {
      errors.push(request.url());
    }
  });
  try {
    const page = await ctx.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.waitForSelector('#homeUpload');
    const files = await fixtures(page);
    const start = performance.now();
    await page.locator('#wsFiles').setInputFiles(files.map(f => f.input));
    await page.waitForFunction(() => document.getElementById('officeSummary')?.textContent.includes('10 di 10'));
    const bytes = await download(page, '#officeSave');
    const ms = Math.round(performance.now() - start);
    const archive = await JSZip.loadAsync(bytes, { checkCRC32: true });
    assert.deepEqual(Object.keys(archive.files), files.map(f => f.label + '.pdf'));
    const expected = [];
    for (const { label, pages, input } of files) {
      const data = await archive.file(label + '.pdf').async('nodebuffer');
      assert.equal((await PDFLib.PDFDocument.load(data)).getPageCount(), pages);
      const content = await inspect(page, data);
      assert.ok(content[0].text.includes(label), label);
      if (input.name.endsWith('.xlsx')) {
        assert.match(content[0].text, /4\.990,00/);
        assert.doesNotMatch(content[0].text, /Nota interna/);
      } else if (input.name.endsWith('.docx')) {
        assert.match(content[0].text, /Pagina\s*1\s*di\s*1/);
      } else {
        assert.match(content[1].text, /Ore per settimana/);
        assert.match(content[1].text, /S1 S2 S3 S4 S5 S6/);
      }
      expected.push(...content);
    }
    const mergeStart = performance.now();
    const direct = await download(page, '#officeJoin');
    const delay = Math.round(performance.now() - mergeStart);
    assert.deepEqual(await inspect(page, direct), expected);
    await page.click('#officeOpen');
    const joined = await download(page, '#wsExport');
    assert.equal(expected.length, 13);
    assert.deepEqual(await inspect(page, joined), expected);
    assert.deepEqual(errors, []);
    console.log(name, '· 10 PDF nello ZIP in', ms, 'ms ·', bytes.length, 'byte · 13 pagine unite in ordine in', delay, 'ms');
  } finally { await ctx.close(); }
}

const browser = await chromium.launch();
const { server, origin } = await verification.startStaticServer();
try {
  const base = new URL(process.env.PDFDELTA_TEST_URL || origin);
  base.search = '';
  console.log('Chromium', browser.version(), base.href);
  await check(browser, base.href, { viewport: { width: 1440, height: 1000 } }, 'Desktop');
  await check(browser, base.href, devices['Pixel 7'], 'Pixel 7 simulato');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
