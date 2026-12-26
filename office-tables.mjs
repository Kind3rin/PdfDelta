// Normalize uniformly rotated text in reading mode only. Visual exports
// preserve the page as displayed, including its original orientation.
export function upright(page) {
  const angle = page.runs[0]?.angle;
  if (![90, 180, 270].includes(angle) || page.runs.some(run => run.angle !== angle)) return page;
  return { ...page, runs: page.runs.map(run => {
    const { x, y } = run;
    const point = angle === 90 ? { x: y, y: page.width - x }
      : angle === 180 ? { x: page.width - x, y: page.height - y }
      : { x: page.height - y, y: x };
    return { ...run, ...point, angle: 0 };
  }) };
}

// PDF.js returns text fragments, not cells. Group on a baseline, then look for
// repeated horizontal positions across nearby lines. Coordinates are page points.
function linesOf(page, includeRotated) {
  const runs = [];
  for (const run of page.runs) {
    if (!run.text.trim() || !Number.isFinite(run.x) || !Number.isFinite(run.y)) continue;
    const rotated = Boolean(run.angle);
    if (rotated && !includeRotated) continue;
    const size = run.size || run.height || 10;
    runs.push({ ...run, size, rotated, baseline: run.y + size * .8 });
  }
  runs.sort((a, b) => a.baseline - b.baseline || a.x - b.x);
  const lines = [];
  for (const run of runs) {
    let line = lines.at(-1);
    if (!line || run.baseline - line.base > Math.max(2, .35 * Math.min(run.size, line.size))) {
      line = { base: run.baseline, size: run.size, runs: [], cells: [], top: run.y, bottom: run.y };
      lines.push(line);
    }
    line.top = Math.min(line.top, run.y);
    line.bottom = Math.max(line.bottom, run.y + (run.height || run.size));
    line.runs.push(run);
  }
  for (const line of lines) {
    line.runs.sort((a, b) => a.x - b.x);
    for (const run of line.runs) {
      const prev = line.cells.at(-1);
      const text = run.text.trim();
      const right = run.x + Math.max(.1, run.width);
      const space = prev ? (run.x - prev.right) / Math.min(run.size, prev.size) : Infinity;
      const currency = /^(€|EUR|%)$/i;
      if (space < .68 || (space < 1.5 && (currency.test(text) || currency.test(prev.text)))) {
        const separator = space > .09 || prev.trailing || /^\s/.test(run.text);
        prev.text += (separator ? ' ' : '') + text;
        prev.trailing = /\s$/.test(run.text);
        prev.right = Math.max(prev.right, right);
      } else {
        line.cells.push({ x: run.x, right, text, size: run.size, trailing: /\s$/.test(run.text) });
      }
    }
  }
  return lines;
}

// A column can align on its left edge (labels), right edge (prices), or centre.
// A small amount of PDF rounding or OCR drift should not invent another column.
function aligned(a, b) {
  const tolerance = Math.max(3, Math.min(a.size, b.size) * .55);
  return Math.min(Math.abs(a.x - b.x), Math.abs(a.right - b.right),
    Math.abs(a.x + a.right - b.x - b.right) / 2) <= tolerance;
}

function columnsFor(lines) {
  const cells = [];
  for (const line of lines) {
    if (line.cells.length < 2) continue;
    for (const cell of line.cells) cells.push({ ...cell, line });
  }
  // Project the text rectangles on the x axis. A persistent white gutter,
  // unlike the position of a value within a row, survives missing cells.
  cells.sort((a, b) => a.x - b.x);
  const columns = [];
  for (const cell of cells) {
    let column = columns.at(-1);
    if (!column || cell.x > column.right + 3) {
      column = { x: cell.x, right: cell.right, lines: new Set(), first: cell, repeated: false };
      columns.push(column);
    }
    if (column.lines.has(cell.line)) return null; // A spanning cell hid a gutter.
    if (column.lines.size && (aligned(cell, column.first) || aligned(cell, column.last))) column.repeated = true;
    column.last = cell;
    column.lines.add(cell.line);
    column.right = Math.max(column.right, cell.right);
  }

  // A short centred heading and right-aligned figures may not overlap at all.
  // Join such islands only when no row has a cell in both and one is isolated.
  for (let i = 0; i < columns.length; i++) {
    const column = columns[i];
    if (column.lines.size !== 1) continue;
    const row = column.first.line;
    const choices = [columns[i-1], columns[i+1]].filter(other =>
      other && !other.lines.has(row) && other.lines.size > 1);
    const gap = other => Math.max(other.x - column.right, column.x - other.right);
    choices.sort((a, b) => gap(a) - gap(b));
    const other = choices[0];
    if (!other || gap(other) > column.first.size * 5) continue;
    other.x = Math.min(column.x, other.x);
    other.right = Math.max(column.right, other.right);
    other.lines.add(row);
    columns.splice(i--, 1);
  }
  return columns;
}

function matrix(lines, columns) {
  const rows = [];
  for (const line of lines) {
    const row = Array(columns.length).fill('');
    let index = 0;
    for (const cell of line.cells) {
      const centre = (cell.x + cell.right) / 2;
      while (index + 1 < columns.length && centre > (columns[index].right + columns[index + 1].x) / 2) index++;
      if (row[index]) return null;
      row[index] = cell.text;
    }
    rows.push(row);
  }
  return rows;
}

function table(lines) {
  const columns = columnsFor(lines);
  if (!columns || columns.length < 2 || columns.filter(c => c.repeated).length < 2) return;
  // Avoid allocating a large sparse matrix for a page of unrelated labels.
  if (columns.length > Math.max(4, lines.reduce((n, l) => Math.max(n, l.cells.length), 0) * 2)) return;
  if (columns.length * lines.length > 500000) throw new Error('Tabella troppo estesa. Esporta un intervallo più piccolo.');
  if (columns.length === 2 && lines.every(l => l.cells.every(c => c.text.length > 38 && !/\d/.test(c.text)))) return;
  const rows = matrix(lines, columns);
  if (!rows) return;
  const bounds = { top: Infinity, bottom: -Infinity, left: Infinity, right: -Infinity };
  for (const line of lines) {
    bounds.top = Math.min(bounds.top, line.top);
    bounds.bottom = Math.max(bounds.bottom, line.bottom);
    bounds.left = Math.min(bounds.left, line.cells[0].x);
    bounds.right = Math.max(bounds.right, line.cells.at(-1).right);
  }
  return { rows, ...bounds };
}

function regions(lines) {
  const result = [];
  let start = -1, last = -1;
  function flush() {
    if (last > start && start >= 0) {
      const block = table(lines.slice(start, last + 1));
      if (block) result.push({ start, last, block });
    }
    start = last = -1;
  }
  for (const [i, line] of lines.entries()) {
    const prev = lines[i - 1];
    // A total often sits slightly farther down and in a larger font. Accept the
    // extra gap only if the label and amount still align with the data columns.
    const total = start >= 0 && last > start && line.cells.length >= 2 &&
      /^(?:(?:sub)?total[ei]?|tot\.)\s*$/i.test(line.cells[0].text) && /\d/.test(line.cells.at(-1).text) &&
      aligned(lines[start].cells[0], line.cells[0]) &&
      line.cells.at(-1).x <= lines[start].cells.at(-1).right &&
      line.cells.at(-1).right >= lines[start].cells.at(-1).x;
    if (prev && line.base - prev.base > Math.min(prev.size, line.size) * (total ? 5 : 3.8)) flush();
    if (line.cells.length === 1 || line.runs.some(run => run.rotated)) {
      // Keep a sparse interior row, but not a title, paragraph or footer.
      const sparse = last >= 0 && !line.runs.some(run => run.bold || run.rotated) &&
        (lines[start].cells.some(c => aligned(c, line.cells[0])) ||
         lines[last].cells.some(c => aligned(c, line.cells[0])));
      if (!sparse || i > last + 1) flush();
      else if (last > start && Math.abs(line.base - 2 * prev.base + lines[i - 2].base) < .45 * line.size) {
        // A sparse last record has no following row to confirm it. Keep it
        // only if its position matches both the grid and the row spacing.
        last = i;
      }
      continue;
    }
    if (start >= 0 && last > start) {
      const head = lines[start];
      const related = line.cells.some(cell => head.cells.some(h => aligned(h, cell)) ||
        lines[last].cells.some(h => aligned(h, cell)));
      if (!related) flush();
    }
    if (start < 0) start = i;
    last = i;
  }
  flush();
  return result;
}

export function detectTables(page) {
  return regions(linesOf(page, false)).map(region => region.block);
}

// Keep prose and unclassified text as well. Within a recognised table, use
// exactly the same cell positions as the table-only and Word exports.
export function pageRows(page, onTable) {
  const lines = linesOf(page, true);
  const entries = new Map(regions(lines).map(region => [region.start, region]));
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const region = entries.get(i);
    if (region) {
      onTable?.(rows.length, region.block);
      for (const row of region.block.rows) rows.push(row);
      i = region.last;
    } else rows.push(lines[i].cells.map(cell => cell.text));
  }
  return rows;
}
