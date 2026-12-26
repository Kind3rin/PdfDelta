import { comparePixels } from './comparison-pixels.mjs';
import { viewportAtScale } from './pdf-engine.mjs';
import { icon } from './icons.mjs';
import { compareText } from './comparison-text.mjs';
import { paintMarks } from './studio-marks.mjs';

const modes = [
  ['slider', 'Cursore', 'M12 3v18M9 8H3v8h6m6-8h6v8h-6'],
  ['side', 'Affiancate', 'M3 4h7v16H3zM14 4h7v16h-7z'],
  ['diff', 'Differenze', 'M15 5a8 8 0 1 0 0 14M12 5a8 8 0 0 1 0 14m-1-12 2 10m2-9 1 7'],
  ['text', 'Testo', 'M3 5h18M3 10h13M3 15h18M3 20h9'],
];
const zooms = [1, 1.5, 2, 3];
const format = new Intl.NumberFormat('it-IT');
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

export function createComparison(host, sources) {
  const dialog = host.querySelector('#wsPreview');
  const find = id => dialog.querySelector('#' + id);
  const stage = dialog.querySelector('.ws-comparison');
  const figures = [...stage.querySelectorAll('figure')];
  const close = find('wsClosePreview');
  find('wsPreviewTitle').textContent = 'Confronta versioni';
  close.innerHTML = icon('close');
  close.setAttribute('aria-label', 'Chiudi confronto');
  close.onclick = () => dialog.close();
  const controls = document.createElement('div');
  controls.className = 'cmp-modes';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Modalità di confronto');
  controls.innerHTML = modes.map(([key, name, path]) =>
    `<button type="button" data-compare="${key}"><svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${path}"/></svg>${name}</button>`
  ).join('');
  close.before(controls);
  const labels = document.createElement('div');
  labels.className = 'cmp-labels';
  labels.innerHTML = '<div><b>Prima</b><span></span></div><div><b>Dopo</b><span></span></div>';
  stage.before(labels);
  const board = document.createElement('div');
  board.className = 'cmp-board';
  board.append(...figures);
  stage.append(board);
  const textView = document.createElement('section');
  textView.id = 'wsTextChanges';
  textView.tabIndex = 0;
  textView.setAttribute('aria-label', 'Differenze nel testo della pagina');
  textView.hidden = true;
  stage.append(textView);
  const ids = ['wsOriginal', 'wsCurrent'];
  figures.forEach((figure, i) => {
    figure.querySelector('figcaption').className = 'sr-only';
    const empty = document.createElement('span');
    empty.className = 'cmp-empty';
    empty.textContent = i ? 'Pagina rimossa' : 'Pagina aggiunta';
    figure.append(empty);
  });
  board.insertAdjacentHTML('beforeend', `
    <div class="cmp-divider" aria-hidden="true"><span>${icon('left')}${icon('right')}</span></div>
    <input id="wsCompareSlider" type="range" min="0" max="100" value="50" aria-label="Percentuale visibile della versione precedente">
  `);
  const slider = find('wsCompareSlider');
  stage.insertAdjacentHTML('afterend', `
    <p id="wsCompareNote" role="status"></p>
    <div class="cmp-footer">
      <div class="cmp-pager">
        <button id="wsComparePrev" type="button" aria-label="Pagina precedente">${icon('left')}</button>
        <input id="wsComparePage" type="text" inputmode="numeric" enterkeyhint="go" autocomplete="off" maxlength="4" aria-label="Vai alla pagina">
        <span id="wsCompareTotal"></span>
        <button id="wsCompareNext" type="button" aria-label="Pagina successiva">${icon('right')}</button>
      </div>
      <div class="cmp-zoom">
        <button id="wsCompareLess" type="button" aria-label="Riduci">${icon('minus')}</button>
        <button id="wsCompareFit" type="button" aria-label="Adatta alla finestra" title="Adatta alla finestra"></button>
        <button id="wsCompareMore" type="button" aria-label="Ingrandisci">${icon('plus')}</button>
      </div>
    </div>
  `);
  const prev = find('wsComparePrev'), next = find('wsCompareNext'), field = find('wsComparePage');
  const less = find('wsCompareLess'), more = find('wsCompareMore'), fit = find('wsCompareFit');
  const note = find('wsCompareNote');
  let versions, position, total, opener, mode, zoom, missing;
  let revision = 0, painting = 0, active, dimensions, diff, pages, reading;

  function stop() {
    painting++;
    active?.cancel();
    reading?.abort();
    active = reading = null;
  }

  function reset() {
    revision++;
    stop();
    pages = dimensions = null;
    less.disabled = more.disabled = fit.disabled = true;
    board.hidden = textView.hidden = true;
    textView.replaceChildren();
    for (const canvas of board.querySelectorAll('canvas')) canvas.width = canvas.height = 0;
    diff?.canvas.remove();
    diff = null;
    dialog.removeAttribute('aria-busy');
  }
  function resize(recentre = false) {
    if (!dimensions || !dialog.open || board.hidden) return;
    const side = dialog.dataset.comparisonMode === 'side';
    const style = getComputedStyle(stage);
    const gap = side ? parseFloat(getComputedStyle(board).columnGap) : 0;
    const width = stage.clientWidth - 2 * parseFloat(style.paddingLeft) - gap;
    const height = stage.clientHeight - 2 * parseFloat(style.paddingTop);
    const scale = Math.min(width / (side ? 2 : 1) / dimensions.width, height / dimensions.height) * zooms[zoom];
    board.style.setProperty('--sheet-width', Math.max(1, Math.floor(dimensions.width * scale)) + 'px');
    board.style.setProperty('--sheet-height', Math.max(1, Math.floor(dimensions.height * scale)) + 'px');
    board.toggleAttribute('data-wide', dimensions.width * scale > width);
    if (recentre) {
      stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
      stage.scrollTop = 0;
    }
    fit.textContent = zoom ? zooms[zoom] * 100 + '%' : 'Adatta';
    less.disabled = fit.disabled = zoom === 0;
    more.disabled = zoom === zooms.length - 1;
  }
  new ResizeObserver(() => resize()).observe(stage);

  function moveDivider() {
    board.style.setProperty('--split', slider.value + '%');
    slider.setAttribute('aria-valuetext', slider.value + '% prima, ' + (100 - slider.valueAsNumber) + '% dopo');
  }
  slider.oninput = moveDivider;
  function drag(event) {
    const rect = slider.getBoundingClientRect();
    slider.value = Math.round(100 * (event.clientX - rect.left) / rect.width);
    moveDivider();
  }
  slider.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(event.pointerId);
    drag(event);
  };
  slider.onpointermove = event => { if (slider.hasPointerCapture(event.pointerId)) drag(event); };
  slider.onpointerup = event => { if (slider.hasPointerCapture(event.pointerId)) drag(event); };

  async function renderPages(cancelled) {
    const items = versions.map(collection => collection[position]);
    const sizes = pages.map((page, i) => page?.getViewport({ scale: 1, rotation: items[i].rotation }));
    const width = Math.max(...sizes.map(s => s?.width || 0)), height = Math.max(...sizes.map(s => s?.height || 0));
    // Fixed sampling across viewport sizes. Both versions use the same units.
    const scale = Math.min(2048 / Math.max(width, height), Math.sqrt(2000000 / (width * height)));
    for (const [i, page] of pages.entries()) {
      const canvas = document.createElement('canvas');
      canvas.id = ids[i];
      canvas.hidden = !page;
      figures[i].querySelector('.cmp-empty').hidden = !!page;
      find(ids[i]).replaceWith(canvas);
      if (!page) continue;
      const viewport = viewportAtScale(page, scale, items[i].rotation);
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = 100 * sizes[i].width / width + '%';
      canvas.style.height = 100 * sizes[i].height / height + '%';
      active = page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport, background: '#fff' });
      await active.promise;
      if (items[i].marks?.length) await paintMarks(canvas, items[i], viewport, cancelled);
      if (cancelled()) return;
      active = null;
    }
    dimensions = { width, height };
  }

  async function showMode() {
    stop();
    const request = painting;
    const cancelled = () => request !== painting || !dialog.open;
    const selected = missing ? 'side' : mode;
    dialog.dataset.comparisonMode = selected;
    for (const button of controls.children) {
      button.setAttribute('aria-pressed', String(button.dataset.compare === selected));
      button.disabled = missing && button.dataset.compare !== 'side';
    }
    const isText = selected === 'text';
    more.parentElement.hidden = isText;
    board.hidden = textView.hidden = true;
    if (!pages) return;
    dialog.setAttribute('aria-busy', 'true');
    if (isText) {
      note.textContent = 'Confronto il testo della pagina…';
      reading = new AbortController();
      try {
        const additions = versions.map(collection =>
          collection[position].marks?.filter(mark => mark.kind === 'text').map(mark => mark.text));
        const { summary, content } = await compareText(pages, reading.signal, additions);
        if (cancelled()) return;
        textView.replaceChildren(content);
        textView.hidden = false;
        stage.scrollTop = stage.scrollLeft = 0;
        note.textContent = summary;
      } catch {
        if (!cancelled()) note.textContent = 'Estrazione incompleta. Usa Differenze per il confronto visivo.';
      } finally { if (!cancelled()) dialog.removeAttribute('aria-busy'); }
      return;
    }
    if (!dimensions) {
      note.textContent = 'Apertura pagina ' + (position + 1) + '…';
      try {
        await renderPages(cancelled);
        if (cancelled()) return;
      } catch {
        if (!cancelled()) {
          note.textContent = 'Impossibile mostrare questa pagina. Prova il confronto del testo.';
          dialog.removeAttribute('aria-busy');
        }
        return;
      }
    }
    board.hidden = false;
    resize(true);
    if (selected !== 'diff') {
      note.textContent = missing ? (versions[0][position] ? 'Pagina presente solo nella versione precedente.' : 'Pagina presente solo nella nuova versione.')
        : selected === 'slider' ? 'Trascina il cursore per confrontare le due versioni.' : 'Confronto delle pagine nella stessa posizione.';
      dialog.removeAttribute('aria-busy');
      return;
    }
    note.textContent = 'Cerco le differenze visive…';
    try {
      if (!diff) {
        const result = await comparePixels(find(ids[0]), find(ids[1]), cancelled);
        if (cancelled() || !result) return;
        diff = result;
        diff.canvas.id = 'wsDifference';
        diff.canvas.setAttribute('aria-label', 'Differenze visive evidenziate in rosso');
        board.append(diff.canvas);
      }
      const count = document.createElement('strong');
      count.textContent = format.format(diff.changed) + (diff.changed === 1 ? ' pixel diverso' : ' pixel diversi');
      note.replaceChildren(count, ' · Confronto visivo della pagina. Le variazioni sono in rosso.');
    } catch {
      if (!cancelled()) {
        mode = 'side';
        void showMode();
        note.textContent = 'Differenze non disponibili. Confronta le pagine affiancate.';
      }
    } finally { if (!cancelled()) dialog.removeAttribute('aria-busy'); }
  }
  controls.onclick = event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || button.getAttribute('aria-pressed') === 'true') return;
    mode = button.dataset.compare;
    void showMode();
  };

  async function goTo(index) {
    reset();
    const request = revision;
    const stale = () => revision !== request || !dialog.open;
    position = clamp(index, 0, total - 1);
    field.value = position + 1;
    prev.disabled = position === 0;
    next.disabled = position === total - 1;
    const items = versions.map(pages => pages[position]);
    missing = !items[0] || !items[1];
    void showMode();
    dialog.setAttribute('aria-busy', 'true');
    note.textContent = 'Apertura pagina ' + (position + 1) + '…';
    try {
      const loaded = await Promise.all(items.map(item => item && sources.get(item.source).reader.getPage(item.index + 1)));
      if (stale()) return;
      pages = loaded;
      await showMode();
    } catch {
      if (stale()) return;
      note.textContent = 'Impossibile confrontare questa pagina. Prova a riaprire il confronto.';
      dialog.removeAttribute('aria-busy');
    }
  }

  prev.onclick = () => void goTo(position - 1);
  next.onclick = () => void goTo(position + 1);
  field.onfocus = () => field.select();
  field.onblur = () => { field.value = position + 1; };
  field.onkeydown = event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const n = /^\d+$/.test(field.value) ? clamp(Number(field.value), 1, total) : position + 1;
    field.blur();
    if (n !== position + 1) void goTo(n - 1);
  };
  less.onclick = () => { zoom--; resize(true); };
  more.onclick = () => { zoom++; resize(true); };
  fit.onclick = () => { zoom = 0; resize(true); };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.target === slider || event.target === field || event.altKey || event.metaKey || event.ctrlKey) return;
    if (!textView.hidden && !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const button = { ArrowLeft: prev, ArrowRight: next, PageUp: prev, PageDown: next, '+': more, '-': less, '0': fit }[event.key];
    if (button) { event.preventDefault(); button.click(); }
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    reset();
    versions = null;
    opener?.focus({ preventScroll: true });
    opener = null;
  };
  return async function openComparison({ before, after, position = 0, beforeLabel, afterLabel, initialMode = 'slider', trigger }) {
    if (dialog.open || !(before.length || after.length)) return;
    versions = [before, after];
    total = Math.max(before.length, after.length);
    find('wsCompareTotal').textContent = '/ ' + total;
    [beforeLabel, afterLabel].forEach((label, i) => {
      const span = labels.children[i].querySelector('span');
      span.title = span.textContent = label || '';
      figures[i].querySelector('figcaption').textContent = (i ? 'Dopo' : 'Prima') + ' ' + (label || '');
    });
    opener = trigger || host.querySelector('#wsHistoryDialog[open] #versionCompare') || host.querySelector('#wsCompare') || document.activeElement;
    mode = modes.some(([key]) => key === initialMode) ? initialMode : 'slider';
    zoom = 0;
    slider.value = 50;
    moveDivider();
    dialog.showModal();
    close.focus({ preventScroll: true });
    await goTo(position);
  };
}
