import { icon } from './icons.mjs';

// Store rectangles as fractions of the visible, rotated crop. Use the same
// viewport for the editable preview and the output, including any UserUnit.
const levels = [1, 1.25, 1.5, 2, 2.5, 3, 4];
const clamp = (x, min = 0, max = 1) => Math.max(min, Math.min(max, x));
const release = canvas => { canvas.width = canvas.height = 0; };
const stop = () => new DOMException('Operazione annullata', 'AbortError');

function pixelBox(area, width, height) {
  // Always round outwards so a partial pixel can't retain the original value.
  return {
    x: Math.floor(area.x * width), y: Math.floor(area.y * height),
    right: Math.ceil(area.right * width), bottom: Math.ceil(area.bottom * height),
  };
}

async function renderPage(reader, number, scale, signal) {
  const page = await reader.getPage(number);
  signal.throwIfAborted();
  const base = page.getViewport({ scale: 1 });
  const safeScale = Math.min(scale, Math.sqrt(4_000_000 / (base.width * base.height)));
  const viewport = window.PdfEngine.viewportAtScale(page, safeScale);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  try {
    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    const render = page.render({ canvasContext: context, viewport, background: '#ffffff' });
    const cancel = () => render.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try { await render.promise; }
    finally { signal.removeEventListener('abort', cancel); }
    signal.throwIfAborted();
    return { canvas, width: base.width, height: base.height };
  } catch (error) {
    release(canvas);
    throw error;
  } finally { page.cleanup(); }
}

// Stream strips of opaque RGB. Zero out selected pixels *before* compression,
// independently of any canvas transform, clip or blending from the document.
// No source bytes, annotations, optional layers or alpha channel enter the PDF.
async function maskedRgb(canvas, areas, signal) {
  const { width, height } = canvas;
  const boxes = areas.map(area => pixelBox(area, width, height));
  const context = canvas.getContext('2d');
  let row = 0;
  const pixels = new ReadableStream({
    pull(controller) {
      signal.throwIfAborted();
      const rows = Math.min(48, height - row);
      const rgba = context.getImageData(0, row, width, rows).data;
      const rgb = new Uint8Array(rows * width * 3);
      for (let i = 0, j = 0; i < rgba.length; i += 4) {
        rgb[j++] = rgba[i];
        rgb[j++] = rgba[i + 1];
        rgb[j++] = rgba[i + 2];
      }
      for (const box of boxes) {
        const first = Math.max(row, box.y);
        const end = Math.min(row + rows, box.bottom);
        for (let y = first; y < end; y++) {
          const offset = (y - row) * width;
          rgb.fill(0, 3 * (offset + box.x), 3 * (offset + box.right));
        }
      }
      controller.enqueue(rgb);
      row += rows;
      if (row === height) controller.close();
    },
  });
  const compressed = pixels.pipeThrough(new CompressionStream('deflate'), { signal });
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

export async function rasterize(reader, areas, {
  scale = 2, signal = new AbortController().signal, progress = () => {},
} = {}) {
  if (typeof CompressionStream !== 'function') {
    throw new Error('Aggiorna il browser per creare una copia oscurata.');
  }
  if (!reader.numPages || reader.numPages > window.PdfEngine.limits.pages ||
      !areas.length || !Number.isFinite(scale) || scale < 1 ||
      areas.some(({ page, x, y, right, bottom }) =>
        !Number.isInteger(page) || page < 1 || page > reader.numPages ||
        ![x, y, right, bottom].every(Number.isFinite) || x < 0 || y < 0 ||
        x >= right || y >= bottom || right > 1 || bottom > 1)) {
    throw new Error('Controlla le pagine e le aree da oscurare.');
  }
  const { PDFDocument, degrees, drawImage } = window.PDFLib;
  const output = await PDFDocument.create({ updateMetadata: false });
  const limit = window.PdfEngine.limits.fileBytes;
  const tooBig = () => new Error('La copia supera 100 MB. Riduci la risoluzione o dividi il PDF.');
  let size = 0;
  for (let number = 1; number <= reader.numPages; number++) {
    progress(number, reader.numPages);
    await new Promise(resolve => setTimeout(resolve, 0));
    signal.throwIfAborted();
    const { canvas, width, height } = await renderPage(reader, number, scale, signal);
    try {
      const data = await maskedRgb(canvas, areas.filter(a => a.page === number), signal);
      signal.throwIfAborted();
      size += data.length;
      if (size > limit) throw tooBig();
      const image = output.context.stream(data, {
        Type: 'XObject', Subtype: 'Image', ColorSpace: 'DeviceRGB', BitsPerComponent: 8,
        Width: canvas.width, Height: canvas.height, Filter: 'FlateDecode',
      });
      const page = output.addPage([width, height]);
      const name = page.node.newXObject('Pagina', output.context.register(image));
      const zero = degrees(0);
      page.pushOperators(...drawImage(name, { x: 0, y: 0, width, height, rotate: zero, xSkew: zero, ySkew: zero }));
    } finally { release(canvas); }
  }
  signal.throwIfAborted();
  const bytes = await output.save({ addDefaultPage: false, updateFieldAppearances: false });
  signal.throwIfAborted();
  if (bytes.length > limit) throw tooBig();
  return new File([bytes], 'Documento-oscurato.pdf', { type: 'application/pdf' });
}

const button = (id, symbol, label, caption = '') =>
  `<button type="button" id="rd${id}" aria-label="${label}" title="${label}">${icon(symbol)}${caption}</button>`;

function createDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'redaction';
  dialog.setAttribute('aria-labelledby', 'rdTitle');
  dialog.innerHTML = `
    <header>
      <span class="rd-symbol">${icon('shield')}</span>
      <div><h2 id="rdTitle">Oscura dati</h2><p id="rdName"></p></div>
      ${button('Close', 'close', 'Chiudi oscuramento')}
    </header>
    <div class="rd-toolbar">
      <div class="rd-group">
        ${button('Prev', 'left', 'Pagina precedente')}
        <input id="rdPage" aria-label="Numero pagina" type="number" min="1" value="1" inputmode="numeric">
        <span id="rdTotal"></span>
        ${button('Next', 'right', 'Pagina successiva')}
      </div>
      <div class="rd-group">
        ${button('Less', 'minus', 'Riduci')}
        <button id="rdZoom" type="button" title="Adatta alla finestra" aria-label="Adatta alla finestra">100%</button>
        ${button('More', 'plus', 'Ingrandisci')}
      </div>
      <div class="rd-group rd-edit-tools">
        ${button('Draw', 'edit', 'Disegna aree', 'Oscura')}
        ${button('Pan', 'expand', 'Sposta pagina', 'Sposta')}
        ${button('Insert', 'plus', 'Inserisci un’area al centro')}
        ${button('Undo', 'undo', 'Annulla modifica')}
        ${button('Redo', 'redo', 'Ripeti modifica')}
        ${button('Delete', 'remove', 'Elimina area selezionata')}
      </div>
      <button id="rdCount" type="button" title="Vai alla prossima pagina con aree"></button>
    </div>
    <div id="rdStage" tabindex="0" role="region" aria-label="Pagina PDF" aria-describedby="rdHint">
      <div id="rdPaper" hidden><div id="rdOverlay" aria-hidden="true"></div></div>
      <span id="rdLoading" role="status">Apertura pagina…</span>
    </div>
    <div id="rdHint" role="status"></div>
    <footer>
      <div class="rd-notice">
        <strong id="rdWarning">Oscuramento permanente nella copia</strong>
        <p id="rdDetail">Ogni pagina diventa un’immagine. Testo selezionabile, campi, link, firme digitali e allegati andranno persi.</p>
      </div>
      <div class="rd-actions">
        <select id="rdResolution" aria-label="Risoluzione massima">
          <option value="1.5">108 dpi · Leggera</option>
          <option value="2" selected>144 dpi · Standard</option>
          <option value="3">216 dpi · Nitida</option>
        </select>
        <button id="rdBack" class="button" type="button" hidden>Modifica aree</button>
        <button id="rdApply" class="button primary" type="button">Verifica copia</button>
      </div>
      <div class="rd-busy" hidden>
        <label id="rdMessage" for="rdProgress" role="status"></label>
        <progress id="rdProgress"></progress>
        <button class="button" id="rdCancel" type="button">Annulla</button>
      </div>
    </footer>`;
  return dialog;
}

export async function openRedaction(file, { onApply }) {
  if (!file) throw new Error('Apri un PDF prima di oscurare i dati.');
  const dialog = createDialog();
  const $ = id => dialog.querySelector('#rd' + id);
  const stage = $('Stage'), paper = $('Paper'), overlay = $('Overlay'), hint = $('Hint');
  const resolution = $('Resolution');
  const help = 'Trascina per oscurare. Sposta le aree o ridimensionale dagli angoli.';
  const warning = $('Detail').textContent;
  let sourceTask, copyTask, source, copy, candidate, page = 1, zoom = 0;
  let viewport, render, operation, applying = false, pan = false, gesture;
  let areas = [], selected = null;
  const past = [], future = [];
  const count = () => source?.numPages || 1;
  const editable = () => !copy && !operation && !render && viewport && dialog.open;
  const completed = new Promise(resolve => {
    dialog.onclose = () => {
      observer.disconnect();
      render?.abort();
      operation?.abort();
      if (viewport) release(viewport.canvas);
      dialog.remove();
      void Promise.allSettled([sourceTask?.destroy(), copyTask?.destroy()]);
      resolve(dialog.returnValue === 'applied');
    };
  });

  function message(text, error = false) {
    hint.dataset.error = String(error);
    hint.textContent = text;
  }

  function paint() {
    overlay.replaceChildren();
    if (copy || !viewport) return;
    for (const [index, area] of areas.entries()) {
      if (area.page !== page) continue;
      const element = document.createElement('div');
      element.className = 'rd-area';
      element.style.left = area.x * 100 + '%';
      element.style.top = area.y * 100 + '%';
      element.style.width = (area.right - area.x) * 100 + '%';
      element.style.height = (area.bottom - area.y) * 100 + '%';
      element.dataset.id = index;
      if (area === selected && !pan) {
        element.classList.add('rd-selected');
        for (const corner of ['nw','ne','sw','se']) {
          const handle = document.createElement('i');
          handle.dataset.corner = corner;
          element.append(handle);
        }
      }
      overlay.append(element);
    }
  }

  function sync() {
    const waiting = Boolean(operation), busy = waiting || !!render || !viewport;
    $('Page').value = page;
    $('Page').max = count();
    $('Page').disabled = !source || waiting;
    $('Total').textContent = '/ ' + count();
    $('Prev').disabled = page <= 1 || waiting;
    $('Next').disabled = page >= count() || waiting;
    $('More').disabled = zoom === levels.length - 1 || busy;
    $('Less').disabled = zoom === 0 || busy;
    $('Zoom').textContent = levels[zoom] * 100 + '%';
    $('Zoom').disabled = busy;
    $('Undo').disabled = !past.length || busy;
    $('Redo').disabled = !future.length || busy;
    $('Delete').disabled = !selected || busy;
    $('Insert').disabled = $('Draw').disabled = $('Pan').disabled = busy;
    $('Draw').setAttribute('aria-pressed', String(!pan));
    $('Pan').setAttribute('aria-pressed', String(pan));
    const pages = new Set(areas.map(a => a.page));
    $('Count').textContent = `${areas.length} ${areas.length === 1 ? 'area' : 'aree'} · ${pages.size} ${pages.size === 1 ? 'pagina' : 'pagine'}`;
    $('Count').disabled = !pages.size || waiting;
    $('Close').disabled = applying;
    $('Apply').disabled = busy || !areas.length || !!gesture;
    $('Apply').textContent = copy ? 'Applica al PDF' : 'Verifica copia';
    $('Back').hidden = !copy;
    resolution.hidden = !!copy;
    resolution.disabled = busy;
    dialog.querySelector('.rd-edit-tools').hidden = !!copy;
    dialog.querySelector('.rd-actions').hidden = waiting;
    dialog.querySelector('.rd-busy').hidden = !waiting;
    $('Cancel').hidden = applying;
    $('Title').textContent = copy ? 'Controlla la copia' : 'Oscura dati';
    $('Name').textContent = candidate?.name || file.name;
    $('Warning').textContent = copy ? 'Controlla tutte le pagine prima di applicare' : 'Oscuramento permanente nella copia';
    $('Detail').textContent = copy ? 'I dati visibili fuori dalle aree restano leggibili. Conserva l’originale separatamente.' : warning;
    overlay.hidden = !!copy;
    dialog.dataset.pan = String(pan || !!copy);
    stage.setAttribute('aria-busy', String(!!render || waiting));
    paint();
  }

  function fit(reset = false) {
    if (!viewport || !dialog.open) return;
    const { width, height } = viewport;
    const x = reset || !paper.offsetWidth ? .5 : (stage.scrollLeft + stage.clientWidth / 2) / Math.max(stage.clientWidth, paper.offsetWidth);
    const y = reset || !paper.offsetHeight ? .5 : (stage.scrollTop + stage.clientHeight / 2) / Math.max(stage.clientHeight, paper.offsetHeight);
    const scale = levels[zoom] * Math.min(Math.max(1, stage.clientWidth - 28) / width, Math.max(1, stage.clientHeight - 28) / height);
    paper.style.width = Math.max(1, Math.round(width * scale)) + 'px';
    paper.style.height = Math.max(1, Math.round(height * scale)) + 'px';
    stage.scrollLeft = x * paper.offsetWidth - stage.clientWidth / 2;
    stage.scrollTop = y * paper.offsetHeight - stage.clientHeight / 2;
  }

  async function showPage(number = page) {
    if (!source || operation || !dialog.open) return;
    if (gesture) finish(true);
    render?.abort();
    const current = render = new AbortController();
    page = clamp(number, 1, count());
    selected = null;
    if (viewport) { release(viewport.canvas); viewport.canvas.remove(); viewport = null; }
    paper.hidden = true;
    $('Loading').hidden = false;
    sync();
    try {
      viewport = await renderPage(copy || source, page, Number(resolution.value), current.signal);
      paper.prepend(viewport.canvas);
      paper.hidden = false;
      fit(true);
      message(copy ? 'Aree già impresse nella copia. Usa le frecce per controllare le pagine.' : help);
    } catch (error) {
      if (!current.signal.aborted) message('Pagina non leggibile. Riprova o scegli un altro PDF.', true);
    } finally {
      if (current === render) {
        render = null;
        $('Loading').hidden = true;
        sync();
      }
    }
  }

  function record(before, after, index) {
    past.push({ before, after, index });
    if (past.length > 100) past.shift();
    future.length = 0;
    selected = after;
    sync();
    const here = areas.filter(area => area.page === page).length;
    message(`Pagina ${page} · ${here} ${here === 1 ? 'area' : 'aree'}. ${selected ? 'Usa gli angoli per regolare i bordi.' : help}`);
  }

  function restore(redo) {
    if (!editable() || gesture) return;
    const change = (redo ? future : past).pop();
    if (!change) return;
    (redo ? past : future).push(change);
    const insert = redo ? change.after : change.before;
    const remove = redo ? change.before : change.after;
    areas.splice(change.index, remove ? 1 : 0, ...(insert ? [insert] : []));
    selected = insert;
    const number = (insert || remove).page;
    if (number !== page) void showPage(number);
    else { sync(); message(redo ? 'Modifica ripristinata.' : 'Modifica annullata.'); }
  }

  function point(event) {
    const rect = paper.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.x) / rect.width), y: clamp((event.clientY - rect.y) / rect.height) };
  }

  function moved(area, dx, dy) {
    dx = clamp(dx, -area.x, 1 - area.right);
    dy = clamp(dy, -area.y, 1 - area.bottom);
    return { page, x: clamp(area.x + dx), y: clamp(area.y + dy), right: clamp(area.right + dx), bottom: clamp(area.bottom + dy) };
  }

  function resize(start, end) {
    return { page, x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
      right: Math.max(start.x, end.x), bottom: Math.max(start.y, end.y) };
  }

  function finish(cancel) {
    if (!gesture) return;
    const { pointerId, before, index, scrolling } = gesture;
    gesture = null;
    if (stage.hasPointerCapture(pointerId)) stage.releasePointerCapture(pointerId);
    if (scrolling) return;
    const tiny = (selected.right - selected.x) * paper.clientWidth < 3 || (selected.bottom - selected.y) * paper.clientHeight < 3;
    if (cancel || tiny || selected === before) {
      areas.splice(index, 1, ...(before ? [before] : []));
      selected = before;
      sync();
      if (tiny && !cancel) message('Trascina per creare un rettangolo più grande. Usa + per ingrandire la pagina.');
    } else record(before, selected, index);
  }

  stage.onpointerdown = event => {
    if (!viewport || render || operation || gesture || event.button !== 0) return;
    if (pan || copy) {
      if (event.pointerType === 'touch') return; // Native pan and inertia.
      gesture = { scrolling: true, x: stage.scrollLeft + event.clientX, y: stage.scrollTop + event.clientY, pointerId: event.pointerId };
    } else {
      if (!paper.contains(event.target)) return;
      const hit = event.target.closest('.rd-area');
      const index = hit ? Number(hit.dataset.id) : areas.length;
      const before = areas[index] || null;
      const corner = event.target.dataset.corner;
      const start = point(event);
      if (corner) {
        start.x = corner.endsWith('w') ? before.right : before.x;
        start.y = corner.startsWith('n') ? before.bottom : before.y;
      }
      gesture = { index, before, corner, start, pointerId: event.pointerId };
      selected = areas[index] = before || resize(start, start);
      sync();
    }
    event.preventDefault();
    stage.focus({ preventScroll: true });
    stage.setPointerCapture(event.pointerId);
  };
  stage.onpointermove = event => {
    if (gesture?.pointerId !== event.pointerId) return;
    if (gesture.scrolling) {
      stage.scrollLeft = gesture.x - event.clientX;
      stage.scrollTop = gesture.y - event.clientY;
      return;
    }
    const { index, before, corner, start } = gesture;
    const end = point(event);
    selected = areas[index] = before && !corner ? moved(before, end.x - start.x, end.y - start.y) : resize(start, end);
    paint();
  };
  stage.onpointerup = event => { if (gesture?.pointerId === event.pointerId) finish(false); };
  stage.onpointercancel = stage.onlostpointercapture = event => {
    if (gesture?.pointerId === event.pointerId) finish(true);
  };

  function setZoom(index) {
    if (gesture || operation || render) return;
    zoom = clamp(index, 0, levels.length - 1);
    fit();
    sync();
  }
  $('Less').onclick = () => setZoom(zoom - 1);
  $('More').onclick = () => setZoom(zoom + 1);
  $('Zoom').onclick = () => setZoom(0);
  $('Prev').onclick = () => showPage(page - 1);
  $('Next').onclick = () => showPage(page + 1);
  $('Page').onchange = () => showPage(Math.trunc(Number($('Page').value)) || page);
  $('Count').onclick = () => {
    const pages = areas.map(area => area.page).sort((a, b) => a - b);
    void showPage(pages.find(n => n > page) || pages[0]);
  };
  $('Undo').onclick = () => restore(false);
  $('Redo').onclick = () => restore(true);
  $('Draw').onclick = () => { pan = false; sync(); message(help); };
  $('Pan').onclick = () => { pan = true; sync(); message('Ingrandisci e trascina il foglio. Scegli Oscura per aggiungere altre aree.'); };
  $('Delete').onclick = () => {
    if (!selected || !editable() || gesture) return;
    const index = areas.indexOf(selected);
    areas.splice(index, 1);
    record(selected, null, index);
  };
  $('Insert').onclick = () => {
    if (!editable() || gesture) return;
    pan = false;
    const frame = stage.getBoundingClientRect();
    const center = point({ clientX: frame.x + frame.width / 2, clientY: frame.y + frame.height / 2 });
    const area = moved({ page, x: .36, right: .64, y: .47, bottom: .53 }, center.x - .5, center.y - .5);
    areas.push(area);
    record(null, area, areas.length - 1);
    message('Usa le frecce per spostare l’area. Con Maiusc regoli la dimensione. Canc la rimuove.');
    stage.focus();
  };
  resolution.onchange = () => showPage();
  dialog.onkeydown = event => {
    if (event.target.matches('input, select')) {
      if (event.key === 'Enter' && event.target === $('Page')) event.target.blur();
      return;
    }
    if (operation || gesture) return;
    const key = event.key;
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
      event.preventDefault();
      restore(event.shiftKey);
      return;
    }
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const action = { PageUp:'Prev', PageDown:'Next', '+':'More', '=':'More', '-':'Less', '0':'Zoom', Delete:'Delete' }[key];
    if (action) { event.preventDefault(); $(action).click(); return; }
    if (event.target !== stage || !editable() || !selected || pan || !key.startsWith('Arrow')) return;
    event.preventDefault();
    const dx = (Number(key === 'ArrowRight') - Number(key === 'ArrowLeft')) * 2 / paper.clientWidth;
    const dy = (Number(key === 'ArrowDown') - Number(key === 'ArrowUp')) * 2 / paper.clientHeight;
    const index = areas.indexOf(selected);
    const next = event.shiftKey ? { ...selected,
      right: clamp(selected.right + dx, Math.min(1, selected.x + .005), 1),
      bottom: clamp(selected.bottom + dy, Math.min(1, selected.y + .005), 1),
    } : moved(selected, dx, dy);
    areas[index] = next;
    record(selected, next, index);
  };

  async function processCopy() {
    if (!editable() || gesture || !areas.length) return;
    operation = new AbortController();
    const { signal } = operation;
    let pending;
    const cancelReader = () => { void pending?.destroy().catch(() => {}); };
    signal.addEventListener('abort', cancelReader, { once: true });
    $('Progress').max = count();
    $('Progress').value = 0;
    $('Cancel').disabled = false;
    message('Creazione della copia sul dispositivo…');
    sync();
    try {
      const file = await rasterize(source, areas, {
        scale: Number(resolution.value), signal,
        progress(n, total) {
          $('Progress').value = n - 1;
          $('Message').textContent = `Pagina ${n} di ${total}`;
        },
      });
      $('Progress').value = count();
      $('Message').textContent = 'Verifica della copia…';
      const data = await window.PdfEngine.readBytes(file);
      signal.throwIfAborted();
      pending = window.pdfjsLib.getDocument({ data, isEvalSupported: false, owner: 'workspace', stopAtErrors: true });
      const reader = await pending.promise;
      signal.throwIfAborted();
      if (reader.numPages !== count()) throw new Error('Conteggio delle pagine non valido.');
      copyTask = pending;
      copy = reader;
      candidate = file;
      pan = false;
    } catch (error) {
      if (pending && !signal.aborted) await pending.destroy().catch(() => {});
      if (signal.aborted) message('Elaborazione annullata. Le aree sono ancora modificabili.');
      else message(error.message || 'Impossibile creare la copia. Riduci la risoluzione e riprova.', true);
    } finally {
      signal.removeEventListener('abort', cancelReader);
      operation = null;
      if (dialog.open) {
        if (copy) await showPage();
        else sync();
      }
    }
  }

  $('Back').onclick = () => {
    if (operation) return;
    const old = copyTask;
    copyTask = copy = candidate = null;
    void showPage();
    void old.destroy().catch(() => {});
  };
  $('Apply').onclick = async () => {
    if (!copy) return processCopy();
    if (operation || render || !candidate) return;
    applying = true;
    operation = new AbortController();
    $('Message').textContent = 'Apertura nel documento…';
    $('Progress').removeAttribute('value');
    sync();
    try {
      const summary = `${areas.length} ${areas.length === 1 ? 'area oscurata' : 'aree oscurate'}. Scarica la copia e conserva l’originale separatamente.`;
      if (await onApply(candidate, summary) === true) { dialog.close('applied'); return; }
      message('Impossibile aprire la copia nel documento. Controlla lo spazio disponibile e riprova.', true);
    } catch (error) {
      message(error.message || 'Impossibile applicare la copia.', true);
    } finally {
      applying = false;
      operation = null;
      if (dialog.open) sync();
    }
  };
  $('Cancel').onclick = () => {
    if (!operation || applying) return;
    $('Cancel').disabled = true;
    $('Message').textContent = 'Annullamento…';
    operation.abort(stop());
  };
  $('Close').onclick = () => {
    if (operation) $('Cancel').click();
    else dialog.close();
  };
  dialog.oncancel = event => {
    event.preventDefault();
    if (gesture) finish(true);
    else $('Close').click();
  };

  const observer = new ResizeObserver(() => fit());
  observer.observe(stage);
  dialog.addEventListener('dragstart', event => event.preventDefault());
  document.body.append(dialog);
  dialog.showModal();
  sync();
  try {
    const data = await window.PdfEngine.readBytes(file);
    if (!dialog.open) return completed;
    sourceTask = window.pdfjsLib.getDocument({ data, isEvalSupported: false, owner: 'workspace', stopAtErrors: true });
    source = await sourceTask.promise;
    if (count() > window.PdfEngine.limits.pages) throw new Error('Troppe pagine.');
    await showPage();
  } catch {
    $('Loading').hidden = true;
    message('Impossibile leggere il PDF. Chiudi e prova con un altro documento.', true);
  }
  return completed;
}
