import { createBatchReader, loadTask, readBytes, viewportAtScale, waitForReader } from './pdf-engine.mjs';
import { icon } from './icons.mjs';

const levels = [1, 1.5, 2, 3, 4];
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const button = (action, label, name) =>
  `<button type="button" data-preview="${action}" title="${label}" aria-label="${label}" disabled>${icon(name)}</button>`;

export async function mountComparison(container, { before, after, signal }) {
  if (signal.aborted) return;
  const root = document.createElement('section');
  root.className = 'compression-preview';
  const single = !after;
  root.toggleAttribute('data-single', single);
  root.setAttribute('aria-label', single ? 'Anteprima originale' : 'Confronto prima e dopo la compressione');
  root.innerHTML = `
    <div class="cp-stage">
      <div class="cp-sheet" hidden aria-hidden="true"></div>
      <input type="range" min="0" max="100" value="50" aria-label="Porzione visibile del PDF originale" disabled>
      <div class="cp-line" aria-hidden="true"><span>${icon('left')}${icon('right')}</span></div>
      <button type="button" class="cp-before" aria-label="Prima, mostra solo il PDF originale" disabled>Prima</button>
      <button type="button" class="cp-after" aria-label="Dopo, mostra solo il PDF compresso" disabled>Dopo</button>
      <p class="cp-status" role="status">Apertura anteprima…</p>
    </div>
    <div class="cp-nav">
      <div role="group" aria-label="Pagina">
        ${button('prev', 'Pagina precedente', 'left')}
        <input data-preview="page" type="text" inputmode="numeric" enterkeyhint="go" autocomplete="off" maxlength="4" value="1" aria-label="Vai alla pagina" disabled>
        <span class="cp-count"></span>
        ${button('next', 'Pagina successiva', 'right')}
      </div>
      <div role="group" aria-label="Zoom">
        ${button('less', 'Riduci', 'minus')}
        <button type="button" data-preview="fit" title="Adatta alla finestra" aria-label="Adatta alla finestra" disabled>Adatta</button>
        ${button('more', 'Ingrandisci', 'plus')}
      </div>
    </div>`;
  container.replaceChildren(root);
  const find = selector => root.querySelector(selector);
  const control = key => find(`[data-preview="${key}"]`);
  const stage = find('.cp-stage'), sheet = find('.cp-sheet'), slider = find('[type=range]');
  const status = find('.cp-status'), first = find('.cp-before'), last = find('.cp-after');
  const field = control('page'), fit = control('fit');
  if (single) {
    stage.setAttribute('role', 'group');
    stage.setAttribute('aria-label', 'Anteprima del PDF. Con lo zoom, sposta la pagina con le frecce.');
  }
  const readers = createBatchReader(signal);
  const tasks = [], pdfs = [], originals = [];
  let page = 1, total = 0, level = 0, ratio, split = 50;
  let panX = 0, panY = 0, drag, left, visible, revision = 0, active, stopped = false;
  const observer = new ResizeObserver(layout);

  function clearSheet() {
    drag = null;
    active?.cancel();
    active = null;
    sheet.hidden = true;
    for (const canvas of sheet.children) canvas.width = canvas.height = 0;
    for (const canvas of originals.splice(0)) canvas.width = canvas.height = 0;
    sheet.replaceChildren();
  }

  function dispose() {
    if (stopped) return;
    stopped = true;
    revision++;
    observer.disconnect();
    clearSheet();
    pdfs.length = 0;
    // The pair shares one private worker. Allow both loading tasks to release
    // their transports before terminating it, including on an early abort.
    void Promise.allSettled(tasks.splice(0).map(task => task.destroy())).finally(() => readers.dispose());
  }

  signal.addEventListener('abort', () => {
    dispose();
    root.remove();
  }, { once: true });

  function showSplit(value) {
    split = clamp(Math.round(value), 0, 100);
    slider.value = split;
    slider.setAttribute('aria-valuetext', `${split}% prima, ${100 - split}% dopo`);
    first.setAttribute('aria-pressed', split === 100);
    last.setAttribute('aria-pressed', split === 0);
    // Keep the entire divider range usable even when the page is wider than
    // the viewport. The clipping edge always refers to the same point in both PDFs.
    const edge = left + visible * split / 100;
    stage.style.setProperty('--cp-edge', edge + 'px');
    sheet.style.setProperty('--cp-clip', (edge - parseFloat(sheet.style.left)) + 'px');
  }

  // Browser CSS downscaling alone can drop thin strokes on a small preview.
  // Only keep an extra bitmap when it is below 36% of the original area.
  function downsample(width, height) {
    const density = Math.max(2, window.devicePixelRatio);
    const w = Math.ceil(width * density), h = Math.ceil(height * density);
    originals.forEach((source, i) => {
      const current = sheet.children[i];
      if (w >= .6 * source.width) {
        if (current !== source) {
          current.replaceWith(source);
          current.width = current.height = 0;
        }
        return;
      }
      if (current.width === w && current.height === h) return;
      const canvas = current === source ? document.createElement('canvas') : current;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, w, h);
      if (canvas !== current) current.replaceWith(canvas);
    });
  }

  function layout() {
    if (sheet.hidden || stopped || !stage.clientWidth || !stage.clientHeight) return;
    const w = stage.clientWidth, h = stage.clientHeight;
    const height = Math.min(Math.max(1, h - 24), Math.max(1, w - 24) / ratio) * levels[level];
    const width = height * ratio;
    downsample(width, height);
    const travelX = Math.max(0, (width - w) / 2 + 12);
    const travelY = Math.max(0, (height - h) / 2 + (level ? 44 : 12));
    panX = clamp(panX, -travelX, travelX);
    panY = clamp(panY, -travelY, travelY);
    const x = (w - width) / 2 + panX;
    Object.assign(sheet.style, {
      left: x + 'px', top: ((h - height) / 2 + panY) + 'px',
      width: width + 'px', height: height + 'px',
    });
    left = Math.max(0, x);
    visible = Math.min(w, x + width) - left;
    slider.style.left = left + 'px';
    slider.style.width = visible + 'px';
    showSplit(split);
  }

  function controls(ready) {
    slider.disabled = first.disabled = last.disabled = single || !ready;
    if (single) stage.tabIndex = level && ready ? 0 : -1;
    field.disabled = !total || total === 1;
    control('prev').disabled = page <= 1;
    control('next').disabled = page >= total;
    control('less').disabled = fit.disabled = !ready || !level;
    control('more').disabled = !ready || level === levels.length - 1;
    fit.textContent = level ? levels[level] * 100 + '%' : 'Adatta';
    stage.toggleAttribute('data-zoom', !!level);
    slider.title = level
      ? 'Trascina la linea per confrontare. Sposta il foglio trascinandolo o con Maiusc e le frecce.'
      : 'Trascina la linea o usa le frecce per confrontare';
    slider.setAttribute('aria-description', slider.title);
  }

  function zoom(next) {
    if (sheet.hidden) return;
    const old = levels[level];
    level = clamp(next, 0, levels.length - 1);
    panX *= levels[level] / old;
    panY *= levels[level] / old;
    controls(true);
    layout();
  }

  function busy(message) {
    root.toggleAttribute('data-ready', !message);
    if (message) root.setAttribute('aria-busy', 'true');
    else root.removeAttribute('aria-busy');
    status.textContent = message || `Pagina ${page} di ${total}.` + (single ? '' : ' Trascina il divisore per confrontare.');
    controls(!message);
  }

  async function draw(number) {
    if (stopped) return;
    const ticket = ++revision;
    clearSheet();
    page = number;
    field.value = page;
    panX = panY = 0;
    busy('Preparazione pagina…');
    try {
      // Render only the selected pair, one page at a time. This backing
      // resolution leaves room for detail zoom without allocating on each drag.
      for (const pdf of pdfs) {
        const source = await waitForReader(signal, pdf.getPage(page));
        if (ticket !== revision) return;
        try {
          const { width, height } = source.getViewport({ scale: 1 });
          const scale = Math.min(2560 / Math.max(width, height), Math.sqrt(2_350_000 / width / height));
          const viewport = viewportAtScale(source, scale);
          if (!sheet.childElementCount) ratio = width / height;
          else if (Math.abs(width / height / ratio - 1) > .005) throw new Error('Formato pagina diverso');
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          originals.push(canvas);
          sheet.append(canvas);
          active = source.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport });
          await waitForReader(signal, active.promise);
          if (ticket !== revision) return;
          active = null;
        } finally { source.cleanup(); }
      }
      sheet.hidden = false;
      busy('');
      layout();
    } catch {
      if (ticket !== revision) return;
      clearSheet();
      root.removeAttribute('aria-busy');
      status.textContent = 'Anteprima non disponibile per questa pagina.';
    }
  }

  function changePage(number) {
    field.value = page;
    if (Number.isInteger(number) && number >= 1 && number <= total && number !== page) void draw(number);
  }
  control('prev').onclick = () => changePage(page - 1);
  control('next').onclick = () => changePage(page + 1);
  control('less').onclick = () => zoom(level - 1);
  control('more').onclick = () => zoom(level + 1);
  fit.onclick = () => zoom(0);
  field.onfocus = () => field.select();
  field.onchange = () => changePage(Number(field.value));
  slider.oninput = () => showSplit(slider.valueAsNumber);
  first.onclick = () => showSplit(split === 100 ? 50 : 100);
  last.onclick = () => showSplit(split === 0 ? 50 : 0);

  root.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey || stopped) return;
    const key = event.key;
    if (event.target === field) {
      if (key !== 'Enter') return;
      changePage(Number(field.value));
    } else if (key === 'PageDown') changePage(page + 1);
    else if (key === 'PageUp') changePage(page - 1);
    else if (key === '+' || key === '=') zoom(level + 1);
    else if (key === '-') zoom(level - 1);
    else if (((event.target === slider && event.shiftKey) || (single && event.target === stage)) && key.startsWith('Arrow')) {
      panX += key === 'ArrowLeft' ? 32 : key === 'ArrowRight' ? -32 : 0;
      panY += key === 'ArrowUp' ? 32 : key === 'ArrowDown' ? -32 : 0;
      layout();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  function move(event) {
    if (event.pointerId !== drag?.id) return;
    if (drag.pan) {
      panX = drag.x + event.clientX;
      panY = drag.y + event.clientY;
      layout();
    } else {
      showSplit((event.clientX - stage.getBoundingClientRect().left - left) / visible * 100);
    }
  }
  stage.onpointerdown = event => {
    if (sheet.hidden || (single && !level) || event.button !== 0 || !event.isPrimary || event.target.closest('button')) return;
    const x = event.clientX - stage.getBoundingClientRect().left;
    drag = {
      id: event.pointerId, x: panX - event.clientX, y: panY - event.clientY,
      pan: single || (level && Math.abs(x - left - visible * split / 100) > 24),
    };
    (single ? stage : slider).focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
    move(event);
  };
  stage.onpointermove = move;
  stage.onlostpointercapture = () => { drag = null; };

  busy('Apertura anteprima…');
  observer.observe(stage);
  try {
    const worker = await readers.getWorker();
    for (const file of single ? [before] : [before, after]) {
      const data = await waitForReader(signal, readBytes(file));
      signal.throwIfAborted();
      const task = loadTask({ data, worker, owner: 'workspace', verbosity: 0 });
      tasks.push(task);
      pdfs.push(await waitForReader(signal, task.promise));
      signal.throwIfAborted();
    }
    if (!pdfs[0].numPages || (!single && pdfs[0].numPages !== pdfs[1].numPages)) throw new Error('Pagine diverse');
    total = pdfs[0].numPages;
    find('.cp-count').textContent = '/ ' + total;
    field.style.width = Math.max(2, String(total).length) + 'ch';
    await draw(page);
  } catch {
    dispose();
    root.removeAttribute('aria-busy');
    status.textContent = 'Anteprima non disponibile per questo PDF.';
  }
}
