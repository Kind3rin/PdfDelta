import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import PDFLib from '../../vendor/pdf-lib.min.js';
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

async function fixture(page) {
  const png = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#e61047';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = 'white';
    ctx.fillRect(6, 12, 12, 4);
    return [...new Uint8Array(await (await new Promise(resolve => canvas.toBlob(resolve))).arrayBuffer())];
  });
  const doc = await PDFLib.PDFDocument.create();
  doc.setTitle('TITOLO RISERVATO');
  doc.setAuthor('AUTORE PRIVATO');
  await doc.attach(new TextEncoder().encode('ALLEGATO SEGRETO'), 'personale.txt');
  const first = doc.addPage([420, 540]);
  first.setCropBox(20, 40, 360, 440);
  first.setRotation(PDFLib.degrees(90));
  first.drawRectangle({ x: 30, y: 58, width: 40, height: 50, color: PDFLib.rgb(.05, .75, .12) });
  first.drawImage(await doc.embedPng(new Uint8Array(png)), { x: 128, y: 180, width: 128, height: 116 });
  first.drawText('DATI 247', { x: 143, y: 251, size: 15 });
  const second = doc.addPage([500, 300]);
  second.drawText('TESTO VISIBILE', { x: 40, y: 200, size: 22 });
  second.drawText('TESTO NASCOSTO', { x: 40, y: 120, size: 22, opacity: 0 });
  const field = doc.getForm().createTextField('campo');
  field.setText('MODULO');
  field.addToPage(second, { x: 40, y: 45, width: 130, height: 30 });
  return Buffer.from(await doc.save());
}

async function start(page) {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  const buffer = await fixture(page);
  const event = page.waitForEvent('filechooser');
  await page.locator('#homeUpload').click();
  await (await event).setFiles({ name: 'dati-privati.pdf', mimeType: 'application/pdf', buffer });
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('#quickRedact').click();
  await expect(page.locator('#rdPaper canvas')).toBeVisible();
  expect(await page.locator('#redaction').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator('#rdApply')).toBeDisabled();
}

async function drag(page, from, to) {
  const box = await page.locator('#rdPaper').boundingBox();
  if (page.context().browser().browserType().name() === 'chromium' && page.viewportSize().width < 500) {
    const session = await page.context().newCDPSession(page);
    const send = (type, p) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: p ? [{ x: box.x + p[0] * box.width, y: box.y + p[1] * box.height, id: 13 }] : [],
    });
    try {
      await send('touchStart', from);
      await send('touchMove', to);
      await send('touchEnd');
    } finally { await session.detach(); }
    return;
  }
  await page.mouse.move(box.x + from[0] * box.width, box.y + from[1] * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0] * box.width, box.y + to[1] * box.height, { steps: 6 });
  await page.mouse.up();
}

test('burns redactions into the downloaded pixels and discards all original text, metadata, form fields and attachments', async ({ page }) => {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await start(page);
  const center = () => page.locator('#rdPaper canvas').evaluate(canvas =>
    [...canvas.getContext('2d').getImageData(canvas.width * .4, canvas.height * .4, 1, 1).data]);
  expect((await center())[0]).toBeGreaterThan(180);
  await drag(page, [.68, .75], [.22, .22]);
  await expect(page.locator('#rdCount')).toContainText('1 area');
  await page.locator('#rdUndo').click();
  await expect(page.locator('#rdApply')).toBeDisabled();
  await page.locator('#rdRedo').click();
  await page.locator('#rdMore').click();
  await expect(page.locator('#rdZoom')).toHaveText('125%');
  await page.locator('#rdNext').click();
  await expect(page.locator('#rdPaper canvas')).toBeVisible();
  await expect(page.locator('.rd-area')).toHaveCount(0);
  await page.locator('#rdCount').click();
  await expect(page.locator('.rd-area')).toHaveCount(1);
  await page.locator('#rdApply').click();
  await expect(page.locator('#rdApply')).toHaveText('Applica al PDF');
  await expect(page.locator('#rdApply')).toBeEnabled();
  await expect(page.locator('#rdOverlay')).toBeHidden();
  expect(await center()).toEqual([0, 0, 0, 255]);
  await page.locator('#rdApply').click();
  await expect(page.locator('#redaction')).toHaveCount(0);
  await expect(page.locator('#wsTitle')).toHaveText('Documento-oscurato.pdf');
  await page.locator('#wsHistory').click();
  await expect(page.locator('#versionsList [aria-current="step"] strong')).toHaveText('Oscura dati');
  await page.locator('#versionsClose').click();
  const download = page.waitForEvent('download');
  await page.locator('#wsExport').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Documento-oscurato.pdf');
  const bytes = await readFile(await file.path());
  const pdf = await PDFLib.PDFDocument.load(bytes, { updateMetadata: false });
  expect(pdf.getPages().map(p => [p.getWidth(), p.getHeight(), p.getRotation().angle])).toEqual([[440, 360, 0], [500, 300, 0]]);
  expect(pdf.getAuthor()).toBeUndefined();
  expect(pdf.getTitle()).toBeUndefined();
  for (const key of ['Names', 'AcroForm', 'Metadata', 'OCProperties', 'OpenAction', 'AF']) {
    expect(pdf.catalog.has(PDFLib.PDFName.of(key))).toBe(false);
  }
  // Inspect the actual decompressed sample data, independent of PDF rendering.
  const images = pdf.context.enumerateIndirectObjects().map(([, item]) => item)
    .filter(obj => obj instanceof PDFLib.PDFRawStream && obj.dict.lookup(PDFLib.PDFName.of('Subtype')) === PDFLib.PDFName.of('Image'));
  expect(images).toHaveLength(2);
  const image = images[0];
  const rgb = PDFLib.decodePDFRawStream(image).decode();
  const width = image.dict.lookup(PDFLib.PDFName.of('Width')).asNumber();
  const height = image.dict.lookup(PDFLib.PDFName.of('Height')).asNumber();
  expect(rgb.length).toBe(width * height * 3);
  for (let y = Math.floor(height * .26); y < height * .71; y++) {
    const samples = rgb.subarray((y * width + Math.floor(width * .26)) * 3, (y * width + Math.floor(width * .65)) * 3);
    if (samples.some(v => v !== 0)) throw new Error('Dati RGB residui sotto la censura');
  }
  const check = await page.evaluate(async data => {
    const task = pdfjsLib.getDocument({ data: new Uint8Array(data), owner: 'workspace' });
    try {
      const reader = await task.promise;
      const text = [], annotations = [];
      let center, marker, visible;
      for (let i = 1; i <= reader.numPages; i++) {
        const sheet = await reader.getPage(i);
        text.push(...(await sheet.getTextContent()).items);
        annotations.push(...await sheet.getAnnotations());
        const viewport = sheet.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        if (i === 1) {
          center = [...ctx.getImageData(180, 160, 1, 1).data];
          marker = [...ctx.getImageData(42, 30, 1, 1).data];
        } else {
          visible = ctx.getImageData(40, 65, 250, 50).data.some(value => value < 60);
        }
      }
      const files = await reader.getAttachments();
      return { text, annotations, center, marker, visible, attachments: files?.size ?? Object.keys(files || {}).length };
    } finally { await task.destroy(); }
  }, [...bytes]);
  expect(check).toMatchObject({ text: [], annotations: [], center: [0, 0, 0, 255], visible: true, attachments: 0 });
  expect(check.marker[1]).toBeGreaterThan(160);
  expect(check.marker[0]).toBeLessThan(30);
  expect(errors).toEqual([]);
});

test('cancellation and review edits leave the source document unchanged', async ({ page }) => {
  await start(page);
  await page.locator('#rdInsert').click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  await drag(page, [.5, .5], [.6, .6]);
  const area = page.locator('.rd-area');
  await expect.poll(() => area.evaluate(el => parseFloat(el.style.left))).toBeGreaterThan(43);
  const corner = await area.evaluate(el => {
    const paper = el.parentElement.getBoundingClientRect();
    const { right, bottom } = el.getBoundingClientRect();
    return [(right - paper.x) / paper.width, (bottom - paper.y) / paper.height];
  });
  await drag(page, corner, [.83, .8]);
  await expect.poll(() => area.evaluate(el => parseFloat(el.style.width))).toBeGreaterThan(33);
  await page.evaluate(() => {
    const message = document.getElementById('rdMessage');
    const observer = new MutationObserver(() => {
      if (!message.textContent.startsWith('Pagina 2')) return;
      observer.disconnect();
      document.getElementById('rdCancel').click();
    });
    observer.observe(message, { childList: true });
  });
  await page.locator('#rdApply').click();
  await expect(page.locator('#rdHint')).toContainText('annullata');
  await expect(page.locator('.rd-area')).toHaveCount(1);
  await page.locator('#rdApply').click();
  await expect(page.locator('#rdBack')).toBeVisible();
  await page.locator('#rdBack').click();
  await expect(page.locator('.rd-area')).toHaveCount(1);
  await page.locator('#rdClose').click();
  await expect(page.locator('#wsTitle')).toHaveText('dati-privati.pdf');
  await expect(page.locator('#wsUndo')).toBeDisabled();
});
