// DrawingML charts. Read only the saved points in the chart XML. Neither
// formulas nor externalData or the chart's relationships are data sources.
const all = (node, tag) => Array.from(node?.children || []).filter(el => el.localName === tag);
const child = (node, tag) => all(node, tag)[0];
const value = (node, tag) => child(node, tag)?.getAttribute('val');
const yes = (node, tag) => !!child(node, tag) && !['false', 'off', '0'].includes(value(node, tag));
const rgb = hex => window.PDFLib.rgb(...[0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const missing = 'Uno o più grafici non hanno dati salvati sufficienti. Aggiornali e salva di nuovo la presentazione.';
const unsupported = 'Grafici esclusi. Sono supportati colonne e barre affiancate, linee semplici e torte 2D a una serie.';
const limit = 'Grafico troppo complesso. Usa fino a 8 serie, 60 categorie e 240 valori per grafico, oppure 12 spicchi per torta.';
const small = 'Spazio insufficiente per un grafico. Ingrandiscilo nella diapositiva.';
const dense = 'Alcune etichette dei grafici sono abbreviate o diradate. Controlla la leggibilità delle categorie.';
const simplified = 'I grafici usano i dati salvati nella presentazione. Scala, colori e disposizione delle etichette possono cambiare.';
const invalid = 'Grafico escluso per dati non validi o categorie incoerenti. Controlla le serie in PowerPoint.';

class ChartIssue extends Error {}
function check(ok, message = invalid) {
  if (!ok) throw new ChartIssue(message);
}
function index(raw) {
  check(/^\d+$/.test(raw));
  return Number(raw);
}

function label(env, text) {
  check((text?.length || 0) <= 512, 'Grafico escluso. Riduci la lunghezza dei titoli e delle etichette.');
  env.consume(text?.length || 0);
  return env.clean(text).replace(/\s+/gu, ' ').trim();
}

function caption(env, tx) {
  const rich = child(tx, 'rich');
  if (rich) return label(env, all(rich, 'p').map(p => Array.from(p.getElementsByTagNameNS('*', 't'))
    .map(t => t.textContent).join('')).join(' '));
  const cache = child(child(tx, 'strRef'), 'strCache');
  if (child(tx, 'strRef') && !child(cache, 'pt')) {
    env.warn('Alcuni titoli o nomi delle serie non sono salvati nel grafico.');
  }
  return label(env, child(tx, 'v')?.textContent ?? child(child(cache, 'pt'), 'v')?.textContent);
}

function numeric(raw) {
  if (raw === '') return null;
  check(raw.length <= 48 && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw));
  const n = Number(raw);
  check(Number.isFinite(n) && Math.abs(n) <= 1e12 && (!n || Math.abs(n) >= 1e-8));
  return n;
}

// Position by idx even when points appear out of order or a blank is absent.
function cached(env, node, categories = false) {
  const texts = categories && (child(node, 'strLit') || child(child(node, 'strRef'), 'strCache'));
  const cache = texts || child(node, 'numLit') || child(child(node, 'numRef'), 'numCache');
  check(cache, missing);
  const pts = all(cache, 'pt');
  check(pts.length, missing);
  check(pts.length <= 60, limit);
  const count = child(cache, 'ptCount') ? index(value(cache, 'ptCount')) : null;
  check(count === null || count <= 60, limit);
  const entries = new Map();
  for (const pt of pts) {
    const i = index(pt.getAttribute('idx'));
    check(i < 60, limit);
    check((count === null || i < count) && !entries.has(i));
    const text = child(pt, 'v')?.textContent?.trim() || '';
    entries.set(i, categories ? label(env, text) : numeric(text));
  }
  const format = child(cache, 'formatCode')?.textContent || '';
  if (categories && !texts) check(!/[dmy]/i.test(format), 'Grafico con asse di date escluso. Usa etichette di testo.');
  const length = count ?? (Math.max(...entries.keys()) + 1);
  return { values: Array.from({ length }, (_, i) => entries.get(i) ?? null), format };
}

async function parse(env, root, paint) {
  check(root?.localName === 'chartSpace', missing);
  check(root.getElementsByTagNameNS('*', '*').length <= 5000, limit);
  const chart = child(root, 'chart'), plot = child(chart, 'plotArea');
  const kinds = Array.from(plot?.children || []).filter(e => /Chart$/.test(e.localName));
  const type = kinds[0]?.localName;
  check(kinds.length === 1 && ['pieChart', 'lineChart', 'barChart'].includes(type), unsupported);
  const data = kinds[0], pie = type === 'pieChart', line = type === 'lineChart';
  const horizontal = type === 'barChart' && value(data, 'barDir') === 'bar';
  const grouping = value(data, 'grouping');
  check((!grouping || grouping === 'standard' || (!line && grouping === 'clustered')) &&
    (!child(data, 'barDir') || ['col', 'bar'].includes(value(data, 'barDir'))), unsupported);
  const catAxis = child(plot, 'catAx'), valAxis = child(plot, 'valAx');
  check(!child(plot, 'dateAx') && all(plot, 'catAx').length <= 1 && all(plot, 'valAx').length <= 1 &&
    !child(child(valAxis, 'scaling'), 'logBase'), 'Grafico escluso. Assi di date, doppi o logaritmici non sono supportati.');
  const list = all(data, 'ser');
  check(list.length, missing);
  check(list.length <= 8 && (!pie || list.length === 1), pie ? unsupported : limit);
  const accent = i => rgb(env.colors['accent' + (i + 1)] || ['008675', '9B4F96', '025279', 'BD531F', '5C783C', '8F2B42'][i - 6]);
  const ink = (node, isLine) => {
    const props = child(node, 'spPr');
    return paint(env, child(isLine ? child(props, 'ln') : props, 'solidFill'))?.color;
  };
  let labels, count, format;
  const series = [];
  for (const [j, ser] of list.entries()) {
    await env.step();
    const cache = cached(env, child(ser, 'val'));
    count ??= cache.values.length;
    format ||= cache.format;
    check(count === cache.values.length && cache.values.some(n => n !== null), missing);
    check(count * list.length <= 240 && (!pie || count <= 12), limit);
    if (child(ser, 'cat')) {
      const categories = cached(env, child(ser, 'cat'), true).values;
      check(categories.length === count && categories.every((v, i) => v && (!labels || v === labels[i])));
      labels = categories;
    }
    const values = cache.values;
    if (pie) check(values.every(v => v !== null && v >= 0) && values.some(v => v > 0),
      'Torta esclusa. Servono valori non negativi e un totale positivo.');
    if (values.includes(null)) {
      check(!value(chart, 'dispBlanksAs') || value(chart, 'dispBlanksAs') === 'gap', unsupported);
      env.warn('I punti senza valore salvato sono lasciati vuoti nei grafici.');
    }
    const fill = ink(ser, line) || accent(j);
    // PowerPoint may store the first slice's colour on the series and
    // leave its dPt with only a uniqueId after a save.
    const vary = pie || (list.length === 1 && yes(data, 'varyColors') && !line);
    const colors = values.map((_, i) => vary && i ? accent(i % 12) : fill);
    for (const pt of all(ser, 'dPt')) {
      const i = index(value(pt, 'idx'));
      check(i < count);
      colors[i] = ink(pt, false) || colors[i];
    }
    const settings = child(ser, 'dLbls') || child(data, 'dLbls');
    const name = caption(env, child(ser, 'tx')) || 'Serie ' + (j + 1);
    series.push({ values, name, fill, colors, show: yes(settings, 'showVal'), percent: yes(settings, 'showPercent') });
  }
  if (!labels) {
    labels = Array.from({ length: count }, (_, i) => String(i + 1));
    env.warn('Categorie assenti. I punti del grafico sono numerati in ordine.');
  }
  const title = axis => caption(env, child(child(axis, 'title'), 'tx'));
  const reversed = axis => value(child(axis, 'scaling'), 'orientation') === 'maxMin';
  const numFmt = child(valAxis, 'numFmt')?.getAttribute('formatCode') || format;
  return { title: title(chart), categoryTitle: title(catAxis), valueTitle: title(valAxis),
    legend: !!child(chart, 'legend') || series.length > 1, horizontal, line, pie, labels, series,
    reverseLabels: reversed(catAxis), reverseValues: reversed(valAxis), percent: numFmt.includes('%'),
    currency: numFmt.match(/[€$£]/)?.[0], angle: Number(value(data, 'firstSliceAng') || 0) };
}

function drawing(env, size) {
  const page = env.page, pdf = window.PDFLib;
  const dark = rgb('223248'), secondary = rgb('48566B');
  const width = (text, s = size, bold) => env.font(bold).widthOfTextAtSize(text, s);
  const text = (value, x, y, room, align = 0, s = size, bold = false) => {
    if (!value) return;
    let length = width(value, s, bold);
    if (length > room) {
      s *= Math.max(.77, room / length);
      length = width(value, s, bold);
    }
    if (length > room + .01) {
      env.warn(dense);
      let low = 0, high = value.length;
      while (high - low > 1) {
        const mid = Math.floor((high + low) / 2);
        if (width(value.slice(0, mid) + '…', s, bold) > room) high = mid;
        else low = mid;
      }
      if (!low) return;
      value = value.slice(0, low) + '…';
      length = width(value, s, bold);
    }
    page.drawText(value, { x: x - align * length, y: y - s * .34, size: s, font: env.font(bold), color: bold ? dark : secondary });
  };
  const rect = (x, y, w, h, color) => {
    if (w > 0 && h > 0) page.pushOperators(pdf.pushGraphicsState(), pdf.setFillingColor(color),
      pdf.rectangle(x, y, w, h), pdf.fill(), pdf.popGraphicsState());
  };
  const line = (x, y, a, b, color, thickness) =>
    page.drawLine({ start: { x, y }, end: { x: a, y: b }, color, thickness });

  // One cubic segment for each arc of at most 90 degrees. Keep coordinates
  // absolute, including the marker dots, to avoid a CTM change per data point.
  const sector = (x, y, radius, start, span, color) => {
    if (span <= 0) return;
    const steps = Math.ceil(span / (Math.PI / 2)), angle = span / steps;
    const k = 4 / 3 * Math.tan(angle / 4);
    const point = (t, m = 0) => [x + radius * (Math.cos(t) + m * Math.sin(t)), y + radius * (Math.sin(t) - m * Math.cos(t))];
    const ops = [pdf.pushGraphicsState(), pdf.setFillingColor(color), pdf.moveTo(x, y), pdf.lineTo(...point(start))];
    for (let i = 0, t = start; i < steps; i++, t -= angle) {
      ops.push(pdf.appendBezierCurve(...point(t, k), ...point(t - angle, -k), ...point(t - angle)));
    }
    page.pushOperators(...ops, pdf.closePath(), pdf.fill(), pdf.popGraphicsState());
  };
  return { rect, text, line, sector, width, size };
}

const decimal = new Intl.NumberFormat('it-IT', { maximumSignificantDigits: 9, useGrouping: false });
function number(n, model) {
  const v = model.percent ? n * 100 : n;
  const s = Math.abs(v) >= 1e7 || (v && Math.abs(v) < .0001) ? v.toExponential(3).replace('.', ',') : decimal.format(v);
  return s + (model.percent ? '%' : model.currency ? ' ' + model.currency : '');
}

function legend(model, box, draw) {
  const { size, rect, text, width } = draw;
  const { series, pie, labels } = model;
  const first = series[0];
  const total = pie && first.values.reduce((a, b) => a + b, 0);
  const items = pie ? labels.map((name, i) => {
    const n = first.values[i];
    const share = decimal.format(Math.round(n / total * 1000) / 10) + '%';
    const value = !first.percent || first.show ? number(n, model) : '';
    return { fill: first.colors[i], name: [name, value, first.percent ? share : ''].filter(Boolean).join('   ') };
  }) : series;
  const row = size * 1.65;
  const side = pie && box.w > box.h * 1.25 && box.h >= items.length * row;
  const desired = Math.max(...items.map(item => width(item.name))) + size * 3;
  const columns = side ? 1 : clamp(Math.floor(box.w / Math.min(desired, box.w * .48)), 1, items.length);
  const rows = Math.ceil(items.length / columns);
  const space = side ? clamp(desired, box.w * .34, box.w * .57) : Math.min(desired, box.w / columns);
  const left = side ? box.x + box.w - space : box.x + (box.w - space * columns) / 2;
  const top = side ? box.y + (box.h + rows * row) / 2 : box.y + rows * row;
  if (side) box.w -= space + size;
  else { box.y += row * rows + size * .5; box.h -= row * rows + size * .5; }
  return () => items.forEach(({ fill, name }, i) => {
    const x = left + (i % columns) * space, y = top - (Math.floor(i / columns) + .5) * row;
    rect(x, y - .36 * size, .72 * size, .72 * size, fill);
    text(name, x + 1.1 * size, y, space - 1.6 * size);
  });
}

async function piePlot(env, model, box, draw) {
  const { x, y, w, h } = box, { values, colors } = model.series[0];
  const total = values.reduce((a, b) => a + b, 0);
  let angle = (90 - model.angle) * Math.PI / 180;
  for (const [i, n] of values.entries()) {
    await env.step();
    const span = 2 * Math.PI * n / total;
    draw.sector(x + w / 2, y + h / 2, Math.min(w, h) / 2, angle, span, colors[i]);
    angle -= span;
  }
}

// A linear, zero-inclusive domain keeps positive and negative bars comparable.
function scale(model) {
  const values = model.series.flatMap(s => s.values).filter(v => v !== null);
  const min = Math.min(...values, 0), max = Math.max(...values, 0);
  const target = (max - min || 1) / 4, base = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 2.5, 5, 10].find(v => v * base >= target) * base;
  const extra = model.series.some(s => s.show) ? (max - min) * .075 : 0;
  const low = min ? Math.floor((min - extra) / step) : 0;
  const high = max ? Math.ceil((max + extra) / step) : min ? 0 : 1;
  const ticks = Array.from({ length: high - low + 1 }, (_, i) => (i + low) * step);
  const offset = n => (n / step - low) / (high - low);
  return { ticks, ratio: n => model.reverseValues ? 1 - offset(n) : offset(n) };
}

async function cartesian(env, model, box, draw) {
  const { labels, series, horizontal, line, reverseLabels } = model;
  const { text, rect, size, width, sector } = draw;
  const { ticks, ratio } = scale(model);
  const numbers = ticks.map(n => number(n, model));
  const longest = list => Math.max(...list.map(v => width(v)));
  const left = Math.min(box.w * .34, longest(horizontal ? labels : numbers)) + size;
  const margin = horizontal ? Math.min(longest(numbers) / 2, box.w * .14) : size * .5;
  const x = box.x + Math.max(margin, left), y = box.y + size * 1.7;
  const w = box.x + box.w - x - margin, h = box.y + box.h - y - size * .6;
  const slot = (horizontal ? h : w) / labels.length;
  const stride = Math.max(1, Math.ceil(size * 1.2 / slot));
  if (stride > 1) env.warn(dense);
  const mapped = n => horizontal ? x + ratio(n) * w : y + ratio(n) * h;
  const position = i => (horizontal ? y : x) + (reverseLabels ? labels.length - i - .5 : i + .5) * slot;
  const zero = mapped(0);
  const grid = n => rgb(n ? 'E0E5EB' : '90A1B3');
  for (const [i, n] of ticks.entries()) {
    const pos = mapped(n);
    if (horizontal) {
      draw.line(pos, y, pos, y + h, grid(n), n ? .65 : 1);
      text(numbers[i], pos, box.y + .58 * size, Math.min(2 * margin, w / (ticks.length - 1) - 2), .5);
    } else {
      draw.line(x, pos, x + w, pos, grid(n), n ? .65 : 1);
      text(numbers[i], x - size * .65, pos, left - size * .65, 1);
    }
  }
  for (let i = 0; i < labels.length; i += stride) {
    if (horizontal) text(labels[i], x - size * .65, position(i), left - size * .65, 1);
    else text(labels[i], position(i), box.y + .58 * size, 1.85 * Math.min(position(i) - box.x,
      box.x + box.w - position(i), slot * stride / 2), .5);
  }
  const span = slot * .74 / series.length;
  const valueLabels = [];
  for (const [j, s] of series.entries()) {
    let last;
    for (const [i, n] of s.values.entries()) {
      await env.step();
      if (n === null) { last = null; continue; }
      const pos = mapped(n);
      const centre = position(i) + (line ? 0 : (j + .5 - series.length / 2) * span);
      if (line) {
        if (last) draw.line(last.x, last.y, centre, pos, s.fill, .2 * size);
        sector(centre, pos, Math.min(.28 * size, slot * .4), 0, Math.PI * 2, s.colors[i]);
        last = { x: centre, y: pos };
      } else if (horizontal) {
        rect(Math.min(zero, pos), centre - span * .46, Math.abs(pos - zero), span * .92, s.colors[i]);
      } else {
        rect(centre - span * .46, Math.min(zero, pos), span * .92, Math.abs(pos - zero), s.colors[i]);
      }
      if (!s.show) continue;
      const label = number(n, model), fontSize = .85 * size, half = width(label, fontSize) / 2;
      const x0 = horizontal ? pos + (pos < zero ? -1 : 1) * (half + 3) : centre;
      const y0 = horizontal ? centre : pos + (pos < zero ? -1 : 1) * size * .96;
      if (x0 - half < x || x0 + half > x + w || y0 < y + fontSize / 2 || y0 > y + h - fontSize / 2 ||
        valueLabels.some(v => Math.abs(v.x - x0) < v.half + half + 2 && Math.abs(v.y - y0) < size)) {
        env.warn(dense);
        continue;
      }
      valueLabels.push({ label, x: x0, y: y0, half });
    }
  }
  for (const v of valueLabels) text(v.label, v.x, v.y, 2 * v.half, .5, size * .85);
}

export async function drawChart(env, target, x, y, w, h, paint) {
  env.signal.throwIfAborted();
  try {
    check(/^ppt\/charts\/[^/]+\.xml$/i.test(target), missing);
    check(++env.charts.count <= 100, 'Sono inclusi al massimo 100 grafici per presentazione.');
    check(w >= 128 && h >= 84, small);
    const root = (await env.xml(target))?.documentElement;
    const model = await parse(env, root, paint);
    check(Number.isFinite(model.angle) && model.angle >= 0 && model.angle <= 360);
    const size = clamp(Math.min(w / 28, h / 20), 8, 18);
    const draw = drawing(env, size);
    const axes = [model.categoryTitle, model.valueTitle].filter(Boolean).join('   ·   ');
    const padding = size * .9;
    const header = (model.title ? 2 * size : 0) + (axes ? 1.45 * size : 0);
    const box = { x: x + padding, y: y + padding, w: w - 2 * padding, h: h - 2 * padding - header };
    const key = model.legend || model.pie ? legend(model, box, draw) : null;
    check(box.h >= 5 * size && box.w >= (model.pie ? 5 : 10) * size, small);
    if (!model.pie) {
      const room = model.horizontal ? box.h - 2.3 * size : box.w * .66 - size * 1.5;
      check(room / model.labels.length / (model.line ? 1 : model.series.length) >= 1.5, small);
    }
    env.warn(simplified);
    draw.rect(x, y, w, h, rgb('FFFFFF'));
    const top = y + h - padding;
    draw.text(model.title, x + w / 2, top - size * .7, w - padding * 2, .5, size * 1.32, true);
    draw.text(axes, x + w / 2, top - header + size * .95, w - padding * 2, .5);
    key?.();
    if (model.pie) await piePlot(env, model, box, draw);
    else await cartesian(env, model, box, draw);
  } catch (error) {
    if (!(error instanceof ChartIssue)) throw error;
    env.warn(error.message);
  }
}
