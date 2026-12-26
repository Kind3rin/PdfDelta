import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

test('export formats require PDF pages and share the PDF download lock', async ({ page }) => {
  const primary = page.locator('#wsExport');
  const trigger = page.locator('#wsOtherFormats');
  await expect(trigger).toBeHidden();
  await page.locator('#wsFiles').setInputFiles({ name: 'prova.txt', mimeType: 'text/plain', buffer: Buffer.from('Test') });
  await expect(page.locator('#wsImport')).toBeVisible();
  for (const button of [primary, trigger]) {
    await expect(button).toBeHidden();
    await expect(button).toBeDisabled();
  }
  await page.reload();
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  await expect(primary).toHaveAccessibleName('Scarica PDF');
  await expect(trigger).toBeEnabled();
  // Capture the synchronous lock even on machines where the download is instant.
  await page.evaluate(() => {
    window.addEventListener('pdfdelta-workspace-busy', event => {
      if (event.detail) window.exportLock = ['wsExport', 'wsOtherFormats'].map(id => document.getElementById(id).disabled);
    });
  });
  const [download] = await Promise.all([page.waitForEvent('download'), primary.click()]);
  const pdf = await PDFLib.PDFDocument.load(await readFile(await download.path()));
  expect(pdf.getPageCount()).toBe(3);
  expect(await page.evaluate(() => window.exportLock)).toEqual([true, true]);
  await expect(trigger).toBeEnabled();
  await expect(page.locator('#wsFormatPicker')).toBeHidden();
});

test('keyboard and pointer open the format tools without starting an export', async ({ page }) => {
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  const trigger = page.getByRole('button', { name: 'Esporta in un altro formato' });
  const picker = page.getByRole('dialog', { name: 'Esporta come' });
  const rows = picker.locator('[data-export-tool]');
  const downloads = [];
  page.on('download', file => downloads.push(file.suggestedFilename()));
  await expect(trigger).toBeEnabled();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(rows).toHaveCount(5);
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();
  for (const [id, label] of [['word', 'Word'], ['excel', 'Excel'], ['powerpoint', 'PowerPoint'], ['jpg', 'JPG']]) {
    await trigger.click();
    if (id === 'word') await page.keyboard.press('Enter');
    else await picker.locator('[data-export-tool="pdf-to-' + id + '"]').click();
    await expect(picker).toBeHidden();
    await expect(page.locator('#run-title')).toHaveText('PDF in ' + label);
    await expect(page.locator('#toolOptions select').first()).toBeFocused();
    await expect(page.locator('#runTool')).toBeEnabled();
  }
  await trigger.click();
  await picker.locator('[data-export-tool="protect"]').click();
  await expect(page.locator('#protectPassword')).toBeFocused();
  await page.locator('#protectCancel').click();
  expect(downloads).toEqual([]);
});

test('the split control and dark dialog fit a 320 pixel viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  const trigger = page.locator('#wsOtherFormats');
  await expect(trigger).toBeEnabled();
  const bounds = await page.locator('.ws-primary button').evaluateAll(buttons =>
    buttons.map(button => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return { x, y, width, height, fits: button.scrollWidth <= button.clientWidth + 1 };
    }));
  expect(bounds).toHaveLength(3);
  for (const { x, y, width, height, fits } of bounds) {
    expect(x >= 0 && x + width <= 320 && width >= 44 && height >= 44 && fits).toBe(true);
    expect(y).toBeCloseTo(bounds[0].y, 1);
  }
  await trigger.click();
  const dialog = page.locator('#wsFormatPicker');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.tool-art')).toHaveCount(5);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  await dialog.getByRole('button', { name: 'Chiudi' }).click();
  await expect(trigger).toBeFocused();
});
