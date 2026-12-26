import { createHeaders } from './import-docx-headers.mjs';

// Walk only visible WordprocessingML content. In particular, text from a
// deleted revision, an old formatting snapshot or a field instruction must
// never appear just because it is a descendant of a paragraph.
const nodes = (node, name) => Array.from(node?.children || []).filter(el => el.localName === name);
const child = (node, name) => nodes(node, name)[0];
const inside = (node, name) => node?.getElementsByTagNameNS('*', name)[0];
const attr = (node, key = 'val') => node?.getAttribute('w:' + key) ?? node?.getAttribute(key) ??
  Array.from(node?.attributes || []).find(a => a.localName === key)?.value;
const value = (node, tag) => attr(child(node, tag));
const bounded = (n, low, high) => Math.max(low, Math.min(n, high));
const numeric = (input, fallback = 0) => input != null && Number.isFinite(Number(input)) ? bounded(Number(input), -1e10, 1e10) : fallback;
const enabled = node => !!node && !['false', 'off', '0'].includes(attr(node));
const colors = { yellow: 'FFFF00', green: '00FF00', cyan: '00FFFF', red: 'FF0000', blue: '0000FF', magenta: 'FF00FF' };
const rgb = hex => [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const color = text => /^[0-9a-f]{6}$/i.test(text) ? text : null;
const excessive = () => Error('Documento Word troppo complesso. Dividilo in documenti più piccoli.');

function runStyle(node, base) {
  if (!node) return base;
  const style = { ...base };
  for (const [name, property] of [['b', 'bold'], ['i', 'italic'], ['strike', 'strike'], ['vanish', 'hidden'],
    ['webHidden', 'webHidden'], ['specVanish', 'specHidden']]) {
    const option = child(node, name);
    if (option) style[property] = enabled(option);
  }
  const family = attr(child(node, 'rFonts'), 'ascii') || attr(child(node, 'rFonts'), 'hAnsi');
  if (family) style.family = /courier|consolas|mono/i.test(family) ? 'mono'
    : /times|georgia|cambria|garamond|palatino|baskerville/i.test(family) ? 'serif' : 'sans';
  if (value(node, 'sz')) style.size = bounded(numeric(value(node, 'sz'), 22) / 2, 1, 240);
  if (value(node, 'w')) style.scale = bounded(numeric(value(node, 'w'), 100) / 100, .01, 6);
  if (value(node, 'color')) style.ink = color(value(node, 'color')) || '000000';
  if (value(node, 'highlight')) style.background = color(colors[value(node, 'highlight')]);
  if (child(node, 'shd')) style.background = color(attr(child(node, 'shd'), 'fill'));
  if (child(node, 'u')) style.underline = enabled(child(node, 'u')) && value(node, 'u') !== 'none';
  if (value(node, 'vertAlign')) style.position = value(node, 'vertAlign');
  return style;
}

function paragraphStyle(node, base) {
  if (!node) return base;
  const result = { ...base };
  const indent = child(node, 'ind'), spacing = child(node, 'spacing'), list = child(node, 'numPr');
  if (child(node, 'tabs')) {
    result.tabs = nodes(child(node, 'tabs'), 'tab').filter(stop => attr(stop) !== 'clear')
      .map(stop => ({ align: attr(stop), position: numeric(attr(stop, 'pos')) / 20 }))
      .sort((a, b) => a.position - b.position);
  }
  if (value(node, 'jc')) result.align = value(node, 'jc');
  for (const key of ['keepNext', 'keepLines', 'pageBreakBefore']) {
    if (child(node, key)) result[key] = enabled(child(node, key));
  }
  for (const key of ['left', 'right', 'firstLine', 'hanging', 'start', 'end']) {
    if (attr(indent, key) == null) continue;
    const n = numeric(attr(indent, key)) / 20;
    const property = ({ start: 'left', end: 'right', firstLine: 'first', hanging: 'first' })[key] || key;
    result[property] = key === 'hanging' ? -n : n;
  }
  for (const key of ['before', 'after', 'line']) {
    if (attr(spacing, key) != null) result[key] = bounded(numeric(attr(spacing, key)) / 20, 0, 360);
  }
  if (attr(spacing, 'lineRule')) result.rule = attr(spacing, 'lineRule');
  if (value(list, 'numId')) result.list = value(list, 'numId');
  if (value(list, 'ilvl')) result.level = bounded(Math.floor(numeric(value(list, 'ilvl'))), 0, 8);
  return result;
}

function stylesheet(xml, ctx) {
  const map = new Map(), defaults = inside(xml, 'docDefaults');
  let normal;
  for (const style of nodes(xml?.documentElement, 'style')) {
    const name = attr(style, 'styleId');
    if (name) map.set(name, style);
    if (attr(style, 'type') === 'paragraph' && ['1', 'true'].includes(attr(style, 'default'))) normal = name;
  }
  const font = runStyle(inside(defaults, 'rPr'), { size: 11, family: 'sans', ink: '000000', scale: 1 });
  const format = paragraphStyle(inside(defaults, 'pPr'), { before: 0, after: 0, align: 'left' });
  function chain(name) {
    const result = [];
    while (name && map.has(name)) {
      const style = map.get(name);
      if (result.length >= 24 || result.includes(style)) { ctx.warn('Alcuni stili Word sono incompleti.'); break; }
      result.unshift(style);
      name = value(style, 'basedOn');
    }
    return result;
  }
  return {
    paragraph(p) {
      const properties = child(p, 'pPr');
      const name = value(properties, 'pStyle') || normal;
      let text = font, layout = format;
      const level = /^(?:heading|titolo)\s?([1-9])$/i.exec(name);
      if (level && !map.has(name)) {
        text = { ...text, size: Math.max(12, 23 - Number(level[1]) * 3), bold: true };
        layout = { ...layout, before: 8, after: 4, keepNext: true };
      }
      for (const style of chain(name)) {
        layout = paragraphStyle(child(style, 'pPr'), layout);
        text = runStyle(child(style, 'rPr'), text);
      }
      return { name, layout: { ...paragraphStyle(properties, layout) }, text: runStyle(child(properties, 'rPr'), text) };
    },
    run(r, base) {
      const properties = child(r, 'rPr');
      for (const style of chain(value(properties, 'rStyle'))) base = runStyle(child(style, 'rPr'), base);
      return runStyle(properties, base);
    },
  };
}

function listLabels(xml, ctx) {
  const root = xml?.documentElement;
  const abstracts = new Map(nodes(root, 'abstractNum').map(n => [attr(n, 'abstractNumId'), n]));
  const lists = new Map(nodes(root, 'num').map(n => [attr(n, 'numId'), n]));
  const counts = new Map();
  function label(n, fmt) {
    if (fmt === 'lowerLetter' || fmt === 'upperLetter') {
      let text = '';
      while (n > 0) { n--; text = String.fromCharCode(65 + n % 26) + text; n = Math.floor(n / 26); }
      return fmt === 'lowerLetter' ? text.toLowerCase() : text;
    }
    if (fmt === 'decimalZero') return String(n).padStart(2, '0');
    if (fmt && fmt !== 'decimal') ctx.warn('Alcune numerazioni sono state convertite in cifre.');
    return String(n);
  }
  return (name, p) => {
    if (p.list === '0') return null;
    const fallback = /^(?:ListBullet|ListNumber)/i.test(name);
    if (!p.list && !fallback) return null;
    const id = p.list || name, level = p.level || 0;
    const num = lists.get(id), definition = abstracts.get(value(num, 'abstractNumId'));
    const find = (node, tag, index) => nodes(node, tag).find(l => Number(attr(l, 'ilvl')) === index);
    const override = find(num, 'lvlOverride', level);
    const lvl = child(override, 'lvl') || find(definition, 'lvl', level);
    const counters = counts.get(id) || [];
    counters.length = level + 1;
    counters[level] = (counters[level] ?? (numeric(value(override, 'startOverride') || value(lvl, 'start'), 1) - 1)) + 1;
    counts.set(id, counters);
    const fmt = value(lvl, 'numFmt') || (/bullet/i.test(name) ? 'bullet' : 'decimal');
    const pattern = (value(lvl, 'lvlText') || '%' + (level + 1) + '.').slice(0, 120);
    const marker = fmt === 'bullet' ? '•' : fmt === 'none' ? '' : pattern.replace(/%([1-9])/g, (_, digit) => {
      const i = Number(digit) - 1;
      return label(counters[i] || 1, i === level ? fmt : value(find(definition, 'lvl', i), 'numFmt'));
    });
    const indent = paragraphStyle(child(lvl, 'pPr'), { left: 18 * (level + 1), first: -15 });
    return { marker, left: indent.left, first: indent.first };
  };
}

function paper(section, ctx) {
  const size = child(section, 'pgSz'), margin = child(section, 'pgMar');
  let width = bounded(numeric(attr(size, 'w'), 11906) / 20, 72, 1584);
  let height = bounded(numeric(attr(size, 'h'), 16838) / 20, 72, 1584);
  if (attr(size, 'orient') === 'landscape' && height > width) [width, height] = [height, width];
  if (numeric(attr(child(section, 'cols'), 'num'), 1) > 1) ctx.warn('Colonne del testo riunite in una sola colonna.');
  if (value(section, 'type') && value(section, 'type') !== 'nextPage') ctx.warn('Le sezioni Word iniziano su nuove pagine.');
  const edge = (side, extent) => bounded(numeric(attr(margin, side), 1440) / 20, 0, (extent - 36) / 2);
  const top = edge('top', height), bottom = height - edge('bottom', height);
  const left = edge('left', width), right = width - edge('right', width);
  return { width, height, left, top, right, bottom, inner: right - left };
}

function* visible(node, tags, ctx, depth = 0) {
  if (depth > 32) throw excessive();
  for (const item of node.children) {
    const type = item.localName;
    if (tags.includes(type)) yield item;
    else if (['sdt', 'sdtContent', 'hyperlink', 'smartTag', 'customXml', 'ins', 'moveTo', 'fldSimple'].includes(type)) {
      if (type === 'fldSimple') ctx.warn('Campi Word riportati senza aggiornare i valori.');
      yield* visible(item, tags, ctx, depth + 1);
    } else if (type === 'AlternateContent') {
      const branch = child(item, 'Choice') || child(item, 'Fallback');
      if (branch) yield* visible(branch, tags, ctx, depth + 1);
    } else if (['altChunk', 'object', 'pict', 'oMath', 'oMathPara', 'sym', 'commentReference', 'footnoteReference', 'endnoteReference'].includes(type)) {
      ctx.warn('Alcuni oggetti, note o formule Word non sono inclusi.');
    }
  }
}

function typography(ctx) {
  const lib = window.PDFLib;
  const metrics = new Map(), references = new WeakMap();
  // Tj emits glyph advances without kerning. Use the same widths both for
  // line breaks and for the origin of the next formatted span.
  function width(text, style) {
    const font = ctx.font(style.bold, style.italic, style.family);
    if (!metrics.has(font)) metrics.set(font, new Map());
    const sizes = metrics.get(font);
    let advance = 0;
    for (const char of text) {
      if (!sizes.has(char)) sizes.set(char, font.widthOfTextAtSize(char, 1));
      advance += sizes.get(char);
    }
    return advance * style.size * style.scale;
  }
  function print(page, text, style, x, y, angle = 0, stretch = 1) {
    if (!text) return;
    const font = ctx.font(style.bold, style.italic, style.family);
    if (!references.has(page)) references.set(page, new Map());
    const refs = references.get(page);
    if (!refs.has(font)) refs.set(font, page.node.newFontDictionary(font.name, font.ref));
    const r = angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const ratio = style.scale * stretch, baseline = page.getHeight() - y;
    const ink = rgb(style.ink);
    const length = width(text, style) * stretch;
    if (style.background) page.drawRectangle({
      x: x - s * style.size * .18, y: baseline - c * style.size * .18,
      width: length, height: style.size, rotate: lib.degrees(-angle), color: lib.rgb(...rgb(style.background)),
    });
    page.pushOperators(lib.pushGraphicsState(), lib.beginText(), lib.setFillingRgbColor(...ink),
      lib.setFontAndSize(refs.get(font), style.size), lib.setTextMatrix(c * ratio, -s * ratio, s, c, x, baseline),
      lib.showText(font.encodeText(text)), lib.endText(), lib.popGraphicsState());
    for (const offset of [style.underline && .12, style.strike && -.29]) {
      if (!offset) continue;
      const start = { x: x - s * offset * style.size, y: baseline - c * offset * style.size };
      page.drawLine({ start, end: { x: start.x + c * length, y: start.y - s * length },
        thickness: Math.max(.4, style.size / 18), color: lib.rgb(...ink) });
    }
  }
  return { width, print };
}

function wrap(spans, extent, format, font, marker, measure, nowrap) {
  const left = bounded(format.left || 0, 0, extent * .8);
  const right = bounded(format.right || 0, 0, (extent - left) * .8);
  const first = bounded(left + (format.first || 0), 0, extent * .9);
  const lines = [];
  let x = marker ? left : first, used = 0, chunks = [], spaces = '', gapStyle;
  const available = () => Math.max(1, extent - right - x);
  function commit(last = false) {
    let ascent = 0, descent = 0;
    const items = [];
    for (const chunk of chunks) {
      const size = chunk.style?.size || 0;
      ascent = Math.max(ascent, chunk.image ? chunk.height : .8 * size - (chunk.shift || 0));
      descent = Math.max(descent, .2 * size + (chunk.shift || 0));
    }
    if (!chunks.length) { ascent = font.size * .8; descent = font.size * .2; }
    const natural = ascent + descent;
    const height = format.rule === 'exact' || format.rule === 'atLeast'
      ? Math.max(natural, format.line || 0) : natural * 1.15 * Math.max(.9, (format.line || 12) / 12);
    const extra = Math.max(0, available() - used);
    let cursor = x + (format.align === 'center' ? extra / 2 : ['right', 'end'].includes(format.align) ? extra : 0);
    const justify = !last && format.align === 'both';
    const gaps = justify ? chunks.filter(chunk => chunk.space).length : 0;
    for (const chunk of chunks) {
      const previous = items.at(-1);
      if (!gaps && previous?.style && previous.style === chunk.style && previous.shift === chunk.shift) {
        previous.text += chunk.text;
        previous.width += chunk.width;
      } else items.push({ ...chunk, x: cursor });
      cursor += chunk.width + (chunk.space && gaps ? extra / gaps : 0);
    }
    if (!lines.length && marker) items.unshift({ ...marker, x: Math.max(0, Math.min(first, left - marker.width - 3)) });
    lines.push({ items, height, baseline: ascent + (height - natural) / 2 });
    chunks = [];
    used = 0;
    spaces = '';
    x = left;
  }
  function add(item) {
    const gap = spaces && used ? measure(spaces, gapStyle) : 0;
    if (!nowrap && used && used + gap + item.width > available() + .001) commit();
    if (spaces && used) {
      chunks.push({ text: spaces, style: gapStyle, space: true, width: gap, shift: 0 });
      used += gap;
    }
    spaces = '';
    chunks.push(item);
    used += item.width;
  }
  for (const [i, span] of spans.entries()) {
    if (span.break) {
      if (chunks.length || span.break !== 'page') commit(true);
      if (span.break === 'page') lines.push({ page: true });
    } else if (span.tab) {
      const stop = span.tab === 'next' && format.tabs?.find(s => s.position > x + used + 1);
      const align = stop?.align || span.tab;
      const target = Math.min(extent, stop?.position ?? (align === 'center' ? extent / 2 : extent));
      let following = 0;
      for (let j = i + 1; j < spans.length && !spans[j].break && !spans[j].tab; j++) {
        following += spans[j].image ? spans[j].width : measure(spans[j].text, spans[j].style);
      }
      const anchor = align === 'center' ? following / 2 : align === 'right' ? following : 0;
      const gap = stop || span.tab !== 'next' ? target - anchor - x - used : 12;
      if (gap > 0) add({ width: gap, text: '' });
      else if (used) commit();
    } else if (span.image) add(span);
    else {
      const { style, shift } = span;
      for (const match of span.text.matchAll(/ +|[^ ]+/g)) {
        const text = match[0];
        if (text[0] === ' ') { spaces += text; gapStyle = style; continue; }
        const width = measure(text, style);
        if (nowrap || width <= available()) add({ text, width, style, shift });
        else {
          if (used) commit();
          for (const char of text) add({ text: char, width: measure(char, style), style, shift });
        }
      }
    }
  }
  if (chunks.length || !lines.length) commit(true);
  const real = lines.filter(line => !line.page);
  if (real.length) {
    real[0].baseline += format.before;
    real[0].height += format.before;
    real.at(-1).height += format.after;
  }
  return lines;
}

function drawImage(page, item, x, y) {
  const { image, width, height, angle } = item;
  const theta = angle * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
  page.drawImage(image, {
    x: x + (1 - c) * width / 2 - s * height / 2,
    y: page.getHeight() - y - (1 + c) * height / 2 + s * width / 2,
    width, height, rotate: window.PDFLib.degrees(-angle),
  });
}

function drawLine(page, line, left, top, print) {
  for (const item of line.items) {
    const x = left + item.x, y = top + line.baseline + (item.shift || 0);
    if (item.image) drawImage(page, item, x, y - item.height);
    else print(page, item.text, item.style, x, y);
  }
}

function drawAnchor(page, item, sheet, top, print, ctx) {
  function origin(axis, horizontal) {
    const relative = attr(axis, 'relativeFrom');
    const base = relative === 'page' ? 0 : horizontal ? sheet.left :
      ['paragraph', 'line'].includes(relative) ? top : sheet.top;
    const end = relative === 'page' ? (horizontal ? sheet.width : sheet.height) : (horizontal ? sheet.right : sheet.bottom);
    const align = child(axis, 'align')?.textContent;
    const space = end - base - (horizontal ? item.width : item.height);
    if (align === 'center') return base + space / 2;
    if (align === 'right' || align === 'bottom') return base + space;
    return base + bounded(numeric(child(axis, 'posOffset')?.textContent) / 12700, -3200, 3200);
  }
  const left = origin(item.horizontal, true), y = origin(item.vertical, false);
  if (item.image) return drawImage(page, item, left, y);
  const r = item.angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const cx = left + item.width / 2, cy = y + item.height / 2;
  let cursor = 0;
  for (const line of item.lines) {
    for (const part of line.items) {
      if (!part.style) continue;
      const dx = item.insetX + part.x - item.width / 2;
      let dy = item.insetY + cursor + line.baseline + (part.shift || 0) - item.height / 2;
      let stretch = 1;
      // Inverse of office-docx.mjs. Its single-run shapes have a quarter-em
      // of extra width and an 0.18 em offset above the actual top of the ink.
      if (item.delta && item.lines.length === 1 && line.items.length === 1 && part.width) {
        const { size, bold, italic, family } = part.style;
        dy = .18 * size + ctx.font(bold, italic, family).heightAtSize(size, { descender: false }) - item.height / 2;
        stretch = bounded((item.width - size * .25) / part.width, .01, 8);
      }
      print(page, part.text, part.style, cx + c * dx - s * dy, cy + s * dx + c * dy, item.angle, stretch);
    }
    cursor += line.height;
  }
}

function paragraphs(ctx, styles, label, relationships, measure, band = false) {
  let characters = 0, drawings = 0;
  async function picture(drawing, extent, maxHeight, nested) {
    const anchor = child(drawing, 'anchor');
    const box = anchor || child(drawing, 'inline');
    if (!box || nested) { ctx.warn('Alcuni disegni Word complessi non sono inclusi.'); return null; }
    const meta = child(box, 'docPr');
    if ([box, meta, inside(box, 'cNvPr')].some(node => ['true', '1', 'on'].includes(attr(node, 'hidden')))) return null;
    if (++drawings > 10000) throw excessive();
    const size = child(box, 'extent');
    const item = {
      width: bounded(numeric(attr(size, 'cx')) / 12700, 0, 3200),
      height: bounded(numeric(attr(size, 'cy')) / 12700, 0, 3200),
      angle: numeric(attr(inside(box, 'xfrm'), 'rot')) / 60000 % 360,
      horizontal: child(box, 'positionH'), vertical: child(box, 'positionV'),
      anchored: !!anchor,
    };
    if (anchor && !child(anchor, 'wrapNone')) ctx.warn('Il testo attorno alle immagini può avere una disposizione diversa.');
    const content = inside(box, 'txbxContent');
    if (content && anchor) {
      const body = inside(box, 'bodyPr');
      item.insetX = numeric(attr(body, 'lIns'), 91440) / 12700;
      item.insetY = numeric(attr(body, 'tIns'), 45720) / 12700;
      item.delta = /^Testo \d+$/.test(attr(meta, 'name')) && attr(body, 'wrap') === 'none' && !item.insetX && !item.insetY;
      if (!item.delta) ctx.warn('Caselle di testo posizionate con margini e forme semplificati.');
      item.lines = [];
      for (const p of visible(content, ['p'], ctx)) {
        const layout = await paragraph(p, Math.max(12, item.width - 2 * item.insetX), item.height, true, attr(body, 'wrap') === 'none');
        for (const line of layout.lines) if (!line.page) item.lines.push(line);
      }
      return item;
    }
    const blip = inside(box, 'blip');
    const target = relationships.get(attr(blip, 'embed'));
    if (!target) { ctx.warn('Un’immagine collegata, una forma o un grafico non è stato incluso.'); return null; }
    const crop = inside(box, 'srcRect');
    if (crop && ['l', 'r', 't', 'b'].some(edge => !/^0+(?:\.0+)?%?$/.test(attr(crop, edge) || '0'))) {
      // Avoid exposing areas that were deliberately cropped out in Word.
      ctx.warn('Alcune immagini ritagliate sono state omesse per non mostrare le parti nascoste.');
      return null;
    }
    item.image = await ctx.image(target);
    if (!item.image) return null;
    item.width ||= item.image.width * .75;
    item.height ||= item.image.height * .75;
    if (band && anchor) {
      ctx.warn('Immagini mobili in intestazioni e piè di pagina allineate al testo.');
      item.anchored = false;
    }
    if (!item.anchored) {
      const scale = Math.min(1, extent / item.width, maxHeight / (item.height * 1.15));
      item.width *= scale;
      item.height *= scale;
    }
    return item;
  }

  async function paragraph(p, extent, maxHeight, nested = false, nowrap = false) {
    const { name, layout, text } = styles.paragraph(p);
    const spans = [], anchors = [];
    let hidden = false, length = 0;
    const field = [];
    for (const r of visible(p, ['r'], ctx)) {
      let style = styles.run(r, text);
      const suppress = style.hidden || style.webHidden || style.specHidden;
      const shift = style.position === 'superscript' ? -.32 * style.size :
        style.position === 'subscript' ? .18 * style.size : 0;
      if (shift) style = { ...style, size: style.size * .7 };
      for (const token of visible(r, ['t', 'br', 'cr', 'tab', 'ptab', 'noBreakHyphen', 'drawing', 'fldChar', 'instrText'], ctx)) {
        if (token.localName === 'fldChar') {
          const type = attr(token, 'fldCharType');
          if (type === 'begin') field.push(false);
          if (type === 'separate' && field.length) field[field.length - 1] = true;
          if (type === 'end') field.pop();
          ctx.warn('Campi Word riportati senza aggiornare i valori.');
          continue;
        }
        if (suppress || field.includes(false)) { hidden = true; continue; }
        if (token.localName === 'instrText') continue;
        if (token.localName === 'drawing') {
          const drawing = await picture(token, extent, maxHeight, nested);
          if (drawing) (drawing.anchored ? anchors : spans).push(drawing);
        } else if (band && ['tab', 'ptab'].includes(token.localName)) {
          spans.push({ tab: attr(token, 'alignment') || 'next' });
        } else if (['br', 'cr'].includes(token.localName)) {
          spans.push({ break: attr(token, 'type') === 'page' ? 'page' : 'line' });
        } else {
          const raw = ['tab', 'ptab'].includes(token.localName) ? '    ' : token.localName === 'noBreakHyphen' ? '-' : token.textContent;
          characters += raw.length;
          length += raw.length;
          if (length > 100000 || characters > 1000000) throw excessive();
          spans.push({ text: ctx.clean(raw), style, shift });
        }
      }
    }
    const list = spans.length && label(name, layout);
    let marker;
    if (list) {
      const value = ctx.clean(list.marker);
      marker = { text: value, style: text, width: measure(value, text) };
      layout.left = Math.max(layout.left ?? list.left, marker.width + 5);
      layout.first ??= list.first;
    }
    const lines = !spans.length && (hidden || anchors.length) ? [] : wrap(spans, extent, layout, text, marker, measure, nowrap);
    return { lines, anchors, layout };
  }
  return paragraph;
}

async function table(tbl, flow, paragraph, print, ctx, fraction) {
  const { sheet } = flow;
  const props = child(tbl, 'tblPr');
  const specified = child(props, 'tblW'), desired = numeric(attr(specified, 'w'));
  const width = desired > 0 ? bounded(attr(specified, 'type') === 'pct' ? sheet.inner * desired / 5000 : desired / 20,
    24, sheet.inner) : sheet.inner;
  const offset = value(props, 'jc') === 'center' ? (sheet.inner - width) / 2 :
    value(props, 'jc') === 'right' ? sheet.inner - width : 0;
  const rows = [...visible(tbl, ['tr'], ctx)].filter(row => {
    const options = child(row, 'trPr');
    return !child(options, 'del') && !enabled(child(options, 'hidden'));
  });
  if (!rows.length) return;
  const span = cell => bounded(Math.floor(numeric(value(child(cell, 'tcPr'), 'gridSpan'), 1)), 1, 128);
  const grid = nodes(child(tbl, 'tblGrid'), 'gridCol').map(el => Math.max(1, numeric(attr(el, 'w'), 1)));
  const explicitGrid = grid.length > 0;
  if (!grid.length) {
    for (const cell of nodes(rows[0], 'tc')) {
      const count = span(cell);
      if (grid.length + count > 128) throw excessive();
      const preferred = numeric(attr(child(child(cell, 'tcPr'), 'tcW'), 'w'), 1);
      for (let i = 0; i < count; i++) grid.push(Math.max(1, preferred / count));
    }
  }
  if (grid.length > 128) throw excessive();
  const sum = grid.reduce((n, size) => n + size, 0);
  const widths = grid.map(weight => weight / sum * width);
  const lib = window.PDFLib;
  const padding = 4;
  async function prepare(row) {
    await ctx.tick('Impaginazione tabella Word…', fraction);
    const properties = child(row, 'trPr');
    const height = child(properties, 'trHeight');
    const minimum = attr(height, 'hRule') === 'auto' ? 0 : bounded(numeric(attr(height)) / 20, 0, sheet.height);
    const cells = [];
    // Omitted leading cells still occupy their columns in the table grid.
    let col = explicitGrid ? bounded(Math.floor(numeric(value(properties, 'gridBefore'))), 0, widths.length) : 0;
    let x = sheet.left + offset + widths.slice(0, col).reduce((a, b) => a + b, 0), breakBefore = false;
    for (const cell of visible(row, ['tc'], ctx)) {
      const options = child(cell, 'tcPr');
      if (child(options, 'cellDel')) continue;
      if (child(options, 'vMerge') || child(cell, 'tbl')) ctx.warn('Unioni verticali e tabelle annidate non sono riprodotte integralmente.');
      const count = span(cell);
      if (col + count > widths.length) throw Error('La griglia di una tabella Word non è supportata.');
      const size = widths.slice(col, col + count).reduce((a, b) => a + b, 0);
      const lines = [];
      for (const p of visible(cell, ['p'], ctx)) {
        const block = await paragraph(p, Math.max(4, size - 2 * padding), sheet.bottom - sheet.top - 2 * padding);
        // A table style inherited from a heading can set this flag in every
        // cell. Word honours it before the table, not before each later row.
        if (row === rows[0] && !cells.length && !lines.length) breakBefore = block.layout.pageBreakBefore;
        if (block.anchors.length || block.lines.some(line => line.page)) ctx.warn('Oggetti mobili e interruzioni nelle tabelle possono mancare.');
        for (const line of block.lines) if (!line.page) lines.push(line);
      }
      const fill = color(attr(child(options, 'shd'), 'fill'));
      cells.push({ x, width: size, fill, lines, align: value(options, 'vAlign'),
        content: lines.reduce((h, line) => h + line.height, 0) });
      col += count;
      x += size;
    }
    if (!cells.length) return;
    const natural = Math.max(10, ...cells.map(cell => cell.content)) + 2 * padding;
    if (attr(height, 'hRule') === 'exact' && natural > minimum) {
      ctx.warn('Alcune righe ad altezza fissa sono state ampliate per mostrare tutto il testo.');
    }
    return { cells, height: Math.max(natural, minimum), natural, breakBefore, keep: enabled(child(properties, 'cantSplit')) };
  }

  function draw({ cells, height }) {
    for (const cell of cells) {
      flow.page.drawRectangle({
        x: cell.x, y: sheet.height - flow.y - height, width: cell.width, height,
        color: lib.rgb(...rgb(cell.fill || 'FFFFFF')), borderWidth: .5, borderColor: lib.rgb(.72, .75, .79),
      });
      const gap = height - 2 * padding - cell.content;
      let y = flow.y + padding + (cell.align === 'bottom' ? gap : cell.align === 'center' ? gap / 2 : 0);
      for (const line of cell.lines) {
        drawLine(flow.page, line, cell.x + padding, y, print);
        y += line.height;
      }
    }
    flow.y += height;
    flow.used = true;
  }

  // Only consecutive marked rows at the start of a table are titles.
  // Measure them once, so repeating them cannot advance list numbering.
  const firstBody = rows.findIndex(row => !enabled(child(child(row, 'trPr'), 'tblHeader')));
  const titles = [];
  let titleHeight = 0, titleCost = 0;
  const warning = 'Non c’è spazio per ripetere tutte le intestazioni della tabella Word.';
  async function next(required, repeat) {
    await flow.next();
    if (!repeat || !titles.length) return;
    if (flow.y + titleHeight + required > sheet.bottom) return ctx.warn(warning);
    flow.repeated = (flow.repeated || 0) + titleCost;
    if (flow.repeated > 1000000) throw excessive();
    for (const title of titles) draw(title);
  }

  async function place(row, repeat) {
    const { cells, height } = row;
    const firstLine = () => Math.max(10, ...cells.map(c => c.lines[c.index ?? 0]?.height || 0)) + 2 * padding;
    const capacity = sheet.bottom - sheet.top;
    // Don't leave the title block alone on a page when the first row
    // is itself longer than the available space below repeating titles.
    const split = repeat && titles.length && row.natural + titleHeight > capacity && (!row.keep || height > capacity);
    const required = split ? firstLine() : height;
    if (flow.used && (row.breakBefore || flow.y + required > sheet.bottom)) await next(required, repeat);
    if (flow.y + height <= sheet.bottom) return draw(row);
    // A row higher than the printable page continues line by line.
    for (const cell of cells) cell.index = 0;
    do {
      const available = sheet.bottom - flow.y - 2 * padding;
      const pieces = cells.map(cell => {
        const from = cell.index;
        let total = 0;
        while (cell.index < cell.lines.length) {
          const line = cell.lines[cell.index];
          if (total && total + line.height > available) break;
          total += line.height;
          cell.index++;
        }
        return { ...cell, content: total, lines: cell.lines.slice(from, cell.index) };
      });
      draw({ cells: pieces, height: Math.max(10, ...pieces.map(c => c.content)) + 2 * padding });
      if (cells.every(cell => cell.index === cell.lines.length)) break;
      await next(firstLine(), repeat);
    } while (true);
  }

  // Keep the first data row with the titles when it fits. A page can
  // reserve different margins for its own document header and footer.
  const count = firstBody > 0 && firstBody * 18 <= sheet.height ? firstBody : 0;
  if (firstBody > count) ctx.warn(warning);
  for (const [i, source] of rows.entries()) {
    const row = await prepare(source);
    if (i < count) {
      if (!row) continue;
      titles.push(row);
      titleHeight += row.height;
      for (const cell of row.cells) {
        titleCost += 16;
        for (const line of cell.lines) {
          for (const item of line.items) titleCost += 16 + (item.text?.length || 0);
        }
      }
      continue;
    }
    if (i === count && titles.length) {
      if (flow.used && flow.y + titleHeight + (row?.height || 0) > sheet.bottom) await flow.next();
      for (const title of titles) await place(title, false);
    }
    if (row) await place(row, true);
  }
}

// Measure headers with the body renderer, including inline logos and tables.
// The temporary page records drawing commands rather than appending PDF pages.
function bandLayout(ctx, styles, measure, print) {
  return async (root, relationships, original) => {
    const sheet = { ...original, top: 0, bottom: 1e9 };
    const paragraph = paragraphs(ctx, styles, () => null, relationships, measure, true);
    const commands = [];
    const surface = {
      getHeight: () => 0,
      drawImage(image, opts) {
        commands.push((page, top) => page.drawImage(image, { ...opts, y: page.getHeight() - top + opts.y }));
      },
      drawRectangle(opts) {
        commands.push((page, top) => page.drawRectangle({ ...opts, y: page.getHeight() - top + opts.y }));
      },
    };
    const record = (_, text, style, x, y) => commands.push((page, top) => print(page, text, style, x, top + y));
    const flow = { sheet, page: surface, used: false, y: 0, next() { ctx.warn('Interruzioni nelle intestazioni ignorate.'); } };
    for (const block of visible(root, ['p', 'tbl'], ctx)) {
      if (block.localName === 'tbl') {
        await table(block, flow, paragraph, record, { ...ctx, tick: () => ctx.signal.throwIfAborted() }, 0);
      } else {
        const { lines, anchors } = await paragraph(block, sheet.inner, sheet.height * .35);
        if (anchors.length) {
          ctx.warn('Caselle di testo nelle intestazioni riportate nel flusso.');
          for (const item of anchors) lines.push(...item.lines);
        }
        for (const line of lines) {
          if (line.page) continue;
          drawLine(surface, line, sheet.left, flow.y, record);
          flow.y += line.height;
        }
      }
      if (flow.y > sheet.height) break;
    }
    return {
      height: commands.length ? flow.y : 0,
      draw(page, top) { for (const command of commands) command(page, top); },
    };
  };
}

export async function renderDocx(ctx) {
  const xml = await ctx.xml(ctx.main, true);
  const body = child(xml.documentElement, 'body');
  if (!body) throw Error('Non trovo il corpo del documento Word.');
  if (inside(body, 't')) ctx.warn('I caratteri sono sostituiti con quelli PDF. Dimensioni e ritorni a capo possono cambiare.');
  if (inside(body, 'ins') || inside(body, 'del') || inside(body, 'moveFrom')) {
    ctx.warn('Revisioni Word applicate al testo. Le eliminazioni e i commenti non sono visibili.');
  }
  if (inside(body, 'tab')) ctx.warn('Le tabulazioni sono approssimate con spazi.');
  const styles = stylesheet(await ctx.xml('word/styles.xml'), ctx);
  const label = listLabels(await ctx.xml('word/numbering.xml'), ctx);
  const { width, print } = typography(ctx);
  const relationships = await ctx.rels(ctx.main);
  const paragraph = paragraphs(ctx, styles, label, relationships, width);
  const headers = await createHeaders(ctx, relationships, bandLayout(ctx, styles, width, print),
    { attr, child, nodes, enabled, visible });
  const blocks = [...visible(body, ['p', 'tbl', 'sectPr'], ctx)];
  // In Word a section describes all preceding paragraphs up to the previous
  // section boundary. Assign dimensions before wrapping any text.
  let index = 0;
  while (index < blocks.length) {
    let end = index, section;
    while (end < blocks.length && !section) {
      const block = blocks[end++];
      section = block.localName === 'sectPr' ? block : child(child(block, 'pPr'), 'sectPr');
    }
    const sheet = paper(section, ctx);
    const reserve = headers.section(section, sheet);
    const flow = {
      sheet, page: null, used: false, y: sheet.top,
      async next() {
        ctx.signal.throwIfAborted();
        this.page = ctx.page(sheet.width, sheet.height);
        await reserve(this.page);
        this.used = false;
        this.y = sheet.top;
      },
    };
    for (; index < end; index++) {
      const block = blocks[index];
      if (block.localName === 'sectPr') continue;
      const fraction = index / blocks.length;
      await ctx.tick('Impaginazione del documento Word…', fraction);
      if (!flow.page) await flow.next();
      if (block.localName === 'tbl') {
        await table(block, flow, paragraph, print, ctx, fraction);
        continue;
      }
      const { lines, anchors, layout } = await paragraph(block, sheet.inner, sheet.bottom - sheet.top);
      const height = layout.keepLines ? lines.reduce((n, line) => n + (line.height || 0), 0) : lines[0]?.height || 0;
      const needed = height + (layout.keepNext ? 15 : 0);
      if (flow.used && (layout.pageBreakBefore || (needed <= sheet.bottom - sheet.top && flow.y + needed > sheet.bottom))) {
        await flow.next();
        if (lines[0]?.items && layout.before) {
          lines[0].height -= layout.before;
          lines[0].baseline -= layout.before;
        }
      }
      for (const anchor of anchors) drawAnchor(flow.page, anchor, sheet, flow.y, print, ctx);
      if (anchors.length) flow.used = true;
      for (const line of lines) {
        if (line.page) { await flow.next(); continue; }
        if (flow.used && flow.y + line.height > sheet.bottom + .01) await flow.next();
        if (line.height > sheet.bottom - sheet.top) ctx.warn('Alcune righe sono più alte dello spazio disponibile.');
        drawLine(flow.page, line, sheet.left, flow.y, print);
        flow.y += line.height;
        flow.used = true;
      }
    }
  }
  await headers.finish();
  await ctx.tick('Documento Word impaginato', 1);
}
