import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });

test('mixed review spans pages, undoes corrections and resumes the original search', async ({ page }) => {
  test.setTimeout(90000);
  const errors = [], downloads = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.url().includes('/vendor/ocr/')) downloads.push(request.url());
  });
  const locate = selector => page.locator(selector);
  const click = selector => locate(selector).click();
  const url = new URL('?demo=misto&fbclid=sample', process.env.PDFDELTA_TEST_URL || site.origin);
  await page.goto(url.href);
  await expect(locate('#ocrMixed')).toBeChecked();
  await click('#ocrClose');
  await click('#wsFind');
  await locate('#wsQuery').fill('Rialto');
  await expect(locate('#wsFindNote button')).toHaveText('Cerca nelle immagini');
  await click('#wsFindNote button');
  await expect(locate('#ocrMixed')).toBeChecked();
  await expect(locate('#ocrStart')).toBeEnabled();
  expect(downloads).toEqual([]);
  await click('#ocrStart');
  await expect(locate('#ocrApply')).toBeVisible({ timeout: 50000 });
  // A fast keyboard user must be able to move immediately when Apply appears.
  expect(await locate('#ocrWords').evaluate(box => !!box.closest('[inert]'))).toBe(false);
  await expect(locate('#ocrReview')).toBeFocused();
  await expect(locate('#ocrWords')).toContainText('Nota spese');
  await expect(locate('#ocrWords')).toContainText('Rialto');
  await expect(locate('#ocrWords button').filter({ hasText: 'spese' })).toHaveCount(0);
  const words = locate('#ocrWords button');
  await expect(locate('#ocrWords button[tabindex="0"]')).toHaveCount(1);
  await words.first().press('ArrowRight');
  await expect(words.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(words.last()).toBeFocused();
  await expect(words.last()).toHaveAttribute('tabindex', '0');
  await expect(words.first()).toHaveAttribute('tabindex', '-1');
  await expect(locate('#ocrWords button[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Home');
  await expect(words.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(locate('#ocrCorrection')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(locate('#ocrEdit')).toBeHidden();
  await expect(locate('#ocr')).toBeVisible();
  const flagged = await locate('#ocrPending').innerText();
  await click('#ocrReview');
  const field = locate('#ocrCorrection');
  const original = await field.inputValue();
  await field.fill('REF-172');
  await field.press('Enter');
  await expect(locate('#ocrEditTitle')).toContainText('Verifica 2 di');
  await click('#ocrDiscard');
  await expect(locate('.edited').filter({ hasText: 'REF-172' })).toBeVisible();
  await click('#ocrUndo');
  await expect(locate('#ocrPending')).toHaveText(flagged);
  await click('#ocrReview');
  await expect(field).toHaveValue(original);
  await field.fill('REF-451');
  await click('#ocrConfirm');
  const remaining = await locate('#ocrWords .uncertain').count();
  for (let i = 0; i < remaining; i++) await click('#ocrSkip');
  await expect(locate('#ocrReason')).toContainText('Pagina 2');
  await expect(field).toBeEnabled();
  await field.fill('REF-722');
  await click('#ocrConfirm');
  await click('#ocrDiscard');
  await expect(locate('#ocrPage')).toHaveText('Pagina 2 di 2');
  const [txt] = await Promise.all([page.waitForEvent('download'), click('#ocrTxt')]);
  const text = await readFile(await txt.path(), 'utf8');
  expect(text.match(/Nota spese/g)).toHaveLength(2);
  expect(text).toContain('REF-451');
  expect(text).toContain('REF-722');
  expect(text).not.toContain('REF-172');
  await click('#ocrApply');
  await expect(locate('#wsQuery')).toHaveValue('Rialto');
  await expect(locate('#wsMatches')).toHaveText('1 / 1');
  await click('#wsReaderClose');
  const [pdf] = await Promise.all([page.waitForEvent('download'), click('#wsExport')]);
  const pages = await page.evaluate(async data => {
    const job = pdfjsLib.getDocument({ data: Uint8Array.from(data), owner: 'workspace' });
    try {
      const reader = await job.promise, result = [];
      for (let n = 1; n <= reader.numPages; n++) {
        const content = await (await reader.getPage(n)).getTextContent();
        result.push(content.items.map(item => item.str).join(' '));
      }
      return result;
    } finally { await job.destroy(); }
  }, [...await readFile(await pdf.path())]);
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain('REF-451');
  expect(pages[1]).toContain('REF-722');
  for (const text of pages) expect(text.match(/Nota spese/g)).toHaveLength(1);
  await click('#wsUndo');
  await expect(locate('#wsTitle')).toHaveText('Nota-spese.pdf');
  await click('#quickOcr');
  await expect(locate('#ocrMixed')).not.toBeChecked();
  expect(errors).toEqual([]);
});
