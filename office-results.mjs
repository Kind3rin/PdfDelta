import { limits } from './pdf-engine.mjs';

export const selectedCount = row => row.pageCount - row.excluded.size;

// Only consume the PDFs produced by the local Office renderer. Copy the
// selected pages into a fresh document so removed streams don't survive.
export async function officeResult(rows, signal, progress) {
  signal.throwIfAborted();
  if (rows.length === 1 && !rows[0].excluded.size) return rows[0].output;
  const total = rows.reduce((n, row) => n + selectedCount(row), 0);
  if (total > limits.pages) throw new Error('Il PDF unico supera 1.000 pagine. Scarica i file separati nello ZIP.');
  const { PDFDocument } = window.PDFLib;
  const result = await PDFDocument.create();
  result.setCreator('PdfDelta');
  for (const [i, row] of rows.entries()) {
    signal.throwIfAborted();
    progress('Preparazione del PDF…', i / rows.length);
    const source = await PDFDocument.load(await row.output.arrayBuffer(), { throwOnInvalidObject: true });
    const indices = source.getPageIndices().filter(n => !row.excluded.has(n + 1));
    if (!indices.length || indices.length !== selectedCount(row)) throw new Error('Controlla le pagine selezionate.');
    signal.throwIfAborted();
    for (const page of await result.copyPages(source, indices)) result.addPage(page);
  }
  signal.throwIfAborted();
  const bytes = await result.save({ addDefaultPage: false, objectsPerTick: 100 });
  signal.throwIfAborted();
  if (bytes.length > limits.fileBytes) throw new Error('Il PDF supera 100 MiB. Seleziona meno pagine.');
  const name = rows.length > 1 ? 'Documenti-uniti.pdf' : rows[0].output.name;
  return new File([bytes], name, { type: 'application/pdf' });
}
