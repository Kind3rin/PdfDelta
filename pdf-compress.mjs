import { waitForReader } from './pdf-engine.mjs';

// Automatic mode replaces individual image streams in place. Page content,
// text, fields, links and attachments stay in the document object graph.
const { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFDict, PDFArray, JpegEmbedder } = window.PDFLib;
const key = name => PDFName.of(name);

// A DeviceGray image can itself supply another image's opacity. Its own
// dictionary need not mention the mask relationship at all. Never turn that
// stream into an RGB JPEG. Avoid remapping device colours in managed files.
function grayExclusions(objects) {
  const excluded = new Set();
  for (const [, object] of objects) {
    const stack = [object instanceof PDFRawStream ? object.dict : object];
    while (stack.length) {
      const current = stack.pop();
      if (current instanceof PDFArray) {
        for (let i = 0; i < current.size(); i++) {
          const value = current.get(i);
          if (value instanceof PDFDict || value instanceof PDFArray) stack.push(value);
        }
      } else if (current instanceof PDFDict) {
        if (['DefaultGray', 'DefaultRGB', 'OutputIntents'].some(k => current.has(key(k)))) return null;
        for (const name of ['SMask', 'Mask']) {
          const mask = current.lookup(key(name));
          // A transparency group can contain many nested image resources.
          if (mask instanceof PDFDict) return null;
          if (mask instanceof PDFRawStream) excluded.add(mask);
        }
        for (const [, value] of current.entries()) {
          // Indirect objects are already enumerated; only inspect direct children.
          if (value instanceof PDFDict || value instanceof PDFArray) stack.push(value);
        }
      }
    }
  }
  return excluded;
}

function grayPredictor(params, width) {
  if (!params) return 1;
  const allowed = ['Predictor', 'Columns', 'Colors', 'BitsPerComponent'].map(key);
  if (!(params instanceof PDFDict) || params.keys().some(name => !allowed.includes(name))) return null;
  const number = (name, fallback) => params.has(key(name)) ? params.lookup(key(name))?.asNumber?.() : fallback;
  const predictor = number('Predictor', 1);
  if (number('Colors', 1) !== 1 || number('BitsPerComponent', 8) !== 8 ||
      number('Columns', predictor === 1 ? width : 1) !== width) return null;
  return [1, 10, 11, 12, 13, 14, 15].includes(predictor) ? predictor : null;
}

function imageInfo(stream) {
  if (!(stream instanceof PDFRawStream) || stream.getContentsSize() < 16384) return null;
  const { dict } = stream;
  const space = dict.lookup(key('ColorSpace'));
  const gray = space === key('DeviceGray');
  if (dict.lookup(key('Subtype')) !== key('Image') ||
      (!gray && space !== key('DeviceRGB')) ||
      dict.lookup(key('BitsPerComponent'))?.asNumber?.() !== 8) return null;
  if (['ImageMask', 'SMask', 'Mask', 'Decode', 'Alternates', 'F', 'Matte', 'SMaskInData'].some(k => dict.has(key(k)))) return null;
  let filter = dict.lookup(key('Filter'));
  let params = dict.lookup(key('DecodeParms'));
  if (gray && filter instanceof PDFArray && filter.size() === 1) {
    filter = filter.lookup(0);
    if (params) {
      if (!(params instanceof PDFArray) || params.size() !== 1) return null;
      params = params.lookup(0);
    }
  }
  if (![key('DCTDecode'), key('FlateDecode')].includes(filter)) return null;
  const jpeg = filter === key('DCTDecode');
  if (dict.has(key('DecodeParms')) && (!gray || jpeg || !params)) return null;
  const width = dict.lookup(key('Width'))?.asNumber?.();
  const height = dict.lookup(key('Height'))?.asNumber?.();
  const { canvasPixels, canvasSide } = window.PdfEngine.limits;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= canvasSide) ||
      width * height > canvasPixels) return null;
  const predictor = gray ? grayPredictor(params, width) : 1;
  return predictor ? { width, height, jpeg, gray, predictor } : null;
}

// PNG filters for one 8-bit sample per pixel. The previous row is already
// present in the RGBA destination, so no additional page buffer is needed.
function unfilter(type, left, up, corner) {
  if (type === 1) return left;
  if (type === 2) return up;
  if (type === 3) return (left + up) >>> 1;
  const p = left + up - corner;
  const a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

async function inflatePixels(bytes, { width, height, gray, predictor }, signal) {
  const pixels = new ImageData(width, height);
  const data = pixels.data;
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const stride = 4 * width;
  let offset = 0, filter = 0, rowStart = predictor !== 1;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if (!gray) {
        for (let i = 0; i < value.length; i++) {
          if (offset >= data.length) return null;
          data[offset++] = value[i];
          if (offset % 4 === 3) data[offset++] = 255;
        }
        continue;
      }
      for (let i = 0; i < value.length; i++) {
        if (offset >= data.length) return null;
        if (rowStart) {
          filter = value[i];
          if (filter > 4 || (predictor !== 15 && filter !== predictor - 10)) return null;
          rowStart = false;
          continue;
        }
        let sample = value[i];
        if (filter) {
          const left = offset % stride !== 0;
          sample = (sample + unfilter(filter, left ? data[offset - 4] : 0,
            offset >= stride ? data[offset - stride] : 0,
            left && offset >= stride ? data[offset - stride - 4] : 0)) & 255;
        }
        data[offset] = data[offset + 1] = data[offset + 2] = sample;
        data[offset + 3] = 255;
        offset += 4;
        rowStart = predictor !== 1 && offset % stride === 0;
      }
    }
    return offset === pixels.data.length ? pixels : null;
  } finally { await reader.cancel().catch(() => {}); }
}

async function encodeImage(stream, info, longest, quality, progress, encode) {
  const { width, height, jpeg, gray } = info;
  const bytes = stream.getContents();
  let bitmap;
  const canvas = document.createElement('canvas');
  try {
    if (jpeg) {
      // Check the actual JPEG dimensions before handing it to the browser.
      // Embedded EXIF orientations could be applied twice by image decoders.
      if (gray && (bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9)) return null;
      const header = await JpegEmbedder.for(bytes.slice());
      if (header.width !== width || header.height !== height || header.bitsPerComponent !== 8 ||
          header.colorSpace !== (gray ? 'DeviceGray' : 'DeviceRGB') ||
          bytes.some((b, i) => b === 0xff && (bytes[i + 1] === 0xe1 || (gray && bytes[i + 1] === 0xe2)))) return null;
      bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    } else {
      const pixels = await inflatePixels(bytes, info, progress.signal);
      if (!pixels) return null;
      bitmap = await createImageBitmap(pixels);
    }
    progress.signal.throwIfAborted();
    if (bitmap.width !== width || bitmap.height !== height) return null;
    const ratio = Math.min(1, longest / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await encode(canvas, 'image/jpeg', quality);
    // Avoid a lossy rewrite for a negligible gain.
    if (blob.type !== 'image/jpeg' || blob.size >= bytes.length * 0.95) return null;
    const encoded = new Uint8Array(await blob.arrayBuffer());
    const output = await JpegEmbedder.for(encoded);
    if (output.width !== canvas.width || output.height !== canvas.height || output.bitsPerComponent !== 8 ||
        !['DeviceRGB', 'DeviceGray'].includes(output.colorSpace)) return null;
    const dict = stream.dict.clone();
    dict.set(key('Width'), PDFNumber.of(canvas.width));
    dict.set(key('Height'), PDFNumber.of(canvas.height));
    dict.set(key('Filter'), key('DCTDecode'));
    dict.set(key('ColorSpace'), key(output.colorSpace));
    dict.delete(key('DecodeParms'));
    return PDFRawStream.of(dict, encoded);
  } catch (error) {
    progress.signal.throwIfAborted();
    if (!(error instanceof DOMException || error instanceof TypeError || error instanceof RangeError ||
        /JPEG/i.test(error.message))) throw error;
    return null;
  } finally {
    bitmap?.close();
    canvas.width = canvas.height = 0;
  }
}

async function shrinkImages(doc, reader, images, options, progress, encode) {
  // A shared image may span multiple pages. Bound resolution using the largest
  // page at the chosen print density, without upsampling small originals.
  let longest = 0;
  for (let i = 1; i <= reader.numPages; i++) {
    await progress.step(i, reader.numPages, 'Analisi pagina');
    const viewport = window.PdfEngine.viewportAtScale(await reader.getPage(i), 2 * options.scale);
    longest = Math.max(longest, viewport.width, viewport.height);
  }
  for (const [index, { ref, stream, info }] of images.entries()) {
    await progress.step(index + 1, images.length, 'Immagine');
    const replacement = await encodeImage(stream, info, longest, options.quality, progress, encode);
    if (replacement) doc.context.assign(ref, replacement);
  }
}

async function rasterCopy(reader, options, progress, renderPage, encode) {
  const output = await PDFDocument.create();
  for (let i = 1; i <= reader.numPages; i++) {
    await progress.step(i, reader.numPages);
    const page = await reader.getPage(i);
    const { width, height } = page.getViewport({ scale: 1 });
    const canvas = await renderPage(page, options.scale);
    try {
      const blob = await encode(canvas, 'image/jpeg', options.quality);
      const image = await output.embedJpg(await blob.arrayBuffer());
      output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
    } finally { canvas.width = canvas.height = 0; }
  }
  output.setCreator('PdfDelta');
  output.setProducer('PdfDelta');
  return output;
}

export function canvasToBlob(canvas, type = "image/png", quality = 0.95) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Impossibile generare l'immagine raster."));
    }, type, quality);
  });
}

export async function compressPdf(file, options, progress, renderPage, encode = canvasToBlob, batch) {
  const bytes = await window.PdfEngine.readBytes(file);
  let doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const objects = doc.context.enumerateIndirectObjects();
  const { assertUnsigned } = await import('./pdf-protect-worker.mjs');
  assertUnsigned(doc);
  const images = [];
  if (options.method === 'auto') {
    let excluded;
    for (const [ref, stream] of objects) {
      const info = imageInfo(stream);
      if (info?.gray) {
        if (excluded === undefined) excluded = grayExclusions(objects);
        if (!excluded || excluded.has(stream)) continue;
      }
      if (info) images.push({ ref, stream, info });
    }
  }
  progress.onImages?.(images.length);
  if (options.method === 'raster' || images.length) {
    progress.signal.throwIfAborted();
    const worker = await batch?.getWorker();
    progress.signal.throwIfAborted();
    const task = window.pdfjsLib.getDocument({ isEvalSupported: false, data: bytes.slice(), owner: 'workspace', worker });
    try {
      const reader = await waitForReader(progress.signal, task.promise, task);
      if (options.method === 'raster') doc = await rasterCopy(reader, options, progress, renderPage, encode);
      else await shrinkImages(doc, reader, images, options, progress, encode);
    } finally { await task.destroy(); }
  }
  progress.update('Verifica delle dimensioni…');
  const result = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  progress.signal.throwIfAborted();
  return result.length < bytes.length ? result : null;
}
