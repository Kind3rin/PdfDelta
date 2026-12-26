import { test, expect } from '@playwright/test';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.evaluate(async () => {
    const src = document.querySelector('#entry').src;
    window.scanner = await import(new URL('./scanner-engine.mjs', src).href);
    window.demo = await import(new URL('./scanner-demo.mjs', src).href);
    window.full = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    window.surface = (width, height) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas.getContext('2d', { willReadFrequently: true });
    };
    window.distance = (canvas, corners, truth) => Math.max(...corners.map((p, i) =>
      Math.hypot((p.x - truth[i].x) * canvas.width, (p.y - truth[i].y) * canvas.height)));
  });
});

test('both JPEG examples are straightened without dark desk edges', async ({ page }, info) => {
  const results = await page.evaluate(async () => {
    const { scannerTruth, scannerExample } = window.demo;
    const { detectPaper, rectify, validCorners, paperSize } = window.scanner;
    const metrics = [];
    for (const [i, file] of (await scannerExample()).entries()) {
      const bitmap = await createImageBitmap(file);
      const ctx = surface(bitmap.width, bitmap.height);
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      let last = performance.now(), gap = 0;
      const sample = () => {
        const now = performance.now();
        gap = Math.max(gap, now - last);
        last = now;
      };
      const timer = setInterval(sample, 2);
      const t = performance.now();
      const { detected, corners } = await detectPaper(ctx.canvas);
      const mid = performance.now();
      const output = await rectify(ctx.canvas, corners);
      const end = performance.now();
      sample();
      clearInterval(timer);
      const { width, height } = output;
      const data = output.getContext('2d').getImageData(0, 0, width, height).data;
      let desk = 0, ink = 0, red = 0;
      for (let y = 0; y < height; y++) for (let x = 0, p = y * width * 4; x < width; x++, p += 4) {
        if (data[p + 1] < 128 && (x < 2 || y < 2 || x >= width - 2 || y >= height - 2)) desk++;
        if (data[p] < 80) ink++;
        if (data[p] > 170 && data[p + 1] < 90) red++;
      }
      metrics.push({ detected, valid: validCorners(corners), error: distance(ctx.canvas, corners, scannerTruth[i]),
        width, height, size: paperSize(ctx.canvas, corners), desk, ink, red,
        detectionMs: Math.round(mid - t), colorMs: Math.round(end - mid), maxGapMs: Math.round(gap) });
    }
    return metrics;
  });
  expect(results).toHaveLength(2);
  if (info.project.name === 'chromium-desktop') console.table(results.map(({ size, ...m }) => m));
  for (const m of results) {
    expect(m.detected && m.valid).toBe(true);
    expect(m.error).toBeLessThan(4);
    expect(m.size).toEqual({ width: m.width, height: m.height });
    expect(m.desk).toBeLessThan(12);
    expect(m.ink).toBeGreaterThan(15000);
    expect(m.red).toBeGreaterThan(300);
  }
});

test('detects paper across perspectives and backgrounds, keeps uncertain frames intact', async ({ page }, info) => {
  const results = await page.evaluate(async () => {
    const angles = [
      [[.09, .11], [.91, .11], [.91, .91], [.09, .91]],
      [[.23, .06], [.93, .2], [.79, .95], [.07, .8]],
      [[.07, .18], [.72, .09], [.94, .94], [.17, .85]],
    ];
    const samples = [];
    for (const [i, points] of angles.entries()) {
      const [w, h] = i === 1 ? [900, 640] : [720, 900];
      const truth = points.map(([x, y]) => ({ x, y }));
      for (const scene of ['dark', 'wood', 'light', 'white']) {
        const ctx = surface(w, h);
        ctx.fillStyle = { dark: '#172732', wood: '#955023', light: '#deddd8', white: '#fff' }[scene];
        ctx.fillRect(0, 0, w, h);
        if (scene === 'wood') {
          for (let x = 0; x < w; x += 8) {
            ctx.fillStyle = x % 24 ? '#874a20' : '#aa6d39';
            ctx.fillRect(x, 0, 3, h);
          }
        }
        ctx.save();
        ctx.beginPath();
        for (const { x, y } of truth) ctx.lineTo(x * w, y * h);
        ctx.closePath();
        ctx.shadowBlur = 12;
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 6;
        ctx.shadowColor = '#0008';
        const paper = ctx.createLinearGradient(0, h, w, 0);
        const stops = { dark: ['#9ca1a5', '#fff'], wood: ['#aea696', '#fff'],
          light: ['#f3efe9', '#fff'], white: ['#c5c6c7', '#e5e6e7'] };
        stops[scene].forEach((color, i) => paper.addColorStop(i, color));
        ctx.fillStyle = paper;
        ctx.fill();
        ctx.restore();
        ctx.font = '17px sans-serif';
        ctx.fillStyle = '#283749';
        for (let y = .32 * h; y < .69 * h; y += 24) ctx.fillText('Officina 0031   € 120,50   05/02', .29 * w, y);
        ctx.fillStyle = '#c73521';
        ctx.fillRect(.31 * w, .22 * h, .16 * w, .06 * h);
        const { detected, corners } = await scanner.detectPaper(ctx.canvas);
        samples.push({ i, scene, detected, error: distance(ctx.canvas, corners, truth) });
      }
    }
    const fallback = [];
    for (const kind of ['empty', 'low-contrast', 'partial', 'text']) {
      const ctx = surface(720, 900);
      ctx.fillStyle = kind === 'partial' ? '#543' : '#eee';
      ctx.fillRect(0, 0, 720, 900);
      if (kind === 'low-contrast' || kind === 'partial') {
        ctx.fillStyle = kind === 'partial' ? '#fff' : '#f1f1f1';
        ctx.fillRect(kind === 'partial' ? -50 : 50, 90, 620, 720);
      } else if (kind === 'text') {
        ctx.fillStyle = '#333';
        ctx.font = '20px sans-serif';
        for (let y = 25; y < 895; y += 34) ctx.fillText('Movimento 0005    122,35 EUR', 34, y);
      }
      const { detected, corners } = await scanner.detectPaper(ctx.canvas);
      fallback.push({ kind, detected, error: distance(ctx.canvas, corners, full) });
    }
    return { samples, fallback };
  });
  if (info.project.name === 'chromium-desktop') console.table(results.samples);
  for (const sample of results.samples) {
    expect(sample.detected, JSON.stringify(sample)).toBe(true);
    expect(sample.error, JSON.stringify(sample)).toBeLessThan(12);
  }
  for (const sample of results.fallback) {
    expect(sample.detected, sample.kind).toBe(false);
    expect(sample.error, sample.kind).toBe(0);
  }
});

test('homography, bilinear sampling and clockwise rotation agree with the preview', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { validCorners, projectPoint, rectify, paperSize } = scanner;
    const ctx = surface(240, 180);
    const image = ctx.createImageData(240, 180);
    for (let y = 0; y < 180; y++) for (let x = 0, p = y * 240 * 4; x < 240; x++, p += 4) {
      image.data[p] = x;
      image.data[p + 1] = y;
      image.data[p + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    const trapezoid = [{ x: .2, y: .2 }, { x: .8, y: .2 }, { x: 1, y: .8 }, { x: 0, y: .8 }];
    const point = projectPoint(trapezoid, .5, .5);
    const invalid = [null, [], [...full].reverse(), [full[1], full[0], full[2], full[3]],
      [...full.slice(0, 3), full[2]], [{ x: -1, y: .5 }, ...full.slice(1)],
      [{ x: NaN, y: .5 }, ...full.slice(1)], [{ x: .9, y: .8 }, ...full.slice(1)]];
    const rgb = (out, x, y) => Array.from(out.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 2));
    const turns = [];
    for (const rotation of [0, 90, 180, 270]) {
      const out = await rectify(ctx.canvas, full, { filter: 'original', rotation });
      const limit = 121;
      const tiny = await rectify(ctx.canvas, trapezoid, { filter: 'original', rotation, maxSide: limit });
      turns.push({ corner: rgb(out, 0, 0), size: paperSize(ctx.canvas, trapezoid, rotation, limit),
        width: tiny.width, height: tiny.height, centre: rgb(tiny, tiny.width >> 1, tiny.height >> 1) });
    }
    const test = surface(2, 2);
    test.fillStyle = '#000';
    test.fillRect(0, 0, 2, 2);
    test.fillStyle = '#f00';
    test.fillRect(0, 0, 1, 1);
    test.fillStyle = '#0f0';
    test.fillRect(0, 1, 2, 1);
    const pixel = await rectify(test.canvas, full, { filter: 'original', maxSide: 1 });
    return { point, turns, invalidAccepted: invalid.some(validCorners), mix: rgb(pixel, 0, 0) };
  });
  // Projective centre equals diagonal intersection. A bilinear geometric warp would give .50.
  expect(result.point.x).toBeCloseTo(.5);
  expect(result.point.y).toBeCloseTo(.425);
  expect(result.invalidAccepted).toBe(false);
  expect(result.mix).toEqual([64, 128]);
  expect(result.turns.map(t => t.corner)).toEqual([[0, 0], [0, 179], [239, 179], [239, 0]]);
  for (const m of result.turns) {
    expect(m.size).toEqual({ width: m.width, height: m.height });
    expect(Math.max(m.width, m.height)).toBe(121);
    expect(Math.abs(m.centre[0] - 119.5)).toBeLessThan(2);
    expect(Math.abs(m.centre[1] - 76)).toBeLessThan(2);
  }
});

test('adaptive filters whiten a colour cast and retain ink on both ends of a shadow', async ({ page }) => {
  const metrics = await page.evaluate(async () => {
    const { rectify } = scanner;
    const ctx = surface(720, 480);
    const gradient = ctx.createLinearGradient(0, 0, 720, 0);
    gradient.addColorStop(0, '#897e6b');
    gradient.addColorStop(1, '#fff7ed');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 720, 480);
    ctx.fillStyle = '#24222a';
    ctx.fillRect(32, 90, 656, 6);
    ctx.fillStyle = '#e54228';
    ctx.fillRect(350, 260, 74, 20);
    const results = {};
    for (const filter of ['original', 'color', 'gray', 'mono']) {
      const out = await rectify(ctx.canvas, full, { filter });
      const { data } = out.getContext('2d').getImageData(0, 0, out.width, out.height);
      const pixel = (x, y) => Array.from(data.slice(4 * (y * 720 + x), 4 * (y * 720 + x) + 3));
      const neutral = filter === 'original' || filter === 'color' || data.every((v, i) =>
        i % 4 === 3 || (v === data[i - i % 4] && (filter === 'gray' || v === 0 || v === 255)));
      results[filter] = { neutral, shade: pixel(70, 40), sun: pixel(650, 40), red: pixel(380, 265),
        darkInk: pixel(70, 92), lightInk: pixel(650, 92) };
    }
    return results;
  });
  const { original, color, gray, mono } = metrics;
  expect(original.sun[1] - original.shade[1]).toBeGreaterThan(80);
  expect(original.red).toEqual([229, 66, 40]);
  expect(color.red[0] - color.red[1]).toBeGreaterThan(130);
  for (const m of [color, gray, mono]) {
    expect(m.neutral).toBe(true);
    expect(Math.min(...m.shade, ...m.sun)).toBeGreaterThan(230);
    expect(Math.max(...m.shade) - Math.min(...m.shade)).toBeLessThan(8);
    expect(Math.max(...m.lightInk, ...m.darkInk)).toBeLessThan(95);
  }
});

test('rejects invalid inputs and supports cancellation before and during processing', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { rectify, detectPaper } = scanner;
    const ctx = surface(1600, 1200);
    ctx.fillStyle = '#ab3525';
    ctx.fillRect(0, 0, 1600, 1200);
    ctx.fillStyle = '#fff';
    for (let x = 20; x < 1590; x += 16) ctx.fillRect(x, 40, 6, 1100);
    const original = ctx.getImageData(0, 0, 1, 1).data.join();
    const status = async job => {
      try { await job; return 'ok'; } catch (error) { return error.name; }
    };
    const aborted = [];
    for (const fn of [signal => detectPaper(ctx.canvas, { signal }), signal => rectify(ctx.canvas, full, { signal })]) {
      const pre = new AbortController();
      pre.abort();
      aborted.push(await status(fn(pre.signal)));
      const active = new AbortController();
      const task = fn(active.signal);
      setTimeout(() => active.abort(), 0);
      aborted.push(await status(task));
    }
    const invalid = await Promise.all([
      status(rectify(ctx.canvas, [])), status(rectify(ctx.canvas, full, { rotation: -1 })),
      status(rectify(ctx.canvas, full, { filter: 'blur' })), status(rectify(ctx.canvas, full, { maxSide: 0 })),
      status(rectify(surface(8200, 1).canvas, full)),
    ]);
    return { aborted, invalid, intact: original === ctx.getImageData(0, 0, 1, 1).data.join() };
  });
  expect(result.aborted).toEqual(Array(4).fill('AbortError'));
  expect(result.invalid).toEqual(Array(5).fill('Error'));
  expect(result.intact).toBe(true);
});
