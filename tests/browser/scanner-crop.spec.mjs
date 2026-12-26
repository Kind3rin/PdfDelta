import { expect, test } from '@playwright/test';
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

const handles = '.scanner-crop-handle';
const lens = '.scanner-crop-lens';
const frame = '.scanner-crop-frame';
const changes = page => page.evaluate(() => window.cropTest.calls);
test.beforeEach(async ({ page }, info) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  const base = await page.locator('#entry').evaluate(node => node.src);
  await page.evaluate(async ({ base, touch }) => {
    const { createCrop } = await import(new URL('./scanner-crop.mjs', base).href);
    const { validCorners } = await import(new URL('./scanner-engine.mjs', base).href);
    const scene = document.createElement('div');
    Object.assign(scene.style, { position:'fixed', inset:'0', zIndex:'10000', display:'grid', placeItems:'center', background:'#20232a' });
    const holder = document.createElement('div');
    Object.assign(holder.style, { position:'relative', width: touch ? '330px' : '840px', height: touch ? '340px' : '680px' });
    scene.append(holder);
    document.body.append(scene);
    const source = document.createElement('canvas');
    source.width = 640;
    source.height = 420;
    const ctx = source.getContext('2d');
    for (const [i, color] of ['#ff0000', '#00ff00', '#0000ff', '#ffff00'].entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(i % 2 * 320, Math.floor(i / 2) * 210, 320, 210);
    }
    const original = Object.freeze([{ x:.1, y:.12 }, { x:.95, y:.2 }, { x:.8, y:.86 }, { x:.13, y:.92 }].map(Object.freeze));
    const calls = [];
    const crop = createCrop(holder, { onChange(corners) {
      if (!validCorners(corners)) throw new Error('Invalid callback');
      calls.push(corners.map(point => ({ ...point })));
      // Simulate an owner changing its copy. Internal geometry must not change.
      corners[1].x = .01;
    } });
    window.cropTest = { source, original, holder, crop, calls, before: source.toDataURL() };
    crop.show(source, original);
  }, { base, touch: info.project.use.hasTouch });
  await expect(page.locator(handles)).toHaveCount(4);
  await expect(page.locator(frame)).toBeVisible();
});

test('drag respects grab offset and shows the magnified source independently of the preview', async ({ page, browserName }, info) => {
  const box = await page.locator(frame).boundingBox();
  expect(box.width / box.height).toBeCloseTo(640 / 420, 2);
  const first = await page.locator(handles).first().boundingBox();
  expect(first.width).toBeGreaterThanOrEqual(44);
  const x = first.x + first.width / 2 + 8, y = first.y + first.height / 2 - 4;
  const dx = Math.round(box.width * .15), dy = Math.round(box.height * .2);
  const touch = browserName === 'chromium' && info.project.use.hasTouch ? await page.context().newCDPSession(page) : null;
  if (touch) await touch.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{ x, y }] });
  else { await page.mouse.move(x, y); await page.mouse.down(); }
  await expect(page.locator(lens)).toBeVisible();
  expect(await changes(page)).toEqual([]);
  if (touch) await touch.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{ x:x + dx, y:y + dy }] });
  else await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await expect.poll(async () => (await changes(page)).length).toBeGreaterThan(0);
  expect(await page.locator(lens).evaluate(canvas => {
    const p = canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
    return Array.from(p.data);
  })).toEqual([255, 0, 0, 255]);
  if (touch) await touch.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
  else await page.mouse.up();
  await expect(page.locator(lens)).toBeHidden();
  const result = (await changes(page)).at(-1);
  expect(Math.abs(result[0].x - (.1 + dx / box.width))).toBeLessThan(.008);
  expect(Math.abs(result[0].y - (.12 + dy / box.height))).toBeLessThan(.008);
  expect(result.slice(1)).toEqual([{ x:.95, y:.2 }, { x:.8, y:.86 }, { x:.13, y:.92 }]);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('keyboard uses source pixels, including ten-pixel steps, and announces the position', async ({ page }) => {
  const last = page.getByRole('button', { name: 'Angolo in basso a sinistra' });
  await last.focus();
  await expect(last).toHaveAccessibleDescription(/frecce.*Maiusc.*pixel da sinistra/i);
  await last.press('Enter');
  await expect(page.locator(lens)).toBeVisible();
  await last.press('Enter');
  await expect(page.locator(lens)).toBeHidden();
  await last.press('ArrowRight');
  await last.press('Shift+ArrowUp');
  const updates = await changes(page);
  expect(updates).toHaveLength(2);
  expect(updates[0][3].x).toBeCloseTo(.13 + 1 / 640, 8);
  expect(updates[1][3].y).toBeCloseTo(.92 - 10 / 420, 8);
  await expect(page.locator(lens)).toBeVisible();
  await expect(page.locator('.scanner-crop [role="status"]')).toContainText('84 pixel da sinistra');
  await page.locator(handles).first().focus();
  await expect(page.locator(lens)).toBeHidden();
});

test('invalid drags are rejected, other touches ignored, and cancellation releases the handle', async ({ page }) => {
  const data = await page.locator(handles).first().evaluate(handle => {
    const { calls } = window.cropTest;
    const frame = handle.parentElement.getBoundingClientRect();
    const dispatch = (type, x, y, id = 31) => handle.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerType:'touch', pointerId:id, button:0,
      clientX:frame.left + frame.width * x, clientY:frame.top + frame.height * y,
    }));
    dispatch('pointerdown', .1, .12);
    dispatch('pointermove', .18, .16, 32);
    dispatch('pointerup', .18, .16, 32);
    dispatch('pointermove', .99, .99);
    const before = calls.length;
    dispatch('pointermove', -.5, -.5);
    dispatch('pointercancel', 0, 0);
    dispatch('pointermove', .15, .16);
    return { before, after: calls.length, corner: calls.at(-1)?.[0] };
  });
  expect(data).toEqual({ before: 0, after: 1, corner: { x: 0, y: 0 } });
  await expect(page.locator(lens)).toBeHidden();
});

test('new sheet, resizing and destruction leave original pixels and corner values intact', async ({ page }) => {
  await page.locator(handles).nth(2).press('ArrowUp');
  await page.evaluate(() => {
    const { holder, crop } = window.cropTest;
    const portrait = document.createElement('canvas');
    portrait.width = 360;
    portrait.height = 720;
    Object.assign(holder.style, { width:'292px', height:'210px' });
    crop.show(portrait, [{ x:0, y:0 }, { x:1, y:0 }, { x:1, y:1 }, { x:0, y:1 }]);
  });
  await expect(page.locator(lens)).toBeHidden();
  await expect(page.locator(handles)).toHaveCount(4);
  await expect.poll(async () => (await page.locator(frame).boundingBox()).height).toBeCloseTo(158, 0);
  await page.evaluate(() => { window.cropTest.holder.style.height = '380px'; });
  await expect.poll(async () => (await page.locator(frame).boundingBox()).height).toBeCloseTo(328, 0);
  expect(await page.locator(handles).evaluateAll(all => {
    const r = window.cropTest.holder.getBoundingClientRect();
    return all.every(el => {
      const b = el.getBoundingClientRect();
      return b.left >= r.left && b.top >= r.top && b.right <= r.right && b.bottom <= r.bottom;
    });
  })).toBe(true);
  await page.locator(handles).first().press('ArrowLeft');
  expect(await changes(page)).toHaveLength(1);
  // A different photo of the same size must be redrawn even when it was
  // selected while the stage was not visible.
  await page.evaluate(() => {
    const { holder, crop, original } = window.cropTest;
    const next = document.createElement('canvas');
    next.width = 360;
    next.height = 720;
    next.getContext('2d').fillRect(0, 0, 360, 720);
    holder.style.display = 'none';
    crop.show(next, original);
    holder.style.display = '';
  });
  await expect.poll(() => page.locator('.scanner-crop-preview').evaluate(canvas =>
    canvas.width && canvas.getContext('2d').getImageData(1, 1, 1, 1).data[3]
  )).toBe(255);
  const last = await page.locator(handles).last().boundingBox();
  await page.mouse.move(last.x + 24, last.y + 24);
  await page.mouse.down();
  await expect(page.locator(lens)).toBeVisible();
  const cleared = await page.evaluate(() => {
    const { crop, source, before, original, holder } = window.cropTest;
    const canvases = [...holder.querySelectorAll('canvas')];
    crop.destroy();
    return !holder.childElementCount && source.toDataURL() === before && original[2].y === .86 &&
      canvases.every(canvas => canvas.width === 0 && canvas.height === 0);
  });
  await page.mouse.move(55, 55);
  await page.mouse.up();
  expect(cleared).toBe(true);
  expect(await changes(page)).toHaveLength(1);
});
