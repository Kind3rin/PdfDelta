// npm run stress:scanner -- [--mixed] [--desktop] [--cancel] [--webkit] [--fallback] [--observe]
// Synthetic JPEGs only. See docs/SCANNER-STRESS.md for definitions and caveats.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import verification from '../verify-local.js';

const root = fileURLToPath(new URL('../', import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH ||= join(root, 'dist/playwright-browsers');
const { chromium, webkit, devices } = await import('@playwright/test');
const args = new Set(process.argv.slice(2));
for (const option of args) {
  assert(['--mixed', '--desktop', '--cancel', '--webkit', '--fallback', '--observe'].includes(option), 'Opzione sconosciuta ' + option);
}
const engine = args.has('--webkit') ? webkit : chromium;
const desktop = args.has('--desktop');
const cancel = args.has('--cancel');
const fallback = args.has('--fallback');
const observe = args.has('--observe');
if (observe) assert.equal(engine, chromium, 'Il campionamento CDP richiede Chromium.');
const directory = join(root, 'dist/stress-scanner');
await mkdir(directory, { recursive: true });
const out = await mkdtemp(join(directory, 'run-'));
const mib = bytes => +(bytes / 2 ** 20).toFixed(2);
const elapsed = start => Math.round(performance.now() - start);
const report = { engine: engine.name(), options: [...args], platform: process.platform };

// Each page has a different rotation, deterministic fine-grained noise and
// six machine-readable patches. The high bit is always dark for registration.
function syntheticPhoto({ n, width, mixed }) {
  const height = width * 4 / 3;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  const backdrop = ctx.createLinearGradient(0, 0, width, height);
  backdrop.addColorStop(0, '#2b2021');
  backdrop.addColorStop(1, '#814f40');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width * .5, height * .5);
  ctx.rotate((n % 7 - 3) * Math.PI / 120);
  ctx.scale(width * .79, height * .84);
  ctx.translate(-.5, -.5);
  ctx.fillStyle = '#fffcf5';
  ctx.fillRect(0, 0, 1, 1);
  ctx.fillStyle = '#c23229';
  ctx.fillRect(.08, .069, .11, .015);
  ctx.fillStyle = '#171f32';
  ctx.font = 'bold 0.045px Arial';
  ctx.fillText('Rapporto di prova  ' + String(n).padStart(2, '0'), .08, .14);
  ctx.font = '.023px Arial';
  ctx.fillText('Studio Delta     /     Scansione locale     /     Prova ' + n, .08, .185);
  for (let j = 0; j < 14; j++) {
    ctx.fillStyle = j % 3 ? '#a5b8c5' : '#2c3c4d';
    ctx.fillRect(.08, (j < 6 ? .24 : .42) + j * .034, .45 + ((j + n) % 6) * .067, .006);
  }
  for (let j = 0; j < 6; j++) {
    ctx.fillStyle = ((32 + n) >> (5 - j)) & 1 ? '#070708' : '#ffffff';
    ctx.fillRect(.204 + j * .10, .45, .092, .10);
  }
  ctx.fillStyle = '#232331';
  ctx.fillText('ID ' + String(n).padStart(2, '0') + '     ·     20 fogli', .42, .59);
  ctx.restore();
  const photo = ctx.getImageData(0, 0, width, height);
  let state = 0x5ea97 + n;
  for (let i = 0; i < photo.data.length; i += 4) {
    state = Math.imul(state, 1664525) + 1013904223;
    const delta = state >> 28;
    for (let j = 0; j < 3; j++) photo.data[i + j] += delta;
  }
  ctx.putImageData(photo, 0, 0);
  const jpeg = canvas.toDataURL('image/jpeg', mixed ? .92 : .95).split(',')[1];
  canvas.height = canvas.width = 0;
  return jpeg;
}

// Encode in a separate process, always Chromium, before the timed run.
async function fixtures() {
  const browser = await chromium.launch();
  const photos = [];
  const mixed = args.has('--mixed');
  try {
    const page = await browser.newPage();
    for (let n = 1; n <= 20; n++) {
      const width = !mixed || n % 2 === 0 ? 3000 : n % 4 === 1 ? 1440 : 1920;
      const jpeg = Buffer.from(await page.evaluate(syntheticPhoto, { n, width, mixed }), 'base64');
      assert.equal(jpeg.readUInt16BE(), 0xffd8);
      const name = 'foglio-' + String(n).padStart(2, '0') + '.jpg';
      await writeFile(join(out, name), jpeg);
      photos.push({ name, width, height: width * 4 / 3, bytes: jpeg.length });
    }
    return photos;
  } finally { await browser.close(); }
}

// Windows private bytes and working set are different measurements. Sample
// only renderers in this dedicated Chromium instance, never the user's browser.
async function sampleRenderer(control, watch) {
  if (process.platform !== 'win32') return null;
  const ids = async () => (await control.send('SystemInfo.getProcessInfo')).processInfo
    .filter(p => p.type === 'renderer').map(p => p.id).sort((a, b) => a - b);
  const initial = await ids();
  assert(initial.length && initial.every(n => Number.isSafeInteger(n) && n > 0));
  const script = `
    $renderers = Get-Process -Id ${initial.join(',')}
    while ($true) {
      $privateBytes = 0
      $workingSet = 0
      foreach ($p in $renderers) {
        if ($p.HasExited) { exit }
        $p.Refresh()
        $privateBytes += $p.PrivateMemorySize64
        $workingSet += $p.WorkingSet64
      }
      [Console]::WriteLine("$privateBytes,$workingSet")
      Start-Sleep -Milliseconds 180
    }`;
  const sampler = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
  sampler.on('error', () => { report.rendererSamplingError = true; });
  createInterface({ input: sampler.stdout }).on('line', line => {
    const [privateBytes, working] = line.split(',').map(Number);
    if (privateBytes > 0 && working > 0) watch({ privateMiB: mib(privateBytes), workingMiB: mib(working) });
  });
  return async () => {
    sampler.kill();
    report.rendererSetStable = initial.join(',') === (await ids()).join(',');
  };
}

async function monitor(page, browser, action) {
  if (engine !== chromium) return action(() => {});
  const cdp = await page.context().newCDPSession(page);
  const control = await browser.newBrowserCDPSession();
  const start = performance.now();
  let phase = 'idle', busy = false;
  const renderer = report.renderer = [];
  const heap = report.heap = [];
  const stop = await sampleRenderer(control, data => renderer.push({ ms: elapsed(start), phase, ...data }));
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
      heap.push({ ms: elapsed(start), phase, usedMiB: mib(usedSize), backingMiB: mib(backingStorageSize) });
    } catch { report.heapSamplingError = true; }
    finally { busy = false; }
  }, 230);
  try {
    await cdp.send('HeapProfiler.collectGarbage');
    await delay(1100);
    await action(next => { phase = next; });
    phase = 'closed';
    await cdp.send('HeapProfiler.collectGarbage');
    await delay(observe ? 45000 : 1800);
  } finally {
    clearInterval(timer);
    await stop?.();
  }
  if (renderer.length && report.rendererSetStable) {
    const peak = key => Math.max(...renderer.map(s => s[key]));
    report.peak = { privateMiB: peak('privateMiB'), workingMiB: peak('workingMiB') };
    console.log('Massimi campionati del renderer', report.peak, 'Ultimo campione', renderer.at(-1));
  } else console.log('Memoria dei processi non misurabile o processi cambiati durante la prova.');
}

async function exercise(page, phase) {
  const names = report.photos.map(photo => photo.name);
  const files = names.map(name => join(out, name));
  const q = selector => page.locator(selector);
  const done = () => q('#scanWait').waitFor({ state: 'hidden' });
  const order = () => q('#scanStrip button').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('aria-label').split(', ')[1]));
  const stop = async () => {
    await page.waitForFunction(() => document.querySelector('#scanWait progress')?.value >= 2);
    const label = await q('#scanProgress').textContent();
    const start = performance.now();
    await q('#scanStop').click();
    await done();
    const ms = elapsed(start);
    assert.match(await q('#scanNotice span').first().textContent(), /annullata/i);
    return { ms, label };
  };
  let downloads = 0;
  page.on('download', () => downloads++);
  if (cancel) {
    phase('cancel-import');
    await q('#scanInput').setInputFiles(files);
    report.cancelImport = await stop();
    assert.deepEqual(await order(), []);
  }
  const start = performance.now();
  phase('import');
  await q('#scanInput').setInputFiles(files);
  await done();
  assert.deepEqual(await order(), names, await q('#scanNotice span').first().textContent());
  report.importMs = elapsed(start);
  phase('ready');
  const ids = report.expected = names.map((_, i) => i + 1);
  if (cancel) {
    await q('#scanStrip button').last().click();
    await done();
    await q('#scanLeft').click();
    [ids[18], ids[19]] = [20, 19];
    const reordered = ids.map(n => names[n - 1]);
    assert.deepEqual(await order(), reordered);
    phase('cancel-export');
    await q('#scanSave').click();
    report.cancelExport = await stop();
    assert.equal(downloads, 0);
    assert.deepEqual(await order(), reordered);
    console.log('Annullamenti', report.cancelImport, report.cancelExport);
  }
  phase('export');
  const begin = performance.now();
  const [download] = await Promise.all([page.waitForEvent('download'), q('#scanSave').click()]);
  const path = join(out, 'Scansione.pdf');
  await download.saveAs(path);
  report.exportMs = elapsed(begin);
  report.totalMs = elapsed(start);
  report.outputBytes = (await stat(path)).size;
  assert.equal(download.suggestedFilename(), 'Scansione.pdf');
  phase('saved');
  await done();
  await delay(520);
  assert.equal(downloads, 1);
  await q('#scanClose').click();
  await q('#scanner').waitFor({ state: 'detached' });
  console.log(`Ingresso ${report.inputBytes} byte, PDF ${report.outputBytes} byte.`,
    `Importazione ${report.importMs} ms, esportazione ${report.exportMs} ms, totale ${report.totalMs} ms.`);
}

// Reopen the downloaded bytes. Read the six patches from each rendered
// page independently of the thumbnails, selection state and PDF metadata.
async function readBack(page) {
  await page.evaluate(() => {
    const probe = document.createElement('input');
    probe.type = 'file';
    probe.id = 'stressPDF';
    probe.hidden = true;
    document.body.append(probe);
  });
  const input = page.locator('#stressPDF');
  await input.setInputFiles(join(out, 'Scansione.pdf'));
  const result = await input.evaluate(async input => {
    const data = new Uint8Array(await input.files[0].arrayBuffer());
    const task = window.pdfjsLib.getDocument({ data, owner: 'workspace' });
    try {
      const doc = await task.promise;
      const pages = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const sheet = await doc.getPage(i);
        const viewport = sheet.getViewport({ scale: .6 });
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const patches = Array.from({ length: 6 }, (_, j) => {
          const x = Math.round(canvas.width * (.25 + .1 * j)) - 2;
          const y = Math.round(canvas.height * .5) - 2;
          const samples = ctx.getImageData(x, y, 5, 5).data;
          let sum = 0;
          for (let k = 0; k < samples.length; k += 4) sum += samples[k];
          return Math.round(sum / 25);
        });
        const id = patches.reduce((code, value) => code * 2 + Number(value < 120), 0) - 32;
        pages.push({ id, patches });
        sheet.cleanup();
        canvas.width = canvas.height = 0;
      }
      return pages;
    } finally { await task.destroy(); }
  });
  report.pages = result;
  const ids = result.map(page => page.id);
  assert.deepEqual(ids, report.expected);
  console.log('Ordine letto nel PDF', ids.join(' '));
}

async function run(browser, origin) {
  const profile = desktop ? { viewport: { width: 1366, height: 800 } } : devices['iPhone 13'];
  const context = await browser.newContext({ ...profile, serviceWorkers: 'block', acceptDownloads: true });
  const errors = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push('Richiesta verso una destinazione esterna bloccata.');
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', err => errors.push(err.message));
  await page.goto(origin);
  await page.locator('#visualWorkspace[data-flow=ready]').waitFor({ state: 'attached' });
  report.version = browser.version();
  report.viewport = page.viewportSize();
  if (fallback) await page.evaluate(() => {
    const original = window.createImageBitmap;
    window.createImageBitmap = undefined;
    window.restoreBitmap = () => { window.createImageBitmap = original; };
  });
  report.bitmapAvailable = await page.evaluate(() => typeof createImageBitmap === 'function');
  await page.locator('#homeScan:visible,[data-home-tool="scan-to-pdf"]:visible').first().click();
  await page.locator('#scanPick').waitFor();
  await monitor(page, browser, phase => exercise(page, phase));
  if (fallback) await page.evaluate(() => window.restoreBitmap());
  await readBack(page);
  assert.deepEqual(errors, []);
  report.passed = true;
}

console.log('Prova locale', relative(root, out));
report.photos = await fixtures();
report.inputBytes = report.photos.reduce((sum, photo) => sum + photo.bytes, 0);
const site = await verification.startStaticServer();
try {
  const browser = await engine.launch();
  try { await run(browser, site.origin); }
  finally { await browser.close(); }
} finally {
  site.server.close();
  site.server.closeAllConnections();
  await writeFile(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n');
}
