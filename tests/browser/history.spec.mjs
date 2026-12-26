import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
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

async function open(page, name = 'Progetto.pdf', widths = [280, 320, 360]) {
  const pdf = await PDFLib.PDFDocument.create();
  pdf.setTitle(name);
  for (const width of widths) {
    pdf.addPage([width, 500]).drawText('Tavola ' + width, { x: 30, y: 440, size: 20 });
  }
  const buffer = Buffer.from(await pdf.save());
  await page.locator('#wsFiles').setInputFiles({ name, buffer, mimeType: 'application/pdf' });
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsTitle')).toHaveText(name);
  await expect(page.locator('#wsHistory')).toBeEnabled();
  return buffer;
}

async function edits(page) {
  await page.locator('[data-page]').nth(1).click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('[data-edit="duplicate"]').click();
  await expect(page.locator('[data-page]')).toHaveCount(4);
}

async function download(page, selector = '#wsExport') {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  const bytes = await readFile(await file.path());
  const pdf = await PDFLib.PDFDocument.load(bytes);
  const sheets = pdf.getPages().map(sheet => [sheet.getWidth(), sheet.getRotation().angle]);
  return { bytes, sheets, name: file.suggestedFilename() };
}

test('browse and download the original and a rotated revision without changing the open PDF', async ({ page }, info) => {
  const original = await open(page);
  await edits(page);
  const trigger = page.getByRole('button', { name: 'Cronologia delle modifiche' });
  if (info.project.use.hasTouch) await trigger.tap();
  else await trigger.click();
  const dialog = page.locator('#wsHistoryDialog');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#versionsInfo')).toContainText('3 versioni');
  await expect(page.locator('#versionsList strong')).toHaveText(['Pagina duplicata', 'Pagina ruotata', 'Documento originale']);
  await expect(page.locator('#versionRestore')).toBeDisabled();
  await expect(page.locator('#versionPage')).toHaveText('3 / 4');
  const current = page.locator('[data-version="2"]');
  await expect(current).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-version="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(current).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('#versionPage')).toHaveText('2 / 3');
  const preview = page.locator('#versionPaper canvas');
  await expect(preview).toBeVisible();
  expect(await preview.evaluate(c => c.width > c.height)).toBe(true);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.clientWidth <= innerWidth)).toBe(true);
  await info.attach('cronologia', { body: await page.screenshot(), contentType: 'image/png' });

  await page.keyboard.press('End');
  await expect(page.locator('[data-version="0"]')).toBeFocused();
  await expect(page.locator('#versionPrev')).toBeDisabled();
  await page.locator('#versionNext').click();
  await expect(page.locator('#versionPage')).toHaveText('2 / 3');
  await expect(preview).toBeVisible();
  expect(await preview.evaluate(c => c.width < c.height)).toBe(true);
  const first = await download(page, '#versionDownload');
  expect(first.bytes.equals(original)).toBe(true);
  await expect(dialog).toBeHidden();
  await expect(preview).toHaveCount(0);

  await trigger.click();
  await expect(current).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-version="1"]').click();
  const rotated = await download(page, '#versionDownload');
  expect(rotated.sheets).toEqual([[280, 0], [320, 90], [360, 0]]);
  expect(rotated.name).not.toEqual(first.name);
  await expect(page.locator('#wsRedo')).toBeDisabled();
  await expect(page.locator('[data-page][aria-pressed="true"]')).toHaveCount(1);
  expect((await download(page)).sheets).toEqual([[280, 0], [320, 90], [320, 90], [360, 0]]);
});

test('restore keeps redo through a failed import and drops it only when a new page edit succeeds', async ({ page }) => {
  const original = await open(page);
  await edits(page);
  await page.locator('#wsHistory').click();
  await page.locator('[data-version="0"]').click();
  await page.locator('#versionRestore').click();
  await expect(page.locator('#wsUndo')).toBeDisabled();
  await expect(page.locator('[data-page][aria-pressed="true"]')).toHaveCount(0);
  expect((await download(page)).bytes.equals(original)).toBe(true);

  await page.locator('#wsFiles').setInputFiles({ name: 'corrotto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('broken') });
  await expect(page.locator('#wsError')).toBeVisible();
  await page.locator('#wsRedo').click();
  await expect(page.locator('#wsError')).toBeHidden();
  await expect(page.locator('#wsRedo')).toBeEnabled();
  expect((await download(page)).sheets).toEqual([[280, 0], [320, 90], [360, 0]]);
  await page.locator('[data-page]').last().click();
  await page.locator('[data-edit="remove"]').click();
  await expect(page.locator('#wsRedo')).toBeDisabled();
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList strong')).toHaveText(['Pagina rimossa', 'Pagina ruotata', 'Documento originale']);
  await expect(page.locator('#versionPage')).toHaveText('2 / 2');
  await expect(page.locator('#versionNext')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('#wsHistoryDialog')).toBeHidden();
  expect((await download(page)).sheets).toEqual([[280, 0], [320, 90]]);
});

test('discard keeps the applied PDF in use, even when previewing another version, and clearing files resets history', async ({ page }) => {
  const original = await open(page, 'Bozza.pdf', [320]);
  await page.locator('#flowAllTools').click();
  await page.locator('#toolSearch').fill('filigrana');
  await page.locator('[data-tool="watermark"] strong').click();
  await page.locator('[data-option="text"]').fill('APPROVATO');
  await page.locator('#runTool').click();
  await expect(page.locator('#wsTitle')).toHaveText('Bozza-filigrana.pdf');
  const stamped = await download(page);
  const text = await page.evaluate(async data => {
    const task = pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const content = await (await pdf.getPage(1)).getTextContent();
      return content.items.map(item => item.str).join(' ');
    } finally { await task.destroy(); }
  }, [...stamped.bytes]);
  expect(text).toContain('APPROVATO');

  await page.locator('[data-page]').click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('#wsUndo').click();
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList strong')).toHaveText(['Pagina ruotata', 'Filigrana', 'Documento originale']);
  await page.locator('[data-version="0"]').click();
  expect((await download(page, '#versionDownload')).bytes.equals(original)).toBe(true);
  await page.locator('#wsHistory').click();
  await page.locator('[data-version="0"]').click();
  await page.locator('#versionsClear').click();
  await expect(page.locator('#versionsConfirm')).toBeVisible();
  await page.locator('#versionsKeep').click();
  await expect(page.locator('#versionsConfirm')).toBeHidden();
  await expect(page.locator('[data-version]')).toHaveCount(3);
  await expect(page.locator('[data-version="1"]')).toHaveAttribute('aria-current', 'step');
  await page.locator('#versionsClear').click();
  await page.locator('#versionsDiscard').click();
  await expect(page.locator('#wsHistoryDialog')).toBeHidden();
  await expect(page.locator('#wsUndo')).toBeDisabled();
  await expect(page.locator('#wsRedo')).toBeDisabled();
  expect((await download(page)).bytes.equals(stamped.bytes)).toBe(true);
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList strong')).toHaveText(['Documento attuale']);
  await expect(page.locator('#versionsClear')).toBeDisabled();
  await expect(page.locator('#versionPaper canvas')).toBeVisible();
  await page.locator('#versionsClose').click();

  await page.locator('.flow-files > summary').click();
  await page.locator('#clearQueue').click();
  await expect(page.locator('#homeUpload')).toBeVisible();
  await expect(page.locator('[data-page]')).toHaveCount(0);
  await open(page, 'Nuovo.pdf', [420, 470]);
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList strong')).toHaveText(['Documento originale']);
  await expect(page.locator('#versionPaper canvas')).toHaveAttribute('aria-label', /Nuovo\.pdf/);
  await expect(page.locator('#versionRestore')).toBeDisabled();
});
