// PresentationML. Measure in PDF points and keep every nested transform local.
// Only the presentation's slide list is followed, never notes, actions or scripts.
import { drawChart } from './import-pptx-chart.mjs';

const EMU = 12700;
const children = (node, name) => Array.from(node?.children || []).filter(child => child.localName === name);
const child = (node, name) => children(node, name)[0];
const path = (node, ...names) => names.reduce(child, node);
const attr = (node, name) => node?.getAttribute(name) ?? undefined;
const rel = (node, name) => Array.from(node?.attributes || []).find(a => a.prefix && a.localName === name)?.value;
const on = value => ['1', 'true', 'on'].includes(value);
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
function number(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, -1e10, 1e10) : fallback;
}
const points = (node, key, fallback = 0) => number(attr(node, key), fallback * EMU) / EMU;
const inherited = (nodes, key) => attr(nodes.find(n => n?.hasAttribute(key)), key);
const first = (nodes, key) => nodes.map(n => child(n, key)).find(Boolean);
const palette = {
  lt1: 'FFFFFF', dk1: '000000', lt2: 'E7E6E6', dk2: '44546A', accent1: '4472C4', accent2: 'ED7D31',
  accent3: 'A5A5A5', accent4: 'FFC000', accent5: '5B9BD5', accent6: '70AD47', hlink: '0563C1',
};
const aliases = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
const presets = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', yellow: 'FFFF00' };
const rgb = hex => window.PDFLib.rgb(...[0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
const unknown = 'Alcuni colori, motivi o sfumature sono stati semplificati.';
const complex = 'SmartArt e oggetti incorporati non sono riprodotti. Verifica le diapositive.';
const approximation = 'I caratteri sono sostituiti con quelli PDF. Dimensioni e ritorni a capo possono cambiare.';
// DrawingML tints and shades are mixed in linear light.
const linear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const gamma = c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055;
// Match line widths of common Office faces when installed locally. Never
// interpolate a font name taken from the presentation into the canvas style.
const localFamilies = new Map([
  ['Aptos Display', '"Aptos Display", "Calibri Light", Arial, sans-serif'],
  ['Aptos', 'Aptos, Calibri, Arial, sans-serif'],
  ['Calibri Light', '"Calibri Light", Calibri, Arial, sans-serif'],
  ['Calibri', 'Calibri, Arial, sans-serif'],
]);

function paint(env, node) {
  if (!node) return;
  const clr = Array.from(node.children).find(c => ['srgbClr', 'sysClr', 'schemeClr', 'prstClr'].includes(c.localName));
  if (!clr) return;
  const key = attr(clr, 'val');
  let hex = key;
  if (clr.localName === 'schemeClr') hex = env.colors[env.map[key] || key];
  if (clr.localName === 'sysClr') hex = attr(clr, 'lastClr');
  if (clr.localName === 'prstClr') hex = presets[key];
  if (!/^[\da-f]{6}$/i.test(hex || '')) { env.warn(unknown); return; }
  let opacity = 1;
  let channels = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  for (const effect of clr.children) {
    const factor = number(attr(effect, 'val')) / 100000;
    switch (effect.localName) {
      case 'alpha': opacity = clamp(factor, 0, 1); break;
      case 'lumMod': channels = channels.map(c => c * factor); break;
      case 'lumOff': channels = channels.map(c => c + factor); break;
      case 'shade': channels = channels.map(c => gamma(linear(c) * factor)); break;
      case 'tint': channels = channels.map(c => gamma(1 - (1 - linear(c)) * factor)); break;
      default: env.warn(unknown);
    }
  }
  return { color: window.PDFLib.rgb(...channels.map(c => clamp(c, 0, 1))), opacity };
}

function fill(env, styles, ref) {
  for (const style of styles) {
    if (child(style, 'noFill') || child(style, 'blipFill')) return;
    if (child(style, 'solidFill')) return paint(env, child(style, 'solidFill'));
    if (child(style, 'gradFill') || child(style, 'pattFill')) {
      env.warn(unknown);
      return paint(env, path(style, 'gradFill', 'gsLst', 'gs') || path(style, 'pattFill', 'fgClr'));
    }
  }
  if (ref && attr(ref, 'idx') !== '0') return paint(env, ref);
}

function theme(master, layout, slide, file, warn) {
  const elements = child(file, 'themeElements');
  const colors = { ...palette }, map = { ...aliases };
  for (const color of child(elements, 'clrScheme')?.children || []) {
    const hex = attr(child(color, 'srgbClr'), 'val') || attr(child(color, 'sysClr'), 'lastClr');
    if (/^[\da-f]{6}$/i.test(hex || '')) colors[color.localName] = hex;
  }
  for (const scheme of [child(master, 'clrMap'), path(layout, 'clrMapOvr', 'overrideClrMapping'),
    path(slide, 'clrMapOvr', 'overrideClrMapping')]) {
    for (const a of scheme?.attributes || []) if (a.name in map || a.name in palette) map[a.name] = a.value;
  }
  const face = name => attr(path(elements, 'fontScheme', name, 'latin'), 'typeface');
  if (!file) warn('Tema non disponibile. Sono stati usati i colori predefiniti.');
  return { colors, map, major: face('majorFont'), minor: face('minorFont'), lines: child(child(elements, 'fmtScheme'), 'lnStyleLst') };
}

function runStyle(env, properties, defaults, fontRef, scale) {
  const props = [properties, ...defaults];
  const size = clamp(number(inherited(props, 'sz'), 1800) / 100 * scale, 1, 4000);
  const bold = on(inherited(props, 'b')), italic = on(inherited(props, 'i'));
  let name = attr(first(props, 'latin'), 'typeface');
  if (!name || name.startsWith('+')) name = name?.startsWith('+mj') || attr(fontRef, 'idx') === 'major' ? env.major : env.minor;
  const family = /courier|consolas|mono/i.test(name) ? 'mono'
    : /times|cambria|georgia|garamond|baskerville|palatino/i.test(name) ? 'serif' : 'sans';
  const font = env.font(bold, italic, family);
  if (props.some(p => child(p, 'gradFill') || child(p, 'pattFill'))) env.warn(unknown);
  const ink = props.map(p => paint(env, child(p, 'solidFill')) || paint(env, p)).find(Boolean) || { color: rgb('000000') };
  const underline = inherited(props, 'u'), strike = inherited(props, 'strike');
  const local = localFamilies.get(name);
  return { size, font, ...ink, stretch: 1, metrics: local && `${italic ? 'italic' : 'normal'} ${bold ? 'bold' : 'normal'} 100px ${local}`,
    spacing: clamp(number(inherited(props, 'spc')) / 100, -size, size * 4),
    baseline: size * clamp(number(inherited(props, 'baseline')) / 100000, -2, 2),
    underline: underline && underline !== 'none', strike: strike && strike !== 'noStrike' };
}

function spacing(styles, key, size, fallback) {
  const space = first(styles, key);
  if (child(space, 'spcPts')) return number(attr(child(space, 'spcPts'), 'val')) / 100;
  if (child(space, 'spcPct')) return size * number(attr(child(space, 'spcPct'), 'val')) / 100000;
  return fallback;
}

function paragraph(env, p, styles, options, ordinal) {
  const pPr = child(p, 'pPr');
  const level = 'lvl' + (clamp(number(attr(pPr, 'lvl')), 0, 8) + 1) + 'pPr';
  const paragraphStyles = s => [child(s, level), child(s, 'defPPr')];
  const local = [pPr, ...styles.flatMap(paragraphStyles)];
  const shared = [path(env.master, 'txStyles', options.kind), env.defaultText].flatMap(paragraphStyles);
  const props = [...local, ...shared];
  const runDefaults = s => child(s, 'defRPr');
  const defaults = [...local.map(runDefaults), ...options.cellStyles, options.fontRef, ...shared.map(runDefaults)];
  const style = node => runStyle(env, node, defaults, options.fontRef, options.scale);
  const fallback = style(child(p, 'endParaRPr'));
  const align = inherited(props, 'algn');
  const margin = number(inherited(props, 'marL')) / EMU;
  const indent = number(inherited(props, 'indent')) / EMU;
  const available = options.width - margin - number(inherited(props, 'marR')) / EMU;
  const lines = [];
  let runs = [], width = 0, size = 0;
  const bullet = props.flatMap(s => Array.from(s?.children || [])).find(n => /^bu(None|Char|AutoNum|Blip)$/.test(n.localName));
  let prefix = '';
  if (bullet && bullet.localName !== 'buNone') {
    prefix = bullet.localName === 'buAutoNum' ? (ordinal + number(attr(bullet, 'startAt'), 1)) + '.' : '•';
    if (bullet.localName === 'buBlip') env.warn('I punti elenco grafici sono stati sostituiti con pallini.');
  }
  function finish() {
    size ||= fallback.size;
    const inset = !lines.length && !prefix ? indent : 0;
    const room = available - inset;
    const x = margin + inset + (align === 'ctr' ? (room - width) / 2 : align === 'r' ? room - width : 0);
    const height = clamp(spacing(props, 'lnSpc', size * 1.2, size * 1.2), 1, 8000);
    if (!lines.length && prefix) {
      const leading = runs[0]?.style || fallback;
      runs.unshift({ text: prefix, style: leading, x: Math.min(indent, -leading.size * .6) });
    }
    lines.push({ runs, x, height, size });
    runs = []; width = 0; size = 0;
  }
  for (const run of p.children) {
    if (run.localName === 'br') { finish(); continue; }
    if (!['r', 'fld'].includes(run.localName)) continue;
    const text = env.clean(child(run, 't')?.textContent || '');
    if (!text) continue;
    env.consume(text.length);
    const properties = child(run, 'rPr');
    const current = style(properties);
    if (child(properties, 'noFill') || current.opacity === 0) continue;
    if (current.metrics && env.measure && !current.spacing) {
      env.measure.font = current.metrics;
      const advance = current.font.widthOfTextAtSize(text, 100);
      if (advance > 0) current.stretch = clamp(env.measure.measureText(text).width / advance, .85, 1.15);
    }
    const measure = t => current.font.widthOfTextAtSize(t, current.size) * current.stretch + t.length * current.spacing;
    const limit = () => Math.max(current.size, available - (!lines.length && !prefix ? indent : 0));
    const append = (token, w) => {
      if (options.wrap && runs.length && width + w > limit() && token.trim()) finish();
      const last = runs.at(-1);
      if (last?.style === current) last.text += token;
      else runs.push({ text: token, x: width, style: current });
      width += w;
      size = Math.max(size, current.size);
    };
    for (const token of options.wrap ? text.match(/\S+|\s+/g) : [text]) {
      const w = measure(token);
      if (options.wrap && w > limit() && token.trim()) {
        for (const char of token) append(char, measure(char));
      } else append(token, w);
    }
  }
  finish();
  return { lines, before: ordinal ? spacing(props, 'spcBef', lines[0].size, 0) : 0,
    after: spacing(props, 'spcAft', lines.at(-1).size, 0) };
}

function textBox(env, w, h, bodies, { kind = 'otherStyle', fontRef, cell, cellStyles = [], originX = 0, originY = 0 } = {}) {
  const paragraphs = children(bodies[0], 'p');
  if (!paragraphs.length || !bodies[0].textContent.trim()) return;
  if (paragraphs.length > 5000 || bodies[0].textContent.length > 100000) {
    throw new Error('Casella di testo troppo complessa. Suddividila in più diapositive.');
  }
  env.warn(approximation);
  const props = bodies.map(b => child(b, 'bodyPr'));
  const side = (name, fallback) => number(inherited(props, name), fallback * EMU) / EMU;
  const left = cell ? points(cell, 'marL', 7.2) : side('lIns', 7.2);
  const right = cell ? points(cell, 'marR', 7.2) : side('rIns', 7.2);
  const top = cell ? points(cell, 'marT', 3.6) : side('tIns', 3.6);
  const bottom = cell ? points(cell, 'marB', 3.6) : side('bIns', 3.6);
  const vert = inherited(props, 'vert');
  if ((vert && vert !== 'horz') || number(inherited(props, 'numCol'), 1) > 1 || first(props, 'prstTxWarp')) {
    env.warn('Testo verticale, in colonne o decorativo riportato in orizzontale.');
  }
  const opts = { kind, width: w - left - right, wrap: inherited(props, 'wrap') !== 'none', fontRef, cellStyles,
    scale: clamp(number(attr(first(props, 'normAutofit'), 'fontScale'), 100000) / 100000, .01, 1) };
  const styles = bodies.map(b => child(b, 'lstStyle'));
  const blocks = paragraphs.map((p, i) => paragraph(env, p, styles, opts, i));
  const height = blocks.reduce((sum, p) => sum + p.before + p.after + p.lines.reduce((a, b) => a + b.height, 0), 0);
  const anchor = attr(cell, 'anchor') || inherited(props, 'anchor');
  const extra = h - top - bottom - height;
  let y = originY + h - top - (anchor === 'ctr' ? extra / 2 : anchor === 'b' ? extra : 0);
  const pdf = window.PDFLib;
  for (const block of blocks) {
    y -= block.before;
    for (const line of block.lines) {
      const baseline = y - line.height / 2 - .34 * line.size;
      for (const { text, style, x: offset } of line.runs) {
        const { font, size, color, opacity, spacing, underline, strike, stretch } = style;
        const x = originX + left + line.x + offset;
        if (spacing) env.page.pushOperators(pdf.pushGraphicsState(), pdf.setCharacterSpacing(spacing));
        else if (stretch !== 1) env.page.pushOperators(pdf.pushGraphicsState(), pdf.setCharacterSqueeze(100 * stretch));
        env.page.drawText(text, { x, y: baseline + style.baseline, font, size, color, opacity });
        if (spacing || stretch !== 1) env.page.pushOperators(pdf.popGraphicsState());
        if (underline || strike) {
          const y = baseline + style.baseline + size * (strike ? .3 : -.12);
          env.page.drawLine({ start: { x, y }, end: { x: x + font.widthOfTextAtSize(text, size) * stretch, y }, thickness: size / 20, color });
        }
      }
      y -= line.height;
    }
    y -= block.after;
  }
}

function geometry(env, props, style, w, h, line = false) {
  const shape = attr(first(props, 'prstGeom'), 'prst') || 'rect';
  const face = fill(env, props, child(style, 'fillRef'));
  const ln = first(props, 'ln'), ref = child(style, 'lnRef');
  const edge = fill(env, [ln], ref) || ((ln || line) && !child(ln, 'noFill') && { color: rgb('000000') });
  if (!face && !edge && !line) return;
  const thickness = edge ? points(ln, 'w', points(env.lines?.children[number(attr(ref, 'idx')) - 1], 'w', 1)) : 0;
  if (line || shape === 'line') {
    if (!edge || !thickness) return;
    if (shape !== 'line' || child(ln, 'headEnd') || child(ln, 'tailEnd')) env.warn('I connettori sono rappresentati con linee semplici.');
    env.page.drawLine({ start: { x: 0, y: h }, end: { x: w, y: 0 }, thickness, ...edge });
    return;
  }
  const opts = { ...face, borderColor: edge?.color, borderWidth: Math.max(0, thickness), borderOpacity: edge?.opacity };
  if (shape === 'ellipse') {
    env.page.drawEllipse({ x: w / 2, y: h / 2, xScale: w / 2, yScale: h / 2, ...opts });
    return;
  }
  const r = Math.min(w, h) / 6;
  const paths = {
    triangle: `M ${w / 2} 0 L ${w} ${h} L 0 ${h} Z`,
    rtTriangle: `M 0 0 L ${w} ${h} L 0 ${h} Z`,
    diamond: `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`,
    roundRect: `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`,
  };
  if (Object.hasOwn(paths, shape)) env.page.drawSvgPath(paths[shape], { x: 0, y: h, ...opts });
  else {
    if (shape !== 'rect' || first(props, 'custGeom')) env.warn('Alcune forme complesse sono rappresentate con rettangoli.');
    env.page.drawRectangle({ x: 0, y: 0, width: w, height: h, ...opts });
  }
}

async function picture(env, node, links, w, h) {
  const blip = child(node, 'blip');
  const media = links.get(rel(blip, 'embed'));
  if (!media || !media.startsWith('ppt/media/')) {
    env.warn('Immagine collegata o mancante esclusa dalla diapositiva.');
    return;
  }
  const image = await env.image(media);
  if (!image) return;
  if (child(node, 'tile') || Array.from(blip.children).some(c => !['extLst', 'alphaModFix'].includes(c.localName))) {
    env.warn('Ripetizioni ed effetti sulle immagini sono stati semplificati.');
  }
  const fraction = (n, key) => clamp(number(attr(n, key)) / 100000, -10, 1);
  const src = key => fraction(child(node, 'srcRect'), key);
  const target = key => fraction(path(node, 'stretch', 'fillRect'), key);
  const tw = w * (1 - target('l') - target('r')), th = h * (1 - target('t') - target('b'));
  if (tw <= 0 || th <= 0) { env.warn('Immagine con ritaglio non valido esclusa.'); return; }
  const width = tw / clamp(1 - src('l') - src('r'), .01, 20);
  const height = th / clamp(1 - src('t') - src('b'), .01, 20);
  const pdf = window.PDFLib;
  env.page.pushOperators(pdf.pushGraphicsState(), pdf.rectangle(0, 0, w, h), pdf.clip(), pdf.endPath());
  env.page.drawImage(image, { x: w * target('l') - src('l') * width, y: h * target('b') - src('b') * height, width, height,
    opacity: clamp(number(attr(child(blip, 'alphaModFix'), 'amt'), 100000) / 100000, 0, 1) });
  env.page.pushOperators(pdf.popGraphicsState());
}

async function table(env, tbl, w, h, x, bottom) {
  const props = child(tbl, 'tblPr');
  const id = child(props, 'tableStyleId')?.textContent || attr(env.tables, 'def');
  const theme = children(env.tables, 'tblStyle').find(style => attr(style, 'styleId') === id);
  const rows = children(tbl, 'tr'), grid = children(child(tbl, 'tblGrid'), 'gridCol');
  const widths = grid.map(col => points(col, 'w')), heights = rows.map(row => points(row, 'h'));
  const offsets = values => {
    const result = [0];
    for (const n of values) result.push(result.at(-1) + Math.max(0, n));
    return result;
  };
  const columns = offsets(widths), lines = offsets(heights);
  const scaleX = w / columns.at(-1), scaleY = h / lines.at(-1);
  if (!Number.isFinite(scaleX + scaleY)) { env.warn('Tabella priva di dimensioni valide esclusa.'); return; }
  env.warn('Bordi e impaginazione delle tabelle possono differire.');
  const enabled = key => on(attr(props, key));
  const pdf = window.PDFLib;
  const borderColor = theme ? rgb('FFFFFF') : rgb('ACB2B7');
  // Place cells directly. Some WebKitGTK canvas previews carry a nested
  // cell translation into the next row or the shape following the table.
  for (const [r, row] of rows.entries()) {
    const y = bottom + h - lines[r] * scaleY;
    for (const [c, cell] of children(row, 'tc').entries()) {
      if (c >= widths.length) break;
      await env.step();
      const left = x + columns[c] * scaleX;
      if (on(attr(cell, 'hMerge')) || on(attr(cell, 'vMerge'))) continue;
      const endColumn = clamp(c + Math.floor(number(attr(cell, 'gridSpan'), 1)), c + 1, widths.length);
      const endRow = clamp(r + Math.floor(number(attr(cell, 'rowSpan'), 1)), r + 1, heights.length);
      const cw = (columns[endColumn] - columns[c]) * scaleX, ch = (lines[endRow] - lines[r]) * scaleY;
      const cellProps = child(cell, 'tcPr');
      const names = [r === 0 && 'firstRow', r === rows.length - 1 && 'lastRow',
        c === 0 && 'firstCol', c === widths.length - 1 && 'lastCol'].filter(key => key && enabled(key));
      if (enabled('bandRow')) names.push((r + Number(enabled('firstRow'))) % 2 ? 'band2H' : 'band1H');
      if (enabled('bandCol')) names.push((c + Number(enabled('firstCol'))) % 2 ? 'band2V' : 'band1V');
      const styles = [...names, 'wholeTbl'].map(name => child(theme, name));
      const background = fill(env, [cellProps, ...styles.map(s => path(s, 'tcStyle', 'fill'))]);
      if (background?.opacity < 1) {
        env.page.drawRectangle({ x: left, y: y - ch, width: cw, height: ch, ...background, borderWidth: .75, borderColor });
      } else {
        env.page.pushOperators(pdf.pushGraphicsState(), pdf.setStrokingColor(borderColor), pdf.setLineWidth(.75));
        if (background?.color) env.page.pushOperators(pdf.setFillingColor(background.color));
        env.page.pushOperators(pdf.rectangle(left, y - ch, cw, ch),
          background?.color ? pdf.fillAndStroke() : pdf.stroke(), pdf.popGraphicsState());
      }
      textBox(env, cw, ch, [child(cell, 'txBody')], { originX: left, originY: y - ch,
        cell: cellProps, cellStyles: styles.map(s => child(s, 'tcTxStyle')) });
    }
  }
}

const placeholder = node => path(node?.firstElementChild, 'nvPr', 'ph');
const phType = ph => attr(ph, 'type') || 'obj';
function matching(node, layout, master) {
  const ph = placeholder(node);
  if (!ph) return [node];
  const index = attr(ph, 'idx') || '0';
  const form = layout.find(sp => (attr(placeholder(sp), 'idx') || '0') === index);
  const type = phType(placeholder(form) || ph);
  const masterType = type === 'ctrTitle' ? 'title' : ['obj', 'subTitle'].includes(type) ? 'body' : type;
  return [node, form, master.find(sp => phType(placeholder(sp)) === masterType)];
}

async function drawTree(env, tree, links, height, inheritedLayer, depth = 0) {
  if (depth > 20) throw new Error('Troppi gruppi di forme annidati nella diapositiva.');
  const pdf = window.PDFLib;
  for (const shape of tree?.children || []) {
    const tag = shape.localName;
    if (['extLst', 'nvGrpSpPr', 'grpSpPr'].includes(tag)) continue;
    if ((inheritedLayer && placeholder(shape)) || on(attr(child(shape.firstElementChild, 'cNvPr'), 'hidden'))) continue;
    await env.step();
    if (tag === 'AlternateContent') {
      env.warn('Oggetti alternativi mostrati solo se hanno una rappresentazione di riserva.');
      await drawTree(env, child(shape, 'Fallback'), links, height, inheritedLayer, depth + 1);
      continue;
    }
    if (!['sp', 'grpSp', 'pic', 'cxnSp', 'graphicFrame'].includes(tag)) { env.warn(complex); continue; }
    const chain = matching(shape, env.layoutPh, env.masterPh);
    const props = chain.map(item => child(item, tag === 'grpSp' ? 'grpSpPr' : 'spPr'));
    const transform = child(shape, 'xfrm') || first(props, 'xfrm');
    if (!transform) {
      if (shape.textContent.trim()) env.warn('Elemento senza posizione escluso. Controlla il layout.');
      continue;
    }
    const off = child(transform, 'off'), ext = child(transform, 'ext');
    const w = points(ext, 'cx'), h = points(ext, 'cy');
    if (w < 0 || h < 0) { env.warn('Forma con dimensioni non valide esclusa.'); continue; }
    const x = points(off, 'x'), y = points(off, 'y');
    const rot = number(attr(transform, 'rot')) / 60000;
    const flipH = on(attr(transform, 'flipH')), flipV = on(attr(transform, 'flipV'));
    let drawFrame;
    if (tag === 'graphicFrame') {
      const data = path(shape, 'graphic', 'graphicData');
      const tbl = child(data, 'tbl'), chart = child(data, 'chart');
      if (tbl) drawFrame = (left, bottom) => table(env, tbl, w, h, left, bottom);
      else if (chart) {
        const target = links.get(rel(chart, 'id'));
        drawFrame = (left, bottom) => drawChart(env, target, left, bottom, w, h, paint);
      } else { env.warn(complex); continue; }
      if (!rot && !flipH && !flipV) {
        await drawFrame(x, height - y - h);
        continue;
      }
    }
    env.page.pushOperators(pdf.pushGraphicsState(), pdf.translate(x + w / 2, height - y - h / 2),
      pdf.rotateDegrees(-rot), pdf.scale(flipH ? -1 : 1, flipV ? -1 : 1), pdf.translate(-w / 2, -h / 2));
    if (tag === 'grpSp') {
      const start = child(transform, 'chOff'), size = child(transform, 'chExt');
      const width = points(size, 'cx') || w, space = points(size, 'cy') || h;
      if (width > 0 && space > 0) {
        env.page.pushOperators(pdf.scale(w / width, h / space), pdf.translate(-points(start, 'x'), points(start, 'y')));
        await drawTree(env, shape, links, space, inheritedLayer, depth + 1);
      }
    } else if (drawFrame) {
      await drawFrame(0, 0);
    } else {
      const style = first(chain, 'style');
      if (number(attr(child(style, 'effectRef'), 'idx')) || first(props, 'effectLst')?.childElementCount || first(props, 'sp3d')) {
        env.warn('Ombre, effetti e forme 3D sono semplificati.');
      }
      geometry(env, props, style, w, h, tag === 'cxnSp');
      const image = child(shape, 'blipFill') || first(props, 'blipFill');
      if (image) await picture(env, image, links, w, h);
      if (tag === 'pic') {
        const preset = attr(first(props, 'prstGeom'), 'prst');
        if (preset && preset !== 'rect') env.warn('Le immagini sono riportate con ritaglio rettangolare.');
        const info = child(shape.firstElementChild, 'nvPr');
        if (child(info, 'videoFile') || child(info, 'audioFile')) env.warn('Audio e video non vengono riprodotti nel PDF.');
      }
      const type = placeholder(shape) && phType(placeholder(chain[1]) || placeholder(shape));
      const kind = ['title', 'ctrTitle'].includes(type) ? 'titleStyle'
        : ['body', 'obj', 'subTitle'].includes(type) ? 'bodyStyle' : 'otherStyle';
      const bodies = chain.map(n => child(n, 'txBody'));
      const fontRef = child(style, 'fontRef');
      // Keep plain text in page coordinates. This isolates glyph metrics
      // from the transformation used for the shape or its background.
      if (!rot && !flipH && !flipV) {
        env.page.pushOperators(pdf.popGraphicsState());
        textBox(env, w, h, bodies, { kind, fontRef, originX: x, originY: height - y - h });
        continue;
      }
      textBox(env, w, h, bodies, { kind, fontRef });
    }
    env.page.pushOperators(pdf.popGraphicsState());
  }
}

export async function renderPptx(ctx) {
  const { main, xml, rels, warn } = ctx;
  const presentation = (await xml(main, true)).documentElement;
  const size = child(presentation, 'sldSz');
  const width = points(size, 'cx', 720), height = points(size, 'cy', 540);
  const links = await rels(main);
  const slides = children(child(presentation, 'sldIdLst'), 'sldId');
  const tables = (await xml('ppt/tableStyles.xml'))?.documentElement;
  const measure = document.createElement('canvas').getContext('2d');
  const parts = new Map();
  const charts = { count: 0 };
  async function part(target, type) {
    if (!target) return {};
    if (!parts.has(target)) {
      const root = (await xml(target))?.documentElement;
      if (root?.localName !== type) return {};
      const tree = path(root, 'cSld', 'spTree');
      parts.set(target, { root, links: await rels(target), tree, placeholders: children(tree, 'sp').filter(placeholder) });
    }
    const value = parts.get(target);
    return value.root.localName === type ? value : {};
  }
  function related(owner, folder, type) {
    const target = Array.from(owner.links?.values() || []).find(p => p.startsWith('ppt/' + folder + '/') && p.endsWith('.xml'));
    return part(target, type);
  }
  let objects = 0, characters = 0;
  function consume(length) {
    characters += length;
    if (characters > 1500000 || objects > 40000) throw new Error('Presentazione troppo complessa. Dividila in file più piccoli.');
  }
  for (const [index, id] of slides.entries()) {
    const label = `Diapositiva ${index + 1} di ${slides.length}`;
    const step = async () => {
      ctx.signal.throwIfAborted();
      objects++;
      consume(0);
      if (objects % 32 === 0) await ctx.tick(label, index / slides.length);
    };
    await ctx.tick(label, index / slides.length);
    const target = links.get(rel(id, 'id'));
    if (!target?.startsWith('ppt/slides/')) throw new Error('Riferimento alla diapositiva non valido.');
    const slide = await part(target, 'sld');
    if (!slide.tree) throw new Error('Non è possibile leggere una delle diapositive.');
    if (['0', 'false', 'off'].includes(attr(slide.root, 'show'))) { warn('Le diapositive nascoste sono state escluse.'); continue; }
    const layout = await related(slide, 'slideLayouts', 'sldLayout');
    const master = await related(layout, 'slideMasters', 'sldMaster');
    const colorFile = await related(master, 'theme', 'theme');
    if (!layout.root || !master.root) warn('Layout o schema non disponibile. Controlla posizione e stile degli elementi.');
    const page = ctx.page(width, height);
    const env = { ...ctx, page, tables, charts, step, consume, measure, master: master.root, defaultText: child(presentation, 'defaultTextStyle'),
      ...theme(master.root, layout.root, slide.root, colorFile.root, warn),
      masterPh: master.placeholders || [], layoutPh: layout.placeholders || [] };
    const source = [slide, layout, master].find(item => path(item.root, 'cSld', 'bg'));
    if (source) {
      const bg = path(source.root, 'cSld', 'bg');
      const background = fill(env, [child(bg, 'bgPr')], child(bg, 'bgRef'));
      if (background) page.drawRectangle({ x: 0, y: 0, width, height, ...background });
      const image = path(bg, 'bgPr', 'blipFill');
      if (image) await picture(env, image, source.links, width, height);
    }
    if (child(slide.root, 'timing') || child(slide.root, 'transition')) warn('Transizioni e animazioni non vengono riprodotte nel PDF.');
    const showMaster = item => !['0', 'false', 'off'].includes(attr(item.root, 'showMasterSp'));
    if (showMaster(slide) && showMaster(layout)) await drawTree(env, master.tree, master.links, height, true);
    await drawTree(env, layout.tree, layout.links, height, true);
    await drawTree(env, slide.tree, slide.links, height, false);
  }
  await ctx.tick('Diapositive convertite', 1);
}
