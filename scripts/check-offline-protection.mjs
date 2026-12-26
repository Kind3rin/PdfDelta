import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

// Run in an installed, offline browser. No test uploads or external readers.
export async function checkOfflineProtection(page, base) {
  const response = await page.goto(new URL('?demo=proteggi&fbclid=offline', base).href);
  assert.ok(response.fromServiceWorker());
  const password = randomUUID();
  await page.fill('#protectPassword', password);
  await page.fill('#protectConfirm', password);
  const [download] = await Promise.all([page.waitForEvent('download'), page.tap('#protectSubmit')]);
  const buffer = await readFile(await download.path());
  assert.equal(download.suggestedFilename(), 'Proposta-studio-protetto.pdf');
  await page.goto(base);
  await page.waitForSelector('#homeUpload');
  await page.locator('#wsFiles').setInputFiles({ name: 'Copia.pdf', mimeType: 'application/pdf', buffer });
  await page.fill('#passwordInput', password);
  await page.tap('#passwordConfirm');
  await page.tap('#studioPages');
  await page.waitForSelector('#wsExport:enabled');
  assert.equal(await page.locator('[data-page]').count(), 3);
  await page.tap('#wsExport');
  await page.tap('#saveCancel');
  await page.waitForSelector('#wsExport:enabled');
  console.log('Offline · protezione → riapertura di 3 pagine con password → conferma di esportazione');
}

// Compare the service worker responses byte-for-byte against the vendored
// source maps. Deliberately request them only after cutting the network.
export async function checkOfflineMaps(page) {
  const dir = new URL('../vendor/pdfjs/cmaps/', import.meta.url);
  const names = (await readdir(dir)).filter(name => name.endsWith('.bcmap'));
  assert.ok(names.length > 0);
  const keys = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async key =>
    (await (await caches.open(key)).keys()).map(request => request.url)))).flat());
  assert.equal(keys.filter(key => key.endsWith('/cmaps.bin')).length, 1);
  assert.equal(keys.filter(key => key.endsWith('.bcmap')).length, 0);
  for (let i = 0; i < names.length; i += 8) {
    const group = names.slice(i, i + 8);
    const parts = await page.evaluate(list => Promise.all(list.map(async name => {
      const url = new URL('./vendor/pdfjs/cmaps/' + name, document.getElementById('entry').src);
      const response = await fetch(url);
      if (!response.ok) throw new Error('CMap ' + name + ' mancante');
      const bytes = new Uint8Array(await response.arrayBuffer());
      let text = '';
      for (let j = 0; j < bytes.length; j += 8192) text += String.fromCharCode(...bytes.subarray(j, j + 8192));
      return btoa(text);
    })), group);
    for (const [j, name] of group.entries()) {
      assert.ok(Buffer.from(parts[j], 'base64').equals(await readFile(new URL(name, dir))), name);
    }
  }
  console.log('Offline · ' + names.length + ' mappe dei caratteri integre in un solo download');
}
