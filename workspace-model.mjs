export class PageHistory {
  #copyNumber = 0;
  constructor() { this.entries = [[]]; this.cursor = 0; }
  get pages() { return this.entries[this.cursor]; }
  get canUndo() { return this.cursor > 0; }
  get canRedo() { return this.cursor < this.entries.length - 1; }
  get sourceIds() { return new Set(this.entries.flatMap(pages => pages.map(page => page.source)).filter(Boolean)); }
  commit(pages) {
    if (JSON.stringify(pages) === JSON.stringify(this.pages)) return;
    if (this.entries.length === 1 && this.pages.length === 0) {
      this.entries = [pages.map(page => ({ ...page }))]; this.cursor = 0; return;
    }
    this.entries = this.entries.slice(0, this.cursor + 1);
    this.entries.push(pages.map(p => ({ ...p })));
    if (this.entries.length > 51) this.entries.shift();
    this.cursor = this.entries.length - 1;
  }
  undo() { if (this.canUndo) this.cursor--; }
  redo() { if (this.canRedo) this.cursor++; }
  rotate(ids) { this.commit(this.pages.map(p => ids.has(p.id) ? { ...p, rotation: (p.rotation + 90) % 360 } : p)); }
  remove(ids) {
    const pages = this.pages.filter(p => !ids.has(p.id));
    if (!pages.length) throw new Error('Mantieni almeno una pagina nel documento.');
    this.commit(pages);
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
    this.commit(pages);
    return copies;
  }
  move(ids, direction) {
    if (this.pages.length < 2) return;
    const pages = [...this.pages];
    const start = direction < 0 ? 1 : pages.length - 2;
    const end = direction < 0 ? pages.length : -1;
    for (let i = start; i !== end; i -= direction) {
      const target = i + direction;
      if (ids.has(pages[i].id) && !ids.has(pages[target].id)) [pages[i], pages[target]] = [pages[target], pages[i]];
    }
    this.commit(pages);
  }
  moveTo(id, targetId, after = false) {
    const pages = [...this.pages];
    const item = pages.find(p => p.id === id);
    if (!item || id === targetId || !pages.some(p => p.id === targetId)) return;
    const rest = pages.filter(p => p.id !== id);
    rest.splice(rest.findIndex(p => p.id === targetId) + Number(after), 0, item);
    this.commit(rest);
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
