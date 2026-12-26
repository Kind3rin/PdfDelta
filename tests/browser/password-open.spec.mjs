import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import createQpdfModule from '../../vendor/qpdf/qpdf.mjs';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

const password = 'Prova àccesso 270';
const ordinary = await readFile(new URL('../fixtures/pdf/ordinary.pdf', import.meta.url));
const file = (name, buffer) => ({ name, buffer, mimeType: 'application/pdf' });
let site, protectedBytes;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => {
  // Independent AES-256 input, with no restrictions, using only synthetic data.
  const qpdf = await createQpdfModule({ noInitialRun: true, print() {}, printErr() {} });
  qpdf.FS.writeFile('/original.pdf', ordinary);
  const code = qpdf.callMain(['--encrypt', '--user-password=' + password, '--owner-password=owner-test-only',
    '--bits=256', '--', '/original.pdf', '/protected.pdf']);
  expect(code).toBe(0);
  protectedBytes = Buffer.from(qpdf.FS.readFile('/protected.pdf'));
  expect(protectedBytes.includes('/Encrypt')).toBe(true);
  site = await local.startStaticServer();
});
test.afterAll(async () => {
  if (site) await new Promise(resolve => site.server.close(resolve));
});
const start = () => process.env.PDFDELTA_TEST_URL || site.origin;

async function visit(page) {
  await page.goto(start());
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
}
async function choose(page, files, trigger = '#homeUpload') {
  const picker = page.waitForEvent('filechooser');
  await page.locator(trigger).click();
  await (await picker).setFiles(files);
}
async function enter(page, value = password) {
  await page.locator('#passwordInput').fill(value);
  await page.locator('#passwordInput').press('Enter');
}

test('a size limit already met on a protected input still requires confirmation before plain download', async ({ page }) => {
  const downloads = [];
  page.on('download', file => downloads.push(file));
  await visit(page);
  await choose(page, file('Contratto.pdf', protectedBytes));
  await enter(page);
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('#wsCompressionTarget').click();
  await page.locator('[data-limit="2000"]').click();
  await expect(page.locator('#compressionDialog')).toHaveAttribute('data-state', 'already');
  let prompt;
  page.once('dialog', async dialog => {
    prompt = dialog.message();
    await dialog.dismiss();
  });
  await page.locator('#ctDownload').click();
  expect(prompt).toContain('senza password');
  await page.locator('#ctClose').click();
  await expect(page.locator('#resultPanel')).toContainText('Download annullato');
  expect(downloads).toEqual([]);
});

test('opening password can be retried locally, with explicit plain export and intact PDF contents', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.name));
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:$/.test(url.protocol) && (url.origin !== new URL(start()).origin || request.method() !== 'GET' ||
        request.postDataBuffer() || url.href.includes(encodeURIComponent(password)))) errors.push('Unexpected request');
  });
  page.on('console', message => {
    if (message.text().includes(password) || message.text().includes('fixture-wrong')) errors.push('Password in console');
  });
  if (info.project.use.hasTouch) {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ colorScheme: 'dark' });
  }
  await visit(page);
  await choose(page, file('Contratto.pdf', protectedBytes));
  const dialog = page.getByRole('dialog', { name: 'Apri PDF protetto' });
  const input = page.getByLabel('Password di apertura', { exact: true });
  await expect(dialog).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('autocomplete', 'off');
  await expect(dialog).toContainText('Contratto.pdf');
  await expect(dialog).toContainText('senza password');
  await expect(dialog).toContainText('Proteggi PDF');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().left >= 0)).toBe(true);
  await page.locator('#passwordConfirm').click();
  await expect(dialog.getByRole('alert')).toContainText('Inserisci');
  await input.fill('fixture-wrong');
  await page.getByRole('button', { name: 'Mostra password' }).click();
  await expect(input).toHaveAttribute('type', 'text');
  await page.locator('#passwordConfirm').click();
  await expect(dialog.getByRole('alert')).toContainText('Password non corretta');
  await expect(input).toHaveAttribute('type', 'password');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(page.locator('[data-page]')).toHaveCount(0);
  await info.attach('password-retry', { body: await page.screenshot(), contentType: 'image/png' });
  await enter(page);
  await expect(page.locator('#passwordDialog')).toHaveCount(0);
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsTitle')).toHaveText('Contratto.pdf');
  await expect(page.locator('[data-page]')).toHaveCount(2);
  await expect(page.locator('#wsExport')).toBeEnabled();
  const leaks = await page.evaluate(value => [document.body.innerText, location.href, document.cookie,
    JSON.stringify(localStorage), JSON.stringify(sessionStorage)].some(text => text.includes(value)), password);
  expect(leaks).toBe(false);
  await page.locator('#wsExport').click();
  await expect(page.locator('#saveChoice')).toBeVisible();
  await page.locator('#saveCancel').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('#wsExport').click();
  const downloading = page.waitForEvent('download');
  await page.locator('#savePlain').click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Contratto.pdf');
  const bytes = await readFile(await download.path());
  const doc = await PDFLib.PDFDocument.load(bytes);
  expect(doc.isEncrypted).toBe(false);
  expect(doc.getPageCount()).toBe(2);
  expect(doc.getForm().getTextField('sample').getText()).toBe('Form value');
  expect(await page.evaluate(async data => {
    const task = pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const sheet = await reader.getPage(2);
      return {
        attachments: [...(await reader.getAttachments()).keys()],
        text: (await sheet.getTextContent()).items.map(item => item.str).join(' '),
      };
    } finally { await task.destroy(); }
  }, [...bytes])).toEqual({ attachments: ['fixture.txt'], text: expect.stringContaining('PdfDelta editable fixture - page 2') });
  expect(errors).toEqual([]);
});

test('cancelling the second protected file rolls back the whole batch and keeps edits, selection, and undo', async ({ page }) => {
  await visit(page);
  await choose(page, file('Iniziale.pdf', ordinary));
  await page.locator('#studioPages').click();
  const pages = page.locator('#wsPages [data-page]');
  await expect(pages).toHaveCount(2);
  await pages.first().click();
  await page.getByRole('button', { name: 'Ruota 90°', exact: true }).click();
  await expect(pages.first()).toHaveAttribute('aria-pressed', 'true');
  const name = 'Rapporto'.repeat(20) + '.pdf';
  await choose(page, [file('Primo.pdf', protectedBytes), file(name, protectedBytes)], '#wsImport');
  await expect(page.locator('#passwordFile')).toHaveText('Primo.pdf');
  await enter(page);
  await expect(page.locator('#passwordFile')).toHaveText(name);
  await expect(page.locator('#passwordInput')).toHaveValue('');
  await expect(pages).toHaveCount(2);
  await page.locator('#passwordInput').fill('fixture-wrong');
  await page.keyboard.press('Escape');
  await expect(page.locator('#passwordDialog')).toHaveCount(0);
  await expect(page.locator('#wsImport')).toBeFocused();
  await expect(page.locator('#wsTitle')).toHaveText('Iniziale.pdf');
  await expect(page.locator('#wsError')).toBeHidden();
  await expect(pages).toHaveCount(2);
  await expect(pages.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#wsUndo')).toBeEnabled();
  const downloading = page.waitForEvent('download');
  await page.locator('#wsExport').click();
  const output = await PDFLib.PDFDocument.load(await readFile(await (await downloading).path()));
  expect(output.getPages().map(sheet => sheet.getRotation().angle)).toEqual([90, 0]);
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsUndo')).toBeDisabled();
  await expect(page.locator('#wsRedo')).toBeEnabled();
});

test('cancelling the opening dialog on an empty workspace allows a fresh import', async ({ page }) => {
  await visit(page);
  await choose(page, file('Prima.pdf', protectedBytes));
  await page.locator('#passwordCancel').click();
  await expect(page.locator('#passwordDialog')).toHaveCount(0);
  await expect(page.locator('#wsError')).toBeHidden();
  await expect(page.locator('#flowOpen')).toBeVisible();
  await choose(page, file('Seconda.pdf', ordinary), '#flowOpen');
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsTitle')).toHaveText('Seconda.pdf');
  await expect(page.locator('#wsPages [data-page]')).toHaveCount(2);
});

test('a rotated selection can be saved with a fresh password and reopened in a new tab', async ({ page }) => {
  const updated = 'Nuova prova 27 €';
  await visit(page);
  await choose(page, file('Rotazione.pdf', protectedBytes));
  await enter(page);
  await page.locator('#studioPages').click();
  await page.locator('#wsPages [data-page]').first().click();
  await page.getByRole('button', { name: 'Ruota 90°', exact: true }).click();
  await page.locator('#wsExportSelection').click();
  await page.locator('#saveProtected').click();
  await page.locator('#protectPassword').fill(updated);
  await page.locator('#protectConfirm').fill(updated);
  const downloading = page.waitForEvent('download');
  await page.locator('#protectSubmit').click();
  const download = await downloading;
  const bytes = await readFile(await download.path());
  await expect(PDFLib.PDFDocument.load(bytes)).rejects.toThrow(/encrypt/i);
  const fresh = await page.context().newPage();
  try {
    await visit(fresh);
    await choose(fresh, file(download.suggestedFilename(), bytes));
    await enter(fresh, updated);
    await fresh.locator('#studioPages').click();
    const pages = fresh.locator('#wsPages [data-page]');
    await expect(pages).toHaveCount(1);
    await expect(pages.locator('canvas')).toHaveAttribute('data-rotation', '90');
    await expect.poll(() => pages.locator('canvas').evaluate(canvas => canvas.width > canvas.height)).toBe(true);
    await expect(fresh.locator('#wsExport')).toBeEnabled();
  } finally { await fresh.close(); }
});
