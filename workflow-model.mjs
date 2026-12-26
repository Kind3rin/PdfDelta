import { pdfFilename } from './workspace-model.mjs';

export const operations = {
  metadata: { name: 'Rimuovi metadati', initial: '', hint: 'Elimina le proprietà del documento e i dati XMP. Testo, firme visive e allegati possono contenere dati personali.' },
  compress: { name: 'Comprimi', initial: 'balanced', choices: {
    balanced: 'Bilanciata', compact: 'Più compatta', structure: 'Senza modificare le immagini',
  } },
  paper: { name: 'Adatta al foglio A4', initial: 'auto', choices: {
    auto: 'Mantieni orientamento', portrait: 'Verticale', landscape: 'Orizzontale',
  }, hint: 'Ricrea le pagine. Commenti, segnalibri e allegati possono andare persi.' },
  numbers: { name: 'Numera pagine', initial: 'center', choices: {
    center: 'In basso al centro', left: 'In basso a sinistra', right: 'In basso a destra',
  } },
  watermark: { name: 'Filigrana', initial: 'BOZZA' },
  rotate: { name: 'Ruota pagine', initial: '90', choices: {
    90: '90° a destra', 180: 'Capovolgi', 270: '90° a sinistra',
  } },
};
export const stepFor = type => ({ type, value: operations[type].initial });
export const examples = [
  { version: 1, name: 'Invio via email', steps: ['metadata', 'compress'].map(stepFor) },
  { version: 1, name: 'Stampa su A4', steps: ['paper', 'numbers'].map(stepFor) },
  { version: 1, name: 'Bozza da condividere', steps: ['watermark', 'numbers', 'compress'].map(stepFor) },
];
export const maxPresets = 20;
export const maxFiles = 50;
export const maxTotal = 200 * 1024 * 1024;

function exactKeys(value, keys) {
  return value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}

function plainText(value, length) {
  return typeof value === 'string' && value.trim().length && value.length <= length &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
}

// Validate on import, on storage reads and again before execution. No document,
// filename, code, path or URL fields are accepted or implicitly copied.
export function validatePreset(value) {
  if (!exactKeys(value, ['version', 'name', 'steps']) || value.version !== 1 || !Array.isArray(value.steps)) {
    throw new Error('Il file non è un modello PdfDelta valido.');
  }
  if (!plainText(value.name, 50)) throw new Error('Scegli un nome da 1 a 50 caratteri.');
  if (!value.steps.length || value.steps.length > Object.keys(operations).length) {
    throw new Error('Scegli almeno un passaggio, una sola volta per tipo.');
  }
  const seen = new Set();
  const steps = value.steps.map(entry => {
    if (!exactKeys(entry, ['type', 'value']) || typeof entry.type !== 'string' ||
        !Object.hasOwn(operations, entry.type) || seen.has(entry.type)) {
      throw new Error('Passaggio non riconosciuto o ripetuto.');
    }
    const { type, value } = entry;
    seen.add(type);
    const { choices } = operations[type];
    if (type === 'watermark') {
      if (!plainText(value, 60)) throw new Error('Inserisci una filigrana da 1 a 60 caratteri.');
    } else if (typeof value !== 'string' || (choices ? !Object.hasOwn(choices, value) : value !== '')) {
      throw new Error('Opzione non valida nel modello.');
    }
    return { type, value: value.trim() };
  });
  return { version: 1, name: value.name.trim(), steps };
}

export function outputName(name, used) {
  const base = (pdfFilename(name) || 'documento.pdf').slice(0, -4);
  let candidate = base + '-elaborato.pdf';
  let n = 1;
  while (used.has(candidate.normalize('NFC').toLowerCase())) candidate = base + '-elaborato-' + (++n) + '.pdf';
  used.add(candidate.normalize('NFC').toLowerCase());
  return candidate;
}

function cleanProperties(doc) {
  const { PDFName, PDFDict, PDFRef } = window.PDFLib;
  const { context } = doc;
  const info = context.trailerInfo.Info;
  delete context.trailerInfo.Info;
  if (info instanceof PDFRef) context.delete(info);
  const metadata = PDFName.of('Metadata');
  for (const [ref, obj] of context.enumerateIndirectObjects()) {
    const dict = obj instanceof PDFDict ? obj : obj.dict;
    if (!dict) continue;
    dict.delete(metadata);
    if (dict.get(PDFName.of('Type')) === metadata) context.delete(ref);
  }
}

// Convert visible, bottom-left coordinates back into unrotated PDF space.
function geometry(page) {
  const { x, y, width: w, height: h } = page.getCropBox();
  const rotation = (page.getRotation().angle % 360 + 360) % 360;
  if (![0, 90, 180, 270].includes(rotation) || ![w, h].every(v => Number.isFinite(v) && v > 0)) {
    throw new Error('Orientamento o dimensioni della pagina non validi.');
  }
  return {
    x, y, w, h, rotation, width: rotation % 180 ? h : w, height: rotation % 180 ? w : h,
    point(u, v) {
      switch (rotation) {
        case 90: return { x: x + w - v, y: y + u };
        case 180: return { x: x + w - u, y: y + h - v };
        case 270: return { x: x + v, y: y + h - u };
        default: return { x: x + u, y: y + v };
      }
    },
  };
}

async function fitA4(target, page, orientation) {
  const { degrees, PageSizes } = window.PDFLib;
  const { x, y, w, h, rotation, width, height } = geometry(page);
  const landscape = orientation === 'auto' ? width > height : orientation === 'landscape';
  const [W, H] = landscape ? [...PageSizes.A4].reverse() : PageSizes.A4;
  const sheet = target.addPage([W, H]);
  if (!page.node.Contents()) return; // A genuinely blank page has no embeddable stream.
  const embedded = await target.embedPage(page, { left: x, bottom: y, right: x + w, top: y + h });
  const scale = Math.min((W - 60) / width, (H - 60) / height);
  sheet.drawPage(embedded, {
    x: (W - width * scale) / 2 + (rotation >= 180 ? width * scale : 0),
    y: (H - height * scale) / 2 + (rotation === 90 || rotation === 180 ? height * scale : 0),
    width: w * scale, height: h * scale, rotate: degrees(-rotation),
  });
}

function drawLabel(page, font, step, index, total) {
  const { degrees, rgb } = window.PDFLib;
  const { rotation, width, height, point } = geometry(page);
  if (step.type === 'numbers') {
    const label = `${index + 1} / ${total}`;
    const size = Math.min(10, width / 10, height / 15);
    const length = font.widthOfTextAtSize(label, size);
    const u = { left: size * 2, center: (width - length) / 2, right: width - size * 2 - length }[step.value];
    page.drawText(label, { ...point(u, size * 1.4), size, font, rotate: degrees(rotation), color: rgb(.2, .2, .24) });
    return;
  }
  let unit;
  try { unit = font.widthOfTextAtSize(step.value, 1); }
  catch { throw new Error('La filigrana contiene caratteri non supportati. Usa il testo dell’alfabeto latino.'); }
  const angle = Math.atan2(height, width);
  const size = Math.min(width * .13, height * .13, .72 * Math.hypot(width, height) / unit);
  const u = width / 2 - size * (unit * Math.cos(angle) - .7 * Math.sin(angle)) / 2;
  const v = height / 2 - size * (unit * Math.sin(angle) + .7 * Math.cos(angle)) / 2;
  page.drawText(step.value, {
    ...point(u, v), size, font, rotate: degrees(rotation + angle * 180 / Math.PI), color: rgb(.75, .12, .15), opacity: .2,
  });
}

const encode = (canvas, type, quality) => new Promise((resolve, reject) => {
  canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Immagine non codificabile.')), type, quality);
});

async function yieldToBrowser(signal) {
  await new Promise(resolve => setTimeout(resolve, 0));
  signal.throwIfAborted();
}

export async function processPdf(input, preset, filename, signal, report, reader) {
  signal.throwIfAborted();
  const { steps } = validatePreset(preset);
  const { PDFDocument, PDFName, PDFDict, StandardFonts, degrees } = window.PDFLib;
  const { readEditableSource } = await import('./pdf-engine.mjs');
  signal.throwIfAborted();
  const { file, document: initial } = await readEditableSource(input, { signal });
  signal.throwIfAborted();
  if (initial.context.enumerateIndirectObjects().some(([, obj]) => obj instanceof PDFDict && obj.has(PDFName.of('ByteRange')))) {
    throw new Error('Firma digitale rilevata. Usa una copia non firmata.');
  }
  const count = initial.getPageCount();
  if (!count) throw new Error('Il PDF non contiene pagine.');
  let doc = initial, bytes = file, dirty = false;
  const save = async () => {
    const data = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
    if (data.length > window.PdfEngine.limits.fileBytes) throw new Error('La copia supera 100 MB. Prova con meno pagine.');
    return new File([data], filename, { type: 'application/pdf' });
  };

  for (const [i, step] of steps.entries()) {
    const update = (text, fraction = 0) => report(text, (i + fraction) / steps.length);
    const tick = async (position, total, title = operations[step.type].name) => {
      signal.throwIfAborted();
      update(`${title} · ${position}/${total}`, (position - 1) / total);
      if (position % 8 === 0) await yieldToBrowser(signal);
    };
    update(operations[step.type].name);
    await yieldToBrowser(signal);
    if (step.type === 'compress') {
      if (dirty) bytes = await save();
      const { compressPdf } = await import('./pdf-compress.mjs');
      const settings = { method: step.value === 'structure' ? 'structure' : 'auto',
        scale: step.value === 'compact' ? .8 : 1.1, quality: step.value === 'compact' ? .55 : .74 };
      const smaller = await compressPdf(bytes, settings, { signal, update, step: tick }, null, encode, reader);
      if (smaller) {
        bytes = new File([smaller], filename, { type: 'application/pdf' });
        if (i < steps.length - 1) doc = await PDFDocument.load(smaller, { updateMetadata: false });
      }
      dirty = false;
      continue;
    }
    if (step.type === 'metadata') {
      cleanProperties(doc);
    } else {
      const print = step.type === 'paper';
      if (print) {
        const form = doc.catalog.lookup(PDFName.of('AcroForm'));
        if (form && (form.has(PDFName.of('XFA')) || doc.getForm().getFields().length)) {
          throw new Error('Per la stampa A4 appiattisci prima i campi del modulo.');
        }
        // Embed fonts drawn by earlier operations before copying the page resources.
        await doc.flush();
      }
      const target = print ? await PDFDocument.create({ updateMetadata: false }) : doc;
      const font = ['numbers', 'watermark'].includes(step.type) ? await doc.embedFont(StandardFonts.HelveticaBold) : null;
      for (const [n, page] of doc.getPages().entries()) {
        await tick(n + 1, count);
        if (print) await fitA4(target, page, step.value);
        else if (step.type === 'rotate') page.setRotation(degrees((page.getRotation().angle + Number(step.value)) % 360));
        else drawLabel(page, font, step, n, count);
      }
      doc = target;
    }
    dirty = true;
  }
  report('Preparazione della copia…', .99);
  signal.throwIfAborted();
  const output = dirty ? await save() : new File([bytes], filename, { type: 'application/pdf' });
  signal.throwIfAborted();
  return output;
}
