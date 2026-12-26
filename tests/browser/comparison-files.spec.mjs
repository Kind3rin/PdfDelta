import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
const start = () => process.env.PDFDELTA_TEST_URL || site.origin;

async function pdf(name, amount, extra = false) {
  const doc = await PDFLib.PDFDocument.create();
  const sheet = doc.addPage([595, 842]);
  sheet.drawText('Prezzo <b>' + amount + '</b>', { x: 50, y: 460, size: 10 });
  doc.addPage([595, 842]);
  if (extra) doc.addPage([595, 842]);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function report(page, filename) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#runTool').click()]);
  expect(file.suggestedFilename()).toBe(filename);
  const html = await readFile(await file.path(), 'utf8');
  return page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    return {
      summary: doc.querySelector('.summary')?.textContent,
      rows: [...doc.querySelectorAll('section')].map(section => section.textContent),
      map: doc.querySelector('section svg path')?.getAttribute('d'),
      unsafe: doc.querySelectorAll('script, [src], section b, a, [onload]').length,
    };
  }, html);
}

test('two local PDFs opened one at a time detect a single digit in the visual report', async ({page}) => {
  await page.goto(start());
  await page.locator('#homeSearch').fill('confronta');
  const [firstPicker] = await Promise.all([
    page.waitForEvent('filechooser'), page.locator('[data-home-tool="compare-visual"]').click(),
  ]);
  await firstPicker.setFiles(await pdf('Primo.pdf', '950'));
  const preview = page.locator('#wsCompareFiles');
  await expect(preview).toContainText('Aggiungi secondo PDF');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), preview.click()]);
  await chooser.setFiles(await pdf('Secondo.pdf', '960'));
  await expect(preview).toContainText('Confronta i due PDF');
  await expect(page.locator('#runTool')).toHaveText('Scarica report HTML');
  await preview.click();
  await expect(page.locator('.cmp-labels span')).toHaveText(['Primo.pdf', 'Secondo.pdf']);
  await expect(page.locator('#wsCompareTotal')).toHaveText('/ 2');
  await page.locator('[data-compare="diff"]').click();
  await expect(page.locator('#wsDifference')).toBeVisible();
  await expect(page.locator('#wsCompareNote strong')).not.toHaveText(/^0 /);
  await page.keyboard.press('Escape');
  await expect(preview).toBeFocused();
  const result = await report(page, 'pdfdelta-confronto-visuale.html');
  expect(result.summary).toBe('1 pagina con differenze su 2');
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]).toContain('Pagina 1');
  expect(result.map).toMatch(/^M/);
  expect(result.unsafe).toBe(0);
  await expect(page.locator('[data-page]')).toHaveCount(4);
  await expect(page.locator('#wsExport')).toBeEnabled();
});

test('text report escapes PDF content, distinguishes empty and missing pages and does not change originals', async ({page}) => {
  await page.goto(start());
  await page.locator('#homeSearch').fill('confronta');
  await page.locator('[data-home-tool="compare-text"]').click();
  await page.locator('#wsFiles').setInputFiles([await pdf('A.pdf', '950'), await pdf('B.pdf', '960', true)]);
  await page.locator('#wsCompareFiles').click();
  await expect(page.locator('[data-compare="text"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cmp-changes')).toContainText('<b>960</b>');
  await page.locator('#wsClosePreview').click();
  const result = await report(page, 'pdfdelta-confronto.html');
  expect(result.summary).toBe('2 pagine con differenze su 3');
  expect(result.rows[0]).toContain('<b>950</b>');
  expect(result.rows[0]).toContain('<b>960</b>');
  expect(result.rows[1]).toContain('Da verificare');
  expect(result.rows[2]).toContain('Assente nel primo PDF');
  expect(result.unsafe).toBe(0);
  await expect(page.locator('#wsUndo')).toBeDisabled();
});

test('shared quote opens the review without a download and preserves both versions', async ({page}) => {
  const unexpected = [];
  page.on('download', file => unexpected.push(file.suggestedFilename()));
  page.on('pageerror', err => unexpected.push(err.message));
  page.on('filechooser', () => unexpected.push('filechooser'));
  await page.goto(new URL('?demo=confronto&fbclid=portfolio', start()).href);
  await expect(page.locator('#wsCompareSlider')).toBeVisible();
  await page.locator('[data-compare="text"]').click();
  const changes = page.locator('.cmp-changes');
  await expect(changes).toContainText('4.990,00');
  await expect(changes).toContainText('5.120,00');
  await expect(changes).toContainText('Sette settimane');
  await page.locator('#wsClosePreview').click();
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList strong')).toHaveText(['Preventivo aggiornato', 'Documento originale']);
  expect(unexpected).toEqual([]);
});
