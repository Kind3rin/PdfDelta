import { viewportAtScale } from './pdf-engine.mjs';
import { createOcr } from './ocr-engine.mjs';
import { prepareScan, originalPoint } from './scan-geometry.mjs';
import { imageOperations, maskNative, combineText } from './ocr-mixed.mjs';

export function pageRange(value, count) {
  if (!value.trim()) return Array.from({ length: count }, (_, i) => i + 1);
  const pages = new Set();
  for (const group of value.split(',')) {
    const match = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(group.trim());
    const from = Number(match?.[1]), to = Number(match?.[2] || from);
    if (!match || from < 1 || from > to || to > count) throw Error('Controlla i numeri delle pagine. Puoi usare intervalli come 1-3, 5.');
    for (let n = from; n <= to; n++) pages.add(n);
  }
  return [...pages].sort((a, b) => a - b);
}

async function scan(page, recognize, signal, mixed) {
  // Avoid unnecessary upscaling for typical 150 dpi scans; cap peak memory.
  const box = page.getViewport({ scale: 1 });
  const scale = Math.min(2, 3300 / Math.max(box.width, box.height), Math.sqrt(6200000 / (box.width * box.height)));
  const viewport = viewportAtScale(page, scale);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const task = page.render({
    canvasContext: canvas.getContext('2d', { willReadFrequently: !!mixed }),
    viewport, background: '#fff', recordOperations: !!mixed,
  });
  const stop = () => task.cancel();
  signal.addEventListener('abort', stop, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    const mask = mixed && maskNative(canvas, viewport, page.recordedBBoxes, mixed);
    if (mixed && !mask) return null;
    const prepared = prepareScan(canvas);
    if (prepared.canvas !== canvas) canvas.width = canvas.height = 0;
    try {
      const result = await recognize(prepared.canvas);
      signal.throwIfAborted();
      const entry = { ...result, viewport, angle: prepared.angle, inverse: prepared.inverse };
      return mixed ? combineText(entry, mixed.text, mask) : entry;
    } finally { prepared.canvas.width = prepared.canvas.height = 0; }
  } finally {
    signal.removeEventListener('abort', stop);
    canvas.width = canvas.height = 0;
  }
}

// The returned entries hold text and geometry only. No raster page is retained.
export async function readScans(reader, { pages, language, signal, progress, onPage, mixed = false }) {
  const results = [];
  let engine;
  let index = 0;
  const report = (stage, fraction) => progress(stage, (index + Math.max(0, Math.min(1, fraction))) / pages.length);
  async function recognize(canvas) {
    if (!engine) engine = await createOcr({
      language, signal,
      onProgress: fraction => report(engine ? 'Riconoscimento pagina ' + numberInProgress() : 'Preparazione OCR', fraction),
    });
    signal.throwIfAborted();
    return engine.recognize(canvas);
  }
  try {
    for (const number of pages) {
      signal.throwIfAborted();
      report('Lettura pagina ' + number, 0);
      const page = await reader.getPage(number);
      try {
        const content = await page.getTextContent();
        signal.throwIfAborted();
        const text = content.items.map(i => (i.str || '') + (i.hasEOL ? '\n' : ' ')).join('').trim();
        let entry;
        if (text) {
          entry = { text, existing: true, words: [] };
          if (mixed === true) {
            const operators = await imageOperations(page, signal);
            if (operators && content.items.length <= 20000) {
              entry = await scan(page, recognize, signal, { operators, content, text }) || entry;
            }
          }
        } else {
          entry = await scan(page, recognize, signal);
        }
        entry.number = number;
        results.push(entry);
        onPage?.(entry);
        report('Pagina ' + number + ' completata', 1);
        index++;
      } finally { page.cleanup(); }
    }
    return results;
  } finally { await engine?.terminate(); }
  function numberInProgress() { return pages[index] || pages.at(-1); }
}

// Place invisible glyphs in the source coordinate system. Inverting the PDF.js
// viewport handles all four rotations, non-zero CropBoxes and custom user units.
export async function addTextLayer(file, results, signal) {
  const lib = window.PDFLib;
  const pdf = await lib.PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  if (pdf.context.enumerateIndirectObjects().some(([, obj]) =>
    obj instanceof lib.PDFDict && obj.has(lib.PDFName.of('ByteRange')))) {
    throw Error('Firma digitale rilevata. Puoi scaricare il testo separatamente.');
  }
  const font = await pdf.embedFont(lib.StandardFonts.Helvetica);
  const supported = new Set(font.getCharacterSet());
  let inserted = 0;
  for (const { number, words, viewport, inverse } of results) {
    signal.throwIfAborted();
    if (!viewport || !words.length) continue;
    const page = pdf.getPage(number - 1);
    const resource = page.node.newFontDictionary(font.name, font.ref);
    page.pushOperators(lib.pushGraphicsState(), lib.beginText(), lib.setFontAndSize(resource, 1),
      lib.setTextRenderingMode(lib.TextRenderingMode.Invisible));
    for (const { text, bbox } of words) {
      const value = [...text.normalize('NFC')].filter(c => supported.has(c.codePointAt(0))).join('').trim();
      if (!value) continue;
      const { x0, y0, x1, y1 } = bbox;
      if (!(x1 > x0 && y1 > y0)) continue;
      // Tj emits the encoded glyphs without the kerning that pdf-lib would
      // include for a whole string. Measure the same advances as the viewer.
      const width = [...value].reduce((sum, char) => sum + font.widthOfTextAtSize(char, 1), 0);
      const height = font.heightAtSize(1, { descender: false });
      const [x, y] = viewport.convertToPdfPoint(...originalPoint(inverse, x0, y1));
      const [rightX, rightY] = viewport.convertToPdfPoint(...originalPoint(inverse, x1, y1));
      const [topX, topY] = viewport.convertToPdfPoint(...originalPoint(inverse, x0, y0));
      page.pushOperators(lib.setTextMatrix((rightX-x)/width, (rightY-y)/width,
        (topX-x)/height, (topY-y)/height, x, y), lib.showText(font.encodeText(value)));
      inserted++;
    }
    page.pushOperators(lib.endText(), lib.popGraphicsState());
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  if (!inserted) throw Error('Nessuna parola da aggiungere a questo PDF.');
  const bytes = await pdf.save({ updateFieldAppearances: false });
  signal.throwIfAborted();
  return new File([bytes], file.name.replace(/\.pdf$/i, '') + '-ocr.pdf', { type: 'application/pdf' });
}

// A deliberately image-only fixture so the example exercises the full OCR engine.
export async function createScanDemo() {
  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const write = (value, y, font = '38px Arial', color = '#202229') => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(value, 100, y);
  };
  write('STUDIO LAGUNA', 175, 'bold 42px Arial', '#bf292c');
  write('Conferma ordine', 366, 'bold 72px Arial');
  write('Riferimento 3718', 450);
  write('Venezia, 12 marzo 2026', 535);
  ctx.fillStyle = '#363a42';
  ctx.fillRect(100, 613, 1040, 3);
  write('Materiale per la mostra di primavera', 735, 'bold 42px Arial');
  write('Ventiquattro stampe su carta naturale', 840);
  write('Sei pannelli per la sala principale', 930);
  write('Due copie del catalogo per la biblioteca', 1020);
  write('La consegna è prevista per il 25 marzo.', 1210);
  write('Grazie per la collaborazione.', 1300);
  write('Ufficio acquisti', 1510, 'bold 38px Arial');
  const jpg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .91));
  canvas.width = canvas.height = 0;
  const pdf = await window.PDFLib.PDFDocument.create();
  const image = await pdf.embedJpg(await jpg.arrayBuffer());
  pdf.addPage([595, 842]).drawImage(image, { x: 0, y: 0, width: 595, height: 842 });
  return new File([await pdf.save()], 'Conferma-ordine.pdf', { type: 'application/pdf' });
}
