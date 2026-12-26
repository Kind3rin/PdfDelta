// Word keeps each header and footer in its own XML part with its own image
// relationships. Only read the variant selected for an actual output page.
const referenceWarning = 'Intestazioni o piè di pagina mancanti o collegati a risorse esterne.';
const layoutWarning = 'Intestazioni o piè di pagina troppo grandi sono stati omessi per non coprire il testo.';

function formatted(number, format, warn) {
  if (!format || format === 'decimal' || format === 'ARABIC') return String(number);
  if (format === 'decimalZero') return String(number).padStart(2, '0');
  if (number > 0 && ['upperLetter', 'lowerLetter', 'ALPHABETIC', 'alphabetic'].includes(format)) {
    let value = '';
    while (number) {
      number--;
      value = String.fromCharCode(65 + number % 26) + value;
      number = Math.floor(number / 26);
    }
    return ['upperLetter', 'ALPHABETIC'].includes(format) ? value : value.toLowerCase();
  }
  if (number > 0 && number <= 3999 && ['upperRoman', 'lowerRoman', 'ROMAN', 'roman'].includes(format)) {
    let value = '';
    for (const [amount, code] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
      [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) {
      while (number >= amount) { number -= amount; value += code; }
    }
    return ['upperRoman', 'ROMAN'].includes(format) ? value : value.toLowerCase();
  }
  warn('Alcune numerazioni di pagina Word sono state convertite in cifre.');
  return String(number);
}

// Evaluate only these numeric fields. Never interpret links, macros, formulae
// or arbitrary Word instructions. Other fields retain their visible result.
function counter(instruction, page, ctx) {
  const command = /^\s*(PAGE|NUMPAGES|SECTIONPAGES|SECTION)\s*(?:\\|$)/i.exec(instruction);
  if (!command) return null;
  const key = command[1].toUpperCase();
  const override = /\\\*\s+(ROMAN|roman|ARABIC|ALPHABETIC|alphabetic)\b/.exec(instruction)?.[1];
  if (key === 'NUMPAGES' || key === 'SECTIONPAGES') page.needsCount = true;
  const number = key === 'PAGE' ? page.number : key === 'SECTION' ? page.section :
    key === 'NUMPAGES' ? page.total : page.sectionPages;
  return formatted(number, override || (key === 'PAGE' ? page.format : 'decimal'), ctx.warn);
}

// Work on a private clone. Preserve the result run (including hidden and
// character styles) and remove only the cached result of a recognised field.
function fillCounters(root, page, ctx, { attr, child, visible }) {
  const text = (node, value) => {
    const t = root.ownerDocument.createElementNS(root.namespaceURI, 'w:t');
    t.textContent = value;
    node.replaceWith(t);
  };
  for (const p of root.getElementsByTagNameNS('*', 'p')) {
    let current, depth = 0;
    for (const run of [...visible(p, ['r', 'fldSimple'], ctx)]) {
      if (run.localName === 'fldSimple') {
        if (depth || ['true', '1'].includes(attr(run, 'fldLock'))) continue;
        const value = counter(attr(run, 'instr') || '', page, ctx);
        if (value == null) continue;
        const raw = [...visible(run, ['r'], ctx)][0];
        if (!raw && run.children.length) { run.remove(); continue; }
        const replacement = root.ownerDocument.createElementNS(root.namespaceURI, 'w:r');
        const style = child(raw, 'rPr');
        if (style) replacement.append(style.cloneNode(true));
        const t = root.ownerDocument.createElementNS(root.namespaceURI, 'w:t');
        t.textContent = value;
        replacement.append(t);
        run.replaceWith(replacement);
        continue;
      }
      for (const node of [...run.children]) {
        if (node.localName === 'pgNum') { text(node, counter('PAGE', page, ctx)); continue; }
        const kind = node.localName === 'fldChar' && attr(node, 'fldCharType');
        if (kind === 'begin') {
          if (depth++ || ['true', '1'].includes(attr(node, 'fldLock'))) current = null;
          else current = { code: '', nodes: [], cached: false };
        }
        if (current && node.localName !== 'rPr') {
          current.nodes.push(node);
          if (kind === 'separate') current.cached = true;
          else if (node.localName === 'instrText' && !current.cached) current.code += node.textContent;
          else if (current.cached && node.localName === 't') current.slot ||= node;
          if (kind === 'end') {
            const value = counter(current.code, page, ctx);
            if (value != null) {
              const slot = current.slot || node;
              for (const token of current.nodes) {
                if (token === slot) text(token, value);
                else token.remove();
              }
            }
            current = null;
          }
        }
        if (kind === 'end' && depth) depth--;
      }
    }
  }
}

export async function createHeaders(ctx, relationships, layout, dom) {
  const { child, nodes, attr, enabled } = dom;
  const settings = await ctx.xml('word/settings.xml');
  const distinguishEven = enabled(child(settings?.documentElement, 'evenAndOddHeaders'));
  const parts = { header: new Map(), footer: new Map() };
  const cached = new Map(), pending = [];
  let number = 0, sectionIndex = 0, work = 0;

  async function prepare(path, kind, page, sheet) {
    if (!cached.has(path)) {
      const source = (await ctx.xml(path))?.documentElement;
      cached.set(path, source && {
        source, rels: await ctx.rels(path),
        cost: source.textContent.length + source.getElementsByTagName('*').length * 5,
      });
    }
    const part = cached.get(path);
    if (!part || part.source.localName !== (kind === 'header' ? 'hdr' : 'ftr')) {
      ctx.warn(referenceWarning);
      return null;
    }
    // A small original can expand to hundreds of repeated paragraphs.
    work += part.cost;
    if (work > 3000000) throw Error('Intestazioni Word troppo complesse. Dividi il documento in più parti.');
    const root = part.source.cloneNode(true);
    fillCounters(root, page, ctx, dom);
    return layout(root, part.rels, sheet);
  }

  function section(section, sheet) {
    sectionIndex++;
    const first = enabled(child(section, 'titlePg'));
    const sequence = child(section, 'pgNumType');
    const start = Number(attr(sequence, 'start'));
    if (Number.isInteger(start) && start >= 0 && start <= 999999) number = start - 1;
    const format = attr(sequence, 'fmt');
    const margin = child(section, 'pgMar');
    const original = { ...sheet };
    const sectionInfo = { count: 0 };
    // Missing references inherit by variant, including variants that were
    // inactive in the preceding section. An explicit empty part clears one.
    for (const kind of ['header', 'footer']) {
      for (const ref of nodes(section, kind + 'Reference')) {
        const path = relationships.get(attr(ref, 'id'));
        if (!path) ctx.warn(referenceWarning);
        parts[kind].set(attr(ref, 'type') || 'default', path);
      }
    }
    return async pdfPage => {
      number++;
      const type = first && !sectionInfo.count ? 'first' :
        distinguishEven && ctx.doc.getPageCount() % 2 === 0 ? 'even' : 'default';
      sectionInfo.count++;
      sheet.top = original.top;
      sheet.bottom = original.bottom;
      for (const kind of ['header', 'footer']) {
        const path = parts[kind].get(type);
        if (!path) continue;
        const info = { number, format, section: sectionIndex, total: 888, sectionPages: 888 };
        const offset = Math.max(0, Number(attr(margin, kind) ?? 720) / 20) || 0;
        const band = await prepare(path, kind, info, original);
        if (!band?.height) continue;
        const header = kind === 'header';
        const boundary = offset + band.height + 4;
        if (boundary > (header ? sheet.bottom : sheet.height - sheet.top) - 36) {
          ctx.warn(layoutWarning);
          continue;
        }
        if (header) sheet.top = Math.max(sheet.top, boundary);
        else sheet.bottom = Math.min(sheet.bottom, sheet.height - boundary);
        if (header && !info.needsCount) {
          band.draw(pdfPage, offset);
          continue;
        }
        const available = (header ? sheet.top : sheet.height - sheet.bottom) - offset;
        pending.push(async total => {
          const result = info.needsCount ? await prepare(path, kind, {
            ...info, total, sectionPages: sectionInfo.count,
          }, original) : band;
          if (result.height > available) return ctx.warn(layoutWarning);
          result.draw(pdfPage, header ? offset : sheet.height - offset - result.height);
        });
      }
    };
  }
  return {
    section,
    async finish() {
      for (const paint of pending) {
        await ctx.tick('Numerazione del documento Word…', 1);
        await paint(ctx.doc.getPageCount());
      }
    },
  };
}
