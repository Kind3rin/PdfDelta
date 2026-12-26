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

const release = 'assets-0123456789abcdef';
const scope = 'https://example.com/PdfDelta/';
function worker({ cached, response, offline = false, quota = false, build = '', existing = false, asset } = {}) {
  const handlers = {};
  const deleted = [];
  const writes = [];
  const installed = [];
  const attempts = [];
  const reads = [];
  const cacheModes = [];
  let networkCalls = 0, skipped = false;
  const cache = {
    match: async key => { reads.push(key); return cached; },
    put: async (request, value) => {
      if (quota) throw new Error('Quota');
      if (request instanceof Request) installed.push(request);
      else writes.push([request, value]);
    },
    addAll: async requests => {
      if (quota) throw new Error('Quota');
      installed.push(...requests);
    },
  };
  const source = fs.readFileSync(path.join(__dirname, 'sw.js'), 'utf8').replace("const BUILD = '';", `const BUILD = '${build}';`);
  vm.runInNewContext(source, {
    URL, Request, Response, AbortController, setTimeout, importScripts: () => {},
    self: {
      PDFJS_ASSETS: [],
      registration: { scope },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      clients: { claim: async () => {} },
      skipWaiting: async () => { skipped = true; },
    },
    caches: {
      has: async () => existing,
      keys: async () => ['another-app-v1', 'pdfdelta-static-v37', 'pdfdelta-static-v60', 'pdfdelta-static-v64', 'pdfdelta-static-v65', 'pdfdelta-static-v66', 'pdfdelta-static-v67', 'pdfdelta-static-v68', 'pdfdelta-static-v69', 'pdfdelta-static-v70', 'pdfdelta-static-v71'],
      delete: async (key) => deleted.push(key),
      open: async () => cache,
    },
    fetch: async (request, options) => {
      networkCalls++;
      if (offline) throw new Error('Offline');
      if (!(request instanceof Request)) {
        cacheModes.push(options?.cache);
        return response;
      }
      attempts.push(request);
      const html = request.url === scope || request.url.endsWith('.html');
      const standard = {
        type: 'basic', status: 200, redirected: false,
        headers: new Headers({ 'Content-Type': html ? 'text/html; charset=utf-8' : 'application/octet-stream' }),
        clone: () => new Response('<link href="' + build + '/styles.css">'),
      };
      return asset ? asset(request, standard) : standard;
    },
  });
  return {
    deleted, writes, installed, attempts, reads, cacheModes, networkCalls: () => networkCalls, skipped: () => skipped,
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
  assert.deepEqual(sw.deleted, ['pdfdelta-static-v37', 'pdfdelta-static-v60', 'pdfdelta-static-v64', 'pdfdelta-static-v65', 'pdfdelta-static-v66', 'pdfdelta-static-v67', 'pdfdelta-static-v68', 'pdfdelta-static-v69', 'pdfdelta-static-v70']);
});

test('development install reloads every asset, including the early catalog modules', async () => {
  const sw = worker(); await sw.install();
  for (const asset of ['workspace.css','studio-fields.mjs','studio-form-writer.mjs','studio-demo.mjs','studio-touch.mjs','studio-fields.css','studio-touch.css']) {
    assert.ok(sw.installed.some(request => request.url.endsWith('/' + asset)), asset);
  }
  assert.ok(sw.installed.some(request => request.url.endsWith('/fonts/manrope-variable.woff2')));
  assert.ok(sw.installed.some(request => request.url.endsWith('/fonts/OFL-Manrope.txt')));
  assert.ok(!sw.installed.some(request => request.url.endsWith('/fonts/manrope-variable.ttf')));
  for (const name of ['startup.mjs', 'preferences.mjs']) assert.ok(sw.installed.some(r => r.url === scope + name));
  assert.ok(sw.installed.every(request => request.cache === 'reload' && new URL(request.url).origin === 'https://example.com'));
});

test('only content-addressed paths can reuse the HTTP cache during install and on a miss', async () => {
  const sw = worker({ build: release });
  await sw.install();
  assert.equal(sw.skipped(), true);
  assert.deepEqual(sw.deleted, []);
  const stable = ['', 'index.html', 'privacy.html', 'app-192.png', 'app-512.png', 'manifest.webmanifest'];
  assert.equal(sw.installed.filter(r => r.cache === 'reload').length, stable.length);
  assert.ok(sw.installed.some(r => r.url === scope + release + '/app.js'));
  for (const r of sw.installed) {
    assert.equal(r.cache, r.url.startsWith(scope + release + '/') ? 'default' : 'reload');
    assert.equal(r.redirect, 'manual');
    assert.equal(r.mode, 'same-origin');
    assert.equal(new URL(r.url).search, '');
  }
  for (const path of stable) assert.ok(sw.installed.some(r => r.url === scope + path && r.cache === 'reload'));
  const invalid = worker({ build: 'assets-legacy' });
  await invalid.install();
  assert.ok(invalid.installed.every(r => r.cache === 'reload'));
  const runtime = worker({ build: release, response: new Response('missing', { status: 404 }) });
  await runtime.request(scope + release + '/app.js');
  await runtime.request(scope + 'app-192.png');
  assert.deepEqual(runtime.cacheModes, ['default', 'reload']);
});

test('one temporary outage retries the affected URLs and reloads them without re-fetching the shell', async () => {
  const attempts = new Set();
  const sw = worker({ build: release, asset: async (req, ok) => {
    if (!attempts.has(req.url)) {
      attempts.add(req.url);
      if (req.url.endsWith('/qpdf.wasm')) return new Response('retry', { status: 503 });
      if (req.url.endsWith('/workspace.css')) throw new TypeError('network');
    }
    return ok;
  } });
  await sw.install();
  assert.equal(sw.skipped(), true);
  assert.equal(sw.attempts.length, sw.installed.length + 2);
  assert.equal(new Set(sw.installed.map(r => r.url)).size, sw.installed.length);
  for (const name of ['qpdf.wasm', 'workspace.css']) {
    assert.deepEqual(sw.attempts.filter(r => r.url.endsWith('/' + name)).map(r => r.cache), ['default', 'reload']);
  }
});

test('a late versioned resource is retried once, a missing resource never activates', async () => {
  const entry = scope + release + '/bootstrap.mjs';
  for (const recovers of [true, false]) {
    const attempts = [];
    const sw = worker({ build: release, asset: (request, ok) => {
      if (request.url !== entry) return ok;
      attempts.push(request.cache);
      return recovers && attempts.length === 2 ? ok : new Response('Not found', { status: 404 });
    } });
    if (recovers) await sw.install();
    else await assert.rejects(sw.install());
    assert.deepEqual(attempts, ['default', 'reload']);
    assert.equal(sw.installed.filter(r => r.url === entry).length, recovers ? 1 : 0);
    assert.equal(sw.skipped(), recovers);
    assert.deepEqual(sw.deleted, recovers ? [] : ['pdfdelta-static-' + release]);
  }
});

test('refuse redirects, wrong release HTML, partial responses and hard errors before activation', async () => {
  for (const invalid of [
    { status: 200, redirected: true }, { status: 0, type: 'opaqueredirect' }, { status: 206 },
    { status: 404 }, { status: 429, headers: new Headers({ 'Retry-After': '60' }) },
    { clone: () => new Response('<link href="assets-old/styles.css">') },
  ]) {
    const sw = worker({ build: release, asset: (r, ok) => r.url === scope ? { ...ok, ...invalid } : ok });
    await assert.rejects(sw.install());
    assert.equal(sw.attempts.filter(r => r.url === scope).length, 1);
    assert.ok(!sw.installed.some(r => r.url === scope));
    assert.deepEqual(sw.deleted, ['pdfdelta-static-' + release]);
    assert.equal(sw.skipped(), false);
  }
  const html = worker({ build: release, asset: (r, ok) =>
    r.url.endsWith('/app.js') ? { ...ok, headers: new Headers({ 'Content-Type': 'text/html' }) } : ok });
  await assert.rejects(html.install());
  assert.equal(html.skipped(), false);
});

test('persistent outages and quota errors do not activate or remove the previous release', async () => {
  for (const options of [{ quota: true }, { offline: true }, { asset: () => new Response(null, { status: 503 }) }]) {
    const sw = worker({ build: release, ...options });
    await assert.rejects(sw.install());
    assert.equal(sw.skipped(), false);
    assert.deepEqual(sw.deleted, ['pdfdelta-static-' + release]);
    assert.ok(sw.networkCalls() <= 10);
  }
  const reused = worker({ existing: true, quota: true });
  await assert.rejects(reused.install(), /Quota/);
  assert.equal(reused.skipped(), false);
  assert.deepEqual(reused.deleted, []);
  const same = worker({ existing: true });
  await same.install();
  assert.ok(same.installed.length > 10 && same.installed.every(r => r.redirect === 'error' && r.cache === 'reload'));
});

test('hosting revalidates versioned assets including transient 404 responses', () => {
  const { headers } = JSON.parse(fs.readFileSync(path.join(__dirname, 'vercel.json'), 'utf8'));
  const cache = headers.filter(rule => rule.headers.some(h => h.key.toLowerCase() === 'cache-control'));
  const policies = route => cache.filter(rule => new RegExp('^' + rule.source + '$').test(route))
    .flatMap(rule => rule.headers.filter(h => h.key === 'Cache-Control').map(h => h.value));
  for (const name of ['', 'sw.js', 'privacy.html', 'index.html', 'manifest.webmanifest', 'app-192.png', 'app-512.png']) {
    assert.deepEqual(policies('/' + name), ['no-cache']);
  }
  for (const asset of ['bootstrap.mjs', 'styles.css', 'vendor/pdfjs/build/pdf.min.mjs']) {
    assert.deepEqual(policies('/' + release + '/' + asset), ['no-cache']);
  }
  const headersFile = fs.readFileSync(path.join(__dirname, '_headers'), 'utf8');
  assert.match(headersFile, /\/assets-:version\/\*\s+Cache-Control: no-cache\s*$/);
  assert.deepEqual(policies('/assets-legacy/bootstrap.mjs'), []);
  assert.deepEqual(policies('/app.js'), []);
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
  const installer = worker();
  await installer.install();
  assert.equal(installer.installed.some(r => r.url.includes('/vendor/ocr/')), false);
  const sw = worker({ cached, offline: true });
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
