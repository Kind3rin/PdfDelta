// Only parse literal same-sheet references. Never evaluate a defined name,
// fetch an external workbook, or widen a selection after a parsing error.
const rows = 1048576, cols = 16384;
const invalidArea = () => new Error('Non riesco a leggere un’area di stampa di Excel. Controllala nel file oppure scegli esplicitamente di esportare tutte le celle visibili.');
const check = ok => { if (!ok) throw invalidArea(); };

function column(name) {
  let col = 0;
  for (const letter of name.toUpperCase()) col = 26 * col + letter.charCodeAt(0) - 64;
  return col;
}

export function address(text) {
  const match = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/i.exec(text || '');
  if (!match) return;
  const col = column(match[1]), row = Number(match[2]);
  if (col <= cols && row <= rows) return { col, row };
}

function rectangle(ref) {
  const parts = ref.split(':');
  check(parts.length <= 2);
  const [a, b = a] = parts;
  const start = address(a), end = address(b);
  if (start && end) {
    check(start.col <= end.col && start.row <= end.row);
    return { top: start.row, bottom: end.row, left: start.col, right: end.col };
  }
  check(parts.length === 2);
  if (parts.every(p => /^\$?[A-Z]{1,3}$/i.test(p))) {
    const [left, right] = parts.map(p => column(p.replace('$', '')));
    check(left <= right && right <= cols);
    return { left, right, top: 1, bottom: rows, axis: 'cols' };
  }
  check(parts.every(p => /^\$?[1-9]\d{0,6}$/.test(p)));
  const [top, bottom] = parts.map(p => Number(p.replace('$', '')));
  check(top <= bottom && bottom <= rows);
  return { top, bottom, left: 1, right: cols, axis: 'rows' };
}

function ranges(item, sheets, names) {
  const scope = item.getAttribute('localSheetId');
  check(scope === null || (/^\d+$/.test(scope) && Number(scope) < sheets.length));
  let owner = scope === null ? undefined : sheets[Number(scope)];
  const formula = item.textContent.trim().replace(/^=\s*/, '');
  check(formula && formula.length <= 65536 && !item.childElementCount);
  // A quoted sheet name can itself contain a comma or a doubled apostrophe.
  const part = /\s*(?:(?:'((?:[^']|'')+)'|([^'!,:\s[\]]+))!)?([A-Z0-9$:]+)\s*(,|$)/iy;
  const areas = [];
  while (part.lastIndex < formula.length) {
    const match = part.exec(formula);
    check(match && areas.length < 500);
    const name = match[1]?.replaceAll("''", "'") ?? match[2];
    if (name !== undefined) {
      const sheet = names.get(name.toUpperCase());
      check(sheet && (!owner || owner === sheet));
      owner = sheet;
    }
    check(owner && !(match[4] && part.lastIndex === formula.length));
    areas.push(rectangle(match[3]));
  }
  return { owner, areas };
}

export function printSettings(workbook, sheets, ctx) {
  const settings = new Map(), names = new Map();
  for (const sheet of sheets) {
    const name = sheet.getAttribute('name')?.toUpperCase();
    names.set(name, names.has(name) ? null : sheet);
    settings.set(sheet, {});
  }
  const all = ctx.options.printArea === 'all';
  let useAreas = false;
  for (const item of workbook.getElementsByTagNameNS('*', 'definedName')) {
    const name = item.getAttribute('name')?.trim().toLowerCase().replace(/^_xlnm\./, '');
    if (name === 'print_area') {
      if (all) {
        ctx.warn('Hai scelto tutte le celle visibili. Il PDF può includere dati fuori dalle aree di stampa di Excel.');
        continue;
      }
      const { owner, areas } = ranges(item, sheets, names);
      const sheet = settings.get(owner);
      check(!sheet.areas);
      sheet.areas = areas;
      useAreas = true;
    } else if (name === 'print_titles') {
      try {
        const { owner, areas } = ranges(item, sheets, names);
        const sheet = settings.get(owner);
        const titles = {};
        for (const area of areas) {
          check(area.axis && !titles[area.axis]);
          titles[area.axis] = area;
        }
        check(!sheet.titles);
        sheet.titles = titles;
      } catch {
        ctx.warn('Alcuni titoli di stampa di Excel non sono leggibili e potrebbero non ripetersi.');
      }
    }
  }
  if (useAreas) {
    ctx.warn('Nei fogli con aree di stampa sono incluse solo le celle visibili nelle aree indicate. Gli altri fogli visibili sono inclusi per intero.');
  }
  return settings;
}

// Common OOXML paper sizes, in PDF points with the shorter side first.
const papers = new Map([
  [1, [612, 792]], [3, [792, 1224]], [4, [792, 1224]], [5, [612, 1008]],
  [8, [842, 1191]], [9, [595, 842]], [11, [420, 595]], [12, [729, 1032]],
  [13, [516, 729]], [66, [1191, 1684]], [70, [298, 420]],
]);

export function printPage(setup, total, ctx) {
  const paper = Number(setup?.getAttribute('paperSize'));
  if (paper && !papers.has(paper)) ctx.warn('Un formato di carta non supportato è stato sostituito con A4.');
  const [short, long] = papers.get(paper) || papers.get(9);
  const orientation = ctx.options.orientation || 'auto';
  const requested = orientation === 'auto' ? setup?.getAttribute('orientation') : orientation;
  const landscape = requested === 'landscape' || (requested !== 'portrait' && total > short);
  return landscape ? { width: long, height: short } : { width: short, height: long };
}
