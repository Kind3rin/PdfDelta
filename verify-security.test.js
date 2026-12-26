const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createHash } = require('node:crypto');

test('vendored PDF.js assets match the recorded checksums', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'vendor/pdfjs-manifest.json'), 'utf8'));
  assert.equal(manifest.version, '6.3.289');
  for (const file of manifest.files) {
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(__dirname, file.path))).digest('hex'), file.sha256, file.path);
  }
});

function worker({ cached, response, offline = false, quota = false } = {}) {
  const handlers = {};
  const deleted = [];
  const writes = [];
  const installed = [];
  const reads = [];
  const cacheModes = [];
  let networkCalls = 0;
  const cache = {
    match: async key => { reads.push(key); return cached; },
    put: async (...args) => { if (quota) throw new Error('Quota'); writes.push(args); },
    addAll: async requests => installed.push(...requests),
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8'), {
    URL, Request, Response, importScripts: () => {},
    self: {
      PDFJS_ASSETS: [],
      registration: { scope: 'https://example.com/PdfDelta/' },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
    },
    caches: {
      keys: async () => ['another-app-v1', 'pdfdelta-static-v37', 'pdfdelta-static-v60', 'pdfdelta-static-v62'],
      delete: async (key) => deleted.push(key),
      open: async () => cache,
    },
    fetch: async (_, options) => { networkCalls++; cacheModes.push(options?.cache); if (offline) throw new Error('Offline'); return response; },
  });
  return {
    deleted, writes, installed, reads, cacheModes, networkCalls: () => networkCalls,
    install: () => { let result; handlers.install({ waitUntil: p => { result = p; } }); return result; },
    activate: () => { let result; handlers.activate({ waitUntil: p => { result = p; } }); return result; },
    request: (url = 'https://example.com/PdfDelta/app.js', method = 'GET', mode = 'cors') => {
      let result;
      handlers.fetch({ request: { url, method, mode }, respondWith: p => { result = p; } });
      return result;
    },
  };
}

test('activation preserves caches owned by other apps', async () => {
  const sw = worker();
  await sw.activate();
  assert.deepEqual(sw.deleted, ['pdfdelta-static-v37', 'pdfdelta-static-v60']);
});

test('install refreshes assets instead of combining cached CSS with new scripts', async () => {
  const sw = worker(); await sw.install();
  assert.ok(sw.installed.some(request => request.url.endsWith('/workspace.css')));
  assert.ok(sw.installed.some(request => request.url.endsWith('/fonts/manrope-variable.ttf')));
  assert.ok(sw.installed.every(request => request.cache === 'reload' && new URL(request.url).origin === 'https://example.com'));
});

test('documents, external requests, asset queries and mutations bypass cache', () => {
  const sw = worker();
  for (const url of ['https://example.com/PdfDelta/private.pdf', 'https://example.com/other/app.js', 'https://other.com/PdfDelta/app.js', 'https://example.com/PdfDelta/app.js?document=secret']) {
    assert.equal(sw.request(url), undefined);
  }
  assert.equal(sw.request(undefined, 'POST'), undefined);
  assert.equal(sw.networkCalls(), 0);
});

test('query links load the latest page online and never persist query values', async () => {
  const response = new Response('fresh page');
  const sw = worker({ response, cached: new Response('offline page') });
  assert.equal(await sw.request('https://example.com/PdfDelta/?code=test', 'GET', 'navigate'), response);
  assert.equal(await sw.request('https://example.com/PdfDelta/', 'GET', 'navigate'), response);
  assert.deepEqual(sw.cacheModes, ['no-store', 'no-store']);
  assert.deepEqual(sw.reads, []);
  assert.deepEqual(sw.writes, []);
});

test('a temporary hosting failure falls back to the last installed application', async () => {
  const cached = new Response('installed');
  const sw = worker({ response: new Response('Unavailable', { status: 503 }), cached });
  assert.equal(await sw.request('https://example.com/PdfDelta/?fbclid=demo', 'GET', 'navigate'), cached);
  assert.deepEqual(sw.reads, ['https://example.com/PdfDelta/']);
  assert.deepEqual(sw.writes, []);
});

test('an installed copy still opens when the host throttles a tracked link', async () => {
  const cached = new Response('installed');
  const sw = worker({ response: new Response('Limit', { status: 429 }), cached });
  assert.equal(await sw.request('https://example.com/PdfDelta/?fbclid=demo', 'GET', 'navigate'), cached);
  assert.deepEqual(sw.reads, ['https://example.com/PdfDelta/']);
  assert.deepEqual(sw.writes, []);
});

test('only app navigations can fall back to clean cached HTML when offline', async () => {
  const cached = new Response('offline page');
  const sw = worker({ offline: true, cached });
  const base = 'https://example.com/PdfDelta/';
  assert.equal(await sw.request(base + '?fbclid=test', 'GET', 'navigate'), cached);
  for (const resource of ['private.pdf', 'app.js', '../', 'https://other.com/PdfDelta/']) {
    assert.equal(sw.request(new URL(resource + '?a=1', base).href, 'GET', 'navigate'), undefined);
  }
  assert.deepEqual(sw.reads, [base]);
  assert.deepEqual(sw.writes, []);
});

test('offline shell uses its own version without network', async () => {
  const cached = new Response('versioned shell');
  const sw = worker({ cached, offline: true });
  assert.equal(await sw.request(), cached);
  assert.equal(await sw.request('https://example.com/PdfDelta/index.html#visualWorkspace'), cached);
  assert.equal(sw.networkCalls(), 0);
});

test('OCR dictionaries are lazy, work from cache, and cannot store arbitrary files', async () => {
  const cached = new Response('language');
  const sw = worker({ cached, offline: true });
  await sw.install();
  assert.equal(sw.installed.some(r => r.url.includes('/vendor/ocr/')), false);
  const base = 'https://example.com/PdfDelta/vendor/ocr/';
  assert.equal(await sw.request(base+'ita.traineddata.gz'), cached);
  assert.equal(sw.request(base+'scansione.pdf'), undefined);
  assert.equal(sw.networkCalls(), 0);
});

test('cache miss offline returns an explicit unavailable response', async () => {
  const sw = worker({ offline: true });
  assert.equal((await sw.request()).status, 503);
});

test('error, partial and redirected responses are never cached', async () => {
  for (const props of [{ status: 404 }, { status: 500 }, { status: 206 }, { status: 200, redirected: true }]) {
    const response = { type: 'basic', redirected: false, ...props };
    const sw = worker({ response });
    assert.equal(await sw.request(), response);
    assert.equal(sw.writes.length, 0);
  }
});

test('valid asset is cached; quota failure still serves the response', async () => {
  const response = { status: 200, type: 'basic', redirected: false, clone: () => 'copy' };
  const sw = worker({ response });
  assert.equal(await sw.request(), response);
  assert.equal(sw.writes.length, 1);
  assert.equal(await worker({ response, quota: true }).request(), response);
});

test('every PDF.js entry point disables evaluation (CVE-2024-4367 mitigation)', () => {
  const source = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
  const calls = [...source.matchAll(/pdfjsLib\.getDocument\(\{([^}]+)\}/g)];
  assert.ok(calls.length > 0);
  for (const call of calls) assert.match(call[1], /isEvalSupported:\s*false/);
  assert.equal(calls.length, [...source.matchAll(/pdfjsLib\.getDocument\(/g)].length);
});

test('vendored qpdf assets and bounded heap match the reviewed manifest', () => {
  const dir = path.join(__dirname, 'vendor/qpdf');
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  for (const [name, info] of Object.entries(manifest.files)) {
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex'), info.sha256, name);
  }
  assert.ok(fs.readFileSync(path.join(dir, 'qpdf.mjs'), 'utf8').includes('var getHeapMax=()=>536870912'));
});

test('local decryption retains forms, metadata and embedded files', async () => {
  const { default: createQpdfModule } = await import('./vendor/qpdf/qpdf.mjs');
  const { PDFDocument, PDFName } = require('./vendor/pdf-lib.min.js');
  const input = fs.readFileSync(path.join(__dirname, 'tests/fixtures/pdf/owner-restricted.pdf'));
  await assert.rejects(PDFDocument.load(input), /encrypted/i);
  const engine = await createQpdfModule({ noInitialRun: true, print() {}, printErr() {} });
  try {
    engine.FS.writeFile('/input.pdf', input);
    const result = engine.callMain(['--decrypt', '--decode-level=none', '/input.pdf', '/output.pdf']);
    assert.ok([0,3].includes(result));
    const decoded = await PDFDocument.load(engine.FS.readFile('/output.pdf'));
    assert.equal(decoded.getPageCount(), 2);
    assert.equal(decoded.getTitle(), 'PdfDelta encrypted fixture');
    assert.equal(decoded.getForm().getTextField('sample').getText(), 'Form value');
    assert.ok(decoded.catalog.lookup(PDFName.of('Names')).lookup(PDFName.of('EmbeddedFiles')));
  } finally {
    for (const file of ['/input.pdf','/output.pdf']) { try { engine.FS.unlink(file); } catch {} }
  }
});
