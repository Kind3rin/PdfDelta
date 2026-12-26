import { expect, test } from '@playwright/test';
import verification from '../../verify-local.js';

let server;
test.beforeAll(async () => { server = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => server.server.close(resolve)); });

async function open(page) {
  await page.evaluate(async () => {
    const pdf = await PDFLib.PDFDocument.create();
    pdf.addPage([400, 550]);
    const { workspaceBridge } = await import(new URL('./app.js', document.getElementById('entry').src).href);
    workspaceBridge.addFiles([new File([await pdf.save()], 'pagina.pdf', { type: 'application/pdf' })]);
  });
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
  await page.locator('[data-flow-tool="edit-pdf"]').click();
  await expect(page.locator('#editorPageInfo')).toHaveText('1 / 1');
}

test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || server.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await open(page);
});

async function gesture(page, from, to = null) {
  await page.locator('#editorInkCanvas').evaluate((canvas, { from, to }) => {
    const r = canvas.getBoundingClientRect();
    const apply = (type, [x, y]) => canvas.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 46, clientX: r.x + r.width * x, clientY: r.y + r.height * y,
    }));
    apply('pointerdown', from);
    if (to) apply('pointermove', to);
    apply('pointerup', to || from);
  }, { from, to });
}

async function inkLeft(page) {
  return page.locator('#editorInkCanvas').evaluate(canvas => {
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    let left = width;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i]) left = Math.min(left, (i - 3) / 4 % width);
    }
    return left / width;
  });
}

test('moving text is reversible and preserves its PDF position, size, colour and edge clearance', async ({ page }) => {
  await page.locator('#editorTextInput').fill('Città');
  await page.locator('#editorSize').selectOption('24');
  await page.locator('#editorColor').evaluate(input => { input.value = '#ee0000'; });
  await gesture(page, [.2, .3]);
  const first = await inkLeft(page);
  expect(first).toBeCloseTo(.2, 1);
  await gesture(page, [.22, .29], [.52, .59]);
  expect(await inkLeft(page)).toBeCloseTo(.5, 1);
  await page.locator('#editorUndoInsertion').click();
  await expect.poll(() => inkLeft(page)).toBe(first);
  await page.locator('#editorRedoInsertion').click();
  await expect.poll(() => inkLeft(page)).toBeCloseTo(.5, 1);
  await page.locator('#editorTextInput').fill('Bordo');
  await gesture(page, [.995, .999]);
  const result = await page.evaluate(async () => {
    const output = new Promise(resolve => window.addEventListener('pdfdelta-output', e => resolve(e.detail.blob), { once: true }));
    document.getElementById('editorSave').click();
    const task = pdfjsLib.getDocument({ data: new Uint8Array(await (await output).arrayBuffer()), owner: 'workspace' });
    try {
      const sheet = await (await task.promise).getPage(1);
      const items = (await sheet.getTextContent()).items.filter(item => item.str.trim());
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 550;
      const ctx = canvas.getContext('2d');
      await sheet.render({ canvasContext: ctx, viewport: sheet.getViewport({ scale: 1 }) }).promise;
      const pixels = ctx.getImageData(190, 300, 100, 40).data;
      return {
        items: items.map(({ str, width, transform: t }) => ({ str, size: t[0], x: t[4], y: t[5], end: t[4] + width })),
        red: pixels.some((channel, i) => i % 4 === 0 && channel > 210 && pixels[i + 1] < 30),
      };
    } finally { await task.destroy(); }
  });
  expect(result.red).toBe(true);
  expect(result.items).toHaveLength(2);
  expect(result.items[0]).toMatchObject({ str: 'Città', size: 24 });
  expect(result.items[0].x).toBeCloseTo(200, 1);
  expect(result.items[0].y).toBeCloseTo(220, 1);
  expect(result.items[1].str).toBe('Bordo');
  expect(result.items[1].end).toBeLessThan(400);
  expect(result.items[1].y).toBeGreaterThan(7);
});

test('a pointer drag moves a typed signature without leaving a second copy', async ({ page }) => {
  await page.locator('[data-editor-mode="signature"]').click();
  await page.locator('#editorTextInput').fill('Firma di prova');
  const ink = page.locator('#editorInkCanvas');
  await ink.evaluate(canvas => canvas.scrollIntoView({ behavior: 'instant', block: 'center' }));
  const rect = await ink.boundingBox();
  const x = rect.x + rect.width * .15;
  const y = rect.y + rect.height * .45;
  await page.mouse.click(x, y);
  expect(await inkLeft(page)).toBeCloseTo(.15, 1);
  await page.mouse.move(x + rect.width * .02, y - rect.height * .01);
  await page.mouse.down();
  await page.mouse.move(x + rect.width * .42, y + rect.height * .04, { steps: 6 });
  await page.mouse.up();
  expect(await inkLeft(page)).toBeCloseTo(.55, 1);
  await page.locator('#editorUndoInsertion').click();
  await expect.poll(() => inkLeft(page)).toBeCloseTo(.15, 1);
});

test('drawn signatures move and clearing the session resets the insertion tool', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.locator('#signatureDraw').click();
  const pad = page.locator('#signaturePad');
  await pad.scrollIntoViewIfNeeded();
  const rect = await pad.boundingBox();
  await page.mouse.move(rect.x + 10, rect.y + 10);
  await page.mouse.down();
  await page.mouse.move(rect.x + 80, rect.y + 40, { steps: 4 });
  await page.mouse.up();
  await page.locator('#signaturePadUse').click();
  await gesture(page, [.1, .2]);
  await gesture(page, [.12, .21], [.52, .61]);
  expect(await inkLeft(page)).toBeCloseTo(.5, 1);
  await page.evaluate(() => document.getElementById('clearQueue').click());
  await expect(page.locator('#toolHome')).toBeVisible();
  await open(page);
  await expect(page.locator('[data-editor-mode="text"]')).toHaveClass(/active/);
  await gesture(page, [.1, .2]);
  await expect(page.locator('#editorUndoInsertion')).toBeEnabled();
  expect(errors).toEqual([]);
});
