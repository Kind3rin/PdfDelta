// Regeneration is a maintainer task, never part of a build. See vendor/ocr/README.md.
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { strict as assert } from 'node:assert';

const source = new URL('../dist/ocr-src/node_modules/', import.meta.url);
const target = new URL('../vendor/ocr/', import.meta.url);
const upstream = {
  'tesseract.js/dist/worker.min.js': '576b7df7e3393e137e51849357c9adb53fe7ac1bb69bfa06cf3d61520f182c6d',
  'tesseract.js/dist/worker.min.js.LICENSE.txt': '45f54171aeaa1d10c0c1a66f374b7bba1f02472b1487fbe892eec04f840002ac',
  'tesseract.js-core/tesseract-core-simd-lstm.js': 'e48e2f02ddae3716c8dd24bf41cd290d4efa96892d689cdc4013c2545d63f469',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm': '34e8d50cac216427d86bf397d610fdd9f49492539bbcdfbfccc4eda20c810bea',
  'tesseract.js-core/LICENSE': 'c6596eb7be8581c18be736c846fb9173b69eccf6ef94c5135893ec56bd92ba08',
};
const models = {
  ita: 'b8f89e1e785118dac4d51ae042c029a64edb5c3ee42ef73027a6d412748d8827',
  eng: '7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2',
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = new URL('checksums.json', target);

async function generate() {
  const files = {};
  for (const [path, digest] of Object.entries(upstream)) {
    const bytes = await readFile(new URL(path, source));
    assert.equal(sha256(bytes), digest, path);
    files[path.split('/').at(-1)] = bytes;
  }
  // Keep the worker same-origin even if a future caller omits its options.
  // The upstream WASM loader does not forward failed instantiation to its caller.
  const worker = files['worker.min.js'].toString()
    .replace('"https://cdn.jsdelivr.net/npm/tesseract.js-core@v".concat(h.substring(1))', '"./tesseract-core-simd-lstm.js"')
    .replace('"https://cdn.jsdelivr.net/npm/@tesseract.js-data/".concat(i,m?"/4.0.0_best_int":"/4.0.0")', '"."')
    .replace('//# sourceMappingURL=worker.min.js.map', '');
  assert(!worker.includes('cdn.jsdelivr.net'));
  files['worker.min.js'] = Buffer.from(worker + `
// PdfDelta modification: local fallback paths only, surface failed WASM startup.
self.addEventListener('unhandledrejection', event => {
  event.preventDefault();
  self.postMessage({status:'reject', action:'load'});
});
`);
  files.LICENSE = Buffer.from(files.LICENSE.toString().trimEnd() + '\n');
  const notices = [];
  for (const name of ['base64-js', 'bmp-js', 'buffer', 'ieee754', 'is-url', 'regenerator-runtime', 'zlibjs']) {
    const path = name + (name === 'is-url' ? '/LICENSE-MIT' : '/LICENSE');
    notices.push(name + '\n' + await readFile(new URL(path, source), 'utf8'));
  }
  files['NOTICE.txt'] = Buffer.from(notices.join('\n\n'));
  for (const [lang, digest] of Object.entries(models)) {
    const url = 'https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/' + lang + '.traineddata';
    const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error(url + ' HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(sha256(bytes), digest, url);
    files[lang + '.traineddata.gz'] = gzipSync(bytes, { level: 9 });
  }
  await mkdir(target, { recursive: true });
  const checksums = {};
  for (const name of Object.keys(files).sort()) {
    await writeFile(new URL(name, target), files[name]);
    checksums[name] = sha256(files[name]);
  }
  await writeFile(manifest, JSON.stringify(checksums, null, 2) + '\n');
}

if (!process.argv.includes('--check')) await generate();
const checksums = JSON.parse(await readFile(manifest, 'utf8'));
const expected = [...Object.keys(upstream).map(path => path.split('/').at(-1)),
  'NOTICE.txt', 'ita.traineddata.gz', 'eng.traineddata.gz'];
assert.deepEqual(Object.keys(checksums).sort(), expected.sort());
let total = 0;
for (const [name, digest] of Object.entries(checksums)) {
  const bytes = await readFile(new URL(name, target));
  assert.equal(sha256(bytes), digest, name);
  if (name.endsWith('.gz')) assert.equal(sha256(gunzipSync(bytes)), models[name.split('.')[0]], name);
  total += bytes.length;
}
console.log('OCR · ' + expected.length + ' file verificati, ' + total + ' byte');
