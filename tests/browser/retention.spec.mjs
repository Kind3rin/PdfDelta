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

async function open(page) {
  const doc = await PDFLib.PDFDocument.create();
  for (let i = 0; i < 42; i++) {
    const sheet = doc.addPage(i === 1 ? [120, 4200] : [595, 842]);
    const [width, height] = [sheet.getWidth(), sheet.getHeight()];
    sheet.drawRectangle({ x: 0, y: 0, width, height, color: PDFLib.rgb(.8, .2, .15) });
    sheet.drawText('Pagina ' + (i + 1), { x: 15, y: height - 50, size: 15 });
  }
  const buffer = Buffer.from(await doc.save());
  await page.locator('#wsFiles').setInputFiles({ name: 'Archivio.pdf', buffer, mimeType: 'application/pdf' });
  await page.locator('#studioPages').click();
  await expect(page.locator('[data-page]')).toHaveCount(42);
  await expect(page.locator('#wsExport')).toBeEnabled();
  return buffer;
}

test('recycles offscreen thumbnails below the 60-page limit and bounds tall receipts without changing the PDF', async ({ page }) => {
  const original = await open(page);
  const first = page.locator('[data-position="0"] canvas');
  const receipt = page.locator('[data-position="1"]:not([data-loading]) canvas');
  await expect(receipt).toBeVisible();
  expect(await receipt.evaluate(c => c.width > 0 && c.height <= 713)).toBe(true);
  for (let i = 2; i < 42; i += 3) {
    await page.locator(`[data-position="${i}"]`).scrollIntoViewIfNeeded();
    await expect(page.locator(`[data-position="${i}"]:not([data-loading])`)).toBeVisible();
  }
  await expect.poll(() => first.evaluate(c => c.width * c.height)).toBe(0);
  expect(await page.locator('[data-page] canvas').evaluateAll(nodes =>
    nodes.filter(c => c.width > 0 && c.height > 0).length)).toBeLessThan(24);
  await first.scrollIntoViewIfNeeded();
  await expect(page.locator('[data-position="0"]:not([data-loading])')).toBeVisible();
  const color = await first.evaluate(c => [...c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data]);
  expect(color[0]).toBeGreaterThan(180);
  expect(color[1]).toBeLessThan(70);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#wsExport').click()]);
  expect((await readFile(await file.path())).equals(original)).toBe(true);
});

// Hold the real PDF.js render at its first continuation. Scrolling or closing
// must unblock the queue without waiting for the continuation to run.
async function holdFirstRender(page) {
  await page.evaluate(() => {
    const pdf = window.pdfjsLib;
    const load = pdf.getDocument;
    pdf.getDocument = function (options) {
      const job = load(options);
      pdf.getDocument = load;
      job.promise.then(reader => {
        const get = reader.getPage.bind(reader);
        reader.getPage = async number => {
          if (number !== 1) return get(number);
          reader.getPage = get;
          const sheet = await get(number);
          const render = sheet.render.bind(sheet);
          sheet.render = options => {
            // Studio also renders page 1 on a detached full-size canvas.
            if (!options.canvasContext.canvas.closest('#wsPages')) return render(options);
            const task = render(options);
            sheet.render = render;
            const held = window.held = { canvas: options.canvasContext.canvas };
            task.onContinue = () => { held.paused = true; };
            task.promise.catch(error => { held.error = error.name; });
            return task;
          };
          return sheet;
        };
      });
      return job;
    };
  });
  await open(page);
  await page.waitForFunction(() => window.held?.paused === true);
}

test('an unfinished offscreen render releases its canvas and the last page can still render', async ({ page }) => {
  await holdFirstRender(page);
  await page.locator('[data-page]').last().scrollIntoViewIfNeeded();
  await expect(page.locator('[data-position="41"]:not([data-loading])')).toBeVisible();
  expect(await page.evaluate(() => [held.error, held.canvas.width, held.canvas.height]))
    .toEqual(['RenderingCancelledException', 0, 0]);
  await page.locator('[data-page]').first().scrollIntoViewIfNeeded();
  await expect(page.locator('[data-position="0"]:not([data-loading]) canvas')).toBeVisible();
});

test('closing a document during rendering zeroes even a retained canvas and allows a fresh import', async ({ page }) => {
  await holdFirstRender(page);
  await page.evaluate(() => document.querySelector('#clearQueue').click());
  await expect(page.locator('#homeUpload')).toBeVisible();
  expect(await page.evaluate(() => [held.error, held.canvas.isConnected, held.canvas.width, held.canvas.height]))
    .toEqual(['RenderingCancelledException', false, 0, 0]);
  await open(page);
  await expect(page.locator('[data-position="0"]:not([data-loading]) canvas')).toBeVisible();
  await expect(page.locator('#wsUndo')).toBeDisabled();
});
