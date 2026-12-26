import { officePackage } from './office-package.mjs';
import { pdfFilename } from './workspace-model.mjs';

const formats = {
  docx: { main: 'word/document.xml', root: 'document', load: async () => (await import('./import-docx.mjs')).renderDocx },
  xlsx: { main: 'xl/workbook.xml', root: 'workbook', load: async () => (await import('./import-xlsx.mjs')).renderXlsx },
  pptx: { main: 'ppt/presentation.xml', root: 'presentation', load: async () => (await import('./import-pptx.mjs')).renderPptx },
};

function createFonts(doc, warn) {
  const fonts = new Map();
  function font(bold = false, italic = false, family = 'sans') {
    const index = Number(Boolean(bold)) + 2 * Number(Boolean(italic));
    const key = family === 'serif' ? ['TimesRoman', 'TimesRomanBold', 'TimesRomanItalic', 'TimesRomanBoldItalic'][index]
      : (family === 'mono' ? 'Courier' : 'Helvetica') + ['', 'Bold', 'Oblique', 'BoldOblique'][index];
    if (!fonts.has(key)) fonts.set(key, doc.embedStandardFont(window.PDFLib.StandardFonts[key]));
    return fonts.get(key);
  }
  const charset = new Set(font().getCharacterSet());
  function clean(value) {
    return String(value ?? '').normalize('NFC').replace(/[\r\n\t]/g, ' ').replace(/[\u00ad\u200b-\u200f\ufeff]/g, '')
      .replace(/[^ -~]/gu, char => {
        if (charset.has(char.codePointAt(0))) return char;
        if (/\s/u.test(char)) return ' ';
        if (char === '−') return '-';
        warn('Alcuni simboli non disponibili nel carattere PDF sono indicati con un punto interrogativo.');
        return '?';
      });
  }
  return { font, clean };
}

function imageReader(doc, archive, signal, warn) {
  const images = new Map();
  let total = 0;
  async function embed(path) {
    if (!path || !/\.(?:png|jpe?g)$/i.test(path)) throw Error();
    const data = await archive.bytes(path);
    if (!data) throw Error();
    signal.throwIfAborted();
    const png = /\.png$/i.test(path);
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (png && (view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452)) throw Error();
    const { width, height } = png
      ? { width: view.getUint32(16), height: view.getUint32(20) }
      : await window.PDFLib.JpegEmbedder.for(data);
    const pixels = width * height;
    if (!pixels || pixels > 16000000 || Math.max(width, height) > 8192 || total + pixels > 32000000) throw Error();
    total += pixels;
    return png ? doc.embedPng(data) : doc.embedJpg(data);
  }
  return path => {
    if (!images.has(path)) images.set(path, embed(path).catch(() => {
      signal.throwIfAborted();
      warn('Una o più immagini mancano, superano i limiti o usano un formato non supportato.');
      return null;
    }));
    return images.get(path);
  };
}

export async function convertOffice(input, options = {}) {
  const ext = input.name.split('.').pop().toLowerCase();
  if (!Object.hasOwn(formats, ext)) throw new Error('Scegli un file DOCX, XLSX o PPTX.');
  const { main, root, load } = formats[ext];
  const { signal = new AbortController().signal, progress } = options;
  const messages = new Set();
  const warn = message => {
    if (messages.size < 12) messages.add(String(message).slice(0, 300));
    else if (!messages.has(message)) messages.add('Ci sono altre differenze. Controlla tutte le pagine.');
  };
  let last = 0;
  async function tick(message, fraction) {
    signal.throwIfAborted();
    const now = performance.now();
    if (now - last > 22 || fraction === 1) {
      progress?.(message, Math.max(0, Math.min(1, fraction || 0)));
      last = now;
      await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
    }
  }
  progress?.('Lettura del documento…', 0);
  signal.throwIfAborted();
  const archive = await officePackage(input, { signal, warn });
  const source = await archive.xml(main, true);
  if (source.documentElement.localName !== root) throw new Error('Il contenuto non corrisponde al formato del file.');
  const doc = await window.PDFLib.PDFDocument.create();
  doc.setCreator('PdfDelta');
  function page(width, height) {
    if (doc.getPageCount() >= 500) throw new Error('La conversione supera 500 pagine. Dividi il documento in più parti.');
    if (![width, height].every(n => Number.isFinite(n) && n > 0 && n <= 14400)) throw new Error('Dimensione del foglio non valida.');
    return doc.addPage([width, height]);
  }
  const render = await load();
  signal.throwIfAborted();
  await render({
    doc, main, page, options, signal, warn, xml: archive.xml, rels: archive.rels,
    image: imageReader(doc, archive, signal, warn), ...createFonts(doc, warn),
    tick: (message, fraction) => tick(message, .05 + .86 * (fraction || 0)),
  });
  signal.throwIfAborted();
  if (!doc.getPageCount()) throw new Error('Non trovo contenuti visibili da convertire in PDF.');
  progress?.('Preparazione del PDF…', .94);
  const bytes = await doc.save({ addDefaultPage: false, objectsPerTick: 100 });
  signal.throwIfAborted();
  if (bytes.length > 100 * 1024 * 1024) throw new Error('Il risultato supera 100 MiB. Converti meno pagine alla volta.');
  const name = pdfFilename(input.name.replace(/\.[^.]*$/, '')) || 'Documento.pdf';
  const file = new File([bytes], name, { type: 'application/pdf' });
  progress?.('PDF pronto', 1);
  return { file, pageCount: doc.getPageCount(), warnings: [...messages] };
}
