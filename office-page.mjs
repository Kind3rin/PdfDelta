import { OPS, Util } from './vendor/pdfjs/build/pdf.min.mjs';
import { viewportAtScale } from './pdf-engine.mjs';

const textOps = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);
const paints = new Set([OPS.constructPath, OPS.shadingFill, OPS.paintImageXObject, OPS.paintImageXObjectRepeat,
  OPS.paintInlineImageXObject, OPS.paintInlineImageXObjectGroup, OPS.paintImageMaskXObject,
  OPS.paintImageMaskXObjectRepeat, OPS.paintImageMaskXObjectGroup, OPS.paintSolidColorImageMask]);
const compact = value => value.normalize('NFKC').replace(/\s/g, '');

// Chromium print jobs wrap content in a page-sized clip. Accept the PDF.js
// move/line/line/line/close rectangle only when it encloses the visible page.
function fullPageClip(path, matrix, { width, height }) {
  if (path?.length !== 13 || path[0] !== 0 || path[3] !== 1 || path[6] !== 1 ||
      path[9] !== 1 || path[12] !== 4) return false;
  const [a, b, c, d, e, f] = matrix;
  const points = [1, 4, 7, 10].map(i => {
    const x = path[i], y = path[i + 1];
    return [a * x + c * y + e, b * x + d * y + f];
  });
  const horizontal = ([x, y], [u, v]) => y === v && x !== u;
  const vertical = ([x, y], [u, v]) => x === u && y !== v;
  const [p, q, r, s] = points;
  const rectangle = horizontal(p, q) && vertical(q, r) && horizontal(r, s) && vertical(s, p) ||
    vertical(p, q) && horizontal(q, r) && vertical(r, s) && horizontal(s, p);
  return rectangle && Math.min(p[0], r[0]) <= 0.01 && Math.max(p[0], r[0]) >= width - 0.01 &&
    Math.min(p[1], r[1]) <= 0.01 && Math.max(p[1], r[1]) >= height - 0.01;
}

// PDF.js exposes positioned Unicode via getTextContent, but fill colours and
// invisible text modes only in the display list. Match their glyph streams,
// since one Tj/TJ may become several text items and vice versa.
function collectPaint({ fnArray, argsArray }, viewport) {
  const spans = [], stack = [], marked = [];
  let state = { color: '000000', mode: 0, alpha: 1, masked: false, matrix: viewport.transform };
  let safe = true, glyphs = '';
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i], args = argsArray[i] || [];
    switch (op) {
      case OPS.save: case OPS.paintFormXObjectBegin: case OPS.beginGroup:
        stack.push({ ...state });
        if (op === OPS.paintFormXObjectBegin && args[0]) state.matrix = Util.transform(state.matrix, args[0]);
        break;
      case OPS.restore: case OPS.paintFormXObjectEnd: case OPS.endGroup:
        state = stack.pop() || state;
        break;
      case OPS.beginMarkedContent: case OPS.beginMarkedContentProps: marked.push(args[0]); break;
      case OPS.endMarkedContent: marked.pop(); break;
      case OPS.beginAnnotation: safe = false; break;
      case OPS.transform: state.matrix = Util.transform(state.matrix, args); break;
      case OPS.clip: case OPS.eoClip:
        if (fnArray[i + 1] !== OPS.constructPath ||
          !fullPageClip(argsArray[i + 1]?.[1]?.[0], state.matrix, viewport)) state.clipped = true;
        break;
      case OPS.setTextRenderingMode: state.mode = args[0]; break;
      case OPS.setFillRGBColor:
        state.color = /^#[a-f\d]{6}$/i.test(args[0]) ? args[0].slice(1).toUpperCase() : null;
        break;
      case OPS.setFillColorN: case OPS.setFillTransparent: state.color = null; break;
      case OPS.setGState:
        for (const [key, value] of args[0]) {
          if (key === 'ca') state.alpha = value;
          if (key === 'SMask') state.masked = Boolean(value);
        }
        break;
      default:
        if (!textOps.has(op)) break;
        if (state.mode !== 0 || state.alpha !== 1 || state.masked || state.clipped || !state.color || marked.includes('OC')) safe = false;
        if (!Array.isArray(args.at(-1))) { safe = false; break; }
        const content = compact(args.at(-1).map(glyph => glyph?.unicode || '').join(''));
        if (content) {
          glyphs += content;
          spans.push({ end: glyphs.length, color: state.color });
        }
    }
  }
  return { glyphs, spans, safe };
}

function fontInfo(font, style) {
  const name = font?.name || '';
  const family = style?.fontFamily || font?.fallbackName;
  const face = /courier|mono|consolas/i.test(name) || family === 'monospace' ? 'Courier New'
    : /times|garamond|georgia|cambria/i.test(name) || family === 'serif' ? 'Times New Roman'
    : /calibri/i.test(name) ? 'Calibri' : 'Arial';
  return {
    font: face,
    bold: !!(font?.bold || font?.black || /bold|heavy|black|demi/i.test(name)),
    italic: !!(font?.italic || /italic|oblique/i.test(name)),
  };
}

function positionedText(page, viewport, { items, styles }, operators) {
  const { glyphs, spans, safe } = collectPaint(operators, viewport);
  let editable = safe, cursor = 0, index = 0;
  const runs = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const value = compact(item.str);
    if (!glyphs.startsWith(value, cursor)) editable = false;
    const color = spans[index]?.color || '000000';
    cursor += value.length;
    while (index < spans.length && spans[index].end <= cursor) {
      if (spans[index++].end < cursor && spans[index]?.color !== color) editable = false;
    }
    const style = styles[item.fontName];
    const font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null;
    const [a, b, c, d, x0, y0] = Util.transform(viewport.transform, item.transform);
    const size = Math.hypot(c, d), width = Math.abs(item.width) * page.userUnit;
    const ascent = Number.isFinite(style?.ascent) ? style.ascent : 0.8;
    const x = x0 + c * ascent, y = y0 + d * ascent;
    const angle = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    if (!(width > 0 && size > 0) || ![x, y, width, size, angle].every(Number.isFinite)) {
      editable = false;
      continue;
    }
    // Office text boxes can rotate but cannot reproduce arbitrary shear or reflections.
    if (style?.vertical || font?.isType3Font || a * d - b * c >= 0 ||
      Math.abs(a * c + b * d) > 0.01 * Math.hypot(a, b) * size) editable = false;
    runs.push({ text: item.str, x, y, width, height: size, size, angle, color, ...fontInfo(font, style) });
  }
  return { runs, editable: editable && cursor === glyphs.length };
}

async function render(page, context, viewport, signal, operationsFilter, recordOperations = false) {
  signal?.throwIfAborted();
  const task = page.render({ canvasContext: context, viewport, operationsFilter, recordOperations, background: '#fff' });
  const stop = () => task.cancel();
  signal?.addEventListener('abort', stop, { once: true });
  try { await task.promise; }
  finally {
    signal?.removeEventListener('abort', stop);
    signal?.throwIfAborted();
  }
}

// Moving a text box in front of a later image or path can uncover concealed
// content. PDF.js records normalized operation bounds on the full render.
function covered(boxes, ops) {
  if (!boxes || boxes.length !== ops.length) return true;
  const later = [];
  let budget = 500000;
  for (let i = ops.length - 1; i >= 0; i--) {
    if (boxes.isEmpty(i)) continue;
    if (paints.has(ops[i])) later.push(i);
    if (!textOps.has(ops[i])) continue;
    for (const j of later) {
      if (--budget < 0 || (boxes.minX(i) < boxes.maxX(j) && boxes.minX(j) < boxes.maxX(i) &&
          boxes.minY(i) < boxes.maxY(j) && boxes.minY(j) < boxes.maxY(i))) return true;
    }
  }
  return false;
}

// A white-on-white or fully clipped run contributes no ink. Require a visible
// difference inside each run before replacing the original with editable text.
function visible(run, scale, original, backdrop) {
  const theta = run.angle * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
  const x = run.x * scale, y = run.y * scale;
  const w = run.width * scale, h = run.height * scale;
  const { width, height, data } = original;
  const ink = parseInt(run.color, 16);
  const distance = (pixels, i) => Math.abs(pixels[i] - (ink >> 16)) +
    Math.abs(pixels[i + 1] - ((ink >> 8) & 255)) + Math.abs(pixels[i + 2] - (ink & 255));
  const x1 = x + w * c, y1 = y + w * s;
  const left = Math.floor(Math.min(x, x1) + Math.min(0, -h * s));
  const top = Math.floor(Math.min(y, y1) + Math.min(0, h * c));
  const right = Math.ceil(Math.max(x, x1) + Math.max(0, -h * s));
  const bottom = Math.ceil(Math.max(y, y1) + Math.max(0, h * c));
  if (left < -1 || top < -1 || right > width + 1 || bottom > height + 1) return false;
  for (let row = Math.max(0, top); row < Math.min(height, bottom); row++) {
    for (let col = Math.max(0, left); col < Math.min(width, right); col++) {
      const offset = (row * width + col) * 4;
      // Other glyphs may overlap this run. They only count as ink if the
      // pixel became closer to this run's own fill, e.g. white on a dark band.
      if (distance(backdrop, offset) - distance(data, offset) < 32) continue;
      const dx = col - x, dy = row - y;
      const along = c * dx + s * dy, down = c * dy - s * dx;
      if (along >= 0 && along <= w && down >= 0 && down <= h) return true;
    }
  }
  return false;
}

async function removeText(page, context, viewport, signal, operators, runs) {
  if (covered(page.recordedBBoxes, operators.fnArray)) return false;
  const { width, height } = context.canvas;
  const full = context.getImageData(0, 0, width, height);
  let last = -1;
  await render(page, context, viewport, signal, i => {
    last = i;
    return !textOps.has(operators.fnArray[i]);
  });
  const backdrop = context.getImageData(0, 0, width, height).data;
  if (last + 1 === operators.fnArray.length && runs.every(run => visible(run, viewport.scale, full, backdrop))) return true;
  context.putImageData(full, 0, 0);
  return false;
}

async function encode(canvas, signal) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw Error('Impossibile creare l’immagine della pagina.');
  signal?.throwIfAborted();
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'png' };
}

// getTextContent may finish before the browser has bound the PDF fonts.
// In text-only mode wait for declared font dependencies without painting.
// Broken PDFs must not keep an export waiting for a missing object.
async function waitForFonts(page, content, operators, signal) {
  const pending = new Set();
  for (const [index, op] of operators.fnArray.entries()) {
    if (op !== OPS.setFont) continue;
    const name = operators.argsArray[index][0];
    if (content.styles[name] && !page.commonObjs.has(name)) pending.add(name);
  }
  if (!pending.size) return;
  signal?.throwIfAborted();
  let timer, cancel;
  try {
    await Promise.race([
      Promise.all([...pending].map(name => new Promise(resolve => page.commonObjs.get(name, resolve)))),
      new Promise(resolve => {
        cancel = () => resolve();
        timer = setTimeout(resolve, 1200);
        signal?.addEventListener('abort', cancel, { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  signal?.throwIfAborted();
}

// Coordinates are in visible page points, measured from the top left. The
// rotation is clockwise about the run's (x, y), before any Office scaling.
export async function analyzePage(page, { number = page.pageNumber, signal, mode = 'editable', scale = 2 } = {}) {
  signal?.throwIfAborted();
  if (!['editable', 'visual', 'text'].includes(mode)) throw Error('Modalità di esportazione non valida.');
  const view = page.getViewport({ scale: 1 });
  const { width, height } = view;
  const result = { number, width, height, runs: [], image: null };
  let operators, content;
  if (mode !== 'visual') {
    operators = await page.getOperatorList();
    signal?.throwIfAborted();
    content = await page.getTextContent();
    signal?.throwIfAborted();
    if (mode === 'text') {
      await waitForFonts(page, content, operators, signal);
      return { ...result, runs: positionedText(page, view, content, operators).runs };
    }
  }
  // Up to 5 MP: one canvas and two temporary pixel buffers for visibility checks.
  const viewport = viewportAtScale(page, Math.min(scale, Math.sqrt(5000000 / (width * height))));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const split = !!content?.items.some(item => item.str?.trim());
  const context = canvas.getContext('2d', { willReadFrequently: split });
  try {
    await render(page, context, viewport, signal, null, split);
    // Rendering resolves the actual font dependencies. Reading style flags
    // before this point can silently turn bold italic into regular type.
    const text = split ? positionedText(page, view, content, operators) : null;
    if (text?.editable && text.runs.length && await removeText(page, context, viewport, signal, operators, text.runs)) {
      result.runs = text.runs;
    } else if (text?.runs.length) {
      result.warning = 'Pagina ' + number + ' mantenuta come immagine per preservare il testo e la grafica.';
    }
    result.image = await encode(canvas, signal);
    signal?.throwIfAborted();
    return result;
  } finally { canvas.width = canvas.height = 0; }
}
