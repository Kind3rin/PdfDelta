import { viewportAtScale } from './pdf-engine.mjs';
import { icon } from './icons.mjs';

function release(canvas) {
  if (!canvas) return;
  canvas.width = canvas.height = 0;
  canvas.remove();
}

async function render(pdf, number, width, height, signal) {
  const page = await pdf.getPage(number);
  const canvas = document.createElement('canvas');
  let task;
  const stop = () => task.cancel();
  try {
    signal.throwIfAborted();
    const box = page.getViewport({ scale: 1 });
    const viewport = viewportAtScale(page, Math.min(width / box.width, height / box.height));
    canvas.width = Math.min(width, Math.ceil(viewport.width));
    canvas.height = Math.min(height, Math.ceil(viewport.height));
    task = page.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#fff' });
    signal.addEventListener('abort', stop, { once: true });
    await task.promise;
    signal.throwIfAborted();
    return canvas;
  } catch (error) {
    release(canvas);
    throw error;
  } finally {
    signal.removeEventListener('abort', stop);
    page.cleanup();
  }
}

function preview(pdf, start, trigger, onClose) {
  const dialog = document.createElement('dialog');
  dialog.id = 'splitPreview';
  dialog.setAttribute('aria-labelledby', 'splitPreviewTitle');
  dialog.innerHTML = `
    <header>
      <nav aria-label="Pagine del PDF">
        <button type="button" id="splitPreviewPrev" aria-label="Pagina precedente">${icon('left')}</button>
        <h2 id="splitPreviewTitle" aria-live="polite"></h2>
        <button type="button" id="splitPreviewNext" aria-label="Pagina successiva">${icon('right')}</button>
      </nav>
      <div class="split-zoom" role="group" aria-label="Ingrandimento">
        <button type="button" id="splitPreviewLess" aria-label="Riduci">${icon('minus')}</button>
        <button type="button" id="splitPreviewFit" title="Adatta alla finestra" aria-label="Adatta alla finestra">Adatta</button>
        <button type="button" id="splitPreviewMore" aria-label="Ingrandisci">${icon('plus')}</button>
      </div>
      <button type="button" id="splitPreviewClose" aria-label="Chiudi anteprima" autofocus>${icon('close')}</button>
    </header>
    <div class="split-stage" tabindex="0" role="region" aria-label="Anteprima ingrandita"><p role="status"></p></div>`;
  const find = id => dialog.querySelector('#splitPreview' + id);
  const close = find('Close'), next = find('Next'), prev = find('Prev');
  const less = find('Less'), more = find('More'), fit = find('Fit');
  const stage = dialog.querySelector('.split-stage');
  const status = stage.querySelector('p');
  const zooms = [1, 1.5, 2, 3, 4];
  let number = start, zoom = 0, canvas, pending;

  function resize(recentre = false) {
    if (!canvas || !dialog.open) return;
    const style = getComputedStyle(stage);
    const width = stage.clientWidth - 2 * parseFloat(style.paddingLeft);
    const height = stage.clientHeight - 2 * parseFloat(style.paddingTop);
    const scale = Math.min(width / canvas.width, height / canvas.height) * zooms[zoom];
    const x = (stage.scrollLeft + stage.clientWidth / 2) / stage.scrollWidth;
    const y = (stage.scrollTop + stage.clientHeight / 2) / stage.scrollHeight;
    canvas.style.width = Math.max(1, Math.floor(canvas.width * scale)) + 'px';
    canvas.style.height = Math.max(1, Math.floor(canvas.height * scale)) + 'px';
    stage.scrollLeft = (recentre ? .5 : x) * stage.scrollWidth - stage.clientWidth / 2;
    stage.scrollTop = recentre ? 0 : y * stage.scrollHeight - stage.clientHeight / 2;
    less.disabled = fit.disabled = zoom === 0;
    more.disabled = zoom === zooms.length - 1;
    fit.textContent = zoom ? zooms[zoom] * 100 + '%' : 'Adatta';
  }
  const observer = new ResizeObserver(() => resize());
  observer.observe(stage);
  async function show(n) {
    pending?.abort();
    release(canvas);
    canvas = null;
    pending = new AbortController();
    const { signal } = pending;
    number = n;
    find('Title').textContent = 'Pagina ' + n + ' di ' + pdf.numPages;
    prev.disabled = n === 1;
    next.disabled = n === pdf.numPages;
    less.disabled = more.disabled = fit.disabled = true;
    status.hidden = false;
    status.textContent = 'Apertura pagina…';
    dialog.setAttribute('aria-busy', 'true');
    try {
      const picture = await render(pdf, n, 1800, 2200, signal);
      if (signal.aborted || !dialog.open) return release(picture);
      canvas = picture;
      canvas.setAttribute('aria-label', 'Anteprima pagina ' + n);
      status.hidden = true;
      stage.append(canvas);
      resize(true);
    } catch {
      if (!signal.aborted) status.textContent = 'Anteprima non disponibile per questa pagina.';
    } finally { if (!signal.aborted) dialog.removeAttribute('aria-busy'); }
  }
  prev.onclick = () => void show(number - 1);
  next.onclick = () => void show(number + 1);
  more.onclick = () => { zoom++; resize(); };
  less.onclick = () => { zoom--; resize(); };
  fit.onclick = () => { zoom = 0; resize(true); };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target === stage && zoom && event.key.startsWith('Arrow')) return;
    const button = { ArrowLeft: prev, ArrowRight: next, PageUp: prev, PageDown: next, '+': more, '-': less, '0': fit }[event.key];
    if (button) { event.preventDefault(); button.click(); }
  };
  function dismiss() {
    dialog.onclose = null;
    pending?.abort();
    observer.disconnect();
    release(canvas);
    if (dialog.open) dialog.close();
    dialog.remove();
    onClose();
    if (trigger.isConnected) trigger.focus({ preventScroll: true });
  }
  close.onclick = dismiss;
  dialog.onclose = dismiss;
  document.body.append(dialog);
  dialog.showModal();
  void show(start);
  return dismiss;
}

// Keep only the thumbnails around the viewport. The root and the PDF.js
// document belong to the caller, which can detach this observer synchronously.
export function observePages(pdf, root, buttons) {
  const numbers = new Map(buttons.map((button, index) => [button, index + 1]));
  const queue = new Set(), running = new Map();
  let stopped = false, dismiss, active = 0;

  function drop(button) {
    queue.delete(button);
    running.get(button)?.abort();
    running.delete(button);
    release(button.querySelector('canvas'));
    delete button.dataset.loading;
    delete button.dataset.error;
  }
  function pump() {
    while (!stopped && queue.size && active < 2) {
      const button = queue.values().next().value;
      queue.delete(button);
      const controller = new AbortController();
      const { signal } = controller;
      running.set(button, controller);
      active++;
      render(pdf, numbers.get(button), 360, 460, signal).then(canvas => {
        if (signal.aborted) return release(canvas);
        canvas.setAttribute('aria-hidden', 'true');
        button.append(canvas);
      }).catch(() => {
        if (!signal.aborted) button.dataset.error = '';
      }).finally(() => {
        active--;
        if (!signal.aborted) {
          running.delete(button);
          delete button.dataset.loading;
        }
        pump();
      });
    }
  }
  const observer = new IntersectionObserver(entries => {
    if (stopped) return;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) drop(target);
      else if (!target.querySelector('canvas') && !running.has(target)) {
        target.dataset.loading = '';
        queue.add(target);
      }
    }
    pump();
  }, { root, rootMargin: '140px' });

  for (const [button, number] of numbers) {
    button.onclick = event => {
      event.preventDefault();
      if (!dismiss && !stopped) dismiss = preview(pdf, number, button, () => { dismiss = null; });
    };
    observer.observe(button);
  }
  return () => {
    stopped = true;
    observer.disconnect();
    dismiss?.();
    for (const button of buttons) {
      drop(button);
      button.onclick = null;
    }
  };
}
