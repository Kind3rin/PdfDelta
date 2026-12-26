import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import local from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function download(page, selector) {
  const wait = page.waitForEvent('download');
  await page.locator(selector).click();
  return readFile(await (await wait).path());
}

test('OCR corrects a word in text and PDF while preserving the original pixels and undo', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.locator('[data-home-tool="ocr"]').click();
  await page.locator('#wsDemo').click();
  await expect(page.locator('#ocrStart')).toBeEnabled();
  const view = page.locator('.ocr-view');
  expect(await view.evaluate(v => {
    const paper = v.querySelector('canvas').getBoundingClientRect();
    const bounds = v.getBoundingClientRect();
    return paper.height > 100 && paper.bottom <= bounds.bottom + 1 && paper.right <= bounds.right + 1;
  })).toBe(true);
  await page.locator('#ocrRange').fill('1-3');
  await page.locator('#ocrStart').click();
  await expect(page.locator('#ocrStatus')).toContainText('Controlla');
  await page.locator('#ocrRange').fill('1');
  await page.locator('#ocrStart').click();
  await expect(page.locator('#ocrApply')).toBeVisible({ timeout: 35000 });
  await expect(page.locator('#ocrWords')).toContainText('Venezia');
  await expect.poll(() => view.evaluate(v =>
    v.querySelector('canvas').getBoundingClientRect().top >= document.querySelector('#ocr header').getBoundingClientRect().bottom - 1
  )).toBe(true);
  const number = page.locator('#ocrWords button.uncertain').first();
  await number.click();
  await expect(page.locator('#ocrEdit canvas')).toBeVisible();
  expect(await page.locator('#ocrEdit canvas').evaluate(c =>
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v, i) => i % 4 === 1 && v < 40))).toBe(true);
  await page.locator('#ocrCorrection').fill('ABC279');
  await page.locator('#ocrConfirm').click();
  const txt = await download(page, '#ocrTxt');
  expect(txt.toString('utf8')).toContain('ABC279');
  await page.locator('#ocrApply').click();
  await expect(page.locator('#ocr')).toHaveCount(0);
  await expect(page.locator('#wsTitle')).toHaveText('Conferma-ordine-ocr.pdf');
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList [aria-current="step"] strong')).toHaveText('Riconosci testo');
  await page.locator('#versionsClose').click();
  const out = await download(page, '#wsExport');
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsTitle')).toHaveText('Conferma-ordine.pdf');
  const source = await download(page, '#wsExport');
  const check = await page.evaluate(async pair => {
    const pages = [];
    for (const input of pair) {
      const job = pdfjsLib.getDocument({data: Uint8Array.from(input), owner:'workspace'});
      try {
        const pdf = await job.promise, sheet = await pdf.getPage(1);
        const viewport = sheet.getViewport({ scale: .8 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const text = (await sheet.getTextContent()).items.map(item => item.str).join(' ');
        pages.push({ text, pixels: ctx.getImageData(0,0,canvas.width,canvas.height).data });
      } finally { await job.destroy(); }
    }
    return { before: pages[0].text, after: pages[1].text, equal: pages[0].pixels.every((v,i)=>v===pages[1].pixels[i]) };
  }, [[...source],[...out]]);
  expect(check.before).toBe('');
  expect(check.after).toContain('ABC279');
  expect(check.equal).toBe(true);
  expect(errors).toEqual([]);
});

test('OCR skips selectable pages, retains their text and can cancel a new scan', async ({page}) => {
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  await page.locator('#quickOcr').click();
  await page.locator('#ocrStart').click();
  await expect(page.locator('#ocrWords')).toContainText('Proposta di progetto');
  await expect(page.locator('#ocrApply')).toBeHidden();
  await page.locator('#ocrNext').click();
  await expect(page.locator('#ocrWords')).toContainText('Obiettivi');
  await page.locator('#ocrClose').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  await page.reload();
  await page.locator('[data-home-tool="ocr"]').click();
  await page.locator('#wsDemo').click();
  await expect(page.locator('#ocrStart')).toBeEnabled();
  await page.evaluate(() => {
    document.getElementById('ocrStart').click();
    document.getElementById('ocrCancel').click();
  });
  await expect(page.locator('#ocrStatus')).toContainText('annullata');
  await expect(page.locator('#ocrStart')).toBeEnabled();
  await page.locator('#ocrClose').click();
  await expect(page.locator('#wsTitle')).toHaveText('Conferma-ordine.pdf');
});
