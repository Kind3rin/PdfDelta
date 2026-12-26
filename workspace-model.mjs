// Only sources in the current version count. The other ones may still be
// retained for undo. getFiles() already lists complete blocks in page order.
export function needsComposition(pages, sources) {
  const seen = new Set();
  for (let start = 0; start < pages.length;) {
    const source = pages[start].source;
    const rotations = sources.get(source)?.rotations;
    if (!rotations?.length || seen.has(source) || start + rotations.length > pages.length) return true;
    seen.add(source);
    for (let index = 0; index < rotations.length; index++) {
      const page = pages[start + index];
      if (page.marks?.length || page.source !== source || page.index !== index || (page.rotation - rotations[index]) % 360 !== 0) return true;
    }
    start += rotations.length;
  }
  return false;
}

// A snapshot shares immutable mark arrays (including the PNG strings) across
// moves, rotations and copies. Edits replace the array on just one page.
const frozenMarks = new WeakSet();
function snapshot(page) {
  const copy = { ...page };
  if (!page.marks?.length) delete copy.marks;
  else if (!frozenMarks.has(page.marks)) {
    copy.marks = Object.freeze(page.marks.map(mark => Object.freeze({
      ...mark, rotation: mark.rotation ?? page.rotation,
    })));
    frozenMarks.add(copy.marks);
  }
  return copy;
}

function sameMarks(a, b) {
  if (a === b) return true;
  if (a?.length !== b?.length) return false;
  return a.every((mark, i) => {
    const other = b[i], keys = Object.keys(mark);
    return keys.length === Object.keys(other).length && keys.every(key => mark[key] === other[key]);
  });
}

function firstDifference(previous, next) {
  const shared = Math.min(previous.length, next.length);
  for (let i = 0; i < shared; i++) {
    const a = previous[i], b = next[i];
    if (a.id !== b.id || a.source !== b.source || a.index !== b.index || a.rotation !== b.rotation || !sameMarks(a.marks, b.marks)) return i;
  }
  return previous.length === next.length ? -1 : shared;
}

function pageLabel(count, singular, plural) {
  return count === 1 ? `Pagina ${singular}` : `${count} pagine ${plural}`;
}

export class PageHistory {
  #copyNumber;
  #steps;
  constructor() { this.clear(); }
  clear() {
    this.entries = [[]];
    this.cursor = 0;
    this.#steps = [];
    this.#copyNumber = 0;
  }
  get pages() { return this.entries[this.cursor]; }
  get steps() { return this.#steps.map(step => ({ ...step })); }
  get canUndo() { return this.cursor > 0; }
  get canRedo() { return this.cursor < this.entries.length - 1; }
  get sourceIds() { return new Set(this.entries.flatMap(pages => pages.map(page => page.source)).filter(Boolean)); }
  discardOthers() {
    if (!this.pages.length) return;
    this.entries = [this.pages];
    this.cursor = 0;
    this.#steps = [{ label: 'Documento attuale', pages: this.pages.length, position: 0 }];
  }
  commit(pages, label = 'Modifica') {
    const version = pages.map(snapshot);
    const position = firstDifference(this.pages, version);
    if (position === -1) return false;
    if (!pages.length) throw new Error('Mantieni almeno una pagina nel documento.');
    // The initial import replaces the empty placeholder. Only a genuine edit
    // drops the redo branch, including sources retained exclusively by it.
    const keep = this.pages.length ? this.cursor + 1 : 0;
    this.entries = this.entries.slice(0, keep);
    this.#steps = this.#steps.slice(0, keep);
    this.entries.push(version);
    this.#steps.push({ label, pages: pages.length, position });
    if (this.entries.length > 51) {
      this.entries.shift();
      this.#steps.shift();
      this.#steps[0].position = 0;
    }
    this.cursor = this.entries.length - 1;
    return true;
  }
  goTo(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.entries.length || index === this.cursor) return false;
    this.cursor = index;
    return true;
  }
  undo() { return this.goTo(this.cursor - 1); }
  redo() { return this.goTo(this.cursor + 1); }
  mark(id, marks, label = 'Modifica pagina') {
    const index = this.pages.findIndex(page => page.id === id);
    if (index < 0 || !Array.isArray(marks)) return false;
    const pages = this.pages.slice();
    pages[index] = { ...pages[index], marks };
    return this.commit(pages, label);
  }
  rotate(ids) {
    let count = 0;
    const pages = this.pages.map(page => {
      if (!ids.has(page.id)) return page;
      count++;
      return { ...page, rotation: (page.rotation + 90) % 360 };
    });
    this.commit(pages, pageLabel(count, 'ruotata', 'ruotate'));
  }
  remove(ids) {
    const pages = this.pages.filter(p => !ids.has(p.id));
    this.commit(pages, pageLabel(this.pages.length - pages.length, 'rimossa', 'rimosse'));
  }
  duplicate(ids, limit = 1000) {
    const count = this.pages.filter(page => ids.has(page.id)).length;
    if (this.pages.length + count > limit) throw new Error(`La sessione supporta fino a ${limit} pagine. Seleziona meno pagine da duplicare.`);
    const copies = new Set();
    const pages = [];
    for (const page of this.pages) {
      pages.push(page);
      if (!ids.has(page.id)) continue;
      const id = `copy-${++this.#copyNumber}`;
      pages.push({ ...page, id });
      copies.add(id);
    }
    this.commit(pages, pageLabel(count, 'duplicata', 'duplicate'));
    return copies;
  }
  move(ids, direction) {
    if (this.pages.length < 2 || (direction !== 1 && direction !== -1)) return;
    const pages = [...this.pages];
    let count = 0;
    const start = direction < 0 ? 1 : pages.length - 2;
    const end = direction < 0 ? pages.length : -1;
    for (let i = start; i !== end; i -= direction) {
      const target = i + direction;
      if (ids.has(pages[i].id) && !ids.has(pages[target].id)) {
        [pages[i], pages[target]] = [pages[target], pages[i]];
        count++;
      }
    }
    this.commit(pages, pageLabel(count, 'spostata', 'spostate'));
  }
  moveTo(id, targetId, after = false) {
    const pages = [...this.pages];
    const item = pages.find(p => p.id === id);
    if (!item || id === targetId || !pages.some(p => p.id === targetId)) return;
    const rest = pages.filter(p => p.id !== id);
    rest.splice(rest.findIndex(p => p.id === targetId) + Number(after), 0, item);
    this.commit(rest, 'Pagina spostata');
  }
}

// Keep filenames local and usable across Windows, macOS and Linux. Input is a
// display name, never a path. Avoid collisions with Windows device names.
export function pdfFilename(name) {
  const cleaned = name.replace(/[<>:"/\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '-')
    .trim().replace(/(?:\.pdf)+$/i, '').replace(/^[. ]+|[. ]+$/g, '');
  const encoder = new TextEncoder();
  let stem = '';
  for (const character of cleaned) {
    // Leave room for the extension, optional suffix and browser counters.
    if (stem.length + character.length > 100 || encoder.encode(stem + character).length > 220) break;
    stem += character;
  }
  stem = stem.replace(/[. ]+$/, '');
  if (!stem) return '';
  const prefix = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stem) ? '_' : '';
  return `${prefix}${stem}.pdf`;
}
