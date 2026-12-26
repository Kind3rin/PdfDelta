import { limits, readEditableSource } from './pdf-engine.mjs';

// Each output must own its shared fonts and images. Count the resulting PDF
// bytes before handing them to the caller, which may need space for a ZIP too.
const outputLimit = 2 * limits.fileBytes;
const number = new Intl.NumberFormat('it-IT');
const error = (code, message, details) => Object.assign(new Error(message), { code }, details);
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

function validateGroups(groups, count) {
  const invalid = () => error('INVALID_GROUPS',
    'I gruppi devono includere tutte le pagine da 1 a ' + count + ', in ordine e senza sovrapposizioni.');
  if (!Array.isArray(groups) || !groups.length || groups.length > count) throw invalid();
  const result = [];
  let next = 1;
  for (const group of groups) {
    const { start, end } = group || {};
    if (start !== next || !Number.isSafeInteger(end) || end < start || end > count) throw invalid();
    result.push({ start, end });
    next = end + 1;
  }
  if (next !== count + 1) throw invalid();
  return result;
}

function checkSignatures(source) {
  const { PDFDict, PDFName } = window.PDFLib;
  const type = PDFName.of('Type'), signature = PDFName.of('Sig'), timestamp = PDFName.of('DocTimeStamp');
  const range = PDFName.of('ByteRange'), value = PDFName.of('V');
  const signed = obj => obj instanceof PDFDict && (obj.has(range) ||
    obj.get(type) === signature || obj.get(type) === timestamp);
  for (const [, obj] of source.context.enumerateIndirectObjects()) {
    if (signed(obj) || (obj instanceof PDFDict && signed(obj.get(value)))) {
      throw error('DIGITAL_SIGNATURE', 'Firma digitale rilevata. La divisione potrebbe invalidarla. Usa una copia non firmata.');
    }
  }
}

// Use one pdf-lib copier per part, as in copyPages. Resolve references to
// selected pages to their real destination sheet. An annotation targeting an
// omitted page must not recursively pull that page and its streams into the file.
async function copyRange(source, pages, start, end, signal) {
  const { PDFDocument, PDFObjectCopier, PDFNull, PDFPage } = window.PDFLib;
  const out = await PDFDocument.create({ updateMetadata: false });
  const copier = PDFObjectCopier.for(source.context, out.context);
  for (const page of pages) copier.traversedObjects.set(page.ref, PDFNull);
  for (let i = start - 1; i < end; i++) copier.traversedObjects.set(pages[i].ref, out.context.nextRef());
  for (let offset = 0; offset <= end - start; offset++) {
    if (offset && offset % 32 === 0) await tick();
    signal?.throwIfAborted();
    const page = pages[start - 1 + offset];
    const node = copier.copy(page.node);
    const ref = copier.traversedObjects.get(page.ref);
    out.context.assign(ref, node);
    out.addPage(PDFPage.of(node, ref, out));
  }
  return out;
}

// Grow by powers of two, then narrow the first oversized interval. We use
// the same writer for byte counting and serialization, with uncompressed
// object dictionaries and unchanged image, font and page content streams.
async function findEnd(start, count, maxBytes, measure) {
  const remaining = count - start + 1;
  let low = 0, high = remaining + 1;
  while (low + 1 < high) {
    const length = high > remaining ? Math.min(remaining, low * 2 || 1) : Math.floor((high + low) / 2);
    const end = start + length - 1;
    const bytes = await measure(end);
    if (bytes === maxBytes) return end;
    if (bytes < maxBytes) low = length;
    else if (length === 1) {
      throw error('PAGE_TOO_LARGE', 'La pagina ' + start + ' da sola richiede ' + number.format(bytes) +
        ' byte e supera il limite di ' + number.format(maxBytes) + ' byte. Aumenta il limite.',
      { page: start, bytes, maxBytes });
    } else high = length;
  }
  return start + low - 1;
}

async function sizeOf(document) {
  const writer = window.PDFLib.PDFWriter.forContext(document.context, 200);
  return (await writer.computeBufferSize()).size;
}

function checkTotal(bytes) {
  if (bytes > outputLimit) {
    throw error('OUTPUT_LIMIT', 'I PDF divisi superano in totale 200 MiB. Scegli gruppi più grandi per condividere le risorse.');
  }
}

export async function splitDocument(file, { groups, maxBytes, only, signal, progress } = {}) {
  function report(message, fraction) {
    signal?.throwIfAborted();
    progress?.(message, fraction);
    signal?.throwIfAborted();
  }
  const sized = maxBytes !== undefined;
  if (sized && (!Number.isSafeInteger(maxBytes) || maxBytes < 1)) {
    throw error('INVALID_LIMIT', 'Indica un limite in byte intero e maggiore di zero.');
  }
  report('Lettura del PDF', 0);
  const { file: original, document: source } = await readEditableSource(file, { signal });
  signal?.throwIfAborted();
  checkSignatures(source);
  const pages = source.getPages(), count = pages.length;
  if (!count) throw error('EMPTY_DOCUMENT', 'Il PDF non contiene pagine da dividere.');
  const ranges = sized ? null : validateGroups(groups, count);
  // The download button next to a group must not build the other 999
  // documents or exhaust their combined budget. Validate the entire plan.
  const single = only !== undefined;
  if (single && (sized || !Number.isInteger(only) || !ranges[only])) {
    throw error('INVALID_GROUPS', 'Scegli uno dei gruppi disponibili.');
  }
  if (sized ? original.size <= maxBytes : ranges.length === 1) {
    report('Il PDF è già in un solo gruppo', 1);
    return [{ start: 1, end: count, blob: original.slice(0, original.size, 'application/pdf') }];
  }
  await source.flush();
  const output = [];
  let retained = 0;
  const first = single ? ranges[only].start : 1;
  const last = single ? ranges[only].end : count;
  for (let start = first; start <= last;) {
    const fraction = (start - first) / (last - first + 1);
    const measure = async end => {
      report('Misurazione pagine ' + start + '–' + end, fraction);
      await tick();
      const trial = await copyRange(source, pages, start, end, signal);
      const size = await sizeOf(trial);
      signal?.throwIfAborted();
      return size;
    };
    const end = sized ? await findEnd(start, count, maxBytes, measure) : ranges[only ?? output.length].end;
    report('Creazione PDF, pagine ' + start + '–' + end, fraction);
    await tick();
    const part = await copyRange(source, pages, start, end, signal);
    // Guard even unusually large uncompressed object dictionaries before
    // allocating the contiguous serialization buffer and the output blob.
    checkTotal(retained + await sizeOf(part));
    signal?.throwIfAborted();
    const bytes = await part.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
    signal?.throwIfAborted();
    checkTotal(retained + bytes.byteLength);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    if (sized && blob.size > maxBytes) {
      throw error('SIZE_MISMATCH', 'Il PDF prodotto supera il limite. Nessuna parte è stata esportata.');
    }
    retained += blob.size;
    output.push({ start, end, blob });
    start = end + 1;
    const done = end - first + 1, total = last - first + 1;
    report('Pagine completate ' + done + ' di ' + total, done / total);
  }
  return output;
}
