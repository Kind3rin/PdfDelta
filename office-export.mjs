import { loadTask, readBytes, limits } from './pdf-engine.mjs';
import { analyzePage } from './office-page.mjs';

const writers = {
  docx: async () => (await import('./office-docx.mjs')).makeDocx,
  xlsx: async () => (await import('./office-xlsx.mjs')).makeXlsx,
  pptx: async () => (await import('./office-pptx.mjs')).makePptx,
};

// Analyze and release one page at a time. Never retain decoded image buffers
// or a second full PDF beyond this conversion.
export async function convertOffice(file, format, { mode, range }, parseRanges, job) {
  const { signal } = job;
  const writer = await writers[format]();
  signal.throwIfAborted();
  const data = await readBytes(file);
  signal.throwIfAborted();
  const task = loadTask({ data, owner: 'workspace' });
  const pages = [];
  let embeddedBytes = 0, runs = 0, imagesOnly = 0, blank = 0;
  const reading = format === 'xlsx' || mode === 'flow' ? 'text' : mode;
  try {
    const reader = await task.promise;
    const indices = range?.trim() ? parseRanges(range, reader.numPages) : Array.from({ length: reader.numPages }, (_, n) => n);
    if (indices.length > limits.pages) throw Error('Seleziona al massimo 1.000 pagine per file.');
    for (const [i, index] of indices.entries()) {
      await job.step(i + 1, indices.length);
      const page = await reader.getPage(index + 1);
      try {
        signal.throwIfAborted();
        const result = await analyzePage(page, { number: index + 1, signal, mode: reading, scale: 2 });
        signal.throwIfAborted();
        embeddedBytes += result.image?.bytes.byteLength || 0;
        runs += result.runs.length;
        if (reading === 'editable' && !result.runs.length) imagesOnly++;
        if (reading === 'text' && !result.runs.length) blank++;
        if (embeddedBytes > limits.fileBytes || runs > 160000) {
          throw Error('Troppi elementi per una sola conversione. Esporta intervalli di pagine più piccoli.');
        }
        pages.push(result);
      } finally { page.cleanup(); }
    }
  } finally { await task.destroy(); }

  signal.throwIfAborted();
  if (reading === 'text' && !runs) {
    const error = Error('Nessun testo selezionabile. Usa prima Riconosci testo (OCR), poi riprova.');
    error.recovery = 'ocr';
    throw error;
  }
  const progress = (fraction, message) => job.update(message || 'Creazione del file…', Math.round(fraction * 100), 100);
  progress(0, 'Preparazione ' + format.toUpperCase() + '…');
  const blob = await writer(pages, { signal, mode, progress });
  signal.throwIfAborted();
  if (!blob?.size) throw Error('Il documento generato è vuoto.');
  if (blob.size > limits.fileBytes) throw Error('Il file generato supera 100 MB. Esporta meno pagine alla volta.');
  let notice = '';
  if (imagesOnly) notice = imagesOnly === 1 ? 'Una pagina è stata conservata come immagine.' : imagesOnly + ' pagine conservate come immagini.';
  if (blank) notice = blank === 1 ? 'Una pagina senza testo. Per le scansioni puoi usare l’OCR.' : blank + ' pagine senza testo. Per le scansioni puoi usare l’OCR.';
  return { blob, notice };
}
