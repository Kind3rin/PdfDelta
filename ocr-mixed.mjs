import { OPS, Util } from './vendor/pdfjs/build/pdf.min.mjs';
import { originalPoint } from './scan-geometry.mjs';

const imageOps = new Set([OPS.paintImageXObject, OPS.paintImageXObjectRepeat,
  OPS.paintInlineImageXObject, OPS.paintInlineImageXObjectGroup,
  OPS.paintImageMaskXObject, OPS.paintImageMaskXObjectRepeat, OPS.paintImageMaskXObjectGroup]);

export async function imageOperations(page, signal) {
  const { fnArray } = await page.getOperatorList();
  signal.throwIfAborted();
  if (!fnArray.some(op => imageOps.has(op))) return null;
  if (fnArray.length > 150000) throw Error('Pagina troppo complessa. Riprova senza riconoscere le immagini nelle pagine con testo.');
  return fnArray;
}

// PDF.js records normalized, clipped operation bounds in the same orientation
// as the rendered canvas. Never extract raw image objects, which might contain
// cropped or covered content that is not visible on the final page.
function rasterArea(boxes, operators, width, height) {
  if (boxes?.length !== operators.length) return null;
  const path = new Path2D();
  let count = 0;
  for (let i = 0; i < operators.length; i++) {
    if (!imageOps.has(operators[i]) || boxes.isEmpty(i)) continue;
    const x = boxes.minX(i) * width, y = boxes.minY(i) * height;
    const w = boxes.maxX(i) * width - x, h = boxes.maxY(i) * height - y;
    if (w < 8 || h < 8) continue;
    if (++count > 4096) throw Error('Troppe immagini su una pagina. Riprova senza OCR misto.');
    path.rect(x, y, w, h);
  }
  return count ? path : null;
}

// Cover the complete run, including ascent and descenders. Its baseline and
// upright direction are independent: rotated/skewed invisible text still masks
// the corresponding ink on a subsequent pass, even after a manual correction.
function nativeArea(content, viewport) {
  const path = new Path2D(), runs = [];
  const unit = Math.hypot(viewport.transform[0], viewport.transform[1]);
  for (const item of content.items) {
    const value = item.str?.trim();
    if (!value) continue;
    const [a, b, c, d, x, y] = Util.transform(viewport.transform, item.transform);
    const size = Math.hypot(c, d), advance = Math.hypot(a, b);
    const width = Math.abs(item.width) * unit;
    const style = content.styles[item.fontName];
    if (style?.vertical || !(size > 0 && advance > 0 && width > 0)) return null;
    const ux = a / advance, uy = b / advance;
    const top = Math.max(.96, style?.ascent || 0) + .05;
    const bottom = Math.max(.26, -(style?.descent || 0)) + .05;
    // OCR boxes occasionally end a little inside the last accented glyph,
    // and PDF.js can join words of different sizes into a single text item.
    // Leave roughly one space of slack to suppress residual letter fragments.
    const pad = 1 + .34 * size;
    const point = (along, up) => [x + along * ux + c * up, y + along * uy + d * up];
    path.moveTo(...point(-pad, top));
    path.lineTo(...point(width + pad, top));
    path.lineTo(...point(width + pad, -bottom));
    path.lineTo(...point(-pad, -bottom));
    path.closePath();
    const [cx, cy] = point(width / 2, .35);
    runs.push({ value, x: cx, y: cy, size });
  }
  return { path, runs };
}

function hasInk(ctx, width, height) {
  // Avoid starting the worker on an already covered white page. Read in
  // small strips rather than keeping a second full-size RGBA buffer.
  let count = 0;
  for (let y = 0; y < height; y += 64) {
    const pixels = ctx.getImageData(0, y, width, Math.min(height - y, 64)).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] + 2 * pixels[i+1] + pixels[i+2] < 940 && ++count > 24) return true;
    }
  }
  return false;
}

export function maskNative(canvas, viewport, boxes, mixed) {
  const { width, height } = canvas;
  const images = rasterArea(boxes, mixed.operators, width, height);
  if (!images) return null;
  const native = nativeArea(mixed.content, viewport);
  if (!native) return null;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fill(images);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillRect(0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fill(native.path);
  ctx.restore();
  if (!hasInk(ctx, width, height)) return null;

  // A small coverage map makes the post-OCR duplicate check linear in words,
  // rather than comparing each candidate against every native text fragment.
  const map = document.createElement('canvas');
  map.width = Math.ceil(width / 4);
  map.height = Math.ceil(height / 4);
  try {
    const paint = map.getContext('2d');
    paint.scale(.25, .25);
    paint.fill(images);
    paint.globalCompositeOperation = 'destination-out';
    paint.fill(native.path);
    return { runs: native.runs, area: paint.getImageData(0, 0, map.width, map.height) };
  } finally { map.width = map.height = 0; }
}

function readingOrder(runs) {
  runs.sort((a, b) => a.y - b.y);
  const segments = [];
  for (let i = 0; i < runs.length;) {
    const first = runs[i++];
    const line = [first];
    while (i < runs.length && runs[i].y - first.y < .45 * Math.max(first.size, runs[i].size)) line.push(runs[i++]);
    line.sort((a, b) => a.x - b.x);
    if (segments.length) segments.push('\n');
    for (let j = 0; j < line.length; j++) {
      if (j) segments.push(' ');
      segments.push(line[j].value);
    }
  }
  return segments;
}

export function combineText(entry, nativeText, { area, runs }) {
  const words = [];
  for (const word of entry.words) {
    const { x0, y0, x1, y1 } = word.bbox;
    const [x, y] = originalPoint(entry.inverse, (x0 + x1) / 2, (y0 + y1) / 2);
    const col = Math.floor(x / 4), row = Math.floor(y / 4);
    if (col < 0 || row < 0 || col >= area.width || row >= area.height ||
        area.data[4 * (row * area.width + col) + 3] < 128 || !/[\p{L}\p{N}]/u.test(word.text)) continue;
    words.push(word);
    runs.push({ value: word, x, y, size: y1 - y0 });
  }
  if (!words.length) return null;
  const segments = readingOrder(runs);
  return {
    ...entry, mixed: true, words, segments, nativeText,
    // Keep references to the reviewable words so corrections are reflected
    // in the TXT export without ever adding native strings to the PDF layer.
    get text() { return segments.map(value => typeof value === 'string' ? value : value.text).join(''); },
  };
}
