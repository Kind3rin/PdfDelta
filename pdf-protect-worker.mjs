// Re-exported by pdf-protect.mjs. Only the worker branch loads qpdf.
export function assertUnsigned(doc) {
  const { PDFDict, PDFArray, PDFRawStream, PDFName } = globalThis.PDFLib;
  const name = key => PDFName.of(key);
  // Walk direct children as well as standalone objects. A signature dictionary
  // can be an inline /V on an AcroForm field. References are enumerated once.
  const seen = new Set();
  const stack = doc.context.enumerateIndirectObjects().map(([, object]) => object);
  while (stack.length) {
    const object = stack.pop();
    if (seen.has(object)) continue;
    if (object instanceof PDFRawStream) stack.push(object.dict);
    else if (object instanceof PDFArray) {
      seen.add(object);
      for (let i = 0; i < object.size(); i++) stack.push(object.get(i));
    } else if (object instanceof PDFDict) {
      seen.add(object);
      const type = object.lookup(name('Type'));
      if (object.has(name('ByteRange')) || type === name('Sig') || type === name('DocTimeStamp') ||
          (object.lookup(name('FT')) === name('Sig') && object.lookup(name('V')))) {
        throw Object.assign(new Error('Firma digitale rilevata. Per evitare di invalidarla usa una copia non firmata.'),
          { code: 'SIGNED_PDF' });
      }
      for (const [, child] of object.entries()) stack.push(child);
    }
  }
}

const MAX_BYTES = 100 * 1024 * 1024;
const input = '/input.pdf', output = '/output.pdf', job = '/options';
const fail = code => { throw Object.assign(new Error(), { code }); };
const encrypted = error => /input document.+is encrypted/i.test(error?.message);

async function inspect(bytes) {
  const { PDFDocument } = globalThis.PDFLib;
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    fail(encrypted(error) ? 'ALREADY_ENCRYPTED' : 'INVALID_PDF');
  }
  if (doc.isEncrypted || doc.context.trailerInfo.Encrypt) fail('ALREADY_ENCRYPTED');
  assertUnsigned(doc);
  const pages = doc.getPageCount();
  if (!pages) fail('INVALID_PDF');
  if (pages > 1000) fail('TOO_MANY_PAGES');
}

// No clear-text password in the command line. The one-use options file
// lives only in this worker's MEMFS. Each option is exactly one line.
function writeOptions(fs, secret) {
  const random = new Uint8Array(32);
  try { globalThis.crypto.getRandomValues(random); }
  catch { fail('RANDOM_UNAVAILABLE'); }
  const encoder = new TextEncoder();
  const hex = encoder.encode('0123456789abcdef');
  const owner = new Uint8Array(random.length * 2);
  for (const [i, byte] of random.entries()) {
    owner[2 * i] = hex[byte >>> 4];
    owner[2 * i + 1] = hex[byte & 15];
  }
  random.fill(0);
  // Keep the content streams intact. Plain object dictionaries let pdf-lib
  // identify encryption without first trying to expand encrypted object streams.
  const start = encoder.encode('--object-streams=disable\n--decode-level=none\n--password-mode=bytes\n--encrypt\n--user-password=');
  const middle = encoder.encode('\n--owner-password=');
  const end = encoder.encode('\n--bits=256\n--\n' + input + '\n' + output + '\n');
  const options = new Uint8Array(start.length + secret.length + middle.length + owner.length + end.length);
  try {
    if (owner.length === secret.length && owner.every((n, i) => secret[i] === n)) fail('RANDOM_UNAVAILABLE');
    let offset = 0;
    for (const piece of [start, secret, middle, owner, end]) {
      options.set(piece, offset);
      offset += piece.length;
    }
    fs.writeFile(job, options);
  } finally {
    owner.fill(0);
    options.fill(0);
    secret.fill(0);
  }
  return options;
}

async function protect({ file, secret }) {
  if (!(secret instanceof Uint8Array) || !secret.length || secret.length > 127 ||
      secret.some(n => n < 32 || n === 127)) fail('INVALID_PASSWORD');
  if (!(file instanceof File) || !file.size) fail('INVALID_PDF');
  if (file.size > MAX_BYTES) fail('FILE_TOO_LARGE');
  await import('./vendor/pdf-lib.min.js');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-')) fail('INVALID_PDF');
  await inspect(bytes);
  const { default: createQpdfModule } = await import('./vendor/qpdf/qpdf.mjs');
  const module = await createQpdfModule({
    noInitialRun: true,
    locateFile: () => new URL('./vendor/qpdf/qpdf.wasm', import.meta.url).href,
    print() {}, printErr() {},
  });
  const fs = module.FS;
  let zeroes;
  try {
    fs.writeFile(input, bytes);
    bytes.fill(0);
    zeroes = writeOptions(fs, secret);
    let status;
    try { status = module.callMain(['@' + job]); }
    catch (error) {
      if (error?.name === 'ExitStatus') status = error.status;
      else throw error;
    }
    // Even a warning from qpdf stops this path. Never return the input PDF.
    if (status !== 0) fail('ENCRYPTION_FAILED');
    if (fs.stat(output).size > MAX_BYTES) fail('FILE_TOO_LARGE');
    const result = fs.readFile(output);
    // Verify that an independent PDF parser recognizes encryption.
    try { await globalThis.PDFLib.PDFDocument.load(result, { updateMetadata: false }); }
    catch (error) { if (encrypted(error)) return result; }
    fail('ENCRYPTION_FAILED');
  } finally {
    if (zeroes) {
      try {
        const handle = fs.open(job, 'r+');
        try { fs.write(handle, zeroes, 0, zeroes.length, 0); }
        finally { fs.close(handle); }
      } catch { /* The whole worker is discarded after this single job. */ }
    }
    for (const path of [job, input, output]) {
      try { fs.unlink(path); } catch { /* File never created. */ }
    }
  }
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = async ({ data }) => {
    self.onmessage = null;
    try {
      const result = await protect(data);
      self.postMessage({ ok: true, bytes: result.buffer }, [result.buffer]);
    } catch (error) {
      self.postMessage({ ok: false, code: error?.code || 'ENCRYPTION_FAILED' });
    } finally {
      if (data?.secret instanceof Uint8Array) data.secret.fill(0);
      self.close();
    }
  };
}
