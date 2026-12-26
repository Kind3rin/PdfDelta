import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import JSZip from '../../vendor/jszip.min.js';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });

function link(name) {
  const url = new URL(process.env.PDFDELTA_TEST_URL || site.origin);
  url.searchParams.set('fbclid', 'portfolio');
  url.searchParams.set('demo', name);
  return url.href;
}

test('demo links open only built-in examples and leave processing to the visitor', async ({page}) => {
  const unexpected = [];
  page.on('download', file => unexpected.push(file.suggestedFilename()));
  page.on('filechooser', () => unexpected.push('filechooser'));
  page.on('pageerror', err => unexpected.push(err.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:/.test(url.protocol) && (url.origin !== new URL(link('')).origin || url.pathname.includes('/vendor/ocr/'))) {
      unexpected.push(request.url());
    }
  });
  await page.goto(link('proposta'));
  await page.locator('#studioPages').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.goto(link('firma'));
  await expect(page.locator('#studioNum')).toHaveText('1 di 3');
  await page.locator('#studioPages').click();
  await page.locator('[data-flow-tool="edit-pdf"]').click();
  await expect(page.locator('#editorPageInfo')).toHaveText('1 / 3');
  await page.goto(link('oscuramento'));
  await expect(page.locator('#redaction')).toBeVisible();
  await page.goto(link('ocr'));
  await expect(page.locator('#ocrStart')).toBeEnabled();
  await expect(page.locator('#ocr .ocr-filename')).toHaveText('Conferma-ordine.pdf');
  for (const [demo, pages] of [['docx', 1], ['xlsx', 1], ['pptx', 2]]) {
    await page.goto(link(demo));
    await expect(page.locator('#officeSummary')).toContainText('1 di 1', { timeout: 15000 });
    await expect(page.locator('#officeList button')).toContainText('.' + demo);
    await expect(page.locator('#officeNumber')).toHaveText('1 / ' + pages);
    await expect(page.locator('#officeSheet canvas')).toBeVisible();
  }
  await page.goto(link('https://example.invalid/untrusted.pdf'));
  await expect(page.locator('#homeUpload')).toBeVisible();
  await expect(page.locator('[data-page]')).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('batch demo offers three independent PDFs, a downloadable ZIP and a fresh start', async ({page}) => {
  await page.goto(link('automazioni'));
  await expect(page.locator('#wfQueue li')).toHaveCount(3);
  await expect(page.locator('#wfQueue [data-state="pending"]')).toHaveCount(3);
  await expect(page.locator('#wfDemo')).toBeHidden();
  await page.locator('#wfRun').click();
  await expect(page.locator('#wfQueue [data-state="done"]')).toHaveCount(3);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#wfZip').click()]);
  const zip = await JSZip.loadAsync(await readFile(await file.path()), { checkCRC32: true });
  expect(Object.keys(zip.files)).toEqual(['Proposta-elaborato.pdf', 'Obiettivi-elaborato.pdf', 'Consegne-elaborato.pdf']);
  for (const entry of Object.values(zip.files)) {
    const pdf = await PDFLib.PDFDocument.load(await entry.async('uint8array'), { updateMetadata: false });
    expect(pdf.getAuthor()).toBeUndefined();
    expect(pdf.getPageCount()).toBe(1);
  }
  await page.locator('#workflow .dialog-close').click();
  await page.locator('#homeWorkflow').click();
  await expect(page.locator('#wfQueue li')).toHaveCount(0);
  await page.locator('#wfDemo').click();
  await expect(page.locator('#wfQueue li')).toHaveCount(3);
});
