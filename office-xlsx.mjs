import { detectTables, pageRows, upright } from './office-tables.mjs';
import { writeArchive } from './tool-progress.mjs';

const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packages = 'http://schemas.openxmlformats.org/package/2006';
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const textLimit = 32767;
const tooLarge = () => new Error('Il foglio è troppo grande. Prova con meno pagine alla volta.');

function xml(value) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
    .replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function column(index) {
  let name = '';
  for (let i = index + 1; i; i = Math.floor((i - 1) / 26)) {
    name = String.fromCharCode(65 + (i - 1) % 26) + name;
  }
  return name;
}

// Use the Excel 1900 date system. Calendar validation also excludes the
// fictitious 29 February 1900, whose serial number must still be reserved.
function excelDay(value) {
  const local = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!local && !iso) return;
  const [day, month, year] = (local ? [local[1], local[3], local[4]] : [iso[3], iso[2], iso[1]]).map(Number);
  const utc = Date.UTC(year, month - 1, day);
  const date = new Date(utc);
  if (year < 1900 || date.getUTCDate() !== day || date.getUTCMonth() !== month - 1) return;
  return (utc - Date.UTC(1899, 11, 30)) / 86400000 - Number(utc < Date.UTC(1900, 2, 1));
}

const identifier = /\b(?:id|codic[ei]|cod|code|cap|sku|ean|iban|isbn|tel|telefon[oi]|fax|cellulare|matricola|partita iva|p\.?\s*iva|riferimento|rif|seriale|conto|protocollo|targa|ordine|fattura|tracking)\b/i;
const numeric = /\b(?:totale|prezzo|costo|importo|valore|saldo|netto|lordo|entrate|uscite|quantity|amount|price|total|iva|sconto|euro|qta|qty)\b|quantit[àa]|€|%/i;

// Only a validated value can enter <v>. Everything else is an inline string,
// including text starting with "=", "+" or "@" and strings that look like URLs.
function typed(text, measure = false, inEuros = false) {
  const date = excelDay(text);
  if (date) return { value: date, format: 'dd/mm/yyyy' };
  const match = /^(-?)\s*(€|EUR)?\s*(-?)\s*(\d[\d.,\s]*?)\s*(€|EUR|%)?$/i.exec(text);
  if (!match) return;
  const [, sign, prefix, after, digits, suffix] = match;
  if ((prefix && suffix) || (sign && after)) return;
  const percent = suffix === '%';
  const euro = !percent && Boolean(prefix || suffix || inEuros);
  const amount = euro || percent || measure;
  let whole, fraction;
  if (/^(0|[1-9]\d*)(,\d{1,6})?$/.test(digits)) {
    [whole, fraction = ''] = digits.split(',');
  } else if (/^[1-9]\d{0,2}(?:\.\d{3})+(,\d{1,6})?$/.test(digits) &&
             (digits.includes(',') || amount || digits.split('.').length > 2)) {
    [whole, fraction = ''] = digits.replaceAll('.', '').split(',');
  } else if (amount && /^[1-9]\d{0,2}(?:\s\d{3})+(,\d{1,6})?$/.test(digits)) {
    [whole, fraction = ''] = digits.replace(/\s/g, '').split(',');
  } else if (amount && /^(0|[1-9]\d*)\.\d{1,2}$/.test(digits)) {
    [whole, fraction] = digits.split('.');
  } else return;
  if ((!amount && !fraction && whole.length >= 10) || whole.length + fraction.length > 15) return;
  const places = Math.max(euro ? 2 : 0, fraction.length);
  const decimals = places ? '.' + '0'.repeat(places) : '';
  const plainYear = !amount && /^\d{4}$/.test(digits);
  const format = (percent || plainYear ? '0' : '#,##0') + decimals + (euro ? ' "€"' : percent ? '%' : '');
  const value = (sign || after) + whole + (fraction ? '.' + fraction : '') + (percent ? 'E-2' : '');
  return { value, format };
}

function headerRow(rows, bold) {
  const first = rows[0];
  return first.length > 1 && first.filter(Boolean).length > 1 &&
    first.every(cell => !cell || (/\p{L}/u.test(cell) && !typed(cell))) &&
    (bold || first.some(cell => identifier.test(cell) || numeric.test(cell) ||
      /^(?:data|nome|cognome|descrizione|articolo|prodotto|città|voce|cliente|note|date|name|item)$/i.test(cell)) ||
      rows.slice(1, 8).some(row => row.some(cell => typed(cell))));
}

function columnsFor(block, boldTops) {
  const { rows, top } = block;
  const header = headerRow(rows, boldTops.has(Math.round(top)));
  const labels = header ? rows[0] : [];
  const codes = labels.map(label => identifier.test(label));
  const measures = labels.map(label => numeric.test(label));
  const euros = labels.map(label => /€|\beuro?\b/i.test(label));
  for (const row of rows) {
    row.forEach((value, i) => {
      if (/^(?:0\d+|\d{16,})$/.test(value)) codes[i] = true;
    });
  }
  return { header, codes, measures, euros };
}

function sheetsFor(page, mode) {
  const boldTops = new Set(page.runs.filter(run => run.bold).map(run => Math.round(run.y)));
  if (mode === 'rows') {
    const sections = [];
    const rows = pageRows(page, (start, block) => {
      const info = { ...columnsFor(block, boldTops), start };
      for (let i = 0; i < block.rows.length; i++) sections[start + i] = info;
    });
    return [{ rows, sections }];
  }
  return detectTables(page).map(block => ({
    rows: block.rows, table: { ...columnsFor(block, boldTops), start: 0 },
  }));
}

function styleBook() {
  const formats = new Map(), styles = new Map();
  function index(format, alternateRow = false, header = false) {
    if (format && !formats.has(format)) formats.set(format, 164 + formats.size);
    const number = formats.get(format) || 0;
    const fill = header ? 2 : alternateRow ? 3 : 0;
    const key = number + '-' + fill;
    if (!styles.has(key)) {
      const props = 'numFmtId="' + number + '" fontId="' + Number(header) + '" fillId="' + fill +
        '" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1" applyAlignment="1"';
      styles.set(key, { id: styles.size, markup: '<xf ' + props + '><alignment vertical="center" wrapText="1"/></xf>' });
    }
    return styles.get(key).id;
  }
  index();
  return { index, build() {
    return '<styleSheet xmlns="' + spreadsheet + '">' +
      (formats.size ? '<numFmts count="' + formats.size + '">' + [...formats].map(([format, id]) =>
        '<numFmt numFmtId="' + id + '" formatCode="' + xml(format) + '"/>').join('') + '</numFmts>' : '') +
      '<fonts count="2"><font><sz val="11"/><color rgb="FF202837"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
      ['FF283B55','FFF0F4FA'].map(color => '<fill><patternFill patternType="solid"><fgColor rgb="' + color +
        '"/><bgColor indexed="64"/></patternFill></fill>').join('') + '</fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + styles.size + '">' + [...styles.values()].map(s => s.markup).join('') + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  } };
}

function sheetXml({ rows, table, sections }, styles) {
  const header = table?.header;
  const count = rows.reduce((max, row) => Math.max(max, row.length), 0);
  if (count > 16384 || rows.length > 1048576) throw tooLarge();
  const widths = Array(count).fill(11);
  for (const row of rows) {
    row.forEach((value, i) => {
      if (value.length > textLimit) throw new Error('Una cella supera il limite Excel di 32.767 caratteri. Prova a esportare il testo.');
      widths[i] = Math.min(58, Math.max(widths[i], value.length * 1.15 + 5));
    });
  }
  const ref = 'A1:' + column(count - 1) + rows.length;
  const parts = ['<worksheet xmlns="' + spreadsheet + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="' + ref +
    '"/><sheetViews><sheetView workbookViewId="0" showGridLines="1">' +
    (header ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '') +
    '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'];
  widths.forEach((width, i) => parts.push('<col min="' + (i + 1) + '" max="' + (i + 1) +
    '" width="' + Math.ceil(width) + '" customWidth="1"/>'));
  parts.push('</cols><sheetData>');
  rows.forEach((row, i) => {
    const group = table || sections[i];
    const heading = group?.header && i === group.start;
    const alternateRow = group && i > group.start && (i - group.start) % 2 === 0;
    const height = row.reduce((h, value, j) => Math.max(h, Math.ceil(value.length * 1.12 / (widths[j] - 2))), 1);
    parts.push('<row r="' + (i + 1) + '" ht="' + Math.min(409, Math.max(heading ? 26 : 20, height * 17)) + '" customHeight="1">');
    row.forEach((value, j) => {
      const cell = !heading && !group?.codes[j] && typed(value, group?.measures[j], group?.euros[j]);
      const style = styles.index(cell?.format, alternateRow, heading);
      const tag = '<c r="' + column(j) + (i + 1) + '" s="' + style + '"';
      if (!value) {
        if (style) parts.push(tag + '/>');
      } else if (cell) parts.push(tag + ' t="n"><v>' + cell.value + '</v></c>');
      else parts.push(tag + ' t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>');
    });
    parts.push('</row>');
  });
  parts.push('</sheetData>');
  if (header) parts.push('<autoFilter ref="' + ref + '"/>');
  // Fit all columns on A4 without squeezing a long list onto one page.
  const orientation = widths.reduce((sum, w) => sum + w, 0) > 95 ? 'landscape' : 'portrait';
  parts.push('<printOptions horizontalCentered="1"/>' +
    '<pageMargins left="0.35" right="0.35" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>' +
    '<pageSetup paperSize="9" orientation="' + orientation + '" fitToWidth="1" fitToHeight="0"/>');
  return parts.join('') + '</worksheet>';
}

export async function makeXlsx(pages, {
  signal = new AbortController().signal, mode = 'tables', progress = () => {},
} = {}) {
  signal.throwIfAborted();
  const zip = new globalThis.JSZip();
  const styles = styleBook();
  const names = [], links = [], types = [], usedNames = new Set();
  const add = (path, body) => zip.file(path, declaration + body, { createFolders: false });
  const relation = (id, type, target) => '<Relationship Id="rId' + id + '" Type="' + office + '/' + type + '" Target="' + target + '"/>';
  const contentType = (path, type) => '<Override PartName="/xl/' + path +
    '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.' + type + '+xml"/>';
  let cells = 0, size = 0, last = performance.now();
  for (const [index, page] of pages.entries()) {
    progress(index / pages.length * .8, 'Preparazione Excel · Pagina ' + (index + 1) + ' di ' + pages.length);
    signal.throwIfAborted();
    const tables = sheetsFor(upright(page), mode);
    for (const [n, sheet] of tables.entries()) {
      const { rows } = sheet;
      if (!rows.length) continue;
      const id = names.length + 1;
      cells += rows.reduce((count, row) => count + row.length, 0);
      if (cells > 500000 || id > 1000) throw tooLarge();
      const path = 'worksheets/sheet' + id + '.xml';
      const number = Number.isSafeInteger(page.number) && page.number > 0 ? page.number : index + 1;
      const base = 'Pagina ' + number + (tables.length > 1 ? ' · ' + (n + 1) : '');
      let name = base, next = 2;
      while (usedNames.has(name)) name = base + ' (' + next++ + ')';
      usedNames.add(name);
      const data = sheetXml(sheet, styles);
      size += data.length;
      if (size > 64000000) throw tooLarge();
      add('xl/' + path, data);
      names.push('<sheet name="' + name + '" sheetId="' + id + '" r:id="rId' + id + '"/>');
      links.push(relation(id, 'worksheet', path));
      types.push(contentType(path, 'worksheet'));
      if (performance.now() - last > 32) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
        last = performance.now();
      }
    }
  }
  if (!names.length) {
    const error = new Error(mode === 'rows'
      ? 'Nessun testo leggibile. Avvia il riconoscimento OCR e riprova.'
      : 'Nessuna tabella riconosciuta. Puoi esportare tutte le righe di testo.');
    error.recovery = mode === 'rows' ? 'ocr' : 'rows';
    throw error;
  }
  links.push(relation(names.length + 1, 'styles', 'styles.xml'));
  types.push(contentType('workbook.xml', 'sheet.main'), contentType('styles.xml', 'styles'));
  add('[Content_Types].xml', '<Types xmlns="' + packages + '/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' + types.join('') + '</Types>');
  const relationships = body => '<Relationships xmlns="' + packages + '/relationships">' + body + '</Relationships>';
  add('_rels/.rels', relationships(relation(1, 'officeDocument', 'xl/workbook.xml')));
  add('xl/_rels/workbook.xml.rels', relationships(links.join('')));
  add('xl/workbook.xml', '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + office + '">' +
    '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' + names.join('') + '</sheets></workbook>');
  add('xl/styles.xml', styles.build());
  const file = await writeArchive(zip, { signal, update(message, done, total) {
    progress(.8 + .2 * done / total, message);
    if (!done) signal.throwIfAborted();
  } });
  signal.throwIfAborted();
  return file.slice(0, file.size, mime);
}
