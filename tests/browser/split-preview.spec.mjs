import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.evaluate(async () => {
    const url = new URL('./split-preview.mjs', document.getElementById('entry').src);
    window.observePages = (await import(url.href)).observePages;
    window.previewFixture = count => {
      const dialog = document.createElement('dialog');
      dialog.id = 'testSplitter';
      dialog.setAttribute('aria-label', 'Dividi PDF');
      const root = document.createElement('div');
      Object.assign(root.style, { height: '255px', overflow: 'auto' });
      dialog.append(root);
      document.body.append(dialog);
      const buttons = Array.from({ length: count }, (_, index) => {
        const button = document.createElement('button');
        button.setAttribute('aria-label', 'Ingrandisci pagina ' + (index + 1));
        Object.assign(button.style, { display: 'block', height: '170px', width: '180px', overflow: 'hidden' });
        root.append(button);
        return button;
      });
      dialog.showModal();
      return { root, buttons };
    };
  });
});

test('offscreen previews release their backing store and zoom handles keyboard, touch and nested focus', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  if (info.project.use.hasTouch) {
    await page.setViewportSize({ width: 320, height: 610 });
    await page.locator('#themeToggle').click();
  }
  await page.evaluate(async () => {
    const doc = await PDFLib.PDFDocument.create();
    for (let i = 0; i < 25; i++) {
      const sheet = doc.addPage([320, 480]);
      sheet.drawText('Proposta ' + (i + 1), { x: 30, y: 380 });
      sheet.drawRectangle({ x: 40, y: 70, width: 140, height: 150, color: PDFLib.rgb(.8, .15, .12) });
      if (i % 2) sheet.setRotation(PDFLib.degrees(90));
    }
    window.source = pdfjsLib.getDocument({ data: await doc.save(), owner: 'workspace' });
    const pdf = await source.promise;
    const { root, buttons } = previewFixture(pdf.numPages);
    window.cleanup = observePages(pdf, root, buttons);
  });
  const root = page.locator('#testSplitter > div');
  const first = root.locator('button').first(), last = root.locator('button').last();
  await expect(first.locator('canvas')).toHaveCount(1);
  await expect(last.locator('canvas')).toHaveCount(0);
  expect(await root.locator('canvas').count()).toBeLessThan(6);
  const sizes = await first.locator('canvas').evaluate(canvas => {
    window.oldThumb = canvas;
    return [canvas.width, canvas.height];
  });
  expect(sizes[0]).toBeLessThanOrEqual(360);
  expect(sizes[1]).toBeLessThanOrEqual(460);
  await root.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(last.locator('canvas')).toHaveCount(1);
  await expect(first.locator('canvas')).toHaveCount(0);
  expect(await page.evaluate(() => [oldThumb.width, oldThumb.height])).toEqual([0, 0]);
  await root.evaluate(el => { el.scrollTop = 0; });
  await expect(first.locator('canvas')).toHaveCount(1);
  if (info.project.use.hasTouch) await first.tap();
  else await first.press('Enter');
  const zoom = page.getByRole('dialog', { name: 'Pagina 1 di 25' });
  await expect(zoom).toBeVisible();
  await expect(page.locator('#splitPreviewClose')).toBeFocused();
  await expect(zoom.locator('canvas')).toBeVisible();
  const detail = await zoom.locator('canvas').evaluate(canvas => {
    window.oldDetail = canvas;
    const pixel = canvas.getContext('2d').getImageData(canvas.width * .3, canvas.height * .7, 1, 1).data;
    return { width: canvas.width, height: canvas.height, red: pixel[0] - pixel[1] };
  });
  expect(detail.red).toBeGreaterThan(100);
  expect(detail.width).toBeGreaterThan(sizes[0]);
  expect(detail.width).toBeLessThanOrEqual(1800);
  expect(detail.height).toBeLessThanOrEqual(2200);
  expect(await zoom.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#splitPreviewTitle')).toHaveText('Pagina 2 di 25');
  await expect(page.locator('#splitPreview canvas')).toBeVisible();
  expect(await page.evaluate(() => oldDetail.width)).toBe(0);
  expect(await page.locator('#splitPreview canvas').evaluate(canvas => canvas.width / canvas.height)).toBeCloseTo(1.5, 2);
  await page.locator('#splitPreviewMore').click();
  await expect(page.locator('#splitPreviewFit')).toHaveText('150%');
  await page.locator('#splitPreviewFit').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#splitPreview')).toHaveCount(0);
  await expect(page.locator('#testSplitter')).toBeVisible();
  await expect(first).toBeFocused();
  await page.evaluate(async () => { cleanup(); await source.destroy(); });
  await expect(root.locator('canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('cleanup cancels outstanding thumbnail and zoom work even when rendering never completes', async ({ page }) => {
  await page.evaluate(() => {
    const { root, buttons } = previewFixture(1);
    const counts = window.renderCounts = { started: 0, cancelled: 0, freed: 0 };
    const pdf = { numPages: 1, async getPage() {
      return {
        getViewport: ({ scale }) => ({ width: 420 * scale, height: 550 * scale }),
        render() {
          counts.started++;
          let reject;
          const promise = new Promise((_, fail) => { reject = fail; });
          return { promise, cancel() { counts.cancelled++; reject(new DOMException('stop', 'AbortError')); } };
        },
        cleanup() { counts.freed++; },
      };
    } };
    window.cleanup = observePages(pdf, root, buttons);
  });
  await expect.poll(() => page.evaluate(() => renderCounts.started)).toBe(1);
  await page.locator('#testSplitter button').click();
  await expect.poll(() => page.evaluate(() => renderCounts.started)).toBe(2);
  expect(await page.evaluate(() => {
    cleanup();
    cleanup();
    return { cancelled: renderCounts.cancelled, overlays: document.querySelectorAll('#splitPreview').length };
  })).toEqual({ cancelled: 2, overlays: 0 });
  await expect.poll(() => page.evaluate(() => renderCounts.freed)).toBe(2);
  await expect(page.locator('#testSplitter [data-loading], #testSplitter canvas')).toHaveCount(0);
});
