const assets = new URL('./vendor/ocr/', import.meta.url);
const unavailable = 'Impossibile avviare il riconoscimento. Verifica la connessione per il primo utilizzo e usa un browser aggiornato con WebAssembly SIMD.';
const aborted = () => new DOMException('Riconoscimento annullato.', 'AbortError');

async function encode(canvas) {
  if (!canvas?.width || !canvas.height) throw new Error('La pagina da leggere è vuota.');
  const blob = canvas.convertToBlob
    ? await canvas.convertToBlob({ type: 'image/png' })
    : await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Impossibile preparare la pagina. Prova con una risoluzione inferiore.');
  return new Uint8Array(await blob.arrayBuffer());
}

// TSV level 5 contains words in reading order. Pixel coordinates start at the
// top left, with no rotation relative to the canvas. Avoid the per-glyph tree.
function extractWords(tsv) {
  const words = [];
  for (const row of tsv.split('\n')) {
    if (!row.startsWith('5\t')) continue;
    const fields = row.split('\t');
    const text = fields.slice(11).join(' ').trim();
    const [x0, y0, width, height, confidence] = fields.slice(6, 11).map(Number);
    if (!text || width <= 0 || height <= 0 || !Number.isFinite(confidence)) continue;
    words.push({ text, confidence, bbox: { x0, y0, x1: x0 + width, y1: y0 + height } });
  }
  return words;
}

/**
 * One Tesseract.js 7 worker per document, one page at a time.
 * Progress is a fraction for the current page; confidence is on a 0–100 scale.
 * Call terminate() in a finally block to discard the in-memory filesystem.
 */
export async function createOcr({ language = 'ita', signal, onProgress } = {}) {
  if (!['ita', 'eng', 'ita+eng', 'eng+ita'].includes(language)) throw new Error('Lingua OCR non disponibile.');
  if (signal?.aborted) throw aborted();
  const worker = new Worker(new URL('worker.min.js', assets));
  let pending;
  let stopped;
  let busy = false;
  let pageStart = 0.2;
  let sequence = 0;

  function stop(reason) {
    if (stopped) return;
    stopped = reason;
    signal?.removeEventListener('abort', terminate);
    worker.terminate();
    pending?.reject(reason);
    pending = null;
  }
  function terminate() { stop(aborted()); }
  signal?.addEventListener('abort', terminate, { once: true });

  // Use the pinned browser worker protocol directly. This gives us the native
  // Worker handle before initialization finishes, including on slow/offline loads.
  function run(action, payload, transfer = []) {
    if (stopped) throw stopped;
    const jobId = ++sequence;
    return new Promise((resolve, reject) => {
      pending = { jobId, resolve, reject };
      worker.postMessage({ workerId: 'ocr', jobId, action, payload }, transfer);
    });
  }
  function fail() {
    stop(new Error(busy ? 'Impossibile leggere il testo di questa pagina.' : unavailable));
  }
  worker.onerror = worker.onmessageerror = fail;
  worker.onmessage = ({ data: { jobId, status, action, data } }) => {
    if (status === 'reject') return fail();
    if (!pending || jobId !== pending.jobId) return;
    if (status === 'resolve') {
      pending.resolve(data);
      pending = null;
    } else if (status === 'progress' && action === 'recognize' && Number.isFinite(data.progress)) {
      const progress = Math.max(0, Math.min(1, data.progress));
      onProgress?.(pageStart + (1 - pageStart) * progress);
    }
  };

  const timeout = setTimeout(fail, 120000);
  try {
    onProgress?.(0);
    const corePath = new URL('tesseract-core-simd-lstm.js', assets).href;
    await run('load', { options: { corePath, lstmOnly: true } });
    onProgress?.(0.08);
    await run('loadLanguage', {
      langs: language,
      options: { langPath: assets.href, cacheMethod: 'none', gzip: true, lstmOnly: true },
    });
    onProgress?.(0.15);
    await run('initialize', { langs: language, oem: 1 });
    onProgress?.(pageStart);
    if (stopped) throw stopped;
  } catch (error) {
    stop(error);
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  async function recognize(canvas) {
    if (stopped) throw stopped;
    if (busy) throw new Error('Attendi il completamento della pagina precedente.');
    busy = true;
    try {
      if (!pageStart) onProgress?.(0);
      const image = await encode(canvas);
      const { text, confidence, tsv } = await run('recognize', {
        image, options: {}, output: { text: true, tsv: true },
      }, [image.buffer]);
      onProgress?.(1);
      pageStart = 0;
      return { text: text.trim(), confidence, words: extractWords(tsv) };
    } finally {
      busy = false;
    }
  }
  return { recognize, terminate };
}
