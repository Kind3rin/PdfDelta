import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import JSZip from '../../vendor/jszip.min.js';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => {
  await new Promise(resolve => {
    site.server.close(resolve);
    site.server.closeAllConnections();
  });
});
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function input(name, pages = 1) {
  const pdf = await PDFLib.PDFDocument.create();
  pdf.setAuthor('Autore privato');
  pdf.setTitle('Titolo privato');
  for (let n = 0; n < pages; n++) {
    const page = pdf.addPage([340, 580]);
    page.setCropBox(10, 20, 320, 540);
    page.setRotation(PDFLib.degrees(90 * (n % 4)));
    page.drawText('Prova ' + (n + 1), { x: 65, y: 380, size: 15 });
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  return readFile(await file.path());
}

test('batch skips failures, supports retry and produces a ZIP with distinct cleaned PDFs', async ({ page }) => {
  const network = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== new URL(page.url()).origin && /^https?:/.test(request.url())) network.push(request.url());
  });
  const doc = await input('riservato.pdf');
  await page.locator('#homeWorkflow').click();
  await page.locator('#wfFiles').setInputFiles([
    doc, { name: 'errore.pdf', mimeType: 'application/pdf', buffer: Buffer.from('broken') }, doc,
  ]);
  await page.locator('#wfRun').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(2);
  await expect(page.locator('#wfQueue [data-state="failed"]')).toHaveCount(1);
  await page.locator('#wfQueue [data-retry]').click();
  await expect(page.locator('#wfNotice')).toContainText('1 errore');
  const zip = await JSZip.loadAsync(await download(page, '#wfZip'));
  const keys = Object.keys(zip.files);
  expect(keys).toEqual(['riservato-elaborato.pdf', 'riservato-elaborato-2.pdf']);
  for (const name of keys) {
    const pdf = await PDFLib.PDFDocument.load(await zip.file(name).async('uint8array'), { updateMetadata: false });
    expect(pdf.getTitle()).toBeUndefined();
    expect(pdf.getAuthor()).toBeUndefined();
    expect(pdf.getPageCount()).toBe(1);
  }
  expect((await PDFLib.PDFDocument.load(doc.buffer)).getAuthor()).toBe('Autore privato');
  expect(network).toEqual([]);
  expect(await page.locator('#workflow').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('named model stays in memory, exports no file data, rejects unknown keys and reimports', async ({ page }) => {
  await page.locator('#homeWorkflow').click();
  await page.locator('#wfFiles').setInputFiles(await input('privato.pdf'));
  await page.locator('#wfStep').selectOption('rotate');
  await page.locator('[data-step="rotate"] select').selectOption('270');
  await page.locator('[data-step="rotate"] .wf-up').click();
  await page.locator('#wfManage summary').click();
  await page.locator('#wfName').fill('Invio in orizzontale');
  const recipe = JSON.parse((await download(page, '#wfExport')).toString());
  expect(recipe.steps[1]).toEqual({ type: 'rotate', value: '270' });
  expect(JSON.stringify(recipe)).not.toContain('privato');
  await page.locator('#wfSave').click();
  await expect(page.locator('#wfNotice')).toContainText('in memoria');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.locator('#workflow .dialog-close').click();
  await expect(page.locator('#workflow')).toHaveCount(0);
  await page.locator('#homeWorkflow').click();
  await page.locator('#wfPreset').selectOption('3');
  await expect(page.locator('[data-step="rotate"] select')).toHaveValue('270');
  await expect(page.locator('#wfQueue li')).toHaveCount(0);
  await page.reload();
  await page.locator('#homeWorkflow').click();
  await expect(page.locator('#wfPreset option[value="3"]')).toHaveCount(0);
  await expect(page.locator('#wfPreset')).not.toContainText(recipe.name);
  const importJson = data => page.locator('#wfJson').setInputFiles({
    name: 'recipe.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
  await importJson({ ...recipe, files: ['documento.pdf'] });
  await expect(page.locator('#wfNotice')).toContainText('non valido');
  await importJson(recipe);
  await expect(page.locator('#wfNotice')).toContainText('importato');
  await expect(page.locator('[data-step="rotate"] select')).toHaveValue('270');
});

test('A4, watermark, numbering and rotation produce readable pages and apply to the workspace', async ({ page }) => {
  await page.locator('#wsFiles').setInputFiles(await input('lavoro.pdf', 4));
  await page.locator('#studioPages').click();
  await page.locator('#quickWorkflow').click();
  await expect(page.locator('#wfQueue li')).toHaveCount(1);
  await page.locator('#wfPreset').selectOption('1');
  await page.locator('#wfStep').selectOption('watermark');
  await page.locator('[data-step="watermark"] input').fill('BOZZA');
  await page.locator('#wfStep').selectOption('rotate');
  await page.locator('#wfRun').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(1);
  const bytes = await download(page, '#wfQueue [data-download]');
  const pdf = await PDFLib.PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(4);
  expect(pdf.getPages().map(p => p.getRotation().angle)).toEqual([90, 90, 90, 90]);
  for (const [i, sheet] of pdf.getPages().entries()) {
    expect(sheet.getWidth()).toBeCloseTo(PDFLib.PageSizes.A4[i % 2]);
  }
  const texts = await page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const result = [];
      for (let i = 1; i <= reader.numPages; i++) {
        const content = await (await reader.getPage(i)).getTextContent();
        result.push(content.items.map(item => item.str).join(' '));
      }
      return result;
    } finally { await task.destroy(); }
  }, [...bytes]);
  for (const [i, text] of texts.entries()) {
    expect(text).toContain('BOZZA');
    expect(text).toContain('Prova ' + (i + 1));
    expect(text).toContain((i + 1) + ' / 4');
  }
  // Naming an unchanged recipe must not discard a completed output.
  await page.locator('#wfManage summary').click();
  await page.locator('#wfName').fill('Modello di stampa');
  await page.locator('#wfSave').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(1);
  await page.locator('#wfQueue [data-apply]').click();
  await expect(page.locator('#workflow')).toHaveCount(0);
  await expect(page.locator('#wsTitle')).toContainText('elaborato.pdf');
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList [aria-current="step"] strong')).toHaveText('Automazioni');
  await page.locator('#versionsClose').click();
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsTitle')).toHaveText('lavoro.pdf');
});

test('drag and drop isolates blocked forms and signatures without touching the workspace', async ({ page }) => {
  await page.locator('#homeWorkflow').click();
  await page.locator('#wfPreset').selectOption('1');
  await page.locator('#wfAdd').evaluate(async target => {
    const dataTransfer = new DataTransfer();
    const { PDFDocument } = window.PDFLib;
    for (const name of ['modulo', 'firma', 'semplice']) {
      const doc = await PDFDocument.create();
      const page = doc.addPage([340, 580]);
      if (name === 'modulo') doc.getForm().createTextField('nome').addToPage(page);
      if (name === 'firma') doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 100, 300, 500] }));
      dataTransfer.items.add(new File([await doc.save()], name + '.pdf', { type: 'application/pdf' }));
    }
    // The test marker only exercises detection. It is not a real digital signature.
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: dataTransfer });
    target.dispatchEvent(drop);
  });
  await expect(page.locator('#wfQueue li')).toHaveCount(3);
  await page.locator('#wfRun').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(1);
  await expect(page.locator('#wfQueue [data-state="failed"]')).toHaveCount(2);
  await expect(page.locator('#wfQueue')).toContainText('Firma digitale');
  await expect(page.locator('#wfQueue')).toContainText('appiattisci');
  await page.locator('#workflow .dialog-close').click();
  await expect(page.locator('#toolHome')).toBeVisible();
  await expect(page.locator('[data-page]')).toHaveCount(0);
});

test('a batch from the workspace keeps the edits and the files separate, then releases the reader', async ({ page }) => {
  const files = await Promise.all(['Uno', 'Due', 'Tre', 'Quattro'].map(name => input(name + '.pdf')));
  await page.locator('#wsFiles').setInputFiles(files);
  await expect(page.locator('[data-page]')).toHaveCount(4);
  await expect(page.locator('#wsExport')).toBeEnabled();
  await expect(page.locator('.flow-files')).toHaveJSProperty('open', false);
  await page.locator('[data-page]').nth(2).click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('#quickWorkflow').click();
  await expect(page.locator('#wfQueue li')).toHaveCount(4);
  await page.locator('#wfRun').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(4);
  const zip = await JSZip.loadAsync(await download(page, '#wfZip'), { checkCRC32: true });
  for (const [i, file] of files.entries()) {
    const entry = zip.file(file.name.replace('.pdf', '-elaborato.pdf'));
    const doc = await PDFLib.PDFDocument.load(await entry.async('uint8array'));
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getPage(0).getRotation().angle).toBe(i === 2 ? 90 : 0);
  }
  await page.locator('#workflow .dialog-close').click();
  await page.locator('.flow-files > summary').click();
  await page.locator('#clearQueue').click();
  await expect(page.locator('#homeUpload')).toBeVisible();
  await page.locator('#wsFiles').setInputFiles(files[0]);
  await page.locator('#studioPages').click();
  await expect(page.locator('[data-page]:not([data-loading]) canvas')).toHaveCount(1);
  await expect(page.locator('#wsTitle')).toHaveText('Uno.pdf');
});

test('cancellation discards only the in-flight output and supports retry', async ({ page }) => {
  await page.locator('#homeWorkflow').click();
  await page.locator('#wfFiles').setInputFiles(await input('relazione.pdf', 16));
  await page.locator('#wfPreset').selectOption('1');
  await page.evaluate(() => {
    document.getElementById('wfRun').click();
    document.getElementById('wfCancel').click();
  });
  await expect(page.locator('#wfQueue [data-state="stopped"]')).toHaveCount(1);
  await expect(page.locator('#wfZip')).toBeHidden();
  await page.locator('#wfQueue [data-retry]').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(1);
  const pdf = await PDFLib.PDFDocument.load(await download(page, '#wfQueue [data-download]'));
  expect(pdf.getPageCount()).toBe(16);
});

test('batch image compression can stop a stalled reader and share one new worker on retry', async ({ page }) => {
  const image = await page.evaluate(() => {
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
    return canvas.toDataURL();
  });
  const pdf = await PDFLib.PDFDocument.create();
  const png = await pdf.embedPng(image);
  pdf.addPage([300, 200]).drawImage(png, { width: 300, height: 200 });
  const buffer = Buffer.from(await pdf.save());
  const files = ['A', 'B', 'C'].map(name => ({ name: name + '.pdf', mimeType: 'application/pdf', buffer }));
  let release, requests = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/pdf.worker.min.mjs', async route => {
    requests++;
    await gate;
    await route.continue();
  });
  await page.locator('#homeWorkflow').click();
  await page.locator('#wfFiles').setInputFiles(files);
  try {
    await page.locator('#wfRun').click();
    await expect.poll(() => requests).toBe(1);
    await page.locator('#wfCancel').click();
    await expect(page.locator('#wfQueue [data-state="stopped"]')).toHaveCount(1);
    await expect(page.locator('#wfZip')).toBeHidden();
  } finally { release(); }
  await page.locator('#wfRun').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(files.length);
  const zip = await JSZip.loadAsync(await download(page, '#wfZip'), { checkCRC32: true });
  expect(Object.keys(zip.files)).toHaveLength(files.length);
  for (const entry of Object.values(zip.files)) {
    const result = await entry.async('uint8array');
    expect(result.length).toBeLessThan(buffer.length);
    expect((await PDFLib.PDFDocument.load(result)).getPageCount()).toBe(1);
  }
  expect(requests).toBe(2);
});
