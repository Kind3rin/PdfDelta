import { icon } from './icons.mjs';
import { readScans, pageRange, addTextLayer } from './ocr-document.mjs';
import { viewportFor, readBytes } from './pdf-engine.mjs';
import { originalPoint } from './scan-geometry.mjs';

export async function openOcr(file, { onApply }) {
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
          <h3>Da scansione a PDF ricercabile</h3>
          <p>Il testo viene aggiunto sopra le immagini senza cambiarne l’aspetto. Le pagine che contengono già testo restano invariate.</p>
          <label>Lingua del documento
            <select id="ocrLanguage"><option value="ita">Italiano</option><option value="eng">Inglese</option><option value="ita+eng">Italiano e inglese</option></select>
          </label>
          <label>Pagine da leggere
            <input id="ocrRange" type="text" placeholder="Tutte le pagine" autocomplete="off" maxlength="400">
            <small>Lascia vuoto per tutte, oppure scrivi 1-3, 5.</small>
          </label>
          <div class="ocr-note">${icon('shield')}<p>Al primo utilizzo scarichi il motore e la lingua sul dispositivo, fino a 7 MB. Il documento resta qui.</p></div>
        </div>
        <div id="ocrResult" hidden>
          <h3 id="ocrHeading">Testo della pagina</h3>
          <p id="ocrConfidence"></p>
          <div id="ocrWords" tabindex="0"></div>
          <div class="ocr-tools">
            <button id="ocrCopy" class="button">${icon('copy')}Copia testo</button>
            <button id="ocrTxt" class="button">${icon('download')}Scarica TXT</button>
          </div>
          <button id="ocrReset">Cambia impostazioni</button>
        </div>
        <div class="ocr-bottom">
          <p id="ocrStatus" role="status"></p>
          <progress id="ocrProgress" max="1" aria-label="Avanzamento OCR" hidden></progress>
          <button id="ocrCancel" class="button" hidden>Annulla operazione</button>
          <button id="ocrStart" class="button primary" disabled>${icon('ocr')}Riconosci testo</button>
          <button id="ocrApply" class="button primary" hidden>Applica al PDF ${icon('next')}</button>
        </div>
      </section>
    </div>
    <dialog id="ocrEdit" aria-labelledby="ocrEditTitle">
      <h3 id="ocrEditTitle">Controlla la parola</h3>
      <canvas aria-label="Dettaglio della scansione"></canvas>
      <input id="ocrCorrection" type="text" maxlength="100" aria-label="Correggi parola" autocomplete="off">
      <p>La modifica riguarda il testo copiato e ricercabile. L’immagine resta invariata.</p>
      <div class="ocr-tools">
        <button class="button" id="ocrDiscard">Annulla</button>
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
      panel.remove();
      try { await task?.destroy(); } finally { resolve(); }
    };
  });
  const uncertain = word => !word.edited && (word.confidence < 80 || /\d/.test(word.text));
  // Confidence scores may be high even for an incorrect date or reference.
  // Always flag numbers and compare against pixels from the same PDF page.
  const detail = $('ocrEdit');
  const input = $('ocrCorrection');
  const sample = detail.querySelector('canvas');
  detail.oncancel = event => event.stopPropagation();
  detail.onclose = () => { sample.width = sample.height = 0; };
  $('ocrDiscard').onclick = () => detail.close();
  input.oninput = () => { $('ocrConfirm').disabled = !input.value.trim(); };
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); $('ocrConfirm').click(); }
  };
  function compareWord(entry, word) {
    const source = panel.querySelector('.ocr-view canvas');
    const box = word.bbox, { width, height } = entry.viewport;
    const [cx, cy] = originalPoint(entry.inverse, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
    const w = (box.x1 - box.x0) / width * source.width;
    const h = (box.y1 - box.y0) / height * source.height;
    const scale = Math.min(4, 56 / h, 530 / w);
    sample.width = 600;
    sample.height = 136;
    const ctx = sample.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 600, 136);
    ctx.translate(300, 68);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.rotate(-entry.angle * Math.PI / 180);
    ctx.drawImage(source, -cx / width * source.width, -cy / height * source.height);
    ctx.restore();
    ctx.strokeStyle = '#db333b';
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6);
    input.value = word.text;
    input.oninput();
    detail.showModal();
    input.focus();
    input.select();
  }
  function showResult(entry) {
    $('ocrHeading').textContent = 'Testo della pagina ' + entry.number;
    if (entry.angle) $('ocrHeading').textContent += ' · ' + Math.abs(entry.angle).toLocaleString('it-IT') + '° corretti';
    wordBox.replaceChildren();
    if (entry.existing || !entry.words.length) {
      $('ocrConfidence').textContent = entry.existing ? 'Testo già presente nel PDF.' : 'Nessun testo rilevato.';
      wordBox.textContent = entry.text || 'Prova a ruotare il foglio o a scegliere un’altra lingua.';
      return;
    }
    const updateConfidence = () => {
      const count = entry.words.filter(uncertain).length;
      $('ocrConfidence').textContent = count
        ? 'Tocca le parole evidenziate per verificare numeri e letture incerte.'
        : 'Controlla il testo. Tocca una parola per correggerla.';
    };
    updateConfidence();
    let previous;
    for (const word of entry.words) {
      const { x0, y0, y1 } = word.bbox;
      const newLine = previous && (x0 < previous.x0 || y0 > previous.y1 || y1 < previous.y0);
      if (previous) wordBox.append(document.createTextNode(newLine ? '\n' : ' '));
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = word.text;
      button.title = 'Correggi parola';
      button.classList.toggle('uncertain', uncertain(word));
      button.onclick = () => {
        if (operation || wordBox.inert) return;
        compareWord(entry, word);
        $('ocrConfirm').onclick = () => {
          const value = input.value.trim();
          if (value) {
            word.text = value;
            word.edited = true;
            button.textContent = value;
            button.classList.remove('uncertain');
            updateConfidence();
          }
          detail.close();
        };
      };
      wordBox.append(button);
      previous = word.bbox;
    }
    wordBox.scrollTop = 0;
  }
  async function display() {
    const current = ++version;
    rendering?.cancel();
    const number = pages[index];
    $('ocrPrev').disabled = index === 0;
    $('ocrNext').disabled = index === pages.length - 1;
    panel.querySelector('.ocr-pager').hidden = reader.numPages === 1;
    $('ocrPage').textContent = 'Pagina ' + number + ' di ' + reader.numPages;
    if (entries) showResult(entries[index]);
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
      if (current === version) wordBox.inert = false;
    } catch {
      if (current === version && panel.open) status('Anteprima non disponibile.', true);
    }
  }
  function text(entry) {
    if (!entry.words.some(w => w.edited)) return entry.text.trim();
    return entry.words.map(({text, bbox}, i, all) =>
      (i === 0 ? '' : bbox.x0 < all[i-1].bbox.x0 || bbox.y0 > all[i-1].bbox.y1 ? '\n' : ' ') + text).join('');
  }
  function setWorking(running) {
    $('ocrSetup').inert = $('ocrResult').inert = running;
    $('ocrStart').hidden = running || !!entries;
    $('ocrApply').hidden = running || !entries?.some(item => item.words.length);
    $('ocrProgress').hidden = $('ocrCancel').hidden = !running;
    $('ocrProgress').value = 0;
    $('ocrCancel').disabled = false;
    $('ocrClose').disabled = false;
    scope.setAttribute('aria-busy', String(running));
  }
  async function run(action) {
    if (operation) return;
    operation = new AbortController();
    setWorking(true);
    try { await action(operation.signal); }
    catch (error) {
      status(operation.signal.aborted ? 'Operazione annullata. Il documento è invariato.' : error.message, !operation.signal.aborted);
    } finally {
      committing = false;
      operation = null;
      setWorking(false);
    }
  }
  $('ocrStart').onclick = () => run(async signal => {
    const numbers = pageRange($('ocrRange').value, reader.numPages);
    status('Controllo delle pagine…');
    const results = await readScans(reader, {
      pages: numbers, language: $('ocrLanguage').value, signal,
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
    $('ocrSetup').hidden = true;
    $('ocrResult').hidden = false;
    $('ocrTxt').disabled = $('ocrCopy').disabled = !entries.some(entry => entry.text.trim());
    status([scanned && (scanned === 1 ? '1 pagina riconosciuta' : scanned + ' pagine riconosciute'), existing && 'Già leggibili ' + existing, empty && 'Senza testo ' + empty].filter(Boolean).join(' · '));
    void display();
    wordBox.focus({ preventScroll: true });
    panel.scrollTop = 0;
  });
  $('ocrReset').onclick = () => {
    entries = undefined;
    index = 0;
    pages = pageRange('', reader.numPages);
    $('ocrSetup').hidden = false;
    $('ocrResult').hidden = true;
    status('');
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
