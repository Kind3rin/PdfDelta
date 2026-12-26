import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from '../../vendor/jszip.min.js';
import PDFLib from '../../vendor/pdf-lib.min.js';
import verification from '../../verify-local.js';

let local;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { local = await verification.startStaticServer(); });
test.afterAll(async () => {
  await new Promise(resolve => {
    local.server.close(resolve);
    local.server.closeAllConnections();
  });
});

async function input(name, widths) {
  const pdf = await PDFLib.PDFDocument.create();
  for (const width of widths) {
    pdf.addPage([width, 500]).drawText(`Pagina ${width}`, { x: 45, y: 440 });
  }
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}

async function start(page, demo = false) {
  const url = new URL(process.env.PDFDELTA_TEST_URL || local.origin);
  if (demo) url.searchParams.set('demo', 'dividi');
  await page.goto(url.href);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  if (demo) await expect(page.locator('#splitOutline')).toBeVisible();
}

async function download(page, selector, name) {
  // WebKitGTK normalizes spaces in the suggested filename. Check the original
  // application request independently, including spaces in duplicate suffixes.
  await page.evaluate(() => {
    window.addEventListener('pdfdelta-output', event => { window.requestedName = event.detail.filename; }, { once: true });
  });
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator(selector).click()]);
  expect(await page.evaluate(() => window.requestedName)).toBe(name);
  const webkitGTK = process.platform === 'linux' && page.context().browser().browserType().name() === 'webkit';
  expect(file.suggestedFilename()).toBe(webkitGTK ? name.replaceAll(' ', '_') : name);
  return readFile(await file.path());
}

async function archive(page, name) {
  const zip = await JSZip.loadAsync(await download(page, '#splitSave', name), { checkCRC32: true });
  return Promise.all(Object.values(zip.files).map(async entry => {
    const bytes = await entry.async('uint8array');
    const pdf = await PDFLib.PDFDocument.load(bytes);
    return { name: entry.name, pages: pdf.getPages().map(p => p.getWidth()), bytes: bytes.length };
  }));
}

async function switchTo(page, results) {
  const toggle = page.locator('#splitSwitch');
  if (await toggle.isVisible() && (await page.locator('#splitResults').isVisible()) !== results) await toggle.click();
}

test('split from home groups consecutive pages, checks names and downloads a single group too', async ({ page }) => {
  await start(page);
  await page.locator('[data-home-tool="split"]').click();
  await page.locator('#wsFiles').setInputFiles(await input('Buste.pdf', [200, 210, 220, 230, 240]));
  await expect(page.locator('#splitOutline')).toBeHidden();
  const field = page.locator('#splitCount');
  await field.fill('0');
  await expect(page.locator('#splitSave')).toBeDisabled();
  await field.fill('2');
  await switchTo(page, true);
  await expect(page.locator('#splitRows input')).toHaveCount(3);
  await page.locator('#splitName0').fill('CON');
  await page.locator('#splitName1').fill('con');
  await page.locator('#splitName2').fill('Mese/03');
  const results = await archive(page, 'Buste-diviso.zip');
  expect(results.map(x => x.name)).toEqual(['_CON.pdf', '_con (2).pdf', 'Mese-03.pdf']);
  expect(results.map(x => x.pages)).toEqual([[200, 210], [220, 230], [240]]);
  const part = await download(page, '#splitRows .split-result:nth-child(2) button', '_con (2).pdf');
  expect((await PDFLib.PDFDocument.load(part)).getPageCount()).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('#splitDialog')).toHaveCount(0);
  await expect(page.locator('#wsTitle')).toHaveText('Buste.pdf');
  await expect(page.locator('[data-page]')).toHaveCount(5);
  await expect(page.locator('#wsUndo')).toBeDisabled();
});

test('the built-in dossier follows real bookmarks and supports manual cuts', async ({ page }) => {
  await start(page, true);
  await page.locator('#splitOutline').click();
  await expect(page.locator('#splitSave')).toHaveText('Scarica 3 PDF · ZIP');
  await expect(page.locator('#splitGrid [aria-pressed=true]')).toHaveCount(2);
  const items = await archive(page, 'Dossier-Forma-diviso.zip');
  expect(items.map(x => [x.name, x.pages.length])).toEqual([['Proposta.pdf', 3], ['Preventivo.pdf', 1], ['Nota spese.pdf', 2]]);
  await page.locator('[data-cut="3"]').click();
  await expect(page.locator('#splitManual')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-cut="4"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#splitClear').click();
  await page.locator('[data-cut="2"]').click();
  await page.locator('[data-cut="5"]').click();
  const manual = await archive(page, 'Dossier-Forma-diviso.zip');
  expect(manual.map(x => x.pages.length)).toEqual([2, 3, 1]);
  await page.locator('#splitClose').click();
  await expect(page.locator('#wsTitle')).toHaveText('Dossier-Forma.pdf');
});

test('size measurement never auto-downloads, rejects one oversize page and checks each part', async ({ page }) => {
  let downloads = 0;
  page.on('download', () => downloads++);
  await start(page, true);
  await page.locator('#splitSize').click();
  await page.locator('#splitMB').fill('0');
  await expect(page.locator('#splitSave')).toBeDisabled();
  await page.locator('#splitMB').fill('0,001');
  await page.locator('#splitSave').click();
  await expect(page.locator('#splitStatus')).toContainText(/pagina/i);
  await page.locator('#splitMB').fill('0,09');
  await page.locator('#splitSave').click();
  await expect(page.locator('#splitStatus')).toContainText('Peso verificato');
  expect(downloads).toBe(0);
  const files = await archive(page, 'Dossier-Forma-diviso.zip');
  expect(files.length).toBeGreaterThan(1);
  expect(files.flatMap(x => x.pages)).toHaveLength(6);
  for (const file of files) expect(file.bytes).toBeLessThanOrEqual(90000);
});

test('the quick action splits current rotations and does not apply the output to the source', async ({ page }) => {
  await start(page);
  await page.locator('#wsFiles').setInputFiles(await input('Piano.pdf', [200, 210]));
  await page.locator('#studioPages').click();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.locator('[data-flow-tool="split"]').click();
  await expect(page.locator('#splitCount')).toHaveValue('1');
  await switchTo(page, true);
  const part = await download(page, '#splitRows .split-result:first-child button', 'Piano-1.pdf');
  const first = await PDFLib.PDFDocument.load(part);
  expect(first.getPage(0).getRotation().angle).toBe(90);
  await page.locator('#splitClose').click();
  await expect(page.locator('[data-page]')).toHaveCount(2);
  await expect(page.locator('#wsUndo')).toBeEnabled();
  await page.locator('#flowAllTools').click();
  await page.locator('#toolSearch').fill('Dividi PDF');
  await page.locator('[data-tool="split"]').click();
  await expect(page.locator('#splitDialog')).toBeVisible();
});

test('cancel from the split dialog leaves the cuts intact and can retry a single part', async ({ page }) => {
  await start(page);
  await page.locator('[data-home-tool="split"]').click();
  await page.locator('#wsFiles').setInputFiles(await input('Annuario.pdf', Array.from({ length: 60 }, (_, i) => 201 + i)));
  await expect(page.locator('#splitTotal')).toHaveText('60 PDF');
  let downloads = 0;
  page.on('download', () => downloads++);
  await page.evaluate(() => {
    const stop = document.getElementById('splitStop');
    const observer = new MutationObserver(() => {
      if (!stop.hidden) {
        observer.disconnect();
        stop.click();
      }
    });
    observer.observe(stop, { attributes: true });
    document.getElementById('splitSave').click();
  });
  await expect(page.locator('#splitStatus')).toContainText('annullata');
  expect(downloads).toBe(0);
  await expect(page.locator('#splitGrid [aria-pressed=true]')).toHaveCount(59);
  await switchTo(page, true);
  const bytes = await download(page, '#splitRows .split-result:last-child button', 'Annuario-60.pdf');
  const doc = await PDFLib.PDFDocument.load(bytes);
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getWidth()).toBe(260);
});
