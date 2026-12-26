import { createFormWriter, paintField, validateField } from './studio-form-writer.mjs';
export { validateField };

// Coordinates belong to the PDF.js viewport at scale 1 and at the rotation
// in use when a mark was created. A later rotation never rewrites those points.
const angle = rotation => (rotation % 360 + 360) % 360;
const png = /^data:image\/png;base64,/i;
const ink = '#171721';
let helvetica;

export function textWidth(text, size, lib = globalThis.PDFLib) {
  if (!text) return 0;
  if (/[\r\n]/.test(text)) throw new Error('Inserisci il testo su una sola riga.');
  helvetica ??= lib.StandardFontEmbedder.for(lib.StandardFonts.Helvetica);
  // PDF-lib draws one run with no kerning between character pairs.
  let width = 0;
  try { for (const char of text) width += helvetica.widthOfTextAtSize(char, size); }
  catch { throw new Error('Alcuni caratteri non sono disponibili in Helvetica. Correggi il testo.'); }
  return width;
}

export function validateMarks(marks, lib = globalThis.PDFLib) {
  if (!Array.isArray(marks)) throw new Error('Modifica non valida.');
  for (const mark of marks) {
    const { x, y, w, h, kind, color = ink, rotation = 0 } = mark;
    if (![x, y, w, h, rotation].every(Number.isFinite) || w <= 0 || h <= 0 || rotation % 90 !== 0) {
      throw new Error('Posizione o dimensioni non valide.');
    }
    if (!/^#[a-f\d]{6}$/i.test(color)) throw new Error('Scegli un colore valido.');
    if (kind === 'field') {
      const problem = validateField(mark);
      if (problem) throw new Error(problem);
    } else if (kind === 'text') {
      if (!mark.text || !Number.isFinite(mark.size) || mark.size <= 0) throw new Error('Inserisci un testo valido.');
      textWidth(mark.text, mark.size, lib);
    } else if (kind === 'signature' || kind === 'drawing') {
      if (!png.test(mark.src)) throw new Error('Firma o disegno non valido. Aggiungi di nuovo l’immagine.');
    } else if (kind !== 'highlight') throw new Error('Modifica non supportata.');
  }
}

// Axis-aligned bounds in current viewport points, and clockwise orientation
// of the content about the centre. Also used for hit testing in the studio.
export function markBox(mark, item, viewport) {
  const { x, y, w, h } = mark;
  const turn = angle(item.rotation - (mark.rotation ?? item.rotation));
  const width = viewport.width / (viewport.scale || 1);
  const height = viewport.height / (viewport.scale || 1);
  if (turn === 90) return { x: width - y - h, y: x, w: h, h: w, angle: turn };
  if (turn === 180) return { x: width - x - w, y: height - y - h, w, h, angle: turn };
  if (turn === 270) return { x: y, y: height - x - w, w: h, h: w, angle: turn };
  return { x, y, w, h, angle: 0 };
}

// Composite without clearing: both a transparent editing layer and an
// already rendered PDF use the same path. Never fetch an image by URL.
export async function paintMarks(canvas, item, viewport, cancelled = () => false) {
  if (!item.marks?.length) return;
  const ctx = canvas.getContext('2d');
  const scale = viewport.scale || 1;
  for (const mark of item.marks) {
    if (cancelled() || !canvas.width || !canvas.height) return;
    let image;
    if (mark.kind === 'signature' || mark.kind === 'drawing') {
      if (!png.test(mark.src)) throw new Error('Firma o disegno non valido.');
      image = new Image();
      image.src = mark.src;
      await image.decode();
      if (cancelled() || !canvas.width || !canvas.height) return;
    }
    const box = markBox(mark, item, viewport);
    const { w, h } = mark;
    ctx.save();
    try {
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
      ctx.rotate(box.angle * Math.PI / 180);
      ctx.translate(-w / 2, -h / 2);
      ctx.fillStyle = mark.color || ink;
      if (mark.kind === 'field') paintField(ctx, mark);
      else if (image) ctx.drawImage(image, 0, 0, w, h);
      else if (mark.kind === 'highlight') {
        ctx.globalAlpha = .37;
        ctx.fillRect(0, 0, w, h);
      } else if (mark.kind === 'text') {
        ctx.font = mark.size + 'px Helvetica, Arial, sans-serif';
        ctx.fontKerning = 'none';
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        const width = ctx.measureText(mark.text).width;
        if (width) ctx.scale(textWidth(mark.text, mark.size) / width, 1);
        ctx.fillText(mark.text, 0, mark.size);
      }
    } finally { ctx.restore(); }
  }
}

// PDF.js knows the effective crop box, including its intersection with the
// media box and non-default UserUnit. Convert the original mark baseline
// (text) or bottom left (rectangle/image) directly to PDF user coordinates.
function geometry(mark, item, source) {
  const rotation = angle(mark.rotation ?? item.rotation);
  const viewport = source.getViewport({ scale: 1, rotation });
  const unit = viewport.userUnit || 1;
  const [x, y] = viewport.convertToPdfPoint(mark.x, mark.y + (mark.kind === 'text' ? mark.size : mark.h));
  return { x, y, rotation, unit };
}

export function markTextItems(item, source) {
  const runs = [];
  for (const mark of item.marks || []) {
    if (mark.kind !== 'text') continue;
    const { x, y, rotation, unit } = geometry(mark, item, source);
    const height = mark.size / unit;
    const a = Math.round(Math.cos(rotation * Math.PI / 180)) * height;
    const b = Math.round(Math.sin(rotation * Math.PI / 180)) * height;
    runs.push({ str: mark.text, hasEOL: true, dir: 'ltr', width: mark.w / unit, height,
      fontName: 'Helvetica', transform: [a, b, -b, a, x, y] });
  }
  return runs;
}

// PDFObjectCopier shares references within a source, including /Contents
// arrays. PDF-lib appends streams and resource names in place. Clone just
// those containers before stamping, retaining shared images and fonts.
function isolatePage(node, { PDFArray, PDFDict, PDFName }) {
  const annotations = node.Annots();
  if (annotations) node.set(PDFName.Annots, annotations.clone());
  const contents = node.Contents();
  if (contents instanceof PDFArray) node.set(PDFName.Contents, contents.clone());
  const resources = node.Resources()?.clone();
  if (!resources) return;
  for (const key of [PDFName.Font, PDFName.XObject, PDFName.ExtGState]) {
    const group = resources.lookupMaybe(key, PDFDict);
    if (group) resources.set(key, group.clone());
  }
  node.set(PDFName.Resources, resources);
}

export function createMarkWriter(doc, lib = globalThis.PDFLib, sources = []) {
  let font, writeField;
  const images = new Map();
  return async function stamp(page, item, source, checkCancelled = () => {}) {
    if (!item.marks?.length) return;
    validateMarks(item.marks, lib);
    isolatePage(page.node, lib);
    for (const mark of item.marks) {
      checkCancelled();
      const { x, y, rotation, unit } = geometry(mark, item, source);
      if (mark.kind === 'field') {
        writeField ??= createFormWriter(doc, lib, sources);
        writeField(page, mark, { x, y, rotation, unit });
        continue;
      }
      const rotate = lib.degrees(rotation);
      const color = lib.rgb(...(mark.color || ink).slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255));
      if (mark.kind === 'text') {
        font ??= await doc.embedFont(lib.StandardFonts.Helvetica);
        page.drawText(mark.text, { x, y, size: mark.size / unit, font, color, rotate });
      } else {
        const rect = { x, y, width: mark.w / unit, height: mark.h / unit, rotate };
        if (mark.kind === 'highlight') page.drawRectangle({ ...rect, opacity: .37, color });
        else {
          if (!images.has(mark.src)) images.set(mark.src, await doc.embedPng(mark.src));
          page.drawImage(images.get(mark.src), rect);
        }
      }
    }
  };
}
