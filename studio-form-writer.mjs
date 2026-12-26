// Field names are single AcroForm components, never paths. New fields have
// their own dictionaries and one widget per occurrence, even on copied pages.
const controls = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const latin = /^[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/u;
const key = name => name.trim().normalize('NFC').toLocaleLowerCase('it');
const options = choices => choices.trim().split(/\r?\n/).map(line => line.trim());

export function validateField(mark) {
  const { fieldType, name, value = '', choices = '', required = false } = mark || {};
  if (!['text', 'checkbox', 'dropdown'].includes(fieldType) || typeof required !== 'boolean') return 'Tipo di campo non valido.';
  if (typeof name !== 'string' || !name.trim()) return 'Inserisci un nome per il campo.';
  if (name.trim().length > 80) return 'Usa al massimo 80 caratteri per il nome.';
  if (name.includes('.') || controls.test(name)) return 'Il nome non può contenere punti o caratteri di controllo.';
  if (typeof value !== 'string' || typeof choices !== 'string') return 'Controlla il valore del campo.';
  if (fieldType !== 'dropdown' && choices) return 'Le opzioni sono disponibili solo per il menu a tendina.';
  if (fieldType === 'checkbox') return value === '' || value === 'yes' ? '' : 'Stato della casella non valido.';
  if (controls.test(value) || !latin.test(value)) return 'Usa caratteri latini su una sola riga.';
  if (fieldType === 'text') return value.length <= 500 ? '' : 'Usa al massimo 500 caratteri per il testo.';
  const entries = options(choices);
  if (entries.length < 2 || entries.length > 100) return 'Inserisci da 2 a 100 opzioni, una per riga.';
  if (entries.some(line => !line || line.length > 100)) return 'Ogni opzione deve contenere da 1 a 100 caratteri.';
  if (entries.some(line => controls.test(line) || !latin.test(line))) return 'Usa caratteri latini nelle opzioni.';
  if (new Set(entries.map(key)).size !== entries.length) return 'Rimuovi le opzioni duplicate.';
  if (value && !entries.includes(value)) return 'Scegli un valore iniziale tra le opzioni.';
  return '';
}

const fill = '#f1f6ff', border = '#3763a5', ink = '#182a48';
const thickness = ({ w, h }) => Math.min(1, w / 8, h / 8);
function fontSize(mark, measure) {
  const width = mark.w - 2 * (thickness(mark) + 1);
  const size = Math.min(15, mark.h * .57);
  return Math.max(.1, mark.value ? Math.min(size, width / (measure(mark.value) || 1)) : size);
}

// Show empty labels as hints only in Studio. No hint or control icon is
// burned into the PDF, where the reader supplies the interactive controls.
export function paintField(ctx, mark) {
  const { w, h, fieldType, value } = mark;
  const line = thickness(mark);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = line;
  ctx.strokeRect(line / 2, line / 2, w - line, h - line);
  if (fieldType === 'checkbox') {
    if (value === 'yes') {
      ctx.lineWidth = Math.min(w, h) * .1;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(w * .2, h * .5);
      ctx.lineTo(w * .42, h * .73);
      ctx.lineTo(w * .8, h * .27);
      ctx.stroke();
    }
    return;
  }
  ctx.font = '100px Helvetica, Arial, sans-serif';
  ctx.fontKerning = 'none';
  const size = fontSize(mark, text => ctx.measureText(text).width / 100);
  ctx.font = size + 'px Helvetica, Arial, sans-serif';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = value ? ink : '#53698c';
  const padding = line + 1;
  const arrow = fieldType === 'dropdown' ? Math.min(12, h * .38, w * .18) : 0;
  const available = w - 2 * padding - 2 * arrow;
  if (available > 0) ctx.fillText(value || mark.name, padding, (h + .718 * size) / 2, available);
  if (arrow) {
    const cx = w - padding - arrow, cy = h / 2;
    ctx.lineWidth = arrow * .16;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - arrow / 2, cy - arrow / 4);
    ctx.lineTo(cx, cy + arrow / 4);
    ctx.lineTo(cx + arrow / 2, cy - arrow / 4);
    ctx.stroke();
  }
}

// /DA references must also resolve when a reader edits the field later.
// Register Helvetica once in /DR without replacing a pre-existing font.
function registerFont(doc, form, font, lib) {
  const name = lib.PDFName.of;
  let dict = form.acroForm.dict;
  for (const id of ['DR', 'Font']) {
    const child = dict.lookupMaybe(name(id), lib.PDFDict) || doc.context.obj({});
    if (!dict.has(name(id))) dict.set(name(id), child);
    dict = child;
  }
  let alias = 'Helvetica';
  for (let n = 1; dict.has(name(alias)); n++) alias = 'PdfDeltaHelv' + n;
  dict.set(name(alias), font.ref);
  return alias;
}

export function createFormWriter(doc, lib, sources) {
  const name = lib.PDFName.of;
  if (doc.catalog.AcroForm()?.has(name('XFA'))) {
    throw new Error('Il modulo XFA non supporta nuovi campi. Usa una copia PDF senza XFA.');
  }
  const used = new Set();
  for (const original of new Set([doc, ...sources])) {
    const fields = original.catalog.AcroForm()?.lookupMaybe(name('Fields'), lib.PDFArray);
    for (let i = 0; i < (fields?.size() || 0); i++) {
      const partial = fields.lookup(i, lib.PDFDict).lookup(name('T'))?.decodeText?.();
      if (partial) used.add(key(partial.split('.')[0]));
    }
  }
  const form = doc.getForm();
  let font, alias;
  const color = hex => lib.rgb(...hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255));
  return (page, mark, { x, y, unit, rotation }) => {
    const base = mark.name.trim();
    let unique = base;
    for (let n = 2; used.has(key(unique)); n++) unique = base + ' (' + n + ')';
    used.add(key(unique));
    const check = mark.fieldType === 'checkbox';
    const field = check ? form.createCheckBox(unique) :
      mark.fieldType === 'dropdown' ? form.createDropdown(unique) : form.createTextField(unique);
    if (mark.required) field.enableRequired();
    const dict = field.acroField.dict;
    dict.set(name('TU'), lib.PDFHexString.fromText(unique));
    if (!check) {
      font ??= form.getDefaultFont();
      alias ??= registerFont(doc, form, font, lib);
      if (mark.fieldType === 'dropdown') {
        field.setOptions(options(mark.choices));
        if (mark.value) field.select(mark.value);
      } else if (mark.value) field.setText(mark.value);
      const size = fontSize(mark, text => font.widthOfTextAtSize(text, 1)) / unit;
      field.acroField.setDefaultAppearance('/' + alias + ' ' + lib.PDFNumber.of(size) + ' Tf');
    }
    // pdf-lib includes half the stroke outside the specified rectangle.
    // Offset along both rotated local axes to keep the PDF widget within
    // the exact crop-relative bounds displayed on screen.
    const stroke = thickness(mark) / unit;
    field.addToPage(page, {
      x: x + (rotation === 90 || rotation === 180 ? -stroke : stroke) / 2,
      y: y + (rotation === 180 || rotation === 270 ? -stroke : stroke) / 2,
      width: mark.w / unit - stroke, height: mark.h / unit - stroke,
      rotate: lib.degrees(rotation), borderWidth: stroke, borderColor: color(border),
      backgroundColor: color(fill), textColor: color(ink), font,
    });
    if (check) {
      if (mark.value === 'yes') field.check();
      else field.uncheck();
      dict.delete(name('DA'));
    } else {
      // The initial appearance is already drawn. Use automatic sizing for
      // future values, which may be longer than the initial selection.
      field.acroField.setDefaultAppearance('0.094 0.165 0.282 rg /' + alias + ' 0 Tf');
    }
    const initial = dict.get(name('V'));
    if (initial) dict.set(name('DV'), initial);
  };
}
