import { icon } from './icons.mjs';
import { createCrop } from './scanner-crop.mjs';
import { rectify } from './scanner-engine.mjs';
import { checkPhotos, createScan, decodePhoto, preparePhoto, release, wholePhoto } from './scanner-files.mjs';

const filters = [['original', 'Originale'], ['color', 'Colore'], ['gray', 'Grigio'], ['mono', 'B/N']];
const formats = 'image/jpeg,image/png,image/webp';
const action = (id, symbol, label) => `<button id="scan${id}" type="button" class="icon-button" title="${label}" aria-label="${label}">${icon(symbol)}</button>`;

function build(append) {
  const box = document.createElement('dialog');
  box.id = 'scanner';
  box.setAttribute('aria-labelledby', 'scanTitle');
  box.innerHTML = `
    <div class="scan-shell">
      <header class="scan-head">
        <h2 id="scanTitle">${icon('scan')}Scanner PDF</h2>
        <span class="scan-private">${icon('shield')}Sul dispositivo</span>
        <div id="scanMore" hidden>
          <button id="scanAdd" class="button">${icon('plus')}<span>Aggiungi</span></button>
          <button id="scanSnap" class="button scan-mobile" aria-label="Scatta un’altra foto">${icon('camera')}</button>
        </div>
        ${action('Close','close','Chiudi scanner')}
      </header>
      <input id="scanInput" type="file" accept="${formats}" multiple hidden>
      <input id="scanCamera" type="file" accept="${formats}" capture="environment" hidden>
      <section id="scanEmpty">
        <div class="scan-blank">
          <div class="scan-ill" aria-hidden="true">
            <span></span><i></i><b>${icon('frame')}</b>
          </div>
          <h3>Da una foto a un PDF</h3>
          <p>Inquadra tutto il foglio su uno sfondo a contrasto. PdfDelta cerca i bordi e raddrizza la pagina.</p>
          <div class="scan-choose">
            <button id="scanTake" class="button primary scan-mobile">${icon('camera')}Scatta foto</button>
            <button id="scanPick" class="button">${icon('image')}Scegli foto</button>
          </div>
          <small>JPG, PNG o WebP · Fino a 20 foto, 25 MiB ciascuna e 100 MiB in totale</small>
          <button id="scanExample">${icon('play')}Prova con due foto di esempio</button>
        </div>
      </section>
      <div id="scanDesk" hidden>
        <section class="scan-studio" aria-label="Modifica pagina">
          <div class="scan-bar">
            <div class="scan-mode" role="group" aria-label="Vista">
              <button id="scanEdges">Bordi</button>
              <button id="scanResult">Risultato</button>
            </div>
            <div id="scanBounds">
              <button id="scanAuto" title="Ripristina i bordi rilevati">${icon('scan')}Auto</button>
              ${action('Whole','expand','Usa tutta la foto')}
            </div>
            ${action('Rotate','rotate','Ruota il risultato di 90 gradi')}
          </div>
          <div id="scanStage" aria-label="Anteprima della pagina" role="group"></div>
          <div id="scanTip"></div>
        </section>
        <aside class="scan-panel" aria-label="Impostazioni scansione">
          <div class="scan-pages">
            <div class="scan-row">
              <h3 id="scanIndex">Pagine</h3>
              <div class="scan-order">
                ${action('Left','left','Sposta pagina prima')}
                ${action('Right','right','Sposta pagina dopo')}
                ${action('Remove','remove','Rimuovi pagina')}
              </div>
            </div>
            <div id="scanStrip" role="group" aria-label="Pagine della scansione"></div>
          </div>
          <div class="scan-filters">
            <h3>Filtro della pagina</h3>
            <div id="scanFilters" role="group" aria-label="Filtro della pagina">
              ${filters.map(([id, label]) => `<button data-filter="${id}"><canvas aria-hidden="true" width="1" height="1"></canvas><span>${label}</span></button>`).join('')}
            </div>
          </div>
          <label class="scan-paper">Formato
            <select id="scanFormat">
              <option value="fit">Come la foto ritagliata</option>
              <option value="a4">A4 con margini bianchi</option>
            </select>
          </label>
          <div class="scan-save">
            <button id="scanSave" class="button primary">${icon('download')}Scarica PDF</button>
            <button id="scanOcr" class="button" ${append ? 'hidden' : ''}>${icon('ocr')}Riconosci testo</button>
            <button id="scanOpen" class="button">${icon('plus')}${append ? 'Aggiungi al PDF' : 'Apri e modifica'}</button>
            <p>${append ? 'Le pagine saranno aggiunte in fondo al documento.' : 'Usa il riconoscimento del testo per cercare le parole nel PDF.'}</p>
          </div>
        </aside>
      </div>
      <div id="scanNotice" hidden><span role="alert"></span><div>
        <button id="scanUndo" hidden>Annulla rimozione</button>
        <button id="scanDismiss">Chiudi avviso</button>
      </div></div>
    </div>
    <div id="scanWait" hidden>
      <div><strong id="scanProgress" role="status"></strong>
        <progress aria-labelledby="scanProgress"></progress>
        <button id="scanStop" class="button">Annulla operazione</button>
      </div>
    </div>
    <dialog id="scanExit" aria-labelledby="scanExitTitle">
      <h3 id="scanExitTitle">Chiudere lo scanner?</h3>
      <p>Le foto e le modifiche non salvate andranno perse.</p>
      <button id="scanStay" class="button primary">Continua a lavorare</button>
      <button id="scanDiscard" class="button">Chiudi senza salvare</button>
    </dialog>
    <span class="sr-only" id="scanStatus" role="status"></span>`;
  return box;
}

export async function openScanner({ files = [], example = false, append = false, add, download }) {
  const box = build(append);
  const el = key => box.querySelector('#scan' + key);
  const stage = el('Stage'), shell = box.querySelector('.scan-shell');
  const pages = [];
  let active, crop, source, op, preview, filterJob, closed = false, mode = 'edges';
  let dirty = false, removed = null, refresh;
  const thumbnailButtons = [...el('Filters').querySelectorAll('button')];
  const say = text => { el('Status').textContent = text; };
  function forgetRemoval() {
    if (removed) release(removed.item.thumbnail);
    removed = null;
  }
  const error = message => {
    el('Undo').hidden = !removed;
    el('Notice').hidden = !message;
    el('Notice').querySelector('span').textContent = message || '';
  };
  const index = () => pages.indexOf(active);
  const focusHere = () => (active ? el('Strip').children[index()] : el('Pick'))?.focus({ preventScroll: true });
  function progress(label, value, total) {
    el('Progress').textContent = label;
    const bar = el('Wait').querySelector('progress');
    if (total) { bar.max = total; bar.value = value; }
    else bar.removeAttribute('value');
  }

  async function run(label, action) {
    if (op || closed) return;
    // A failed operation must not discard the only copy of a camera shot.
    el('Notice').hidden = true;
    const pending = removed;
    const previous = document.activeElement;
    const controller = new AbortController();
    op = controller;
    progress(label);
    shell.inert = true;
    el('Wait').hidden = false;
    el('Stop').disabled = false;
    el('Stop').focus({ preventScroll: true });
    try {
      await action(controller.signal);
      if (pending && pending === removed && el('Notice').hidden) forgetRemoval();
    } catch (reason) {
      if (!closed) error(controller.signal.aborted ? 'Operazione annullata. Le altre pagine restano disponibili.' : reason.message || 'Impossibile elaborare questa foto.');
    } finally {
      op = null;
      if (!closed) {
        shell.inert = false;
        el('Wait').hidden = true;
        if (active && previous === el('Close')) el('Edges').focus({ preventScroll: true });
        else if (previous?.isConnected && box.contains(previous) && previous.getClientRects().length) previous.focus({ preventScroll: true });
        else focusHere();
      }
    }
  }

  function cancel() {
    if (!op) return;
    el('Stop').disabled = true;
    progress('Annullamento…');
    op.abort();
  }
  function releaseView() {
    clearTimeout(refresh);
    preview?.abort();
    filterJob?.abort();
    crop?.destroy();
    crop = null;
    release(source);
    source = null;
    stage.querySelectorAll('canvas').forEach(release);
    stage.replaceChildren();
  }
  function close() {
    if (closed) return;
    closed = true;
    op?.abort();
    releaseView();
    pages.forEach(item => release(item.thumbnail));
    if (removed) release(removed.item.thumbnail);
    pages.length = 0;
    thumbnailButtons.forEach(button => release(button.firstElementChild));
    box.close();
  }

  function updateOrder() {
    const strip = el('Strip');
    strip.replaceChildren();
    for (const [i, item] of pages.entries()) {
      const button = document.createElement('button');
      button.setAttribute('aria-label', 'Pagina ' + (i + 1) + ', ' + item.file.name);
      button.setAttribute('aria-pressed', String(item === active));
      const number = document.createElement('span');
      number.textContent = i + 1;
      item.thumbnail.style.transform = 'rotate(' + item.rotation + 'deg)';
      item.thumbnail.setAttribute('aria-hidden', 'true');
      button.append(item.thumbnail, number);
      button.onclick = () => {
        if (active !== item) void run('Apertura pagina…', signal => select(item, signal));
      };
      strip.append(button);
    }
    const position = index();
    el('Index').textContent = 'Pagina ' + (position + 1) + ' di ' + pages.length;
    el('Left').disabled = position === 0;
    el('Right').disabled = position === pages.length - 1;
    const button = strip.children[position];
    if (button) strip.scrollLeft = button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2;
  }
  function markFilter() {
    for (const button of thumbnailButtons) button.setAttribute('aria-pressed', String(button.dataset.filter === active?.filter));
  }
  async function examples() {
    filterJob?.abort();
    filterJob = new AbortController();
    const { signal } = filterJob;
    try {
      for (const button of thumbnailButtons) {
        const sample = await rectify(active.thumbnail, active.corners, {
          signal, filter: button.dataset.filter, rotation: active.rotation, maxSide: 128,
        });
        if (signal.aborted) { release(sample); return; }
        sample.setAttribute('aria-hidden', 'true');
        release(button.firstElementChild);
        button.firstElementChild.replaceWith(sample);
      }
    } catch {
      // If the crop is smaller than a thumbnail the labels remain functional.
    }
  }
  function displayMode() {
    const edges = mode === 'edges';
    el('Edges').setAttribute('aria-pressed', String(edges));
    el('Result').setAttribute('aria-pressed', String(!edges));
    el('Bounds').hidden = !edges;
    el('Auto').disabled = !active.detected;
    stage.classList.toggle('scan-preview', !edges);
    if (edges) {
      el('Tip').textContent = active.manual ? 'Regola gli angoli e controlla il risultato.' : active.detected
        ? 'Bordi rilevati. Trascina gli angoli per correggerli.' : 'Bordi incerti. Trascina i quattro angoli del foglio.';
    } else {
      el('Tip').textContent = filters.find(([id]) => id === active.filter)[1] + ' · ' +
        (el('Format').value === 'a4' ? 'Foglio A4' : 'Formato ritagliato') + (active.rotation ? ' · ' + active.rotation + '°' : '');
    }
    say(el('Index').textContent + '. ' + el('Tip').textContent);
  }

  async function show(next) {
    if (!active || !source || closed) return;
    preview?.abort();
    preview = new AbortController();
    const { signal } = preview;
    mode = next;
    displayMode();
    markFilter();
    if (mode === 'edges') {
      stage.removeAttribute('aria-busy');
      if (!crop) {
        stage.querySelectorAll('canvas').forEach(release);
        stage.replaceChildren();
        crop = createCrop(stage, { onChange(corners) {
          active.corners = corners;
          active.manual = true;
          filterJob?.abort();
          dirty = true;
          clearTimeout(refresh);
          refresh = setTimeout(examples, 180);
        } });
      }
      crop.show(source, active.corners);
      return;
    }
    crop?.destroy();
    crop = null;
    stage.setAttribute('aria-busy', 'true');
    try {
      const canvas = await rectify(source, active.corners, {
        signal, maxSide: 1152, rotation: active.rotation, filter: active.filter,
      });
      if (signal.aborted) { release(canvas); return; }
      const holder = document.createElement('div');
      holder.className = 'scan-sheet';
      const ratio = canvas.width / canvas.height;
      holder.style.setProperty('--scan-ratio', el('Format').value === 'a4' ? (ratio > 1 ? 297 / 210 : 210 / 297) : ratio);
      canvas.setAttribute('aria-label', 'Risultato della scansione');
      holder.append(canvas);
      stage.querySelectorAll('canvas').forEach(release);
      stage.replaceChildren(holder);
    } catch (reason) {
      if (!signal.aborted) { error(reason.message); void show('edges'); }
    } finally {
      if (!signal.aborted) stage.removeAttribute('aria-busy');
    }
  }

  async function select(item, signal, nextMode = mode) {
    const decoded = await decodePhoto(item.file, signal, 1152);
    if (signal.aborted) { release(decoded); signal.throwIfAborted(); }
    // All state changes below form one commit. A later preview render can
    // be replaced, but cancelling it cannot roll back the committed edit.
    el('Stop').disabled = true;
    releaseView();
    active = item;
    source = decoded;
    el('Empty').hidden = true;
    el('Desk').hidden = el('More').hidden = false;
    updateOrder();
    void examples();
    await show(nextMode);
  }
  async function importPhotos(incoming, signal, demo = false) {
    checkPhotos([...pages.map(page => page.file), ...incoming]);
    const staged = [], failures = [];
    try {
      for (const [i, file] of incoming.entries()) {
        progress('Rilevamento bordi · ' + (i + 1) + ' di ' + incoming.length, i, incoming.length);
        try { staged.push(await preparePhoto(file, signal)); }
        catch (reason) {
          signal.throwIfAborted();
          failures.push('Foto ' + (i + 1) + '. ' + reason.message);
        }
      }
      signal.throwIfAborted();
      if (staged.length) {
        pages.push(...staged);
        await select(staged[0], signal, 'edges');
        forgetRemoval();
        if (!demo) dirty = true;
      }
    } catch (reason) {
      for (const item of staged) release(item.thumbnail);
      if (pages.includes(staged[0])) pages.splice(pages.length - staged.length, staged.length);
      throw reason;
    }
    if (failures.length) error(failures[0] + (failures.length > 1 ? ' Altre foto escluse: ' + (failures.length - 1) + '.' : ''));
  }

  function move(delta) {
    const before = index(), after = before + delta;
    if (after < 0 || after >= pages.length) return;
    dirty = true;
    pages.splice(before, 1);
    pages.splice(after, 0, active);
    updateOrder();
    say('Pagina spostata in posizione ' + (after + 1) + ' di ' + pages.length);
    if (document.activeElement?.disabled) focusHere();
  }
  async function remove(signal) {
    const old = active, at = index();
    if (pages.length === 1) {
      releaseView();
      active = null;
      pages.pop();
      mode = 'edges';
      el('Empty').hidden = false;
      el('Desk').hidden = el('More').hidden = true;
      el('Strip').replaceChildren();
    } else {
      await select(pages[at + 1] || pages[at - 1], signal);
      pages.splice(at, 1);
      updateOrder();
    }
    forgetRemoval();
    removed = { item: old, at };
    dirty = true;
    error('Pagina ' + (at + 1) + ' rimossa.');
  }
  async function save(open, signal, ocr = false) {
    const pdf = await createScan(pages, {
      signal, format: el('Format').value,
      progress: (i, total) => progress(i === total ? 'Creazione PDF…' : 'Preparazione pagina ' + (i + 1) + ' di ' + total, i, total),
    });
    signal.throwIfAborted();
    if (open) {
      el('Stop').disabled = true;
      progress('Apertura del PDF…');
      await add(pdf, ocr);
      close();
    } else {
      if (download(pdf, pdf.name) === false) return;
      dirty = false;
      el('Tip').textContent = 'Scansione.pdf · ' + Math.ceil(pdf.size / 1024) + ' KiB · Download avviato';
      say(el('Tip').textContent);
    }
  }

  el('Add').onclick = el('Pick').onclick = () => el('Input').click();
  el('Snap').onclick = el('Take').onclick = () => el('Camera').click();
  for (const input of [el('Input'), el('Camera')]) {
    input.onchange = () => {
      const photos = Array.from(input.files);
      input.value = '';
      if (photos.length) void run('Apertura foto…', signal => importPhotos(photos, signal));
    };
  }
  box.ondragover = event => event.preventDefault();
  box.ondrop = event => {
    event.preventDefault();
    const photos = Array.from(event.dataTransfer.files);
    if (photos.length && !op) void run('Apertura foto…', signal => importPhotos(photos, signal));
  };
  const loadExample = () => run('Preparazione esempio…', async signal => {
    const { scannerExample } = await import('./scanner-demo.mjs');
    await importPhotos(await scannerExample({ signal }), signal, true);
  });
  el('Example').onclick = loadExample;
  el('Edges').onclick = () => show('edges');
  el('Result').onclick = () => { void examples(); void show('result'); };
  el('Rotate').onclick = () => {
    dirty = true;
    active.rotation = (active.rotation + 90) % 360;
    updateOrder();
    void examples();
    void show('result');
  };
  el('Whole').onclick = el('Auto').onclick = event => {
    dirty = true;
    const auto = event.currentTarget === el('Auto');
    active.corners = auto ? active.original.map(point => ({ ...point })) : wholePhoto();
    active.manual = !auto;
    void examples();
    void show('edges');
  };
  el('Format').onchange = () => { dirty = true; void show('result'); };
  el('Left').onclick = () => move(-1);
  el('Right').onclick = () => move(1);
  el('Remove').onclick = () => run('Rimozione pagina…', remove);
  for (const button of thumbnailButtons) {
    button.onclick = () => {
      dirty = true;
      active.filter = button.dataset.filter;
      void show('result');
    };
  }
  el('Save').onclick = () => run('Creazione PDF…', signal => save(false, signal));
  el('Open').onclick = () => run('Creazione PDF…', signal => save(true, signal));
  el('Ocr').onclick = () => run('Creazione PDF…', signal => save(true, signal, true));
  el('Undo').onclick = () => {
    if (!removed || op) return;
    const { item, at } = removed;
    void run('Ripristino pagina…', async signal => {
      pages.splice(at, 0, item);
      try { await select(item, signal); }
      catch (reason) { pages.splice(at, 1); throw reason; }
      removed = null;
      say('Pagina ripristinata.');
    });
  };
  el('Dismiss').onclick = () => { forgetRemoval(); error(); focusHere(); };
  el('Stop').onclick = cancel;
  function requestClose() {
    if (dirty && (pages.length || removed)) el('Exit').showModal();
    else close();
  }
  el('Stay').onclick = () => el('Exit').close();
  el('Discard').onclick = () => { el('Exit').close(); close(); };
  el('Close').onclick = requestClose;
  box.oncancel = event => {
    event.preventDefault();
    if (op) { if (!el('Stop').disabled) cancel(); }
    else requestClose();
  };
  const done = new Promise(resolve => {
    box.onclose = () => { box.remove(); resolve(); };
  });
  document.body.append(box);
  box.showModal();
  if (example) void loadExample();
  else if (files.length) void run('Apertura foto…', signal => importPhotos(files, signal));
  else el('Pick').focus({ preventScroll: true });
  return done;
}
