import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import verification from '../../verify-local.js';
import JSZip from '../../vendor/jszip.min.js';
import PDFLib from '../../vendor/pdf-lib.min.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
const start = () => new URL(process.env.PDFDELTA_TEST_URL || site.origin);

async function visit(page, demo) {
  const url = start();
  if (demo) url.searchParams.set('demo', demo);
  await page.goto(url.href);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
}
async function download(page, selector, name) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  expect(file.suggestedFilename()).toBe(name);
  return readFile(await file.path());
}
async function paragraphs(name, lines = ['Prova']) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    lines.map(text => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>').join('') + '</w:body></w:document>');
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }) };
}

async function extract(page, buffer) {
  return page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await task.promise, text = [];
      for (let n = 1; n <= reader.numPages; n++) {
        const p = await reader.getPage(n);
        text.push((await p.getTextContent()).items.map(item => item.str).join(' ').replace(/\s+/g, ' '));
      }
      return text;
    } finally { await task.destroy(); }
  }, [...buffer]);
}

test('Word, Excel and PowerPoint can all be reviewed, downloaded separately and joined', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:/.test(url.protocol) && (url.origin !== start().origin || request.method() !== 'GET')) errors.push(url.href);
  });
  await visit(page, 'office');
  const dialog = page.locator('#officeDialog');
  await expect(page.locator('#officeSummary')).toContainText('3 di 3', { timeout: 30000 });
  await expect(page.locator('#officeSheet canvas')).toBeVisible();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.locator('#officeZoom').click();
  await expect(page.locator('#officeZoom')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#officeList button').nth(1).click();
  await page.locator('#officeLayout').selectOption('landscape');
  const excel = await download(page, '#officeSingle', 'Calcolo-Forma.pdf');
  const sheet = (await PDFLib.PDFDocument.load(excel)).getPage(0);
  expect(sheet.getWidth()).toBeGreaterThan(sheet.getHeight());
  expect((await extract(page, excel))[0]).toContain('4.990,00');
  await page.locator('#officeList button').last().click();
  await expect(page.locator('#officeNumber')).toHaveText('1 / 2');
  await page.locator('#officeZoom').click();
  await expect(page.locator('#officeSheet canvas')).toBeVisible();
  const top = await page.locator('#officeSheet canvas').evaluate(canvas =>
    canvas.getBoundingClientRect().top - document.getElementById('officeViewport').getBoundingClientRect().top);
  expect(top).toBeLessThan(30);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(page.locator('#officeSingle')).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('#officeSave')).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize(viewport);
  await page.locator('#officeNext').click();
  await expect(page.locator('#officeNumber')).toHaveText('2 / 2');
  await expect(page.locator('#officeSheet canvas')).toBeVisible();
  const zip = await JSZip.loadAsync(await download(page, '#officeSave', 'Documenti-Office.zip'), { checkCRC32: true });
  expect(Object.keys(zip.files)).toEqual(['Proposta-Forma.pdf', 'Calcolo-Forma.pdf', 'Presentazione-Forma.pdf']);
  const pages = [];
  for (const item of Object.values(zip.files)) pages.push(...await extract(page, await item.async('uint8array')));
  expect(pages).toHaveLength(4);
  expect(pages[0]).toContain('Preventivo');
  expect(pages[0]).toMatch(/Pagina\s*1\s*di\s*1/);
  expect(pages[1]).toContain('4.990,00');
  expect(pages[1]).not.toContain('Nota interna');
  expect(pages[2]).toContain('Festival Forma');
  expect(pages[3]).toContain('Il programma');
  expect(pages[3]).toContain('Ore per settimana');
  expect(await extract(page, await download(page, '#officeJoin', 'Documenti-uniti.pdf'))).toEqual(pages);
  await page.locator('#officeOpen').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#wsMerge li')).toHaveCount(3);
  const merged = await download(page, '#wsExport', 'Documenti-uniti.pdf');
  expect(await extract(page, merged)).toEqual(pages);
  expect(errors).toEqual([]);
});

test('print area, order and excluded pages agree across separate files, ZIP, merge and editor', async ({ page }) => {
  await visit(page, 'office');
  await expect(page.locator('#officeSummary')).toContainText('4 pagine', { timeout: 30000 });
  const rows = page.locator('#officeList button');
  await rows.nth(1).click();
  const area = page.locator('#officeArea');
  await expect(area).toHaveValue('print');
  await area.selectOption('all');
  await expect(page.locator('#officeAreaHint')).toContainText('fuori');
  const full = await extract(page, await download(page, '#officeSingle', 'Calcolo-Forma.pdf'));
  expect(full[0]).toContain('Nota interna');
  await area.selectOption('print');
  await expect(page.locator('#officeSheet canvas')).toBeVisible();
  await rows.last().click();
  await expect(page.locator('#officeNumber')).toHaveText('1 / 2');
  await page.locator('#officeInclude').uncheck();
  await expect(page.locator('#officeSummary')).toContainText('3 pagine');
  await page.locator('#officeNext').click();
  await expect(page.locator('#officeInclude')).toBeChecked();
  await page.locator('#officeInclude').click();
  await expect(page.locator('#officeReport')).toContainText('almeno una pagina');
  await page.locator('#officeRestore').click();
  await expect(page.locator('#officeSummary')).toContainText('4 pagine');
  await page.locator('#officePrevious').click();
  await expect(page.locator('#officeNumber')).toHaveText('1 / 2');
  await page.locator('#officeInclude').uncheck();
  await page.locator('#officeEarlier').click();
  await page.locator('#officeEarlier').click();
  await expect(page.locator('#officeEarlier')).toBeDisabled();
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.first()).toContainText('1 di 2');
  const slides = await extract(page, await download(page, '#officeSingle', 'Presentazione-Forma.pdf'));
  expect(slides).toHaveLength(1);
  expect(slides[0]).toContain('Ore per settimana');
  expect(slides[0]).not.toContain('Festival Forma');
  await rows.last().click();
  await expect(area).toHaveValue('print');
  await rows.first().click();
  await expect(page.locator('#officeInclude')).not.toBeChecked();
  const zip = await JSZip.loadAsync(await download(page, '#officeSave', 'Documenti-Office.zip'), { checkCRC32: true });
  expect(Object.keys(zip.files)).toEqual(['Presentazione-Forma.pdf', 'Proposta-Forma.pdf', 'Calcolo-Forma.pdf']);
  const pages = [];
  for (const item of Object.values(zip.files)) pages.push(...await extract(page, await item.async('uint8array')));
  expect(pages).toHaveLength(3);
  expect(pages[0]).toBe(slides[0]);
  expect(pages[1]).toContain('Preventivo');
  expect(pages[2]).toContain('4.990,00');
  expect(pages[2]).not.toContain('Nota interna');
  expect(await extract(page, await download(page, '#officeJoin', 'Documenti-uniti.pdf'))).toEqual(pages);
  await page.locator('#officeOpen').click();
  await expect(page.locator('#wsMerge li')).toHaveCount(3);
  expect(await extract(page, await download(page, '#wsExport', 'Documenti-uniti.pdf'))).toEqual(pages);
});

test('unreadable print area cannot leak the previous full Excel PDF after changing back', async ({ page }) => {
  await visit(page);
  const xml = await page.evaluate(async () => {
    const { officeExample } = await import(new URL('./office-examples.mjs', document.getElementById('entry').src).href);
    const file = await officeExample('xlsx', new AbortController().signal);
    const archive = await window.JSZip.loadAsync(file);
    const path = 'xl/workbook.xml';
    const contents = await archive.file(path).async('string');
    archive.file(path, contents.replace('$A$1:$D$7', '#REF!'));
    return [...await archive.generateAsync({ type: 'uint8array' })];
  });
  await page.locator('#wsFiles').setInputFiles([
    await paragraphs('valido.docx'),
    { name: 'dati.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(xml) },
  ]);
  const problem = page.locator('#officeProblem');
  await expect(problem).toContainText('area di stampa');
  await page.locator('#officeArea').selectOption('all');
  await expect(page.locator('#officeSummary')).toContainText('2 di 2');
  await page.locator('#officeArea').selectOption('print');
  await expect(problem).toContainText('area di stampa');
  await expect(page.locator('#officeSummary')).toContainText('1 di 2');
  await expect(page.locator('#officeSheet canvas')).toHaveCount(0);
  await expect(page.locator('#officeJoin')).toBeHidden();
  await expect(page.locator('#officeSingle')).toBeHidden();
  expect(await extract(page, await download(page, '#officeSave', 'valido.pdf'))).toEqual(['Prova']);
});

test('direct Office import appends to rotated PDF, failed files are isolated and undo restores the original', async ({ page }) => {
  await visit(page, 'proposta');
  await page.locator('#studioPages').click();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  const good = await paragraphs('riepilogo.docx', ['Riepilogo del mese', 'Totale 932,70 €']);
  const invalid = { ...good, name: 'rotto.docx', buffer: Buffer.from('not office') };
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#wsImport').click();
  await (await chooser).setFiles([invalid, good]);
  await expect(page.locator('#officeProblem')).toContainText('non valido');
  await expect(page.locator('#officeSummary')).toContainText('1 di 2');
  await page.locator('#officeRemove').click();
  await expect(page.locator('#officeList button')).toHaveCount(1);
  await page.locator('#officeOpen').click();
  await expect(page.locator('#wsMerge li')).toHaveCount(2);
  const result = await download(page, '#wsExport', 'Documenti-uniti.pdf');
  const pdf = await PDFLib.PDFDocument.load(result);
  expect(pdf.getPageCount()).toBe(4);
  expect(pdf.getPage(0).getRotation().angle).toBe(90);
  expect((await extract(page, result))[3]).toContain('Totale 932,70 €');
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsTitle')).toHaveText('Proposta-studio.pdf');
  const before = await download(page, '#wsExport', 'Proposta-studio.pdf');
  expect((await PDFLib.PDFDocument.load(before)).getPage(0).getRotation().angle).toBe(90);
});

test('same base names stay unique and closing the preview keeps the home free of documents', async ({ page }) => {
  await visit(page);
  await page.locator('[data-home-tool="office-to-pdf"]').click();
  const first = await paragraphs('Dati.docx', ['Primo prospetto']);
  const second = await paragraphs('dati.DOCX', ['Secondo prospetto']);
  await page.locator('#officeInput').setInputFiles([first, second]);
  await expect(page.locator('#officeSummary')).toContainText('2 di 2');
  const zip = await JSZip.loadAsync(await download(page, '#officeSave', 'Documenti-Office.zip'), { checkCRC32: true });
  expect(Object.keys(zip.files)).toEqual(['Dati.pdf', 'dati-2.pdf']);
  await page.keyboard.press('Escape');
  await expect(page.locator('#officeDialog')).toHaveCount(0);
  await expect(page.locator('#homeUpload')).toBeVisible();
  await expect(page.locator('[data-page]')).toHaveCount(0);
});

test('the preview can cancel a conversion and retry without an accidental download', async ({ page }) => {
  await visit(page);
  await page.locator('[data-home-tool="office-to-pdf"]').click();
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.locator('#officeCancel').evaluate(stop => {
    const observer = new MutationObserver(() => {
      if (!stop.hidden) {
        observer.disconnect();
        stop.click();
      }
    });
    observer.observe(stop, { attributes: true });
  });
  await page.locator('#officeInput').setInputFiles(await paragraphs('a.docx'));
  await expect(page.locator('#officeReport')).toContainText('annullata');
  await page.locator('#officeRetry').click();
  await expect(page.locator('#officeSave')).toBeVisible();
  expect(downloads).toBe(0);
  expect(await extract(page, await download(page, '#officeSave', 'a.pdf'))).toEqual(['Prova']);
});

test('rejects unusable packages and XML declarations, skips external targets and bounds decompression', async ({ page }) => {
  await visit(page);
  const failures = await page.evaluate(async () => {
    const { convertOffice } = await import(new URL('./office-import.mjs', document.getElementById('entry').src).href);
    const { officePackage } = await import(new URL('./office-package.mjs', document.getElementById('entry').src).href);
    const make = async changes => {
      const archive = new JSZip();
      for (const [name, text] of Object.entries({ '[Content_Types].xml': '<Types/>', ...changes })) archive.file(name, text);
      return new File([await archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })], 'esempio.docx');
    };
    const reject = async file => {
      try { await convertOffice(file); return 'ACCEPTED'; }
      catch (error) { return error.message; }
    };
    const errors = [];
    errors.push(await reject(await make({ 'word/document.xml': '<!DOCTYPE test><document/>' })));
    errors.push(await reject(await make({ 'word/vbaProject.bin': 'ignored' })));
    errors.push(await reject(await make({ 'word/document.xml': 'x'.repeat(10 * 1024 * 1024 + 1) })));
    errors.push(await reject(await make({ 'word/document.xml': '<w>'.repeat(150) + '</w>'.repeat(150) })));
    const mock = await make({ 'word/_rels/document.xml.rels': '<Relationships><Relationship Id="remote" Type="image" ' +
      'TargetMode="External" Target="https://invalid.example/photo.png"/><Relationship Id="image" Type="image" ' +
      'Target="media/a.png"/></Relationships>', 'word/media/a.png': 'image' });
    const archive = await officePackage(mock, { signal: new AbortController().signal, warn() {} });
    return { errors, entries: [...await archive.rels('word/document.xml')] };
  });
  expect(failures.errors[0]).toMatch(/non valido/);
  expect(failures.errors[1]).toMatch(/macro/);
  expect(failures.errors[2]).toMatch(/troppo complesso/);
  expect(failures.errors[3]).toMatch(/troppo complesso/);
  expect(failures.entries).toEqual([['image', 'word/media/a.png']]);
});
