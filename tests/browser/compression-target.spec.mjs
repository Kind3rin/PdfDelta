import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });

async function start(page, demo = false) {
  const url = new URL(process.env.PDFDELTA_TEST_URL || site.origin);
  url.searchParams.set('fbclid', 'compression');
  if (demo) url.searchParams.set('demo', 'compressione');
  await page.goto(url.href);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.evaluate(async () => {
    window.bridge = (await import(new URL('./app.js', document.getElementById('entry').src).href)).workspaceBridge;
  });
}
async function download(page) {
  await page.evaluate(() => {
    window.requestedName = null;
    window.addEventListener('pdfdelta-output', event => { window.requestedName = event.detail.filename; }, { once: true });
  });
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#ctDownload').click()]);
  const name = await page.evaluate(() => window.requestedName);
  // WebKitGTK substitutes underscores on disk. Check the original name in
  // the app and the browser's filename separately, as for split downloads.
  const webkitGTK = process.platform === 'linux' && page.context().browser().browserType().name() === 'webkit';
  expect(file.suggestedFilename()).toBe(webkitGTK ? name.replaceAll(' ', '_') : name);
  return { name, bytes: await readFile(await file.path()) };
}

test('illustrated demo compares both pages, downloads locally, applies once and restores the original', async ({ page }) => {
  const outbound = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', request => { if (request.method() !== 'GET') outbound.push(request.method()); });
  await start(page, true);
  await expect(page.locator('#compressionDialog')).toHaveAttribute('data-state', 'fits');
  await expect(page.locator('.cp-sheet canvas')).toHaveCount(2);
  await expect(page.locator('.compression-preview[data-ready]')).toBeVisible();
  expect(await page.evaluate(() => {
    window.original = bridge.getFiles()[0];
    const dialog = document.querySelector('#compressionDialog');
    return original.size > 500000 && dialog.scrollWidth <= dialog.clientWidth;
  })).toBe(true);
  const slider = page.locator('.compression-preview input[type=range]');
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('51');
  await page.locator('.cp-before').click();
  await expect(slider).toHaveValue('100');
  await page.locator('.cp-after').click();
  await expect(slider).toHaveValue('0');
  await page.locator('.cp-after').click();
  await expect(slider).toHaveValue('50');
  await page.locator('[data-preview=more]').click();
  await expect(page.locator('[data-preview=less]')).toBeEnabled();
  await page.locator('[data-preview=next]').click();
  await expect(page.locator('[data-preview=page]')).toHaveValue('2');
  await expect(page.locator('[data-preview=prev]')).toBeEnabled();
  await expect(page.locator('.compression-preview[data-ready]')).toBeVisible();
  expect(await page.locator('.cp-sheet canvas').evaluateAll(nodes =>
    nodes.length === 2 && nodes.every(canvas => {
      const ctx = canvas.getContext('2d');
      const [r,g,b] = ctx.getImageData(canvas.width / 2, canvas.height * .35, 1, 1).data;
      return Math.max(r,g,b) - Math.min(r,g,b) > 15;
    }))).toBe(true);
  const { bytes, name } = await download(page);
  expect(name).toBe('Atlante alpino-compresso.pdf');
  expect(bytes.length).toBeLessThanOrEqual(500000);
  expect((await PDFLib.PDFDocument.load(bytes)).getPageCount()).toBe(2);
  expect(await page.evaluate(() => bridge.getFiles()[0] === original)).toBe(true);
  await page.locator('#ctApply').click();
  await expect(page.locator('#wsTitle')).toHaveText(name);
  await expect(page.locator('#wsUndo')).toBeEnabled();
  const result = await page.evaluate(async () => {
    const file = bridge.getFiles()[0];
    const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const texts = [];
      for (let i = 1; i <= 2; i++) {
        const content = await (await pdf.getPage(i)).getTextContent();
        texts.push(content.items.map(t => t.str).join(' '));
      }
      return { size: file.size, texts };
    } finally { await task.destroy(); }
  });
  expect(result).toEqual({ size: bytes.length, texts: [
    expect.stringContaining('Atlante alpino'), expect.stringContaining('La luce sulle rocce'),
  ] });
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsTitle')).toHaveText('Atlante alpino.pdf');
  expect(await page.evaluate(() => bridge.getFiles()[0] === original)).toBe(true);
  expect(outbound).toEqual([]);
  expect(errors).toEqual([]);
});

test('invalid, already satisfied and unreachable limits never pass off a stale result as a fit', async ({ page }) => {
  await start(page);
  await page.locator('[data-home-tool="compress-scan"]').click();
  await page.locator('#wsDemo').click();
  const dialog = page.locator('#compressionDialog');
  await expect(dialog).toHaveAttribute('data-state', 'fits');
  const input = page.locator('#ctValue');
  await input.fill('0');
  await expect(page.locator('#ctDownload')).toBeHidden();
  await input.press('Enter');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#ctApply')).toBeHidden();
  await page.locator('[data-limit="2000"]').click();
  await expect(dialog).toHaveAttribute('data-state', 'already');
  await expect(page.locator('#ctApply')).toBeHidden();
  await expect(page.locator('#ctDownload')).toHaveText('Scarica PDF invariato');
  const original = await download(page);
  expect(original.name).toBe('Atlante alpino.pdf');
  expect(original.bytes.length).toBe(await page.evaluate(() => bridge.getFiles()[0].size));
  await input.fill('0,001');
  await page.locator('#ctRun').click();
  await expect(dialog).toHaveAttribute('data-state', 'miss', { timeout: 30000 });
  await expect(page.locator('#ctStatus')).toContainText('Limite superato');
  const smaller = await download(page);
  expect(smaller.bytes.length).toBeGreaterThan(1000);
  expect(smaller.bytes.length).toBeLessThan(original.bytes.length);
  await input.fill('0.5');
  await input.press('Enter');
  await expect(dialog).toHaveAttribute('data-state', 'fits');
  const retry = await download(page);
  expect(retry.bytes.length).toBeGreaterThan(smaller.bytes.length);
  expect(retry.bytes.length).toBeLessThanOrEqual(500000);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('#wsUndo')).toBeDisabled();
});

test('target compression stops mid-encode, then retries with the current page rotation', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 600;
    const ctx = canvas.getContext('2d');
    for (let k = 0; k < 600; k++) {
      ctx.fillStyle = k % 2 ? '#f00' : '#209';
      ctx.fillRect(0, k, 600, 1);
    }
    const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 1));
    const doc = await PDFLib.PDFDocument.create();
    const sheet = doc.addPage([210, 297]);
    sheet.drawImage(await doc.embedJpg(await jpeg.arrayBuffer()), { x: 5, y: 30, width: 200, height: 200 });
    window.original = new File([await doc.save()], 'Foto.pdf', { type: 'application/pdf' });
    bridge.addFiles([original]);
  });
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit=rotate]').click();
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('#wsCompressionTarget').click();
  await expect(page.locator('.compression-preview[data-ready][data-single]')).toBeVisible();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.resumeEncoding = () => encode.apply(this, args);
      HTMLCanvasElement.prototype.toBlob = encode;
    };
  });
  await page.locator('#ctValue').fill('2');
  await page.locator('#ctRun').click();
  await page.waitForFunction(() => !!window.resumeEncoding);
  await page.locator('#ctStop').click();
  await page.evaluate(() => window.resumeEncoding());
  await expect(page.locator('#compressionDialog')).toHaveAttribute('data-state', 'stopped');
  await expect(page.locator('#ctApply')).toBeHidden();
  await page.locator('#ctRun').click();
  await expect(page.locator('#ctApply')).toBeVisible();
  const { bytes } = await download(page);
  expect((await PDFLib.PDFDocument.load(bytes)).getPage(0).getRotation().angle).toBe(90);
  await page.locator('#ctClose').click();
  await expect(page.locator('#wsUndo')).toBeEnabled();
  expect(await page.evaluate(() => bridge.getFiles()[0] === original)).toBe(true);
});

test('a signed PDF in a reordered set stops both compression modes before composition', async ({ page }) => {
  await start(page);
  const files = [];
  for (const signed of [false, true]) {
    const pdf = await PDFLib.PDFDocument.create();
    pdf.addPage().drawText('Esempio');
    if (signed) pdf.catalog.set(PDFLib.PDFName.of('Perms'), pdf.context.obj({ DocMDP: { Type: 'Sig', ByteRange: [0, 100, 120, 400] } }));
    files.push({ name: signed ? 'Firmato.pdf' : 'Altro.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
  }
  await page.locator('#wsFiles').setInputFiles(files);
  await expect(page.locator('#wsSummary')).toHaveText('2 PDF · 2 pagine');
  await page.locator('[data-page]').last().click();
  await page.locator('[data-edit=rotate]').click();
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('#wsCompressionTarget').click();
  await expect(page.locator('#wsErrorMessage')).toContainText('Firma digitale');
  await expect(page.locator('#compressionDialog')).toHaveCount(0);
  await page.locator('#runTool').click();
  await expect(page.locator('#resultPanel')).toContainText('Firma digitale');
  await expect(page.locator('#wsUndo')).toBeEnabled();
  await expect(page.locator('[data-page]')).toHaveCount(2);
});

test('a failed optional stylesheet leaves regular tools usable and reloads on request', async ({ page }) => {
  let requests = 0;
  await page.route('**/compression-dialog.css', route => {
    if (++requests <= 2) return route.fulfill({ status: 503, body: '' });
    return route.continue();
  });
  await start(page);
  await page.locator('#homeDemo').click();
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  expect(requests).toBe(0);
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('#wsCompressionTarget').click();
  await expect(page.locator('#wsErrorMessage')).toContainText('caricare l’anteprima');
  await expect(page.locator('#runTool')).toBeEnabled();
  await page.locator('#wsCompressionTarget').click();
  await expect(page.locator('.compression-preview[data-ready]')).toBeVisible();
  expect(requests).toBe(3);
  await page.locator('[data-limit="1000"]').click();
  await expect(page.locator('#compressionDialog')).toHaveAttribute('data-state', 'already');
});
