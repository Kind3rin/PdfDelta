import { icon } from './icons.mjs';
import { readScans, pageRange, addTextLayer } from './ocr-document.mjs';
import { viewportFor, readBytes } from './pdf-engine.mjs';
import { createReview } from './ocr-review.mjs';

export async function openOcr(file, { onApply, mixed = false, confirmExport = () => true }) {
  const panel = document.createElement('dialog');
  panel.id = 'ocr';
  panel.setAttribute('aria-labelledby', 'ocrTitle');
  panel.innerHTML = `
    <header>
      <div><h2 id="ocrTitle">Riconosci testo</h2><p class="ocr-filename"></p></div>
      <button class="icon-button" id="ocrClose" aria-label="Chiudi OCR">${icon('close')}</button>
    </header>
    <div class="ocr-body">
      <section class="ocr-source" aria-label="Documento originale">
        <div class="ocr-view"><canvas aria-label="Anteprima della pagina"></canvas></div>
        <div class="ocr-pager">
          <button class="icon-button" id="ocrPrev" aria-label="Pagina precedente">${icon('left')}</button>
          <output id="ocrPage"></output>
          <button class="icon-button" id="ocrNext" aria-label="Pagina successiva">${icon('right')}</button>
        </div>
      </section>
      <section class="ocr-options">
        <div id="ocrSetup">
          <h3>Crea un PDF ricercabile</h3>
          <p>Leggi le scansioni e verifica il testo. L’aspetto delle pagine resta invariato.</p>
          <label>Lingua del documento
            <select id="ocrLanguage"><option value="ita">Italiano</option><option value="eng">Inglese</option><option value="ita+eng">Italiano e inglese</option></select>
          </label>
          <label>Pagine da leggere
            <input id="ocrRange" type="text" placeholder="Tutte le pagine" autocomplete="off" maxlength="400">
            <small>Lascia vuoto per tutte, oppure scrivi 1-3, 5.</small>
          </label>
          <label class="ocr-mixed">
            <input id="ocrMixed" type="checkbox">
            <span>Leggi anche le immagini su pagine con testo<small>Utile per ricevute e ritagli in un documento.</small></span>
          </label>
          <div class="ocr-note">${icon('shield')}<p>I file restano qui. Il primo utilizzo scarica fino a 7 MB per il riconoscimento.</p></div>
        </div>
        <div id="ocrResult" hidden>
          <h3 id="ocrHeading">Testo della pagina</h3>
          <p id="ocrConfidence"></p>
          <div id="ocrActions" hidden>
            <button type="button" id="ocrReview"><span id="ocrPending"></span>${icon('right')}</button>
            <button type="button" class="icon-button" id="ocrUndo" title="Annulla correzione" aria-label="Annulla correzione">${icon('undo')}</button>
          </div>
          <div id="ocrWords" role="group" aria-labelledby="ocrHeading" aria-describedby="ocrKeys" tabindex="0"></div>
          <span id="ocrKeys" hidden>Usa le frecce destra e sinistra per spostarti tra le parole riconosciute. Premi Invio per correggere.</span>
          <div class="ocr-tools">
            <button id="ocrCopy" class="button">${icon('copy')}Copia testo</button>
            <button id="ocrTxt" class="button">${icon('download')}Scarica TXT</button>
          </div>
          <button id="ocrReset">Cambia impostazioni</button>
        </div>
      </section>
    </div>
    <div class="ocr-bottom">
      <p id="ocrStatus" role="status"></p>
      <progress id="ocrProgress" max="1" aria-label="Avanzamento OCR" hidden></progress>
      <button id="ocrCancel" class="button" hidden>Annulla operazione</button>
      <button id="ocrStart" class="button primary" disabled>${icon('ocr')}Riconosci testo</button>
      <button id="ocrApply" class="button primary" hidden>Applica al PDF ${icon('next')}</button>
    </div>
    <dialog id="ocrEdit" aria-labelledby="ocrEditTitle">
      <h3 id="ocrEditTitle">Controlla la parola</h3>
      <p id="ocrReason"></p>
      <canvas aria-label="Dettaglio della scansione"></canvas>
      <input id="ocrCorrection" type="text" maxlength="100" aria-label="Correggi parola" autocomplete="off">
      <p>La modifica riguarda il testo copiato e ricercabile. L’immagine resta invariata.</p>
      <div class="ocr-tools">
        <button id="ocrDiscard">Chiudi</button>
        <button class="button" id="ocrSkip" hidden>Salta</button>
        <button class="button primary" id="ocrConfirm">Conferma</button>
      </div>
    </dialog>`;
  const $ = id => panel.querySelector('#' + id);
  const scope = panel.querySelector('.ocr-options');
  const status = (text, error = false) => {
    $('ocrStatus').textContent = text;
    $('ocrStatus').classList.toggle('error', error);
  };
  panel.querySelector('.ocr-filename').textContent = file.name;
  document.body.append(panel);
  $('ocrMixed').checked = mixed;
  panel.showModal();

  let task, reader, rendering, operation, pages = [], entries, index = 0, version = 0;
  let committing = false;
  const wordBox = $('ocrWords');
  const closed = new Promise(resolve => {
    panel.onclose = async () => {
      version++;
      operation?.abort();
      rendering?.cancel();
      const canvas = panel.querySelector('canvas');
      canvas.width = canvas.height = 0;
      review.reset();
      panel.remove();
      try { await task?.destroy(); } finally { resolve(); }
    };
  });
  const review = createReview(panel, {
    getEntries: () => entries, getIndex: () => index,
    showPage(n) { index = n; return display(); },
  });
  async function display() {
    const current = ++version;
    rendering?.cancel();
    const number = pages[index];
    $('ocrPrev').disabled = index === 0;
    $('ocrNext').disabled = index === pages.length - 1;
    panel.querySelector('.ocr-pager').hidden = reader.numPages === 1;
    $('ocrPage').textContent = 'Pagina ' + number + ' di ' + reader.numPages;
    if (entries) review.show(entries[index]);
    $('ocrActions').inert = true;
    wordBox.inert = true;
    try {
      const page = await reader.getPage(number);
      if (current !== version) return;
      const viewport = viewportFor(page, 920);
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-label', 'Anteprima pagina ' + number);
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const old = panel.querySelector('canvas');
      old.replaceWith(canvas);
      old.width = old.height = 0;
      rendering = page.render({ canvasContext: canvas.getContext('2d'), viewport });
      await rendering.promise;
      if (current === version) wordBox.inert = $('ocrActions').inert = false;
    } catch {
      if (current === version && panel.open) status('Anteprima non disponibile.', true);
    }
  }
  function text(entry) {
    if (entry.mixed || !entry.words.some(w => w.edited)) return entry.text.trim();
    return entry.words.map(({text, bbox}, i, all) =>
      (i === 0 ? '' : bbox.x0 < all[i-1].bbox.x0 || bbox.y0 > all[i-1].bbox.y1 ? '\n' : ' ') + text).join('');
  }
  function setWorking(running) {
    panel.querySelector('.ocr-pager').inert = running;
    $('ocrSetup').inert = $('ocrResult').inert = running;
    $('ocrStart').hidden = running || !!entries;
    $('ocrApply').hidden = running || !entries?.some(item => item.words.length);
    $('ocrProgress').hidden = $('ocrCancel').hidden = !running;
    $('ocrProgress').value = 0;
    $('ocrCancel').disabled = false;
    $('ocrClose').disabled = false;
    scope.setAttribute('aria-busy', String(running));
  }
  async function run(action, afterSuccess) {
    let completed = false;
    if (operation) return;
    operation = new AbortController();
    setWorking(true);
    try { await action(operation.signal); completed = true; }
    catch (error) {
      status(operation.signal.aborted ? 'Operazione annullata. Il documento è invariato.' : error.message, !operation.signal.aborted);
    } finally {
      committing = false;
      operation = null;
      setWorking(false);
    }
    if (completed && panel.open) afterSuccess?.();
  }
  $('ocrStart').onclick = () => run(async signal => {
    const numbers = pageRange($('ocrRange').value, reader.numPages);
    status('Controllo delle pagine…');
    const results = await readScans(reader, {
      pages: numbers, mixed: $('ocrMixed').checked, language: $('ocrLanguage').value, signal,
      progress(message, fraction) {
        $('ocrProgress').value = fraction;
        status(message + ' · ' + Math.round(fraction * 100) + '%');
      },
    });
    signal.throwIfAborted();
    entries = results;
    pages = numbers;
    index = Math.max(0, entries.findIndex(entry => entry.words.length));
    const scanned = entries.filter(entry => entry.words.length).length;
    const existing = entries.filter(entry => entry.existing).length;
    const empty = entries.length - existing - scanned;
    // A word is actionable only once the preview can supply its crop.
    // Keep the result and Apply hidden until both are ready, even on WebKit.
    await display();
    if (signal.aborted) {
      review.reset();
      entries = undefined;
      index = 0;
      pages = pageRange('', reader.numPages);
      if (panel.open) void display();
      signal.throwIfAborted();
    }
    $('ocrSetup').hidden = true;
    $('ocrResult').hidden = false;
    $('ocrTxt').disabled = $('ocrCopy').disabled = !entries.some(entry => entry.text.trim());
    status([scanned && (scanned === 1 ? '1 pagina riconosciuta' : scanned + ' pagine riconosciute'), existing && 'Già leggibili ' + existing, empty && 'Senza testo ' + empty].filter(Boolean).join(' · '));
  }, () => {
    const target = !$('ocrReview').hidden ? $('ocrReview') : wordBox;
    target.focus({ preventScroll: true });
    panel.scrollTop = panel.querySelector('.ocr-body').scrollTop = 0;
  });
  $('ocrReset').onclick = () => {
    review.reset();
    entries = undefined;
    index = 0;
    pages = pageRange('', reader.numPages);
    $('ocrSetup').hidden = false;
    $('ocrResult').hidden = true;
    status('');
    panel.scrollTop = panel.querySelector('.ocr-body').scrollTop = 0;
    setWorking(false);
    void display();
  };
  $('ocrApply').onclick = () => run(async signal => {
    status('Creazione della copia ricercabile…');
    $('ocrProgress').removeAttribute('value');
    const result = await addTextLayer(file, entries, signal);
    committing = true;
    $('ocrClose').disabled = $('ocrCancel').disabled = true;
    if (await onApply(result, 'Testo riconosciuto. Controlla la copia prima di condividerla.')) panel.close();
    else status('Impossibile applicare la copia. Controlla la memoria disponibile o scarica il testo.', true);
  });
  const joined = () => entries.map(text).join('\n\n');
  $('ocrTxt').onclick = () => {
    if (!confirmExport()) return;
    const anchor = document.createElement('a');
    anchor.download = file.name.replace(/\.pdf$/i, '') + '.txt';
    anchor.href = URL.createObjectURL(new Blob([joined()], { type: 'text/plain;charset=utf-8' }));
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  };
  $('ocrCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(joined());
      status('Testo copiato.');
    } catch { status('Copia non disponibile. Puoi scaricare il file TXT.', true); }
  };
  $('ocrPrev').onclick = () => { index--; void display(); };
  $('ocrNext').onclick = () => { index++; void display(); };
  $('ocrCancel').onclick = () => { if (!committing) operation?.abort(); };
  panel.oncancel = event => {
    if (operation) {
      event.preventDefault();
      if (!committing) operation.abort();
    }
  };
  $('ocrClose').onclick = () => { if (!committing) panel.close(); };
  try {
    const data = await readBytes(file);
    if (!panel.open) return closed;
    task = window.pdfjsLib.getDocument({ data, owner: 'workspace' });
    reader = await task.promise;
    if (!panel.open) return closed;
    pages = pageRange('', reader.numPages);
    await display();
    $('ocrStart').disabled = false;
  } catch { status('Impossibile leggere il PDF. Prova con un altro documento.', true); }
  return closed;
}
