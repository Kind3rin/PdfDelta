import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });

const ready = page => expect(page.locator('#studioSheet[aria-busy=false]')).toBeVisible();
const box = page => page.locator('#studioSheet').boundingBox();
const center = r => ({ x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) });

async function open(page) {
  const origin = process.env.PDFDELTA_TEST_URL || site.origin;
  await page.goto(new URL('?demo=proposta', origin).href);
  await ready(page);
  await page.evaluate(() => document.fonts.ready);
  return box(page);
}

function anchored(before, after, start, end = start) {
  for (const [axis, side] of [['x', 'width'], ['y', 'height']]) {
    const fraction = (start[axis] - before[axis]) / before[side];
    expect(Math.abs(after[axis] + fraction * after[side] - end[axis])).toBeLessThan(3);
  }
}

test('zoom controls fit a narrow screen, preserve the centre and reset on navigation', async ({page}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const initial = await open(page);
  const toolbar = page.locator('#studio .studio-bottom');
  for (const id of ['studioPrev','studioNum','studioNext','studioMinus','studioPlus','studioFit','wsUndo','wsRedo']) {
    await expect(toolbar.locator('#' + id)).toBeInViewport({ratio: .98});
  }
  const plus = page.locator('#studioPlus');
  await plus.press('Enter');
  await ready(page);
  const larger = await box(page);
  expect(larger.width / initial.width).toBeCloseTo(1.25, 2);
  anchored(initial, larger, center(initial));
  await page.locator('#studioMinus').click();
  await ready(page);
  expect((await box(page)).width).toBeCloseTo(initial.width, 0);
  await plus.click();
  await ready(page);
  await page.locator('#studioNext').click();
  await expect(page.locator('#studioNum')).toHaveText('2 di 3');
  await ready(page);
  expect((await box(page)).width).toBeCloseTo(initial.width, 0);
  await expect(page.locator('#wsUndo')).toBeDisabled();
});

test('double tap keeps the touched point in place, then fits the page and leaves single-tap editing available', async ({page},info) => {
  const initial = await open(page);
  const x = Math.round(initial.x + .39 * initial.width), y = Math.round(initial.y + .42 * initial.height);
  if (info.project.use.hasTouch) {
    const tap = () => page.touchscreen.tap(x, y);
    await tap();
    await tap();
    await ready(page);
    const enlarged = await box(page);
    expect(enlarged.width / initial.width).toBeCloseTo(2, 2);
    anchored(initial, enlarged, {x,y});
    await expect(page.locator('#studioContext')).toBeHidden();
    await tap();
    await tap();
    await ready(page);
    expect((await box(page)).width).toBeCloseTo(initial.width, 0);
    await tap();
  } else {
    await page.mouse.click(x, y);
  }
  await page.locator('#studioContext [aria-label="Scrivi qui"]').click();
  await page.locator('#studioTextInput').fill('Revisione');
  await page.locator('#studioTextInput').press('Enter');
  await expect(page.locator('#wsUndo')).toBeEnabled();
});

// Chromium can deliver two simultaneous contacts through its input pipeline.
// The other profiles exercise zoom and mark movement with the available input.
test('zoom, pan and move a signature without changing the page on a two-finger gesture', async ({page,browserName},info) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const initial = await open(page);
  const cdp = browserName === 'chromium' && info.project.use.hasTouch ? await page.context().newCDPSession(page) : null;
  const touch = (type, ...points) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map((p, id) => ({...p, id})),
  });
  async function drag(from, dx, dy) {
    if (cdp) {
      await touch('touchStart', from);
      await touch('touchMove', { x: from.x + dx, y: from.y + dy });
      await touch('touchEnd');
    } else {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
      await page.mouse.up();
    }
  }
  const start = center(initial);
  if (cdp) {
    const end = { x: start.x + 19, y: start.y - 27 };
    const pair = (p, gap) => [{x:p.x-gap, y:p.y}, {x:p.x+gap, y:p.y}];
    await touch('touchStart', ...pair(start, 43));
    await touch('touchMove', ...pair(start, 70));
    await expect.poll(async () => (await box(page)).width).toBeGreaterThan(initial.width * 1.5);
    await touch('touchCancel');
    await expect.poll(async () => (await box(page)).width).toBeCloseTo(initial.width, 0);
    await page.locator('[data-pen=highlight]').click();
    await touch('touchStart', ...pair(start, 43));
    await touch('touchMove', ...pair(end, 86));
    await touch('touchEnd');
    await ready(page);
    const enlarged = await box(page);
    expect(enlarged.width / initial.width).toBeCloseTo(2, 1);
    anchored(initial, enlarged, start, end);
    expect(await page.evaluate(() => visualViewport.scale)).toBeCloseTo(1, 2);
    await expect(page.locator('#studioContext')).toBeHidden();
  } else {
    await page.locator('#studioPlus').click();
    await ready(page);
  }
  await expect(page.locator('#wsUndo')).toBeDisabled();
  const before = await box(page);
  await drag(start, 0, -32);
  expect((await box(page)).y - before.y).toBeCloseTo(-32, 0);
  await page.locator('#studioSign').click();
  await page.locator('#studioSignatureType').click();
  await page.locator('#studioSignatureName').fill('Forma');
  await page.locator('#studioSignatureDialog [value=page]').check();
  await page.locator('#studioSignatureConfirm').click();
  const selection = page.locator('#studioSelection');
  await expect(selection).toBeInViewport();
  const original = center(await selection.boundingBox());
  await drag(original, 23, 18);
  const moved = center(await selection.boundingBox());
  expect(moved.x - original.x).toBeCloseTo(23, 0);
  expect(moved.y - original.y).toBeCloseTo(18, 0);
  await page.locator('[data-pen=highlight]').click();
  await drag({x:start.x-62, y:start.y-77}, 88, 14);
  await expect(selection).toBeVisible();
  expect((await selection.boundingBox()).width).toBeCloseTo(88, 0);
  if (await page.locator('[data-pen=draw]').isVisible()) {
    await page.locator('[data-pen=draw]').click();
  } else {
    await page.locator('#studioMenu').click();
    await page.locator('#studioMore').getByRole('button', { name: 'Disegna' }).click();
  }
  await drag({x:start.x-55, y:start.y+80}, 64, 15);
  await expect(selection).toBeVisible();
  expect((await selection.boundingBox()).width).toBeGreaterThan(64);
  expect(errors).toEqual([]);
});
