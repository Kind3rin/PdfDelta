import { test, expect } from '@playwright/test';
import PDFLib from '../../vendor/pdf-lib.min.js';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
async function openWorkspace(page) {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
}
async function rectangles(page) {
  const pdf = await PDFLib.PDFDocument.create();
  for (const x of [30, 95, 160]) {
    const sheet = pdf.addPage([240, 300]);
    sheet.drawRectangle({ x, y: 120, width: 40, height: 100, color: PDFLib.rgb(0, 0, 1) });
  }
  await openWorkspace(page);
  await page.locator('#wsFiles').setInputFiles({
    name: 'confronto.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()),
  });
  await page.locator('#studioPages').click();
  await expect(page.locator('#wsExport')).toBeEnabled();
}

async function ready(page) {
  await expect(page.locator('#wsPreview[open]:not([aria-busy])')).toBeVisible();
}

test('compare positions using a draggable split, side by side, and measured pixel changes', async ({ page }) => {
  await rectangles(page);
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="right"]').click();
  await page.locator('#wsCompare').click();
  await ready(page);
  const slider = page.locator('#wsCompareSlider');
  await expect(page.locator('#wsComparePage')).toHaveValue('2');
  await expect(slider).toHaveValue('50');
  const bounds = await slider.boundingBox();
  const x = fraction => Math.round(bounds.x + bounds.width * fraction);
  const y = Math.round(bounds.y + bounds.height / 2);
  await page.mouse.move(x(0.5), y);
  await page.mouse.down();
  await page.mouse.move(x(0.8), y, { steps: 4 });
  await page.mouse.up();
  expect(Math.abs(Number(await slider.inputValue()) - 80)).toBeLessThan(2);
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('1');
  await page.locator('[data-compare="side"]').click();
  const left = await page.locator('#wsOriginal').boundingBox();
  const right = await page.locator('#wsCurrent').boundingBox();
  expect(left.x + left.width).toBeLessThan(right.x);
  await page.locator('[data-compare="diff"]').click();
  await ready(page);
  const stats = await page.locator('#wsDifference').evaluate(canvas => {
    const { width, height } = canvas;
    const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    let red = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > pixels[i + 1] + 70) red++;
    }
    return { red, fraction: red / (width * height) };
  });
  // Two non-intersecting rectangles differ. Allow for edge anti-aliasing.
  expect(stats.fraction).toBeCloseTo(2 * 40 * 100 / (240 * 300), 2);
  const note = page.locator('#wsCompareNote');
  await expect(note).toContainText('Confronto visivo');
  expect(Number((await note.locator('strong').innerText()).replace(/\D/g, ''))).toBe(stats.red);
  const input = page.locator('#wsComparePage');
  await input.fill('3');
  await input.press('Enter');
  await ready(page);
  await expect(note).toContainText('0 pixel diversi');
  await expect(page.locator('#wsCompareNext')).toBeDisabled();
  await page.locator('#wsComparePrev').click();
  await ready(page);
  await expect(input).toHaveValue('2');
  expect(Number((await note.locator('strong').innerText()).replace(/\D/g, ''))).toBe(stats.red);
  await page.locator('#wsClosePreview').click();
  await expect(page.locator('#wsCompare')).toBeFocused();
});

test('added and removed positions are explicit, with no phantom page or stale diff', async ({ page }) => {
  await rectangles(page);
  await page.locator('[data-page]').last().click();
  await page.locator('[data-edit="duplicate"]').click();
  await page.locator('#wsCompare').click();
  await ready(page);
  await expect(page.locator('#wsComparePage')).toHaveValue('4');
  await expect(page.locator('#wsOriginal')).toBeHidden();
  await expect(page.locator('#wsCurrent')).toBeVisible();
  await expect(page.locator('.cmp-empty:visible')).toHaveText('Pagina aggiunta');
  await expect(page.locator('[data-compare="diff"]')).toBeDisabled();
  await page.locator('#wsComparePrev').click();
  await ready(page);
  await expect(page.locator('#wsCompareSlider')).toBeVisible();
  await page.locator('[data-compare="diff"]').click();
  await page.locator('#wsCompareNext').click();
  await ready(page);
  await expect(page.locator('#wsDifference')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#wsPreview')).toBeHidden();
  await page.locator('[data-edit="remove"]').click();
  await page.locator('#wsCompare').click();
  await ready(page);
  await expect(page.locator('#wsCurrent')).toBeHidden();
  await expect(page.locator('#wsOriginal')).toBeVisible();
  await expect(page.locator('.cmp-empty:visible')).toHaveText('Pagina rimossa');
});

test('small dark screens, rapid cancellation and Escape over history keep the correct dialog and focus', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 320, height: 612 });
  await rectangles(page);
  await page.locator('#themeToggle').click();
  await page.locator('[data-page]').first().click();
  await page.locator('[data-edit="rotate"]').click();
  await page.evaluate(() => {
    const click = id => document.getElementById(id).click();
    click('wsCompare');
    click('wsCompareNext');
    click('wsClosePreview');
    click('wsCompare');
  });
  await ready(page);
  const dialog = page.locator('#wsPreview');
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  const slider = page.locator('#wsCompareSlider');
  if (info.project.use.hasTouch) {
    const box = await slider.boundingBox();
    await page.touchscreen.tap(Math.round(box.x + box.width * 0.25), Math.round(box.y + box.height * 0.5));
    expect(Math.abs(Number(await slider.inputValue()) - 25)).toBeLessThan(2);
  }
  const dimensions = await dialog.locator('canvas').evaluateAll(nodes => nodes.map(el => el.width / el.height));
  expect(dimensions[0]).toBeCloseTo(240 / 300, 2);
  expect(dimensions[1]).toBeCloseTo(300 / 240, 2);
  await page.locator('#wsCompareMore').click();
  await expect(page.locator('#wsCompareFit')).toHaveText('150%');
  // The page can pan horizontally beside the handle after zooming.
  expect(await slider.evaluate(input => {
    const box = input.getBoundingClientRect();
    const x = box.x + box.width * input.valueAsNumber / 100;
    const y = box.y + 20;
    return document.elementFromPoint(x, y) === input && document.elementFromPoint(x + 54, y) !== input;
  })).toBe(true);
  await page.locator('#wsCompareFit').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect.poll(() => dialog.locator('canvas').evaluateAll(nodes => nodes.every(el => el.width === 0))).toBe(true);
  await page.locator('#wsHistory').click();
  await page.locator('#versionCompare').click();
  await ready(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('#wsHistoryDialog')).toBeVisible();
  await expect(page.locator('#versionCompare')).toBeFocused();
  expect(errors).toEqual([]);
});

test('comparison demo identifies exactly the changed words and prices', async ({ page }) => {
  const url = new URL(process.env.PDFDELTA_TEST_URL || site.origin);
  url.searchParams.set('demo', 'confronto');
  await page.goto(url.href);
  await ready(page);
  await page.locator('[data-compare="text"]').click();
  await ready(page);
  const content = page.locator('#wsTextChanges');
  await expect(content.locator('li')).toHaveCount(3);
  await expect(content.locator('del')).toHaveText(['10', '650,00', '4.990,00', 'Sei']);
  await expect(content.locator('ins')).toHaveText(['12', '780,00', '5.120,00', 'Sette']);
  await expect(content).toContainText('5.120,00 €');
  await expect(content).toContainText('Sette settimane');
  await expect(page.locator('#wsCompareNote')).toContainText('3 variazioni');
  await page.setViewportSize({ width: 320, height: 610 });
  expect(await content.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.locator('[data-compare="diff"]').click();
  await ready(page);
  await expect(page.locator('#wsDifference')).toBeVisible();
  await expect(content).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(content).toBeEmpty();
});

async function letter(revised) {
  const pdf = await PDFLib.PDFDocument.create();
  const body = revised ? ['<em>Novità</em>', 'Contratto', 'Termine'] : ['Contratto', 'Riga rimossa', 'Termine'];
  const first = pdf.addPage([300, 400]);
  body.forEach((text, i) => first.drawText(text, { x: 18, y: 360 - i * 36, size: 15 }));
  const next = pdf.addPage([300, 400]);
  next.drawText('Solo grafica', { x: 10, y: 340 });
  next.drawRectangle({ x: revised ? 80 : 30, y: 70, width: 30, height: 30 });
  const third = pdf.addPage([300, 400]);
  if (revised) third.drawText('Una sola versione', { x: 10, y: 80 });
  pdf.addPage([300, 400]);
  return { name: revised ? 'dopo.pdf' : 'prima.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}

test('comparison opens two PDFs in text mode, handles additions, removals and missing text', async ({ page }) => {
  await openWorkspace(page);
  await page.locator('#homeSearch').fill('confronta');
  await page.locator('[data-home-tool="compare-text"]').click();
  await page.locator('#wsFiles').setInputFiles(await Promise.all([letter(false), letter(true)]));
  const trigger = page.locator('#wsCompareFiles');
  await trigger.click();
  await ready(page);
  await expect(page.locator('[data-compare="text"]')).toHaveAttribute('aria-pressed', 'true');
  const content = page.locator('#wsTextChanges');
  await expect(content.locator('h3')).toHaveText(['Aggiunta', 'Rimozione']);
  await expect(content.locator('em')).toHaveCount(0);
  await expect(content.locator('ins')).toHaveText('<em>Novità</em>');
  await expect(content.locator('del')).toHaveText('Riga rimossa');
  const next = page.locator('#wsCompareNext');
  await next.click();
  await ready(page);
  await expect(content).toContainText('Testo estratto invariato');
  await page.locator('[data-compare="diff"]').click();
  await ready(page);
  await expect(page.locator('#wsCompareNote strong')).not.toHaveText('0 pixel diversi');
  await page.locator('[data-compare="text"]').click();
  await next.click();
  await ready(page);
  await expect(content).toContainText('Testo assente nella versione «Prima»');
  await next.click();
  await ready(page);
  await expect(content).toContainText('Nessun testo estraibile');
  await expect(content).toContainText('OCR');
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('comparison cannot report an unchanged page after partial or excessive extraction', async ({ page }) => {
  await openWorkspace(page);
  const results = await page.evaluate(async () => {
    const { compareText } = await import(new URL('./comparison-text.mjs', document.getElementById('entry').src).href);
    const source = str => ({
      streamTextContent() {
        return new ReadableStream({
          start(controller) {
            controller.enqueue({ items: [{ str, hasEOL: true }] });
            controller.close();
          },
        });
      },
    });
    const good = source('Prova');
    const outcomes = [];
    for (const other of [source('a'.repeat(40001)), source('Prova\ufffd'), { streamTextContent() { throw new Error(); } }]) {
      const { status, changes } = await compareText([good, other]);
      outcomes.push([status, changes.length]);
    }
    const abort = new AbortController();
    let cancelled = false;
    const pending = { streamTextContent: () => new ReadableStream({ cancel() { cancelled = true; } }) };
    const operation = compareText([pending, good], abort.signal);
    abort.abort();
    try { await operation; } catch (error) { outcomes.push([error.name, cancelled]); }
    return outcomes;
  });
  expect(results).toEqual([['limit', 0], ['partial', 0], ['partial', 0], ['AbortError', true]]);
});
