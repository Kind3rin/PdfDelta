import { viewportFor } from './pdf-engine.mjs';
import { icon } from './icons.mjs';

export function iconButton(name, label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = icon(name);
  return button;
}

export function createComparison(host, sources) {
  const dialog = host.querySelector('#wsPreview');
  const title = dialog.querySelector('#wsPreviewTitle');
  const captions = dialog.querySelectorAll('figcaption');
  captions[0].textContent = 'Prima';
  captions[1].textContent = 'Dopo';
  let version = 0, active;
  function reset() {
    version++;
    active?.cancel();
    active = null;
    for (const canvas of dialog.querySelectorAll('canvas')) canvas.width = canvas.height = 0;
  }
  dialog.querySelector('#wsClosePreview').onclick = () => dialog.close();
  dialog.onclose = () => { if (!dialog.open) reset(); };
  return async ({ position, current, previous }) => {
    reset();
    const request = version;
    title.textContent = `Confronto pagina ${position + 1}`;
    dialog.showModal();
    dialog.setAttribute('aria-busy', 'true');
    try {
      for (const [selector, item] of [['#wsOriginal', previous], ['#wsCurrent', current]]) {
        const page = await sources.get(item.source).reader.getPage(item.index + 1);
        if (request !== version || !dialog.open) return;
        // A new canvas avoids racing a cancelled render on rapid close/reopen.
        const canvas = document.createElement('canvas');
        const viewport = viewportFor(page, 860, item.rotation);
        canvas.id = selector.slice(1);
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        dialog.querySelector(selector).replaceWith(canvas);
        active = page.render({ canvasContext: canvas.getContext('2d'), viewport });
        await active.promise;
        if (request !== version || !dialog.open) return;
        active = null;
      }
    } catch {
      if (request === version) title.textContent = 'Confronto non disponibile. Riprova.';
    } finally {
      if (request === version) dialog.removeAttribute('aria-busy');
    }
  };
}

// Only page-local text offsets are cached. Page totals keep even frequent
// one-letter queries bounded by the number of pages, not by the number of hits.
const fold = text => text.normalize('NFKD').toLocaleLowerCase('it')
  .replace(/\p{M}+/gu, '').replace(/\u00ad/g, '').replace(/[’‘]/g, "'").replace(/\s+/gu, ' ');

function indexText({ items, styles }) {
  let text = '', space = false;
  const runs = [];
  for (const item of items) {
    if (!item.str) { space ||= item.hasEOL; continue; }
    const normalized = fold(item.str);
    const word = normalized.trim();
    if (!word) { space = true; continue; }
    const last = runs.at(-1)?.item;
    if (last) {
      // PDF.js can return adjacent runs for a font change, or separate OCR
      // words without an explicit space. Use the actual gap between origins.
      const [a, b, , , x, y] = last.transform;
      const length = Math.hypot(a, b) || 1;
      const gap = Math.hypot(item.transform[4] - x - a / length * last.width,
        item.transform[5] - y - b / length * last.width);
      if (space || normalized.startsWith(' ') || gap > .1 * last.height) text += ' ';
    }
    const start = text.length;
    text += word;
    runs.push({ start, end: text.length, item, style: styles[item.fontName] });
    space = item.hasEOL || normalized.endsWith(' ');
  }
  return { text, runs };
}

function* occurrences(text, term) {
  let pos = 0;
  while ((pos = text.indexOf(term, pos)) !== -1) {
    yield pos;
    pos += term.length;
  }
}

// The PDF text transform describes the writing direction and the baseline.
// Use the actual item width, estimating only the advances inside a partial run.
function polygonPoints(run, from, to, viewport, measure) {
  const { item, style } = run;
  const [a, b, c, d, x, y] = item.transform;
  const length = Math.hypot(a, b);
  const height = Math.hypot(c, d);
  if (!length || !height || !item.width) return '';
  const token = item.str.trim();
  const text = token.length === run.end - run.start ? token : fold(token);
  measure.font = '100px ' + (style?.fontFamily === 'serif' ? 'serif' : style?.fontFamily === 'monospace' ? 'monospace' : 'sans-serif');
  const advance = n => {
    if (n <= run.start) return 0;
    if (n >= run.end) return item.width;
    return item.width * measure.measureText(text.slice(0, n - run.start)).width / (measure.measureText(text).width || 1);
  };
  const left = item.dir === 'rtl' ? item.width - advance(to) : advance(from);
  const right = item.dir === 'rtl' ? item.width - advance(from) : advance(to);
  const top = Math.min(1.3, style?.ascent || .85) + .04;
  const bottom = Math.max(-.55, style?.descent || -.2) - .04;
  return [[left, top], [right, top], [right, bottom], [left, bottom]].map(([u, v]) =>
    viewport.convertToViewportPoint(x + a * u / length + c * v, y + b * u / length + d * v).join(',')
  ).join(' ');
}

function createReaderSearch(dialog, history, sources, currentPage, goTo, resize) {
  const stage = dialog.querySelector('.ws-reader-stage');
  const toggle = iconButton('search', 'Cerca nel documento');
  toggle.id = 'wsFindToggle';
  toggle.setAttribute('aria-keyshortcuts', 'Control+f Meta+f /');
  toggle.setAttribute('aria-controls', 'wsSearch');
  toggle.setAttribute('aria-expanded', 'false');
  const actions = document.createElement('div');
  actions.className = 'ws-reader-group';
  const close = dialog.querySelector('#wsReaderClose');
  close.before(actions);
  actions.append(toggle, close);

  const bar = document.createElement('div');
  bar.id = 'wsSearch';
  bar.className = 'ws-search';
  bar.hidden = true;
  bar.setAttribute('role', 'search');
  bar.innerHTML = `<label class="ws-query">${icon('search')}<input type="search" id="wsQuery" aria-label="Cerca nel PDF" placeholder="Cerca nel PDF" maxlength="160" autocomplete="off" spellcheck="false" autocapitalize="off" enterkeyhint="search"></label>
    <output id="wsMatches" for="wsQuery" aria-label="Risultati"></output>`;
  const field = bar.querySelector('input');
  const count = bar.querySelector('output');
  const prev = iconButton('down', 'Risultato precedente');
  const next = iconButton('down', 'Risultato successivo');
  const dismiss = iconButton('close', 'Chiudi ricerca');
  prev.id = 'wsPrevMatch';
  next.id = 'wsNextMatch';
  const note = document.createElement('p');
  note.id = 'wsFindNote';
  note.setAttribute('role', 'status');
  bar.append(prev, next, dismiss, note);
  stage.before(bar);

  const cache = new Map();
  const hits = new Map();
  let view, timeout, term = '', selected = -1, total = 0, scanning = false;
  let revision = 0, painting = 0;
  const sameSearch = id => dialog.open && id === revision;
  async function getText(position, id) {
    const item = history.pages[position];
    const key = item.source + ':' + item.index;
    if (cache.has(key)) return cache.get(key);
    const page = await sources.get(item.source).reader.getPage(item.index + 1);
    if (!sameSearch(id)) return;
    const content = await page.getTextContent();
    if (!sameSearch(id)) return;
    const data = indexText(content);
    if (cache.size >= 12) cache.delete(cache.keys().next().value);
    cache.set(key, data);
    return data;
  }

  function updateCount() {
    count.textContent = total ? `${selected === -1 ? '–' : selected + 1} / ${total}${scanning ? '…' : ''}` : scanning ? '…' : term ? '0' : '';
    prev.disabled = next.disabled = !total;
  }

  async function decorate() {
    const request = ++painting;
    stage.querySelector('.ws-reader-matches')?.remove();
    const entry = hits.get(view?.position);
    if (!entry || !view) return;
    const { position, viewport, canvas } = view;
    let data;
    try { data = await getText(position, revision); }
    catch { return; }
    if (!data || request !== painting) return;
    const ns = 'http://www.w3.org/2000/svg';
    const layer = document.createElementNS(ns, 'svg');
    layer.classList.add('ws-reader-matches');
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`);
    layer.setAttribute('preserveAspectRatio', 'none');
    const measure = document.createElement('canvas').getContext('2d');
    let index = entry.first, cursor = 0;
    for (const from of occurrences(data.text, term)) {
      const current = index++ === selected;
      // Do not create thousands of SVG nodes for a common character.
      if (!current && index - entry.first > 400) continue;
      const to = from + term.length;
      while (data.runs[cursor]?.end <= from) cursor++;
      for (let i = cursor; i < data.runs.length && data.runs[i].start < to; i++) {
        const points = polygonPoints(data.runs[i], from, to, viewport, measure);
        if (!points) continue;
        const mark = document.createElementNS(ns, 'polygon');
        mark.setAttribute('points', points);
        if (current) mark.classList.add('current-hit');
        layer.append(mark);
      }
    }
    canvas.after(layer);
    const active = layer.querySelector('.current-hit');
    if (!active) return;
    const box = active.getBoundingClientRect();
    const area = stage.getBoundingClientRect();
    if (box.left < area.left || box.right > area.right) stage.scrollLeft += box.left + box.width / 2 - area.left - area.width / 2;
    if (box.top < area.top || box.bottom > area.bottom) stage.scrollTop += box.top + box.height / 2 - area.top - area.height / 2;
  }

  function select(index) {
    if (!total) return;
    selected = (index + total) % total;
    updateCount();
    for (const [position, hit] of hits) {
      if (selected < hit.first + hit.count) {
        if (position === currentPage()) void decorate();
        else goTo(position);
        return;
      }
    }
  }
  function move(delta) {
    if (selected !== -1) return select(selected + delta);
    const nextPage = [...hits.entries()].find(([position]) => position >= currentPage());
    select((nextPage?.[1].first ?? total) - (delta < 0 ? 1 : 0));
  }
  async function scan(id) {
    let readable = 0, errors = 0;
    for (let position = 0; position < history.pages.length; position++) {
      if (!sameSearch(id)) return;
      try {
        const data = await getText(position, id);
        if (!sameSearch(id)) return;
        if (data.text) readable++;
        let amount = 0;
        for (const _ of occurrences(data.text, term)) amount++;
        if (amount) {
          hits.set(position, { first: total, count: amount });
          total += amount;
          if (hits.size === 1) select(0);
          else if (position === currentPage()) void decorate();
        }
      } catch {
        if (!sameSearch(id)) return;
        errors++;
      }
      if (position % 8 === 7) {
        updateCount();
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (!sameSearch(id)) return;
    scanning = false;
    updateCount();
    if (errors) note.textContent = `Ricerca incompleta. Pagine non leggibili: ${errors}.`;
    else if (!readable) {
      note.textContent = 'Nessun testo ricercabile. Usa l’OCR per leggere le scansioni. ';
      const ocr = document.querySelector('#quickOcr');
      if (ocr?.getClientRects().length && !ocr.disabled) {
        const run = document.createElement('button');
        run.textContent = 'Avvia OCR';
        run.type = 'button';
        run.onclick = () => {
          dialog.addEventListener('close', () => ocr.click(), { once: true });
          dialog.close();
        };
        note.append(run);
      }
    } else if (!total) note.textContent = readable < history.pages.length
      ? 'Nessun risultato. Alcune pagine senza testo potrebbero richiedere l’OCR.'
      : 'Nessun risultato. Prova con un’altra parola.';
    if (note.textContent) resize();
  }
  function clearSearch() {
    revision++;
    painting++;
    clearTimeout(timeout);
    hits.clear();
    scanning = false;
    total = 0;
    selected = -1;
    term = '';
    note.replaceChildren();
    stage.querySelector('.ws-reader-matches')?.remove();
    updateCount();
  }
  function open(resizePage = true) {
    if (bar.hidden) {
      bar.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      if (resizePage) resize();
    }
    field.focus({ preventScroll: true });
    field.select();
  }
  function hide(resizePage = true) {
    bar.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    field.value = '';
    clearSearch();
    cache.clear();
    if (resizePage) {
      toggle.focus({ preventScroll: true });
      resize();
    }
  }
  field.oninput = () => {
    const changedHeight = !!note.textContent;
    clearSearch();
    if (changedHeight) resize();
    term = fold(field.value).trim();
    if (!term) return;
    scanning = true;
    updateCount();
    const id = revision;
    timeout = setTimeout(() => void scan(id), 160);
  };
  prev.onclick = () => move(-1);
  next.onclick = () => move(1);
  toggle.onclick = () => bar.hidden ? open() : hide();
  dismiss.onclick = () => hide();
  updateCount();
  return {
    open, hide,
    canvas(value) {
      view = value;
      void decorate();
    },
    page(position) {
      selected = hits.get(position)?.first ?? -1;
      updateCount();
    },
    key(event) {
      const input = event.target === field;
      if ((event.key === '/' && !input) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f')) {
        event.preventDefault();
        open();
        return true;
      }
      if (event.key === 'Escape' && !bar.hidden) {
        event.preventDefault();
        hide();
        return true;
      }
      if (input && event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        move(event.shiftKey ? -1 : 1);
      }
      return input;
    },
  };
}

// Keep exactly one visible page and one in-flight render. The page order and
// rotation come from the workspace, never from the original file alone.
export function createPageReader(host, history, sources) {
  const dialog = document.createElement('dialog');
  dialog.id = 'wsReader';
  dialog.setAttribute('aria-label', 'Anteprima del documento');
  dialog.innerHTML = `
    <div class="ws-reader-toolbar">
      <div class="ws-reader-group">
        <output id="wsReaderCount" aria-label="Pagina"></output>
      </div>
      <div class="ws-reader-group">
        <button id="wsReaderZoom" type="button" title="Adatta alla finestra">100%</button>
      </div>
    </div>
    <div class="ws-reader-stage" tabindex="0" role="region" aria-label="Pagina ingrandita">
      <p role="status"></p>
    </div>`;
  const stage = dialog.querySelector('.ws-reader-stage');
  const message = stage.querySelector('p');
  const count = dialog.querySelector('#wsReaderCount');
  const zoom = dialog.querySelector('#wsReaderZoom');
  const prev = iconButton('left', 'Pagina precedente');
  const next = iconButton('right', 'Pagina successiva');
  const less = iconButton('minus', 'Riduci');
  const more = iconButton('plus', 'Ingrandisci');
  const close = iconButton('close', 'Chiudi anteprima');
  close.id = 'wsReaderClose';
  close.autofocus = true;
  count.before(prev);
  count.after(next);
  zoom.before(less);
  zoom.after(more);
  dialog.querySelector('.ws-reader-toolbar').append(close);
  host.append(dialog);

  const levels = [.5, .75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
  const fit = levels.indexOf(1);
  let pageIndex, scaleIndex, activeRender, opener, resizeTimer;
  let version = 0;
  const search = createReaderSearch(dialog, history, sources, () => pageIndex, position => {
    pageIndex = position;
    void render(true);
  }, () => void render(false));
  function discardCanvas() {
    const canvas = stage.querySelector('canvas');
    if (!canvas) return;
    search.canvas(null);
    canvas.parentElement.remove();
    canvas.width = canvas.height = 0;
  }
  function cancelRender() {
    version++;
    activeRender?.cancel();
    activeRender = null;
  }
  async function render(resetScroll) {
    if (!dialog.open) return;
    cancelRender();
    const current = version;
    const item = history.pages[pageIndex];
    const pageNumber = pageIndex + 1;
    const previous = stage.querySelector('canvas');
    // Keep the viewport centred on the same content when zooming.
    const centre = resetScroll || !previous ? null : {
      x: previous.clientWidth > stage.clientWidth ? (stage.scrollLeft + stage.clientWidth / 2) / previous.clientWidth : .5,
      y: previous.clientHeight > stage.clientHeight ? (stage.scrollTop + stage.clientHeight / 2) / previous.clientHeight : .5,
    };
    if (resetScroll) discardCanvas();
    count.textContent = `${pageNumber} / ${history.pages.length}`;
    const focused = document.activeElement;
    prev.disabled = pageIndex === 0;
    next.disabled = pageIndex === history.pages.length - 1;
    less.disabled = scaleIndex === 0;
    more.disabled = scaleIndex === levels.length - 1;
    if (focused?.disabled) stage.focus({ preventScroll: true });
    zoom.textContent = `${Math.round(levels[scaleIndex] * 100)}%`;
    zoom.setAttribute('aria-label', `Zoom ${zoom.textContent}. Adatta alla finestra`);
    message.textContent = 'Apertura pagina…';
    message.hidden = Boolean(stage.querySelector('canvas'));
    stage.setAttribute('aria-busy', 'true');
    const canvas = document.createElement('canvas');
    try {
      const page = await sources.get(item.source).reader.getPage(item.index + 1);
      if (current !== version || !dialog.open) return;
      const dimensions = page.getViewport({ scale: 1, rotation: item.rotation });
      const scale = levels[scaleIndex] * Math.min(
        Math.max(1, stage.offsetWidth - 32) / dimensions.width,
        Math.max(1, stage.offsetHeight - 32) / dimensions.height,
      );
      const width = Math.max(1, Math.floor(dimensions.width * scale));
      const viewport = viewportFor(page, width * Math.min(2, window.devicePixelRatio || 1), item.rotation);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Pagina ${pageNumber}`);
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${Math.max(1, Math.floor(dimensions.height * scale))}px`;
      activeRender = page.render({ canvasContext: canvas.getContext('2d'), viewport });
      await activeRender.promise;
      if (current !== version || !dialog.open) return;
      discardCanvas();
      message.hidden = true;
      const sheet = document.createElement('div');
      sheet.className = 'ws-reader-sheet';
      sheet.append(canvas);
      stage.append(sheet);
      stage.scrollLeft = (centre?.x ?? .5) * canvas.clientWidth - stage.clientWidth / 2;
      stage.scrollTop = centre ? centre.y * canvas.clientHeight - stage.clientHeight / 2 : 0;
      search.canvas({ canvas, position: pageIndex, viewport });
    } catch (error) {
      if (current !== version || !dialog.open) return;
      discardCanvas();
      message.textContent = 'Anteprima non disponibile. Prova a riaprire la pagina.';
      message.hidden = false;
    } finally {
      if (!canvas.isConnected) canvas.width = canvas.height = 0;
      if (current === version) {
        activeRender = null;
        stage.removeAttribute('aria-busy');
      }
    }
  }
  function navigate(delta) {
    const target = pageIndex + delta;
    if (target < 0 || target >= history.pages.length) return;
    pageIndex = target;
    search.page(target);
    void render(true);
  }
  function setZoom(index) {
    if (index < 0 || index >= levels.length || index === scaleIndex) return;
    scaleIndex = index;
    void render(false);
  }
  prev.onclick = () => navigate(-1);
  next.onclick = () => navigate(1);
  less.onclick = () => setZoom(scaleIndex - 1);
  more.onclick = () => setZoom(scaleIndex + 1);
  zoom.onclick = () => setZoom(fit);
  close.onclick = () => dialog.close();
  dialog.onkeydown = event => {
    if (search.key(event)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const action = {
      ArrowLeft: prev, ArrowRight: next, PageUp: prev, PageDown: next,
      '+': more, '=': more, '-': less, 0: zoom,
    }[event.key];
    if (action) { event.preventDefault(); action.click(); }
  };
  window.addEventListener('resize', () => {
    if (!dialog.open) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => void render(false), 120);
  });
  dialog.onclose = () => {
    if (dialog.open) return;
    clearTimeout(resizeTimer);
    search.hide(false);
    cancelRender();
    discardCanvas();
    opener?.focus({ preventScroll: true });
    opener = null;
  };
  return (position, trigger, find = false) => {
    if (!history.pages[position] || dialog.open) return;
    opener = trigger;
    pageIndex = position;
    scaleIndex = fit;
    dialog.showModal();
    if (find) search.open(false);
    void render(true);
  };
}
