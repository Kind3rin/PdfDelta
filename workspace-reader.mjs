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
  function discardCanvas() {
    const canvas = stage.querySelector('canvas');
    if (!canvas) return;
    canvas.remove();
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
      stage.append(canvas);
      stage.scrollLeft = (centre?.x ?? .5) * canvas.clientWidth - stage.clientWidth / 2;
      stage.scrollTop = centre ? centre.y * canvas.clientHeight - stage.clientHeight / 2 : 0;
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
    cancelRender();
    discardCanvas();
    opener?.focus({ preventScroll: true });
    opener = null;
  };
  return (position, trigger) => {
    if (!history.pages[position] || dialog.open) return;
    opener = trigger;
    pageIndex = position;
    scaleIndex = fit;
    dialog.showModal();
    void render(true);
  };
}
