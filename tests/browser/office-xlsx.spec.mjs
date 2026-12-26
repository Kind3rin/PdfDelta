import { test, expect } from '@playwright/test';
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

async function loadPdf(page) {
  const doc = await PDFLib.PDFDocument.create();
  const bold = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const normal = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
  const first = doc.addPage([600, 800]);
  first.drawText('Listino riservato', { x: 30, y: 742, size: 19, font: bold });
  const data = [
    ['Codice','Prodotto','Data','Quantità','Prezzo'],
    ['0012','Carta & penne','29/02/2024','3','1.234,56 €'],
    ['3534','=10+2','','','-7,50 €'],
    ['','Quaderno','15/03/2024','1','23,00 €'],
  ];
  for (const [i, row] of data.entries()) {
    const font = i ? normal : bold;
    for (const [j, value] of row.entries()) {
      if (!value) continue;
      const x = j === 4 ? 558 - font.widthOfTextAtSize(value, 12) : [30, 125, 302, 405][j];
      first.drawText(value, { x, y: 662 - 25 * i, font, size: 12 });
    }
  }
  first.drawText('Note a piè di pagina', { x: 30, y: 47, font: normal, size: 11 });
  const second = doc.addPage([545, 710]);
  second.drawText('Solo testo libero', { x: 22, y: 670, font: normal, size: 14 });
  second.drawText('Riga successiva', { x: 22, y: 644, font: normal, size: 14 });

  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.locator('#homeSearch').fill('Excel');
  await page.locator('[data-home-tool="pdf-to-excel"]').click();
  const pick = page.waitForEvent('filechooser');
  await page.locator('#flowOpen').click();
  await (await pick).setFiles({ name: 'ordine.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) });
  await expect(page.locator('[data-option="mode"]')).toHaveValue('tables');
  await expect(page.locator('#runTool')).toBeEnabled();
}

async function download(page) {
  const event = page.waitForEvent('download');
  await page.locator('#runTool').click();
  const file = await event;
  expect(file.suggestedFilename()).toMatch(/\.xlsx$/i);
  const zip = await JSZip.loadAsync(await readFile(await file.path()), { checkCRC32: true });
  const xml = {};
  for (const [path, entry] of Object.entries(zip.files)) {
    if (!entry.dir) xml[path] = await entry.async('string');
  }
  return page.evaluate(parts => {
    const files = {};
    for (const [path, content] of Object.entries(parts)) {
      const doc = new DOMParser().parseFromString(content, 'application/xml');
      if (doc.querySelector('parsererror, f, hyperlink, externalLink, [TargetMode="External"]')) throw Error('XML non valido o contenuto attivo in ' + path);
      files[path] = doc;
    }
    const styles = files['xl/styles.xml'];
    const formats = Array.from(styles.querySelectorAll('cellXfs > xf')).map(node =>
      styles.querySelector('numFmt[numFmtId="' + node.getAttribute('numFmtId') + '"]')?.getAttribute('formatCode'));
    const rels = files['xl/_rels/workbook.xml.rels'];
    return [...files['xl/workbook.xml'].querySelectorAll('sheet')].map(sheet => {
      const id = sheet.getAttribute('r:id');
      const path = rels.querySelector('Relationship[Id="' + id + '"]').getAttribute('Target');
      const data = files['xl/' + path];
      const cells = {};
      for (const cell of data.querySelectorAll('c')) {
        cells[cell.getAttribute('r')] = {
          value: cell.textContent, type: cell.getAttribute('t'), format: formats[cell.getAttribute('s')],
        };
      }
      return { title: sheet.getAttribute('name'), cells, filter: data.querySelector('autoFilter')?.getAttribute('ref') };
    });
  }, xml);
}

test('Excel table extraction preserves missing columns, literal strings, typed dates and right-aligned currency', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await loadPdf(page);
  const sheets = await download(page);
  expect(sheets).toHaveLength(1);
  const [{ cells, filter }] = sheets;
  expect(filter).toBe('A1:E4');
  expect(cells.A2).toMatchObject({ type: 'inlineStr', value: '0012' });
  expect(cells.B2.value).toBe('Carta & penne');
  expect(cells.C2).toMatchObject({ type: 'n', value: '45351', format: 'dd/mm/yyyy' });
  expect(cells.D2).toMatchObject({ type: 'n', value: '3' });
  expect(cells.E2).toMatchObject({ type: 'n', value: '1234.56', format: '#,##0.00 "€"' });
  expect(cells.B3).toMatchObject({ type: 'inlineStr', value: '=10+2' });
  expect(cells.C3?.value || '').toBe('');
  expect(cells.D3?.value || '').toBe('');
  expect(Number(cells.E3.value)).toBe(-7.5);
  expect(cells.A4?.value || '').toBe('');
  expect(cells.B4.value).toBe('Quaderno');
  await expect(page.locator('#wsTitle')).toHaveText('ordine.pdf');
  expect(errors).toEqual([]);
});

test('a range containing only prose offers all rows, with the original page number and no empty sheet', async ({ page }) => {
  await loadPdf(page);
  await page.locator('[data-option="range"]').fill('2');
  await page.locator('#runTool').click();
  await expect(page.locator('#resultPanel')).toContainText('Nessuna tabella riconosciuta');
  await page.locator('#resultPanel').getByRole('button', { name: 'Usa tutte le righe' }).click();
  await expect(page.locator('[data-option="mode"]')).toHaveValue('rows');
  const sheets = await download(page);
  expect(sheets).toHaveLength(1);
  expect(sheets[0].title).toBe('Pagina 2');
  expect(sheets[0].cells.A1.value).toBe('Solo testo libero');
  expect(sheets[0].cells.A2.value).toBe('Riga successiva');
  expect(sheets[0].filter).toBeUndefined();
});
