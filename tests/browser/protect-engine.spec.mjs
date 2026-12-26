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
    window.protection = await import(new URL('./pdf-protect.mjs', document.querySelector('#entry').src).href);
  });
});

test('AES-256 copy requires a password and reopens with exact UTF-8 input, text, rotation, link and attachment', async ({ page }) => {
  const unexpected = [], origin = new URL(page.url()).origin;
  let leak = false;
  page.on('console', message => { if (message.text().includes('test-only')) leak = true; });
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && (new URL(request.url()).origin !== origin ||
        request.method() !== 'GET' || request.url().includes('test-only'))) unexpected.push(request.resourceType());
  });
  const result = await page.evaluate(async () => {
    const { PDFDocument, PDFString, degrees, rgb } = PDFLib;
    const { protectPdf } = protection;
    const input = await PDFDocument.create();
    const sheet = input.addPage([380, 240]);
    sheet.drawText('Prova locale', { x: 34, y: 170 });
    sheet.drawRectangle({ x: 20, y: 18, width: 40, height: 36, color: rgb(0, .35, .8) });
    sheet.node.addAnnot(input.context.register(input.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [34, 160, 180, 195],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://example.invalid/nota') },
    })));
    input.addPage([400, 210]).setRotation(degrees(90));
    await input.attach(new TextEncoder().encode('Nota sintetica'), 'nota.txt');
    const original = await input.save();
    const file = new File([original], 'prova.pdf', { type: 'application/pdf' });
    // Leading/trailing spaces, combining mark, option-like text and a
    // supplementary Unicode character, right up to the 127-byte limit.
    const start = '  --test-only=@caffe\u0300 🎨 €';
    const password = start + 'x'.repeat(125 - new TextEncoder().encode(start).length) + '  ';
    const saved = await protectPdf(file, { password });
    const data = new Uint8Array(await saved.arrayBuffer());
    const raw = new TextDecoder('latin1').decode(data);
    let encrypted = false, required = false, existing;
    try { await PDFDocument.load(data.slice()); } catch (error) { encrypted = /is encrypted/i.test(error.message); }
    const locked = pdfjsLib.getDocument({ data: data.slice(), owner: 'workspace' });
    try { await locked.promise; } catch (error) { required = error.code === pdfjsLib.PasswordResponses.NEED_PASSWORD; }
    finally { await locked.destroy(); }
    const task = pdfjsLib.getDocument({ data: data.slice(), password, owner: 'workspace' });
    try {
      const pdf = await task.promise;
      const first = await pdf.getPage(1), last = await pdf.getPage(2);
      const canvas = document.createElement('canvas');
      canvas.width = 380;
      canvas.height = 240;
      const context = canvas.getContext('2d');
      await first.render({ canvasContext: context, viewport: first.getViewport({ scale: 1 }) }).promise;
      const pixel = context.getImageData(40, 205, 1, 1).data;
      try { await protectPdf(saved, { password }); } catch (error) { existing = error.code; }
      const second = await protectPdf(file, { password });
      const again = new Uint8Array(await second.arrayBuffer());
      const unchanged = new Uint8Array(await file.arrayBuffer());
      return {
        independent: saved !== file && saved.name === file.name && saved.type === file.type,
        original: unchanged.length === original.length && unchanged.every((byte, i) => original[i] === byte),
        distinct: data.some((byte, i) => again[i] !== byte),
        aes: /\/CFM\s*\/AESV3\b/.test(raw) && /\/R\s*6\b/.test(raw) && /\/Length\s*256\b/.test(raw),
        private: !/test-only|Nota sintetica|Prova locale/.test(raw),
        encrypted, required, existing, pages: pdf.numPages, rotation: last.rotate,
        text: (await first.getTextContent()).items.map(item => item.str).join(''),
        link: (await first.getAnnotations())[0]?.url,
        note: new TextDecoder().decode(await pdf.getAttachmentContent('nota.txt')),
        blue: pixel[2] > 170 && pixel[0] < 30,
      };
    } finally { await task.destroy(); }
  });
  expect(result).toEqual({ independent: true, original: true, distinct: true, aes: true, private: true,
    encrypted: true, required: true, existing: 'ALREADY_ENCRYPTED', pages: 2, rotation: 90,
    text: 'Prova locale', link: 'https://example.invalid/nota', note: 'Nota sintetica', blue: true });
  expect(unexpected).toEqual([]);
  expect(leak).toBe(false);
});

test('signature guards run before composition and inside the worker for direct and indirect signatures', async ({ page }) => {
  const codes = await page.evaluate(async () => {
    const { PDFDocument, PDFName } = PDFLib;
    const { assertUnsigned, protectPdf } = protection;
    const results = [];
    for (const kind of ['field', 'timestamp', 'range']) {
      const doc = await PDFDocument.create();
      doc.addPage();
      const ctx = doc.context;
      const marker = kind === 'field' ? ctx.obj({ FT: 'Sig', V: { Type: 'Sig', ByteRange: [0, 40, 90, 100] } })
        : ctx.register(ctx.obj(kind === 'timestamp' ? { Type: 'DocTimeStamp' } : { ByteRange: [0, 40, 90, 100] }));
      doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [marker] }));
      try { assertUnsigned(doc); } catch (error) { results.push(error.code); }
      const file = new File([await doc.save({ updateFieldAppearances: false })], 'prova.pdf');
      try { await protectPdf(file, { password: 'test-only-firma' }); } catch (error) { results.push(error.code); }
    }
    return results;
  });
  expect(codes).toEqual(Array(6).fill('SIGNED_PDF'));
});

test('password limits, cancellation, timeout, invalid PDF and unavailable randomness fail without a result', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { protectPdf, validatePassword } = protection;
    const acceptable = [' 12345678 ', '🎨'.repeat(10), 'é'.repeat(63) + 'x', 'a'.repeat(127)];
    const rejected = [undefined, '', '🎨'.repeat(9), ' '.repeat(11), 'é'.repeat(64), 'x'.repeat(128),
      ...['\0', '\n', '\r', '\u009f', '\ud800', '\u2028'].map(s => 'test-only-password' + s)];
    const doc = await PDFLib.PDFDocument.create();
    doc.addPage();
    const file = new File([await doc.save()], 'controllo.pdf');
    const attempt = (input, options) => protectPdf(input, { password: 'test-only-check', ...options })
      .then(() => 'unexpected success', error => error.message.includes('test-only') ? 'leak' :
        error.name === 'AbortError' ? error.name : error.code);
    const controller = new AbortController();
    const pending = attempt(file, { signal: controller.signal });
    controller.abort();
    const codes = [await pending, await attempt(file, { signal: controller.signal }),
      await attempt(file, { timeoutMs: 1 }), await attempt(file, { password: 'breve' }),
      await attempt(new File(['testo'], 'errato.pdf'))];
    Object.defineProperty(crypto, 'getRandomValues', { value: undefined, configurable: true });
    try { codes.push(await attempt(file)); }
    finally { delete crypto.getRandomValues; }
    return { valid: acceptable.every(p => validatePassword(p) === ''),
      invalid: rejected.every(p => Boolean(validatePassword(p))), codes };
  });
  expect(results).toEqual({ valid: true, invalid: true, codes:
    ['AbortError', 'AbortError', 'TIMEOUT', 'INVALID_PASSWORD', 'INVALID_PDF', 'RANDOM_UNAVAILABLE'] });
});
