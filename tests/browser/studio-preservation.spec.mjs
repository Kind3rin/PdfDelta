import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import local from '../../verify-local.js';
import PDFLib from '../../vendor/pdf-lib.min.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });

async function fixture(name, signed = false) {
  const { PDFDocument, PDFName, PDFHexString } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle(name);
  doc.setAuthor('Studio Forma');
  doc.setModificationDate(new Date('2025-01-02T03:04:05Z'));
  const sheet = doc.addPage([420, 560]);
  sheet.setCropBox(10, 15, 390, 510);
  sheet.drawText('Documento originale', { x: 45, y: 460, size: 14 });
  const field = doc.getForm().createTextField('referente');
  field.setText('Rossi');
  field.addToPage(sheet, { x: 35, y: 120, width: 185, height: 24 });
  await doc.attach(new TextEncoder().encode('Nota interna'), 'nota.txt');
  const outline = doc.context.obj({ Type: 'Outlines', Count: 1 });
  const parent = doc.context.register(outline);
  const entry = doc.context.register(doc.context.obj({
    Parent: parent, Title: PDFHexString.fromText('Preventivo'), Dest: [sheet.ref, 'Fit'],
  }));
  outline.set(PDFName.of('First'), entry);
  outline.set(PDFName.of('Last'), entry);
  doc.catalog.set(PDFName.of('Outlines'), parent);
  if (signed) doc.catalog.set(PDFName.of('Perms'), doc.context.obj({
    DocMDP: { Type: 'Sig', ByteRange: [0, 100, 120, 400] },
  }));
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function upload(page, file) {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.locator('#wsFiles').setInputFiles(file);
}

async function annotate(page) {
  await expect(page.locator('#studioSheet[aria-busy=false]')).toBeVisible();
  await page.locator('#studio [data-pen=text]').click();
  await page.locator('#studioSheet').click({ position: { x: 50, y: 120 } });
  await page.locator('#studioTextInput').fill('Approvato');
  await page.locator('#studioTextInput').press('Enter');
  await expect(page.locator('#wsUndo')).toBeEnabled();
}

async function download(page, selector = '#wsExport') {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) };
}

async function checkContents(page, buffer) {
  const doc = await PDFLib.PDFDocument.load(buffer, { updateMetadata: false });
  expect(doc.getTitle()).toBe('Ordine.pdf');
  expect(doc.getAuthor()).toBe('Studio Forma');
  expect(doc.getForm().getTextField('referente').getText()).toBe('Rossi');
  expect(doc.getPage(0).getCropBox()).toEqual({ x: 10, y: 15, width: 390, height: 510 });
  const actual = await page.evaluate(async data => {
    const task = pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const sheet = await reader.getPage(1);
      return {
        attachments: [...(await reader.getAttachments()).keys()],
        note: new TextDecoder().decode(await reader.getAttachmentContent('nota.txt')),
        outline: (await reader.getOutline()).map(entry => entry.title),
        text: (await sheet.getTextContent()).items.map(item => item.str).join(' '),
      };
    } finally { await task.destroy(); }
  }, [...buffer]);
  expect(actual.attachments).toEqual(['nota.txt']);
  expect(actual.note).toBe('Nota interna');
  expect(actual.outline).toEqual(['Preventivo']);
  expect(actual.text).toContain('Documento originale');
  expect(actual.text).toContain('Approvato');
  return doc;
}

test('a direct mark and a turn preserve the original catalog, and undo restores the exact source', async ({ page }) => {
  const original = await fixture('Ordine.pdf');
  await upload(page, original);
  await annotate(page);
  if (await page.locator('#studioRotate').isVisible()) await page.locator('#studioRotate').click();
  else {
    await page.locator('#studioMenu').click();
    await page.locator('#studioMore').getByText('Ruota di 90°').click();
  }
  const saved = await download(page);
  expect(saved.name).toBe(original.name);
  const doc = await checkContents(page, saved.buffer);
  expect(doc.getPage(0).getRotation().angle).toBe(90);
  expect(doc.getModificationDate().toISOString()).toBe('2025-01-02T03:04:05.000Z');
  await page.locator('#wsUndo').click();
  await page.locator('#wsUndo').click();
  expect((await download(page)).buffer.equals(original.buffer)).toBe(true);
});

test('a renamed file keeps its marks and catalog through a tool, a replacement and undo', async ({ page }) => {
  await upload(page, await fixture('Ordine.pdf'));
  await annotate(page);
  await page.locator('#wsRename').click();
  await page.locator('#wsFilename').fill('Conferma');
  await page.locator('#wsFilename').press('Enter');
  await page.locator('#studioTools').click();
  await page.locator('#toolSearch').fill('filigrana');
  await page.locator('[data-tool="watermark"] strong').click();
  await page.locator('[data-option="text"]').fill('VISTO');
  await page.locator('#runTool').click();
  await expect(page.locator('#wsTitle')).toHaveText('Conferma-filigrana.pdf');
  const result = await download(page);
  expect(result.name).toBe('Conferma-filigrana.pdf');
  await checkContents(page, result.buffer);
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsTitle')).toHaveText('Conferma.pdf');
  await page.locator('#studioOpen').click();
  await page.locator('#studioFileInput').setInputFiles({
    name: 'guasto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a PDF'),
  });
  await expect(page.locator('#wsErrorMessage')).toContainText('non contiene');
  await expect(page.locator('#wsTitle')).toHaveText('Conferma.pdf');
  const replacement = await fixture('Listino.pdf');
  await page.locator('#studioFileInput').setInputFiles(replacement);
  await expect(page.locator('#wsTitle')).toHaveText(replacement.name);
  const fresh = await download(page);
  expect(fresh.name).toBe(replacement.name);
  expect(fresh.buffer.equals(replacement.buffer)).toBe(true);
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsTitle')).toHaveText('Conferma.pdf');
  await checkContents(page, (await download(page)).buffer);
  await page.locator('#wsRedo').click();
  await expect(page.locator('#wsTitle')).toHaveText(replacement.name);
});

test('a signature dictionary prevents rewriting and the untouched file can still be saved', async ({ page }) => {
  const signed = await fixture('Contratto.pdf', true);
  const downloads = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await upload(page, signed);
  await annotate(page);
  await page.locator('#wsExport').click();
  await expect(page.locator('#wsErrorMessage')).toContainText('Firma digitale');
  expect(downloads).toEqual([]);
  await page.locator('#wsUndo').click();
  expect((await download(page)).buffer.equals(signed.buffer)).toBe(true);
});

test('a mark on a password-opened document still requires an explicit export choice', async ({ page }) => {
  const password = 'Prova-locale-2026';
  await upload(page, await fixture('Ordine.pdf'));
  await page.locator('#wsOtherFormats').click();
  await page.locator('[data-export-tool="protect"]').click();
  await page.locator('#protectPassword').fill(password);
  await page.locator('#protectConfirm').fill(password);
  const encrypted = await download(page, '#protectSubmit');
  await upload(page, { ...encrypted, mimeType: 'application/pdf' });
  await page.locator('#passwordInput').fill(password);
  await page.locator('#passwordConfirm').click();
  await annotate(page);
  await page.locator('#wsExport').click();
  await page.locator('#saveCancel').click();
  await expect(page.locator('#wsUndo')).toBeEnabled();
  await page.locator('#wsExport').click();
  await checkContents(page, (await download(page, '#savePlain')).buffer);
});
