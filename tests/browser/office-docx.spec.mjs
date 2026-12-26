import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from '../../vendor/jszip.min.js';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
function link(demo = '') {
  const url = new URL(process.env.PDFDELTA_TEST_URL || site.origin);
  url.searchParams.set('fbclid', 'esempio');
  if (demo) url.searchParams.set('demo', demo);
  return url.href;
}

async function download(page, name) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#runTool').click()]);
  expect(file.suggestedFilename()).toBe(name);
  return JSZip.loadAsync(await readFile(await file.path()), { checkCRC32: true });
}

async function input(name, value) {
  const pdf = await PDFLib.PDFDocument.create();
  pdf.setTitle('Non esportare questo titolo');
  const first = pdf.addPage([600, 400]);
  first.drawText(value, { x: 25, y: 272, size: 20, color: PDFLib.rgb(1, 0, 0) });
  const second = pdf.addPage([420, 300]);
  second.drawText('In verticale', { x: 40, y: 200, size: 18 });
  second.setRotation(PDFLib.degrees(90));
  const last = pdf.addPage([420, 300]);
  last.drawText('Coperto', { x: 46, y: 200, size: 16 });
  last.drawRectangle({ x: 10, y: 170, width: 300, height: 70 });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}
async function open(page, files) {
  await page.goto(link());
  await page.locator('#homeSearch').fill('Word');
  await page.locator('[data-home-tool="pdf-to-word"]').click();
  const pick = page.waitForEvent('filechooser');
  await page.locator('#flowOpen').click();
  await (await pick).setFiles(files);
  await expect(page.locator('#runTool')).toBeEnabled();
}
const documentXml = zip => zip.file('word/document.xml').async('string');

test('Word preserves mixed page sizes, rotation and editable text without copying covered words', async ({page}) => {
  await open(page, [await input('Listino.pdf', 'Caffè & tè < 5 €')]);
  const zip = await download(page, 'Listino.docx');
  const xml = await documentXml(zip);
  expect(xml.match(/<w:sectPr>/g)).toHaveLength(3);
  expect(xml).toContain('<w:pgSz w:w="12000" w:h="8000" w:orient="landscape"/>');
  expect(xml).toContain('<w:pgSz w:w="6000" w:h="8400"/>');
  expect(xml).toContain('Caffè &amp; tè &lt; 5 €');
  expect(xml).toContain('w:color w:val="FF0000"');
  expect(xml).toContain('rot="5400000"');
  expect(xml).toContain('In verticale');
  expect(xml).not.toMatch(/Coperto|Non esportare|Listino/);
  expect(xml.match(/<wps:txbx>/g)).toHaveLength(2);
  expect(zip.file(/^word\/media\/.+\.png$/)).toHaveLength(3);
  await expect(page.locator('#resultPanel')).toContainText('come immagine');
  await page.selectOption('[data-option="mode"]', 'visual');
  await page.fill('[data-option="range"]', '2');
  const image = await download(page, 'Listino.docx');
  expect(image.file(/^word\/media\//)).toHaveLength(1);
  expect(await documentXml(image)).not.toMatch(/wps:txbx|<w:t |In verticale/);
  await expect(page.locator('[data-page]')).toHaveCount(3);
});

test('the three Office demos generate real native content from the same estimate', async ({page}) => {
  const unexpected = [];
  page.on('pageerror', e => unexpected.push(e.message));
  page.on('request', r => {
    if (r.method() !== 'GET' || (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(link()).origin)) unexpected.push(r.url());
  });
  await page.goto(link('word'));
  const name = 'Preventivo-Forma.';
  const layout = await documentXml(await download(page, name + 'docx'));
  expect(layout).toContain('<wps:txbx>');
  expect(layout).toContain('Preventivo');
  await page.selectOption('[data-option="mode"]', 'flow');
  await expect(page.locator('#officeModeNote')).toContainText('nascosto');
  const text = await documentXml(await download(page, name + 'docx'));
  expect(text.match(/<w:tr>/g)).toHaveLength(7);
  expect(text.match(/Identità visiva</g)).toHaveLength(1);
  expect(text).toContain('4.990,00 €');
  expect(text).not.toMatch(/<wp:anchor|<pic:pic/);
  await page.goto(link('excel'));
  const sheet = await download(page, name + 'xlsx');
  const xml = await sheet.file('xl/worksheets/sheet1.xml').async('string');
  const total = await page.evaluate(source => {
    const cell = new DOMParser().parseFromString(source, 'application/xml').querySelector('c[r="D7"]');
    return [cell.getAttribute('t'), Number(cell.querySelector('v').textContent)];
  }, xml);
  expect(total).toEqual(['n', 4990]);
  await page.goto(link('powerpoint'));
  const slides = await download(page, name + 'pptx');
  expect(await slides.file('ppt/slides/slide1.xml').async('string')).toContain('Preventivo');
  expect(unexpected).toEqual([]);
});

test('Word ZIP keeps both documents after a page edit and filename normalization', async ({page}) => {
  await open(page, [await input('Foglio A.pdf', 'Primo'), await input('Foglio-A.pdf', 'Secondo')]);
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await expect(page.locator('#wsUndo')).toBeEnabled();
  await page.fill('[data-option="range"]', '1');
  const zip = await download(page, 'pdfdelta-docx.zip');
  expect(Object.keys(zip.files)).toEqual(['Foglio-A.docx', 'Foglio-A-2.docx']);
  for (const [i, doc] of Object.values(zip.files).entries()) {
    const xml = await documentXml(await JSZip.loadAsync(await doc.async('uint8array'), { checkCRC32: true }));
    expect(xml).toContain(i ? 'Secondo' : 'Primo');
    expect(xml).not.toContain('In verticale');
    expect(xml.includes('rot="5400000"')).toBe(!i);
  }
  await expect(page.locator('#wsUndo')).toBeEnabled();
});

test('cancelling Word leaves the source usable, with no partial download', async ({page}) => {
  await page.goto(link('word'));
  await expect(page.locator('#runTool')).toBeEnabled();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.resumeEncoding = () => encode.apply(this, args);
      HTMLCanvasElement.prototype.toBlob = encode;
    };
  });
  const downloads = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await page.locator('#runTool').click();
  await page.waitForFunction(() => !!window.resumeEncoding);
  await page.locator('#toolCancel').click();
  await page.evaluate(() => window.resumeEncoding());
  await expect(page.locator('#resultPanel')).toContainText('Operazione annullata');
  await expect(page.locator('#wsExport')).toBeEnabled();
  expect(downloads).toEqual([]);
});

test('a scan opens the local OCR from the Word recovery action without reimporting', async ({page}) => {
  const pdf = await PDFLib.PDFDocument.create();
  pdf.addPage([500, 300]).drawRectangle({ x: 20, y: 80, width: 180, height: 13 });
  await open(page, [{ name: 'Scansione.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) }]);
  await page.selectOption('[data-option="mode"]', 'flow');
  await page.locator('#runTool').click();
  const result = page.locator('#resultPanel');
  await expect(result).toContainText('Nessun testo selezionabile');
  await result.getByRole('button', { name: 'Riconosci testo (OCR)' }).click();
  await expect(page.locator('#ocrStart')).toBeEnabled();
  await expect(page.locator('#ocr .ocr-filename')).toHaveText('Scansione.pdf');
});
