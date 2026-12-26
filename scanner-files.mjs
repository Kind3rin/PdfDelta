import { detectPaper, rectify } from './scanner-engine.mjs';

export const scanLimits = { pages: 20, file: 25 * 1024 ** 2, total: 100 * 1024 ** 2, pixels: 50_000_000, side: 2400 };
export const wholePhoto = () => [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
const badPhoto = () => new Error('Foto non leggibile. Scegli un’immagine JPG, PNG o WebP.');
const tooLarge = () => new Error('Foto troppo grande. Usa un’immagine fino a 25 MiB e 50 megapixel.');
export function release(canvas) {
  if (canvas) canvas.width = canvas.height = 0;
}

// Bound decompression before giving a photo to the browser. Do not rely on
// extensions, MIME strings or EXIF thumbnail dimensions. Ignore SVG and HTML.
export function photoHeader(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const marker = at => String.fromCharCode(...bytes.subarray(at, at + 4));
  const uint24 = at => bytes[at] + (bytes[at + 1] << 8) + (bytes[at + 2] << 16);
  if (bytes.length < 24) throw badPhoto();
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a && marker(12) === 'IHDR') {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (marker(0) === 'RIFF' && marker(8) === 'WEBP' && bytes.length >= 30) {
    if (marker(12) === 'VP8X') {
      if (bytes[20] & 2) throw new Error('Scegli una foto WebP senza animazione.');
      return [uint24(24) + 1, uint24(27) + 1];
    }
    if (marker(12) === 'VP8 ') return [view.getUint16(26, true) & 16383, view.getUint16(28, true) & 16383];
    if (marker(12) === 'VP8L') {
      const flags = view.getUint32(21, true);
      return [(flags & 16383) + 1, ((flags >>> 14) & 16383) + 1];
    }
  }
  if (view.getUint16(0) === 0xffd8) {
    let pos = 2;
    while (pos + 8 < bytes.length && bytes[pos] === 255) {
      while (bytes[pos] === 255) pos++;
      const kind = bytes[pos++];
      if (kind === 0xda || kind === 0xd9 || pos + 7 > bytes.length) break;
      const length = view.getUint16(pos);
      if (length < 2) break;
      if (kind >= 0xc0 && kind <= 0xcf && ![0xc4,0xc8,0xcc].includes(kind) && length >= 8) {
        return [view.getUint16(pos + 5), view.getUint16(pos + 3)];
      }
      pos += length;
    }
  }
  throw badPhoto();
}

export async function decodePhoto(file, signal, maxSide = scanLimits.side) {
  signal.throwIfAborted();
  if (file.size > scanLimits.file) throw tooLarge();
  const [width, height] = photoHeader(new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer()));
  if (!width || !height) throw badPhoto();
  if (width * height > scanLimits.pixels || Math.max(width, height) > 16384) throw tooLarge();
  signal.throwIfAborted();
  let bitmap, image, url;
  const canvas = document.createElement('canvas');
  const stop = () => image?.removeAttribute('src');
  try {
    // Release native pixels immediately instead of waiting for the browser's
    // decoded image cache to evict a whole batch of full-resolution photos.
    if (typeof createImageBitmap === 'function') {
      try { bitmap = await createImageBitmap(file); }
      catch { /* Retry through the image element for incompatible decoders. */ }
      signal.throwIfAborted();
    }
    if (!bitmap) {
      url = URL.createObjectURL(file);
      image = new Image();
      signal.addEventListener('abort', stop, { once: true });
      image.src = url;
      await image.decode();
      signal.throwIfAborted();
    }
    // Both paths use the browser's default EXIF orientation. Preview and
    // export must use identical oriented coordinates.
    const w = bitmap?.width ?? image.naturalWidth, h = bitmap?.height ?? image.naturalHeight;
    if (!w || !h || w * h > scanLimits.pixels) throw badPhoto();
    const scale = Math.min(1, maxSide / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap ?? image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    release(canvas);
    signal.throwIfAborted();
    throw badPhoto();
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
    bitmap?.close();
    if (url) URL.revokeObjectURL(url);
  }
}

export function checkPhotos(files) {
  if (!files.length || files.length > scanLimits.pages) throw new Error('Scegli da 1 a 20 foto per scansione.');
  if (files.reduce((sum, file) => sum + file.size, 0) > scanLimits.total) {
    throw new Error('Le foto superano 100 MiB in totale. Aggiungi meno pagine alla volta.');
  }
}

// One source in memory at a time. The queue retains only File references,
// edit parameters and small thumbnails, never a set of full-size canvases.
export async function preparePhoto(file, signal) {
  const canvas = await decodePhoto(file, signal, 1152);
  try {
    const { corners, detected } = await detectPaper(canvas, { signal });
    signal.throwIfAborted();
    const thumbnail = document.createElement('canvas');
    const scale = 136 / Math.max(canvas.width, canvas.height);
    thumbnail.width = Math.max(1, Math.round(canvas.width * scale));
    thumbnail.height = Math.max(1, Math.round(canvas.height * scale));
    thumbnail.getContext('2d').drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
    return { file, thumbnail, corners, detected, original: corners.map(c => ({ ...c })), rotation: 0, filter: 'color' };
  } finally { release(canvas); }
}

async function joinPage(doc, item, format, signal) {
  const source = await decodePhoto(item.file, signal);
  let page;
  try {
    const { rotation, filter } = item;
    page = await rectify(source, item.corners, { rotation, filter, signal, maxSide: scanLimits.side });
    release(source);
    signal.throwIfAborted();
    const blob = await new Promise(resolve => page.toBlob(resolve, 'image/jpeg', .92));
    if (!blob) throw new Error('Memoria insufficiente per salvare questa pagina. Prova con una foto più piccola.');
    signal.throwIfAborted();
    const image = await doc.embedJpg(await blob.arrayBuffer());
    const landscape = image.width > image.height;
    const width = landscape ? 841.89 : 595.28;
    const height = landscape ? 595.28 : 841.89;
    const scale = Math.min(width / image.width, height / image.height);
    const w = scale * image.width, h = scale * image.height;
    const sheet = doc.addPage(format === 'a4' ? [width, height] : [w, h]);
    sheet.drawImage(image, { x: (sheet.getWidth() - w) / 2, y: (sheet.getHeight() - h) / 2, width: w, height: h });
    return blob.size;
  } finally { release(source); release(page); }
}

export async function createScan(items, { signal, format = 'fit', progress = () => {} }) {
  checkPhotos(items.map(item => item.file));
  signal.throwIfAborted();
  const doc = await window.PDFLib.PDFDocument.create();
  doc.setTitle('Scansione');
  doc.setCreator('PdfDelta');
  let size = 0;
  for (const [index, item] of items.entries()) {
    signal.throwIfAborted();
    progress(index, items.length);
    size += await joinPage(doc, item, format, signal);
    if (size > scanLimits.total) throw new Error('La scansione supera 100 MiB. Salva meno pagine insieme.');
  }
  progress(items.length, items.length);
  signal.throwIfAborted();
  const bytes = await doc.save();
  signal.throwIfAborted();
  if (bytes.length > scanLimits.total) throw new Error('Il PDF supera 100 MiB. Prova con meno pagine.');
  return new File([bytes], 'Scansione.pdf', { type: 'application/pdf' });
}
