import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import verification from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

test('keyboard search, favorites and theme work only for the current page', async ({ page }) => {
  const categories = page.locator('.home-filters select');
  if (page.viewportSize().width <= 940) {
    await categories.selectOption('Organizza');
    await expect(page.locator('[data-home-tool="merge"]')).toBeVisible();
    await expect(page.locator('[data-home-tool="edit-pdf"]')).toHaveCount(0);
    await page.locator('[data-group="Popolari"]').click();
    await expect(categories).toHaveValue('');
  }
  const search = page.locator('#homeSearch');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('attività inesistente');
  await expect(page.locator('#homeNoResults')).toBeVisible();
  await page.locator('#homeNoResults button').click();
  await expect(page.locator('[data-home-tool]')).toHaveCount(82);
  await search.fill('firma');
  await page.locator('[data-save="edit-pdf"]').click();
  await expect(page.locator('[data-save="edit-pdf"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#themeToggle').click();
  await page.locator('[data-group="Preferiti"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('[data-home-tool]')).toHaveCount(1);
  await page.locator('[data-save="edit-pdf"]').click();
  await expect(page.locator('#homeNoResults')).toContainText('Usa la stella');
  expect(await page.locator('.home-filters button').evaluateAll(nodes =>
    nodes.every(node => node.scrollWidth <= node.clientWidth + 1))).toBe(true);
  await search.fill('firma');
  await page.locator('[data-save="edit-pdf"]').click();
  await expect(page.locator('[data-save="edit-pdf"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.reload();
  await page.locator('[data-group="Preferiti"]').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('[data-home-tool]')).toHaveCount(0);
  await expect(page.locator('#homeNoResults')).toContainText('Usa la stella');
});

test('create a blank PDF without an upload and download the requested page count', async ({ page }) => {
  await page.locator('#homeSearch').fill('vuoto');
  await page.locator('[data-home-tool="blank-pdf"]').click();
  await expect(page.locator('#flowOpen')).toBeHidden();
  await page.locator('[data-option="pages"]').fill('4');
  await page.locator('[data-option="style"]').selectOption('grid');
  await page.locator('#runTool').click();
  await expect(page.locator('[data-page]')).toHaveCount(4);
  const event = page.waitForEvent('download');
  await page.locator('#wsExport').click();
  const pdf = await PDFLib.PDFDocument.load(await readFile(await (await event).path()));
  expect(pdf.getPageCount()).toBe(4);
});

test('contextual example applies the chosen tool, resumes and resets without stale pages', async ({ page }) => {
  await page.locator('[data-home-tool="edit-pdf"]').click();
  await page.locator('#wsDemo').click();
  await expect(page.locator('#studioNum')).toHaveText('1 di 3');
  await page.locator('#studioPages').click();
  await page.locator('[data-flow-tool="edit-pdf"]').click();
  await expect(page.locator('#editorPageInfo')).toHaveText('1 / 3');
  await expect(page.locator('#wsExport')).toBeHidden();
  await page.locator('#flowBack').click();
  await page.locator('.brand').click();
  await expect(page.locator('#homeDemo')).toBeHidden();
  await page.locator('#homeResume').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  await page.locator('.flow-files > summary').click();
  await page.locator('.flow-files details summary').click();
  await page.locator('#wsReset').click();
  await expect(page.locator('#homeDemo')).toBeVisible();
  await expect(page.locator('#fileList .file-name')).toHaveCount(0);
  await expect(page.locator('[data-page]')).toHaveCount(0);
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  await expect(page.locator('#wsUndo')).toBeDisabled();
});

test('file drop from home and oversize rejection preserve the open document', async ({ page }) => {
  const doc = await PDFLib.PDFDocument.create();
  doc.addPage([310, 410]);
  await page.evaluate(bytes => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([new Uint8Array(bytes)], 'pagina.pdf', { type: 'application/pdf' }));
    document.querySelector('.home-hero').dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }));
  }, [...await doc.save()]);
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsTitle')).toHaveText('pagina.pdf');
  await page.evaluate(async () => {
    const file = new File([], 'oltre-limite.pdf');
    Object.defineProperty(file, 'size', { value: 100 * 1024 * 1024 + 1 });
    (await import(new URL('./app.js', document.getElementById('entry').src).href)).workspaceBridge.addFiles([file]);
  });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('#wsErrorMessage')).toContainText('100 MB');
  await expect(page.locator('#wsExport')).toBeEnabled();
  await expect(page.locator('#fileList .file-name')).toHaveCount(1);
  await expect(page.locator('#wsTitle')).toHaveText('pagina.pdf');
});
