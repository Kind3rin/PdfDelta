// Read the visible worksheet data only. Never evaluate formulas, follow
// hyperlinks, or use workbook text as a selector, path or PDF action.
import { address, printPage, printSettings } from './import-xlsx-print.mjs';

const child = (el, tag) => el && Array.from(el.children).find(n => n.localName === tag);
const nodes = (el, tag) => el ? Array.from(el.getElementsByTagNameNS('*', tag)) : [];
const first = (el, tag) => el?.getElementsByTagNameNS('*', tag)[0];
const attr = (el, name) => el?.getAttribute(name);
const flag = (el, name) => ['1', 'true'].includes(attr(el, name));
const enabled = el => !!el && !['0', 'false'].includes(attr(el, 'val'));
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const tooLarge = () => new Error('Il foglio è troppo esteso per il PDF. Prova con meno righe o colonne.');
const unsupported = 'Alcuni formati numerici non sono riproducibili. Verifica i valori nel PDF.';
const integer = (text, fallback) => /^\d+$/.test(text) ? Number(text) : fallback;

function stringValue(element) {
  // Ignore phonetic guides. Escaped underscores must only be decoded once.
  const text = nodes(element, 't').filter(node => node.parentElement.localName !== 'rPh')
    .map(node => node.textContent).join('');
  return text.replace(/_x([0-9a-f]{4})_/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

const builtins = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00',
  9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'dd/mm/yyyy', 15: 'dd-mmm-yy',
  16: 'dd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM',
  20: 'hh:mm', 21: 'hh:mm:ss', 22: 'dd/mm/yyyy hh:mm',
  37: '#,##0;(#,##0)', 38: '#,##0;(#,##0)', 39: '#,##0.00;(#,##0.00)',
  40: '#,##0.00;(#,##0.00)', 45: 'mm:ss', 46: '[h]:mm:ss', 49: '@',
};
const pad = (n, width = 2) => String(n).padStart(width, '0');
const names = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
const days = ['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'];

// Dates have no timezone in Excel. The 1900 system reserves serial 60 for
// the fictitious leap day, whereas the 1904 system starts at serial zero.
function calendar(value, pattern, from1904) {
  if (value < 0 || value > 2958465) return;
  const seconds = Math.round(value * 86400), serial = Math.floor(seconds / 86400);
  const base = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
  const date = new Date(base + serial * 86400000);
  const year = date.getUTCFullYear(), month = date.getUTCMonth();
  const day = !from1904 && serial === 60 ? 29 : date.getUTCDate();
  const hour = Math.floor(seconds / 3600) % 24, minute = Math.floor(seconds / 60) % 60;
  const ampm = /AM\/PM/i.test(pattern);
  return pattern.replace(/"[^"]*"|\[h\]|AM\/PM|y+|d+|m+|h+|s+/gi, (token, at) => {
    const n = token.length;
    switch (token[0].toLowerCase()) {
      case '"': return token.slice(1, -1);
      case '[': return String(Math.floor(seconds / 3600));
      case 'a': return hour < 12 ? 'AM' : 'PM';
      case 'y': return n === 2 ? pad(year % 100) : String(year);
      case 'd': return n < 3 ? pad(day, n) : days[date.getUTCDay()].slice(0, n === 3 ? 3 : undefined);
      case 's': return pad(seconds % 60, n);
      case 'h': return pad(ampm ? hour % 12 || 12 : hour, n);
      case 'm':
        if (/h\]?:\s*$/i.test(pattern.slice(0, at)) || /^\s*:s/i.test(pattern.slice(at + n))) return pad(minute, n);
        return n < 3 ? pad(month + 1, n) : names[month].slice(0, n === 3 ? 3 : undefined);
    }
  });
}

const formatters = new Map();
function numeric(raw, code, from1904, warn) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return raw;
  const general = () => raw.replace('.', ',');
  if (/^(?:general|@)$/i.test(code)) return general();
  if (code == null || code.length > 255 || /\[[<>=]/.test(code)) { warn(unsupported); return general(); }
  const sections = code.split(';');
  const index = value < 0 && sections.length > 1 ? 1 : value === 0 && sections.length > 2 ? 2 : 0;
  let fmt = sections[index].replace(/\[\$([^\]-]*)(?:-[^\]]*)?\]/g, (_, unit) => unit ? '"' + unit + '"' : '')
    .replace(/\[(?!h\])[^\]]+\]|_.|\*./gi, '').replace(/\\(.)/g, '"$1"').trim();
  if (!fmt) return '';
  const plain = fmt.replace(/"[^"]*"/g, s => ' '.repeat(s.length));
  if (/[ymdhs]/i.test(plain)) {
    const result = calendar(value, fmt, from1904);
    if (result !== undefined) return result;
  } else if (/^0(?:\.0+)?E\+00$/i.test(plain)) {
    const places = (plain.split(/E/i)[0].split('.')[1] || '').length;
    if (places <= 15) return value.toExponential(places).replace('.', ',').toUpperCase();
  } else {
    const mask = /[#,0]+(?:\.[0#]+)?/.exec(plain);
    if (!mask && /^"[^"]*"$/.test(fmt)) return fmt.slice(1, -1);
    if (mask && !/[#0?]/.test(plain.slice(mask.index + mask[0].length)) && !mask[0].endsWith(',')) {
      const [whole, decimals = ''] = mask[0].split('.');
      const before = fmt.slice(0, mask.index).replaceAll('"', '');
      const after = fmt.slice(mask.index + mask[0].length).replaceAll('"', '');
      const minimum = Math.max(1, whole.split('0').length - 1);
      if (minimum <= 21 && decimals.length <= 15) {
        const key = mask[0];
        if (!formatters.has(key)) {
          if (formatters.size > 200) formatters.clear();
          formatters.set(key, new Intl.NumberFormat('it-IT', { useGrouping: whole.includes(','),
            minimumIntegerDigits: minimum, minimumFractionDigits: decimals.lastIndexOf('0') + 1,
            maximumFractionDigits: decimals.length }));
        }
        const amount = Math.abs(value) * (plain.includes('%') ? 100 : 1);
        return (value < 0 && index === 0 ? '-' : '') + before + formatters.get(key).format(amount) + after;
      }
    }
  }
  warn(unsupported);
  return general();
}

const indexed = ['000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF',
  '000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF','800000','008000','000080','808000','800080','008080','C0C0C0','808080'];
const themeKeys = ['lt1','dk1','lt2','dk2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink'];
function styles(xml, theme, warn) {
  const { rgb } = window.PDFLib;
  const scheme = first(theme, 'clrScheme');
  const palette = themeKeys.map(key => {
    const color = first(scheme, key)?.firstElementChild;
    return attr(color, 'lastClr') || attr(color, 'val');
  });
  const color = el => {
    if (!el) return;
    const idx = integer(attr(el, 'theme'), -1);
    const hex = attr(el, 'rgb') || palette[idx] || (idx === 0 ? 'FFFFFF' : idx === 1 ? '000000' : null) ||
      indexed[integer(attr(el, 'indexed'), -1)];
    if (!/^(?:[a-f0-9]{2})?[a-f0-9]{6}$/i.test(hex || '')) return;
    const tint = clamp(Number(attr(el, 'tint')) || 0, -1, 1);
    const channels = hex.slice(-6).match(/../g).map(s => parseInt(s, 16) / 255);
    return rgb(...channels.map(x => tint < 0 ? x * (1 + tint) : x + (1 - x) * tint));
  };
  const formats = new Map(nodes(first(xml, 'numFmts'), 'numFmt').map(el =>
    [Number(attr(el, 'numFmtId')), attr(el, 'formatCode')]));
  const fills = nodes(first(xml, 'fills'), 'fill').map(el => {
    const pattern = child(el, 'patternFill');
    if (attr(pattern, 'patternType') === 'solid') return color(child(pattern, 'fgColor'));
  });
  const fonts = nodes(first(xml, 'fonts'), 'font').map(el => {
    const name = attr(child(el, 'name'), 'val') || '';
    return { bold: enabled(child(el, 'b')), italic: enabled(child(el, 'i')), underline: enabled(child(el, 'u')),
      size: clamp(Number(attr(child(el, 'sz'), 'val')) || 11, 6, 40), color: color(child(el, 'color')),
      family: /courier|consolas|mono/i.test(name) ? 'mono' : /times|cambria|georgia/i.test(name) ? 'serif' : 'sans' };
  });
  const borders = nodes(first(xml, 'borders'), 'border').map(el =>
    ['left','right','top','bottom'].map(side => {
      const edge = child(el, side), line = attr(edge, 'style');
      if (line && line !== 'none') return { width: /thick|double/i.test(line) ? 1.5 : /medium/i.test(line) ? 1 : .6,
        color: color(child(edge, 'color')) };
    }));
  const items = nodes(first(xml, 'cellXfs'), 'xf').map(el => {
    const id = Number(attr(el, 'numFmtId')) || 0, align = child(el, 'alignment');
    if (Number(attr(align, 'textRotation'))) warn('Il testo ruotato è disposto in orizzontale.');
    return { ...fonts[Number(attr(el, 'fontId')) || 0], fill: fills[Number(attr(el, 'fillId')) || 0],
      edges: borders[Number(attr(el, 'borderId')) || 0], format: formats.get(id) ?? builtins[id],
      horizontal: attr(align, 'horizontal'), vertical: attr(align, 'vertical') };
  });
  return items.length ? items : [{ format: 'General' }];
}

function cellValue(el, style, book) {
  const { ctx, from1904, strings } = book;
  if (style.format === ';;;') return { text: '' };
  const type = attr(el, 't');
  const cached = child(el, 'v');
  const raw = cached?.textContent || '';
  if (child(el, 'f')) {
    if (!cached || (!raw && type !== 'str')) {
      ctx.warn('Le formule senza risultato memorizzato sono indicate con “Non calcolato”.');
      return { text: 'Non calcolato' };
    }
    ctx.warn('Le formule mostrano i risultati salvati nel file, che potrebbero non essere aggiornati.');
  }
  if (type === 'inlineStr') return { text: stringValue(child(el, 'is')) };
  if (type === 's') {
    const text = strings[integer(raw, -1)];
    if (text == null) throw new Error('Il foglio contiene un riferimento a un testo mancante.');
    return { text };
  }
  if (!raw || type === 'str' || type === 'e') return { text: raw };
  if (type === 'b') return { text: raw === '1' ? 'VERO' : 'FALSO' };
  if (type === 'd') return { text: raw.replace(/^(\d{4})-(\d{2})-(\d{2})T?/, '$3/$2/$1 ').trim(), number: true };
  return { text: numeric(raw, style.format, from1904, ctx.warn), number: true };
}

function columnInfo(xml) {
  const config = new Map();
  let total = 0;
  for (const el of nodes(first(xml, 'cols'), 'col')) {
    const start = integer(attr(el, 'min'), 0), end = integer(attr(el, 'max'), 0);
    if (!start || end < start || end > 16384 || (total += end - start + 1) > 32768) throw tooLarge();
    const width = Number(attr(el, 'width') ?? 9);
    const info = { hidden: flag(el, 'hidden') || width === 0, style: attr(el, 'style'), width: width * 5.25 };
    for (let i = start; i <= end; i++) config.set(i, info);
  }
  return config;
}

function heading(xml, rows) {
  const range = address(attr(first(xml, 'autoFilter'), 'ref')?.split(':')[0]);
  const pane = first(xml, 'pane');
  const frozen = /^frozen/.test(attr(pane, 'state')) ? Number(attr(pane, 'ySplit')) : 0;
  const explicit = rows.findIndex(row => row.index === (range?.row || frozen));
  if (explicit >= 0 && [...rows[explicit].cells.values()].filter(c => c.text).length > 1) return explicit;
  return rows.slice(0, 5).findIndex(({ cells }, i) => {
    const values = [...cells.values()].filter(c => c.text);
    return values.length >= 2 && values.every(c => !c.number) &&
      (values.every(c => c.style.bold) || rows.slice(i + 1, i + 5).some(row => [...row.cells.values()].some(c => c.number)));
  });
}

// A merged rectangle displays only its top-left cell. Ignore any residual
// values stored in covered cells, even if the anchor is outside the selection.
const cellKey = (row, col) => (row - 1) * 16384 + col;
function mergedCells(xml, tables) {
  const merges = nodes(first(xml, 'mergeCells'), 'mergeCell').map(merge =>
    (attr(merge, 'ref') || '').split(':').map(address)).filter(([a, b]) =>
    a && b && a.col <= b.col && a.row <= b.row);
  if (merges.length * tables.length > 1000000) throw tooLarge();
  const covered = new Set();
  let count = 0;
  for (const [a, b] of merges) {
    for (const { area } of tables) {
      const top = Math.max(a.row, area?.top ?? a.row), bottom = Math.min(b.row, area?.bottom ?? b.row);
      const left = Math.max(a.col, area?.left ?? a.col), right = Math.min(b.col, area?.right ?? b.col);
      if (bottom < top || right < left) continue;
      if ((count += (bottom - top + 1) * (right - left + 1)) > 500000) throw tooLarge();
      for (let r = top; r <= bottom; r++) {
        for (let c = left; c <= right; c++) if (r !== a.row || c !== a.col) covered.add(cellKey(r, c));
      }
    }
  }
  return { merges, covered };
}

// A manual break with id N belongs after row/column N. Map it to the
// next printed coordinate, even when N itself is hidden or empty.
function manualBreaks(xml, ctx) {
  const fit = flag(first(xml, 'pageSetUpPr'), 'fitToPage');
  function read(tag, limit) {
    const list = nodes(child(xml.documentElement, tag), 'brk').filter(el => flag(el, 'man'));
    if (!list.length) return [];
    if (fit) {
      ctx.warn('Le interruzioni manuali del foglio con adattamento alla pagina sono ignorate.');
      return [];
    }
    if (list.length > 1026) throw tooLarge();
    return list.map(el => ({
      id: integer(attr(el, 'id'), 0),
      min: integer(attr(el, 'min'), 0) + 1,
      max: integer(attr(el, 'max'), limit - 1) + 1,
    })).sort((a, b) => a.id - b.id);
  }
  return { rows: read('rowBreaks', 16384), cols: read('colBreaks', 1048576) };
}

function breakPoints(breaks, axis, across, ctx) {
  const points = new Set();
  let i = 0;
  for (const { id, min, max } of breaks) {
    while (i < axis.length && axis[i] <= id) i++;
    if (!i || i === axis.length || max < across[0] || min > across.at(-1)) continue;
    if (min > across[0] || max < across.at(-1)) {
      ctx.warn('Le interruzioni manuali limitate a una parte della tabella sono ignorate.');
    } else points.add(axis[i]);
  }
  return points;
}

async function sheetData(xml, book, tick, print) {
  const { ctx, styles } = book;
  if (first(xml, 'drawing') || first(xml, 'legacyDrawing') || first(xml, 'picture')) {
    ctx.warn('Grafici, immagini, disegni e note del foglio non sono inclusi.');
  }
  if (first(xml, 'conditionalFormatting') || first(xml, 'tableParts')) {
    ctx.warn('Formattazione condizionale e stili automatici delle tabelle possono mancare.');
  }
  if (first(xml, 'hyperlinks')) ctx.warn('I collegamenti nelle celle restano testo semplice.');
  const config = columnInfo(xml);
  const tables = (print.areas || [null]).map(area => ({ area, rows: [], used: new Set(), config }));
  const { merges, covered } = mergedCells(xml, tables);
  const all = nodes(first(xml, 'sheetData'), 'row');
  if (all.length > 200000) throw tooLarge();
  const badAddress = () => new Error('Le coordinate delle celle non consentono di applicare l’area di stampa. Controlla il foglio in Excel.');
  let index = 0;
  for (const [i, row] of all.entries()) {
    if (i % 80 === 0) await tick(.35 * i / all.length);
    const next = integer(attr(row, 'r') ?? index + 1, 0);
    if (print.areas && (next <= index || next > 1048576)) throw badAddress();
    index = next;
    if (flag(row, 'hidden') || Number(attr(row, 'ht') ?? 18) === 0) continue;
    const targets = print.areas ? tables.filter(({ area }) => index >= area.top && index <= area.bottom) : tables;
    if (!targets.length) continue;
    const height = clamp(Number(attr(row, 'ht')) || 18, 12, 409);
    let col = 0;
    for (const el of row.children) {
      if (el.localName !== 'c') continue;
      if (++book.total > 200000) throw tooLarge();
      const ref = attr(el, 'r'), point = address(ref);
      if (print.areas && ref !== null && (point?.row !== index || point.col <= col)) throw badAddress();
      col = point?.col || col + 1;
      const column = config.get(col);
      if (column?.hidden || covered.has(cellKey(index, col))) continue;
      // Check membership before reading text, shared strings or cached formulas.
      // Do not turn a disjoint selection into its bounding rectangle.
      const selected = print.areas ? targets.filter(({ area }) => col >= area.left && col <= area.right) : targets;
      if (!selected.length) continue;
      const id = integer(attr(el, 's') ?? attr(row, 's') ?? column?.style, 0);
      const style = styles[id] || styles[0];
      const { text, number } = cellValue(el, style, book);
      if (!text && !id) continue;
      if ((book.characters += text.length * selected.length) > 4000000 || text.length > 32767 ||
        (book.copies += selected.length) > 300000) throw tooLarge();
      const lines = text.split(/\r\n?|\n/).map(ctx.clean);
      for (const target of selected) {
        if (target.rows.at(-1)?.index !== index) target.rows.push({ index, height, cells: new Map() });
        const record = target.rows.at(-1);
        if (text) { target.used.add(col); record.content = true; }
        record.cells.set(col, { text, lines, number, style });
      }
    }
  }
  const breaks = manualBreaks(xml, ctx);
  return tables.map(table => finishTable(xml, book, print, table, merges, breaks));
}

function finishTable(xml, book, print, table, merges, breaks) {
  const { config, used, area } = table;
  const rows = table.rows.filter(row => row.content);
  if (!rows.length) return;
  const indices = new Map(rows.map((row, i) => [row.index, i]));
  for (const [a, b] of merges) {
    const start = indices.get(a.row), cell = rows[start]?.cells.get(a.col);
    if (!cell?.text) continue;
    const bottom = Math.min(b.row, area?.bottom ?? b.row), right = Math.min(b.col, area?.right ?? b.col);
    let end = start;
    while (end + 1 < rows.length && rows[end + 1].index <= bottom) end++;
    cell.end = end;
    cell.last = right;
    for (let c = a.col; c <= right; c++) {
      if (!config.get(c)?.hidden) used.add(c);
    }
  }
  const columns = [...used].sort((a, b) => a - b);
  if (columns.length > 512 || (book.slots += columns.length * rows.length) > 300000) throw tooLarge();
  const { titles } = print;
  if (area && ((titles?.rows && (titles.rows.top < area.top || titles.rows.bottom > area.bottom)) ||
    (titles?.cols && (titles.cols.left < area.left || titles.cols.right > area.right)))) {
    book.ctx.warn('Le celle dei titoli fuori dall’area di stampa sono escluse.');
  }
  const numbers = rows.map(row => row.index);
  const rowBreaks = breakPoints(breaks.rows, numbers, columns, book.ctx);
  const colBreaks = breakPoints(breaks.cols, columns, numbers, book.ctx);
  return { rows, columns, config, titles, rowBreaks, colBreaks, header: heading(xml, rows) };
}

const margin = 30, top = 60;
function measure(data, ctx, pageSetup) {
  const { rows, columns, config, header } = data;
  const widths = columns.map(col => {
    const desired = config.get(col)?.width;
    let ideal = clamp(desired || 54, 38, 200), min = 34;
    for (const [i, row] of rows.entries()) {
      const cell = row.cells.get(col);
      if (!cell) continue;
      const { style } = cell;
      cell.font = ctx.font(style.bold || (i === header && !style.fill), style.italic, style.family);
      cell.size = style.size || 11;
      if (cell.last > col) continue;
      for (const line of cell.lines) {
        const length = cell.font.widthOfTextAtSize(line, cell.size) + 12;
        ideal = Math.max(ideal, Math.min(length, cell.number ? 245 : desired ? desired + 32 : 186));
        min = Math.max(min, Math.min(length, cell.number ? 145 : 60));
      }
    }
    return { col, ideal: Math.max(min, ideal), min };
  });
  const total = widths.reduce((n, c) => n + c.ideal, 0);
  const { width, height } = printPage(pageSetup, total + 2 * margin, ctx);
  const capacity = width - 2 * margin, bands = [];
  const titleCols = data.titles?.cols;
  const fixed = titleCols ? widths.filter(c => c.col >= titleCols.left && c.col <= titleCols.right) : [];
  const fixedWidth = fixed.reduce((sum, item) => sum + item.min, 0);
  let band = [], occupied = 0, automatic = false;
  for (const item of widths) {
    const manual = data.colBreaks.has(item.col);
    if (manual || occupied + item.min > capacity) {
      if (!manual) automatic = true;
      bands.push(band);
      band = [];
      occupied = 0;
      if (fixed.length) {
        if (item.col > fixed.at(-1).col && fixedWidth + item.min <= capacity) {
          // Each band needs its own x positions and fitted widths.
          band = fixed.map(c => ({ ...c }));
          occupied = fixedWidth;
        } else ctx.warn('Non c’è spazio per ripetere tutte le colonne dei titoli di stampa.');
      }
    }
    band.push(item);
    occupied += item.min;
  }
  bands.push(band);
  for (const group of bands) {
    const ideal = group.reduce((n, c) => n + c.ideal, 0);
    const min = group.reduce((n, c) => n + c.min, 0);
    const factor = ideal > capacity ? (capacity - min) / (ideal - min) : 1;
    let x = margin;
    for (const c of group) {
      c.width = c.min + (c.ideal - c.min) * factor;
      c.x = x;
      x += c.width;
    }
  }
  if (automatic) ctx.warn('Le tabelle più larghe sono divise in gruppi di colonne su pagine separate.');
  return { bands, width, height };
}

// Break long identifiers as well as natural-language text, without dropping
// characters. Bound the text measured at each step even for very long cells.
function wrap(cell, width) {
  const output = [];
  for (let line of cell.lines) {
    if (!line) { output.push(''); continue; }
    while (line) {
      let low = 0, high = Math.min(line.length, 512) + 1;
      while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2);
        if (cell.font.widthOfTextAtSize(line.slice(0, mid), cell.size) <= width) low = mid;
        else high = mid;
      }
      if (!low) throw new Error('Una colonna è troppo stretta. Prova il formato orizzontale.');
      const split = low < line.length ? line.lastIndexOf(' ', low) : -1;
      output.push(line.slice(0, split > 0 ? split : low));
      line = line.slice(split > 0 ? split + 1 : low);
      if (output.length > 128) throw tooLarge();
    }
  }
  return output;
}

function layout(rows, band, header, ctx) {
  const hidden = new Set();
  const result = rows.map((row, i) => {
    let height = Math.max(row.height, i === header ? 24 : 18), end = i;
    const boxes = [];
    for (let j = 0; j < band.length; j++) {
      if (hidden.has(i * band.length + j)) continue;
      const { x, col } = band[j];
      const cell = row.cells.get(col);
      const last = cell?.end ?? i;
      end = Math.max(last, end);
      let right = j;
      while (right + 1 < band.length && band[right + 1].col <= cell?.last) right++;
      if (cell?.last > band.at(-1).col) ctx.warn('Una cella unita molto larga è riportata nel primo gruppo di colonne.');
      for (let r = i + 1; r <= last; r++) {
        for (let k = j; k <= right; k++) hidden.add(r * band.length + k);
      }
      const width = band[right].x + band[right].width - x;
      const lines = cell?.text ? wrap(cell, width - 10) : [];
      const need = lines.length * (cell?.size || 11) * 1.22 + 7;
      if (last === i) height = Math.max(height, need);
      boxes.push({ x, width, cell, lines, last, need });
      j = right;
    }
    return { boxes, end, height, index: i };
  });
  for (const [i, row] of result.entries()) {
    for (const box of row.boxes) {
      if (box.last === i) continue;
      let height = 0;
      for (let r = i; r <= box.last; r++) height += result[r].height;
      if (height < box.need) result[box.last].height += box.need - height;
    }
  }
  return result;
}

async function renderTable(ctx, table, title, size, data, part, tick) {
  const { rgb } = window.PDFLib;
  const ink = rgb(.12, .17, .24), muted = rgb(.33, .39, .46), border = rgb(.78, .82, .86);
  const light = rgb(.92, .95, .98), marker = rgb(.06, .44, .36);
  const { width, height } = size;
  const { header, titles, rows } = data;
  const total = size.bands.length;
  const bold = ctx.font(true), font = ctx.font();
  const caption = ctx.clean(title);
  const titleSize = Math.min(15, (width - 195) / Math.max(1, bold.widthOfTextAtSize(caption, 1)));
  function start() {
    const page = ctx.page(width, height);
    page.drawRectangle({ x: margin, y: height - 42, width: 3, height: 15, color: marker });
    page.drawText(caption, { x: margin + 10, y: height - 40, size: titleSize, font: bold, color: ink });
    const label = (total > 1 ? 'Parte ' + part + '/' + total + '   ·   ' : '') + 'Pagina ' + ctx.doc.getPageCount();
    page.drawText(label, { x: width - margin - font.widthOfTextAtSize(label, 9), y: height - 39,
      size: 9, font, color: muted });
    return page;
  }
  function draw(page, row, y) {
    for (const { x, width, cell, lines, last } of row.boxes) {
      let h = row.height;
      for (let r = row.index + 1; r <= last; r++) h += table[r].height;
      const style = cell?.style || {};
      const fill = style.fill || (row.index === header ? light : undefined);
      page.drawRectangle({ x, y: y - h, width, height: h, color: fill, borderColor: border, borderWidth: .45 });
      style.edges?.forEach((edge, side) => {
        if (!edge) return;
        const left = side === 1 ? x + width : x, bottom = side === 2 ? y : y - h;
        page.drawLine({ start: { x: left, y: bottom }, end: { x: side < 2 ? left : x + width, y: side === 3 ? bottom : y },
          thickness: edge.width, color: edge.color || ink });
      });
      if (!lines.length) continue;
      const { font, size } = cell;
      const color = style.color || ink;
      const remaining = h - lines.length * size * 1.22;
      const shift = style.vertical === 'top' ? 3 : style.vertical === 'bottom' ? remaining - 3 : remaining / 2;
      for (const [n, line] of lines.entries()) {
        if (!line) continue;
        const right = style.horizontal === 'right' || (cell.number && !['left', 'center'].includes(style.horizontal));
        const length = font.widthOfTextAtSize(line, size);
        const left = x + (right ? width - 5 - length : style.horizontal === 'center' ? (width - length) / 2 : 5);
        const base = y - shift - size * (.91 + 1.22 * n);
        page.drawText(line, { x: left, y: base, size, font, color });
        if (style.underline) page.drawLine({ start: { x: left, y: base - 1 }, end: { x: left + length, y: base - 1 },
          thickness: .5, color });
      }
    }
  }
  let page = start(), y = height - top;
  const titleRows = titles?.rows;
  const repeated = titleRows ? table.filter(({ index }) => rows[index].index >= titleRows.top &&
    rows[index].index <= titleRows.bottom) : header >= 0 ? [table[header]] : [];
  const lastTitle = repeated.at(-1)?.index;
  const titleHeight = repeated.reduce((sum, row) => sum + row.height, 0);
  const crossing = repeated.length && table.some(row =>
    (row.index < repeated[0].index && row.end >= repeated[0].index) || (row.index <= lastTitle && row.end > lastTitle));
  for (let i = 0; i < table.length;) {
    await tick(i / table.length);
    let end = i, need = 0;
    for (let k = i; k <= end; k++) {
      if (k > i && data.rowBreaks.has(rows[k].index)) {
        ctx.warn('Un’interruzione manuale attraversa celle unite. Le righe unite restano insieme.');
      }
      end = Math.max(end, table[k].end);
      need += table[k].height;
    }
    if (need > height - top - margin) {
      throw new Error('Una riga o un gruppo di celle unite supera la pagina. Riduci il testo o cambia orientamento.');
    }
    if (y - need < margin || (i > 0 && data.rowBreaks.has(rows[i].index))) {
      page = start();
      y = height - top;
      if (repeated.length && i > lastTitle) {
        if (!crossing && y - titleHeight - need >= margin) {
          for (const row of repeated) {
            draw(page, row, y);
            y -= row.height;
          }
        } else if (titleRows) ctx.warn('Non è stato possibile ripetere tutti i titoli di stampa su ogni pagina.');
      }
    }
    for (; i <= end; i++) {
      draw(page, table[i], y);
      y -= table[i].height;
    }
  }
}

export async function renderXlsx(ctx) {
  const workbook = await ctx.xml(ctx.main, true);
  const relations = await ctx.rels(ctx.main);
  const allSheets = nodes(first(workbook, 'sheets'), 'sheet');
  // localSheetId is a zero-based workbook position, including hidden sheets.
  const settings = printSettings(workbook, allSheets, ctx);
  const sheets = allSheets.filter(el => !['hidden', 'veryHidden'].includes(attr(el, 'state')));
  if (!sheets.length) throw new Error('Non ci sono fogli visibili da convertire.');
  if (sheets.length > 500) throw tooLarge();
  await ctx.tick('Lettura degli stili Excel…', 0);
  const shared = await ctx.xml('xl/sharedStrings.xml');
  const book = { ctx, from1904: flag(first(workbook, 'workbookPr'), 'date1904'),
    strings: nodes(shared, 'si').map(stringValue), total: 0, characters: 0, copies: 0, slots: 0,
    styles: styles(await ctx.xml('xl/styles.xml'), await ctx.xml('xl/theme/theme1.xml'), ctx.warn) };
  for (const [i, sheet] of sheets.entries()) {
    const tick = fraction => ctx.tick('Foglio ' + (i + 1) + ' di ' + sheets.length, (i + fraction) / sheets.length);
    await tick(0);
    const id = Array.from(sheet.attributes).find(a => a.localName === 'id')?.value;
    const path = relations.get(id);
    if (!path) throw new Error('Non trovo un foglio indicato nel file Excel.');
    const xml = await ctx.xml(path, true);
    if (xml.documentElement.localName !== 'worksheet') {
      ctx.warn('I fogli grafico e quelli privi di celle compatibili sono esclusi.');
      continue;
    }
    const print = settings.get(sheet);
    const tables = await sheetData(xml, book, tick, print);
    await tick(.36);
    for (const [index, data] of tables.entries()) {
      if (!data) {
        if (print.areas) ctx.warn('Le aree di stampa prive di celle visibili sono escluse.');
        continue;
      }
      const size = measure(data, ctx, first(xml, 'pageSetup'));
      const title = (attr(sheet, 'name') || 'Foglio ' + (i + 1)) +
        (tables.length > 1 ? ' · Area ' + (index + 1) + '/' + tables.length : '');
      for (const [b, band] of size.bands.entries()) {
        const table = layout(data.rows, band, data.header, ctx);
        await renderTable(ctx, table, title, size, data, b + 1,
          fraction => tick(.4 + .6 * (index + (b + fraction) / size.bands.length) / tables.length));
      }
    }
  }
  if (!ctx.doc.getPageCount() && sheets.some(sheet => settings.get(sheet).areas)) {
    throw new Error('Le aree di stampa di Excel non contengono celle visibili. Controlla la selezione nel foglio.');
  }
}
