// Automatic mode replaces individual RGB image streams in place. Page content,
// text, fields, links and attachments stay in the document object graph.
const { PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFDict, JpegEmbedder } = window.PDFLib;
const key = name => PDFName.of(name);

function imageInfo(stream) {
  if (!(stream instanceof PDFRawStream) || stream.getContentsSize() < 16384) return null;
  const { dict } = stream;
  if (dict.lookup(key('Subtype')) !== key('Image') ||
      dict.lookup(key('ColorSpace')) !== key('DeviceRGB') ||
      dict.lookup(key('BitsPerComponent'))?.asNumber?.() !== 8) return null;
  // An alpha plane, predictor or colour transform would require its own decoder.
  if (['ImageMask', 'SMask', 'Mask', 'Decode', 'DecodeParms', 'Alternates', 'F'].some(k => dict.has(key(k)))) return null;
  const filter = dict.lookup(key('Filter'));
  if (![key('DCTDecode'), key('FlateDecode')].includes(filter)) return null;
  const width = dict.lookup(key('Width'))?.asNumber?.();
  const height = dict.lookup(key('Height'))?.asNumber?.();
  const { canvasPixels, canvasSide } = window.PdfEngine.limits;
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= canvasSide) ||
      width * height > canvasPixels) return null;
  return { width, height, jpeg: filter === key('DCTDecode') };
}

// Inflate only unpredicted packed RGB, and never accept more than the expected
// number of pixels. Other image formats are left untouched.
async function inflateRgb(bytes, width, height, signal) {
  const pixels = new ImageData(width, height);
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let offset = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      for (let i = 0; i < value.length; i++) {
        if (offset >= pixels.data.length) return null;
        pixels.data[offset++] = value[i];
        if (offset % 4 === 3) pixels.data[offset++] = 255;
      }
    }
    return offset === pixels.data.length ? pixels : null;
  } finally { await reader.cancel().catch(() => {}); }
}

async function encodeImage(stream, { width, height, jpeg }, longest, quality, progress, encode) {
  const bytes = stream.getContents();
  let bitmap;
  const canvas = document.createElement('canvas');
  try {
    if (jpeg) {
      // Check the actual JPEG dimensions before handing it to the browser.
      // Embedded EXIF orientations could be applied twice by image decoders.
      const header = await JpegEmbedder.for(bytes.slice());
      if (header.width !== width || header.height !== height || header.colorSpace !== 'DeviceRGB' ||
          bytes.some((b, i) => b === 0xff && bytes[i + 1] === 0xe1)) return null;
      bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    } else {
      const pixels = await inflateRgb(bytes, width, height, progress.signal);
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
    const dict = stream.dict.clone();
    dict.set(key('Width'), PDFNumber.of(canvas.width));
    dict.set(key('Height'), PDFNumber.of(canvas.height));
    dict.set(key('Filter'), key('DCTDecode'));
    return PDFRawStream.of(dict, new Uint8Array(await blob.arrayBuffer()));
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

export async function compressPdf(file, options, progress, renderPage, encode) {
  const bytes = await window.PdfEngine.readBytes(file);
  let doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const objects = doc.context.enumerateIndirectObjects();
  if (objects.some(([, obj]) => obj instanceof PDFDict && obj.has(key('ByteRange')))) {
    throw new Error('Il PDF contiene una firma digitale. La riscrittura potrebbe invalidarla. Usa una copia non firmata.');
  }
  const images = [];
  if (options.method === 'auto') {
    for (const [ref, stream] of objects) {
      const info = imageInfo(stream);
      if (info) images.push({ ref, stream, info });
    }
  }
  if (options.method === 'raster' || images.length) {
    progress.signal.throwIfAborted();
    const task = window.pdfjsLib.getDocument({ isEvalSupported: false, data: bytes.slice(), owner: 'workspace' });
    try {
      const reader = await task.promise;
      if (options.method === 'raster') doc = await rasterCopy(reader, options, progress, renderPage, encode);
      else await shrinkImages(doc, reader, images, options, progress, encode);
    } finally { await task.destroy(); }
  }
  progress.update('Verifica delle dimensioni…');
  const result = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  progress.signal.throwIfAborted();
  return result.length < bytes.length ? result : null;
}
