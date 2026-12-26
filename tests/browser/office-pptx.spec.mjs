import { expect, test } from '@playwright/test';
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
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function source() {
  const doc = await PDFLib.PDFDocument.create();
  doc.setAuthor('Autore privato');
  const font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBoldOblique);
  const a = doc.addPage([600, 400]);
  a.drawRectangle({ x: 25, y: 25, width: 120, height: 45, color: PDFLib.rgb(0, 0, 1) });
  a.drawText('Caffè & tè', { x: 30, y: 300, size: 24, font, color: PDFLib.rgb(1, 0, 0) });
  const b = doc.addPage([600, 400]);
  b.setRotation(PDFLib.degrees(90));
  b.drawText('Seconda', { x: 100, y: 300, size: 18 });
  // An opaque shape covers this word. It must not reappear as selectable slide text.
  const c = doc.addPage([600, 400]);
  c.drawText('NASCOSTO', { x: 20, y: 260, size: 20 });
  c.drawRectangle({ x: 10, y: 235, width: 200, height: 60, color: PDFLib.rgb(0, 0, 0) });
  return { name: 'Offerta.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function convert(page, mode) {
  const external = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (/^https?:/.test(url.protocol) && url.origin !== new URL(page.url()).origin) external.push(url.origin);
  });
  await page.locator('#homeSearch').fill('powerpoint');
  await page.locator('[data-home-tool="pdf-to-powerpoint"]').click();
  const choosing = page.waitForEvent('filechooser');
  await page.locator('#flowOpen').click();
  await (await choosing).setFiles(await source());
  const select = page.locator('[data-option="mode"]');
  await expect(select).toHaveValue('editable');
  if (mode === 'visual') {
    await select.selectOption('visual');
    await page.locator('[data-option="range"]').fill('1');
  }
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#runTool').click()]);
  expect(file.suggestedFilename()).toBe('Offerta.pptx');
  await expect(page.locator('#wsTitle')).toHaveText('Offerta.pdf');
  expect(external).toEqual([]);
  return (await readFile(await file.path())).toString('base64');
}

// Inspect the actual downloaded file. Check CRCs and the full local relationship
// graph, then decode the background image to detect duplicate baked-in text.
async function inspect(page, bytes) {
  return page.evaluate(async data => {
    const zip = await JSZip.loadAsync(data, { base64: true, checkCRC32: true });
    const parser = new DOMParser();
    const parts = {};
    for (const file of zip.file(/\.(xml|rels)$/)) {
      const content = await file.async('string');
      const doc = parser.parseFromString(content, 'application/xml');
      if (doc.querySelector('parsererror') || /Autore privato|NASCOSTO/.test(content)) throw Error(file.name);
      parts[file.name] = doc;
      if (!file.name.endsWith('.rels')) continue;
      const base = new URL(file.name.replace('_rels/', ''), 'https://package.invalid/');
      for (const rel of doc.getElementsByTagNameNS('*', 'Relationship')) {
        const url = new URL(rel.getAttribute('Target'), base);
        if (rel.getAttribute('TargetMode') === 'External' || url.origin !== base.origin || !zip.file(url.pathname.slice(1))) {
          throw Error('Invalid relationship in ' + file.name);
        }
      }
    }
    const attrs = (node, tag) => Object.fromEntries([...node.getElementsByTagNameNS('*', tag)[0].attributes]
      .map(attr => [attr.name, attr.value]));
    const presentation = parts['ppt/presentation.xml'];
    const slides = [...presentation.getElementsByTagNameNS('*', 'sldId')].map((_, index) => {
      const slide = parts['ppt/slides/slide' + (index + 1) + '.xml'];
      const pictures = slide.getElementsByTagNameNS('*', 'pic');
      const boxes = [...slide.getElementsByTagNameNS('*', 'sp')].map(node => ({
        text: node.getElementsByTagNameNS('*', 't')[0].textContent,
        style: attrs(node, 'rPr'), color: attrs(node, 'srgbClr').val, font: attrs(node, 'latin').typeface,
        rotation: attrs(node, 'xfrm').rot, off: attrs(node, 'off'), ext: attrs(node, 'ext'),
      }));
      return {
        boxes, images: pictures.length, off: attrs(pictures[0], 'off'), ext: attrs(pictures[0], 'ext'),
        embedded: attrs(pictures[0], 'blip')['r:embed'],
      };
    });
    const file = zip.file(/^ppt\/media\/image1\./)[0];
    const bitmap = await createImageBitmap(await file.async('blob'));
    const canvas = document.createElement('canvas');
    const { width, height } = bitmap;
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const { data: pixels } = context.getImageData(0, 0, width, height);
    let red = 0, blue = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 180 && pixels[i + 1] < 80 && pixels[i + 2] < 80) red++;
      if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] > 180) blue++;
    }
    return { size: attrs(presentation, 'sldSz'), slides, red, blue, width, height };
  }, bytes);
}

test('editable PowerPoint keeps text separate from graphics, centres rotated pages and protects covered content', async ({ page }) => {
  const result = await inspect(page, await convert(page, 'editable'));
  expect(result.size).toMatchObject({ cx: '7620000', cy: '5080000' });
  expect(result.slides).toHaveLength(3);
  const [first, second, third] = result.slides;
  expect(first).toMatchObject({ images: 1, embedded: 'rId2', off: { x: '0', y: '0' } });
  expect(first.boxes).toHaveLength(1);
  expect(first.boxes[0]).toMatchObject({
    text: 'Caffè & tè', style: { b: '1', i: '1', sz: '2400' }, color: 'FF0000', font: 'Arial',
    off: { x: '381000' }, ext: { cy: '304800' },
  });
  expect(result.blue).toBeGreaterThan(10000);
  expect(result.red).toBe(0);
  expect(second).toMatchObject({
    images: 1, off: { x: '2116667', y: '0' }, ext: { cx: '3386667', cy: '5080000' },
    boxes: [{ text: 'Seconda', style: { sz: '1200' }, rotation: '5400000' }],
  });
  expect(third).toMatchObject({ images: 1, boxes: [] });
});

test('visual PowerPoint embeds full resolution artwork and text in one image for the selected range', async ({ page }) => {
  const result = await inspect(page, await convert(page, 'visual'));
  expect(result.slides).toMatchObject([{ boxes: [], images: 1, embedded: 'rId2' }]);
  expect([result.width, result.height]).toEqual([1200, 800]);
  expect(result.red).toBeGreaterThan(300);
  expect(result.blue).toBeGreaterThan(10000);
});

test('direct PPTX writer preserves Unicode and spaces, rotates around the PDF origin and cancels during ZIP creation', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { makePptx } = await import(new URL('office-pptx.mjs', document.querySelector('#entry').src).href);
    const canvas = document.createElement('canvas');
    const jpeg = canvas.toDataURL('image/jpeg').split(',')[1];
    const image = { bytes: Uint8Array.from(atob(jpeg), c => c.charCodeAt(0)), type: 'jpeg' };
    const run = {
      text: '  à  <a:t> & \u0001🎨  ', x: 20, y: 150, width: 100, height: 10, size: 10, angle: -90,
      color: 'ABCDEF', font: 'Courier New',
    };
    const pages = [{ number: 7, width: 300, height: 150, runs: [run], image }];
    const controller = new AbortController();
    const status = await makePptx(pages, {
      signal: controller.signal, progress: value => { if (value > .7 && value < 1) controller.abort(); },
    }).then(() => 'finished', error => error.name);
    const steps = [];
    const blob = await makePptx(pages, { progress: value => steps.push(value) });
    return { bytes: btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))), type: blob.type, status, steps };
  });
  expect(result.status).toBe('AbortError');
  expect(result.type).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
  expect(result.steps.at(-1)).toBe(1);
  expect(result.steps).toEqual([...result.steps].sort((a, b) => a - b));
  const { slides } = await inspect(page, result.bytes);
  expect(slides[0].boxes).toMatchObject([{
    text: '  à  <a:t> & 🎨  ', rotation: '16200000', off: { x: '-317500', y: '1206500' },
    font: 'Courier New', color: 'ABCDEF',
  }]);
});
