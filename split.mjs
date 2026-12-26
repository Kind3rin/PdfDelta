import { loadTask, readBytes } from './pdf-engine.mjs';
import { icon, toolIcon } from './icons.mjs';
import { pdfFilename } from './workspace-model.mjs';
import { splitDocument } from './split-engine.mjs';
import { observePages } from './split-preview.mjs';
import { writeArchive } from './tool-progress.mjs';

const range = ({ start, end }, separator = '–') => start === end ? String(start) : start + separator + end;
const bytes = value => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 }).format(
  value / (value >= 1e6 ? 1e6 : 1000)) + (value >= 1e6 ? ' MB' : ' kB');

// Bookmarks can be URLs, named destinations, references or direct page indices.
// Read local destinations only and never follow a link supplied by a PDF.
async function chapters(pdf) {
  const starts = new Map();
  const outline = await pdf.getOutline().catch(() => null);
  for (const item of (outline || []).slice(0, 1000)) {
    if (!item.dest || item.url || item.action) continue;
    try {
      const dest = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest;
      if (!Array.isArray(dest) || dest[0] == null) continue;
      const index = Number.isInteger(dest[0]) ? dest[0] : await pdf.getPageIndex(dest[0]);
      if (index >= 0 && index < pdf.numPages && !starts.has(index + 1)) {
        starts.set(index + 1, String(item.title || '').slice(0, 160));
      }
    } catch { /* Skip a broken destination without losing the other chapters. */ }
  }
  return starts;
}

function uniqueNames(groups, stem, edits, titles) {
  const used = new Set(), counts = new Map();
  return groups.map(group => {
    const fallback = stem + '-' + range(group, '-');
    const proposed = edits.get(range(group)) || titles?.get(group.start) || fallback;
    const base = pdfFilename(proposed) || pdfFilename(fallback);
    const key = base.normalize('NFC').toLowerCase();
    let name = base, n = counts.get(key) || 1;
    while (used.has(name.normalize('NFC').toLowerCase())) name = base.slice(0, -4) + ' (' + (++n) + ').pdf';
    counts.set(key, n);
    used.add(name.normalize('NFC').toLowerCase());
    return name;
  });
}

function createDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'splitDialog';
  dialog.setAttribute('aria-labelledby', 'splitTitle');
  dialog.innerHTML = `
    <header>${toolIcon({ id: 'split' })}<div><h2 id="splitTitle" tabindex="-1" autofocus>Dividi PDF</h2><p id="splitInfo"></p></div>
      <button id="splitClose" class="icon-button" aria-label="Chiudi">${icon('close')}</button>
    </header>
    <div class="split-options">
      <div role="group" aria-label="Come dividere il PDF" class="split-modes">
        <button id="splitEvery" data-mode="every">Pagine</button>
        <button id="splitManual" data-mode="manual">Tagli</button>
        <button id="splitOutline" data-mode="outline" hidden>Segnalibri</button>
        <button id="splitSize" data-mode="size">Dimensione</button>
      </div>
      <label id="splitInterval">Un PDF ogni <input id="splitCount" type="number" inputmode="numeric" min="1" value="1" aria-label="Pagine per PDF"> <span>pagina</span></label>
      <label id="splitLimit" hidden>Massimo <input id="splitMB" inputmode="decimal" value="5" maxlength="9" aria-label="Dimensione massima in MB"> MB per PDF</label>
      <button hidden id="splitClear">Rimuovi tutti i tagli</button>
      <span hidden id="splitChapters">Un file per capitolo</span>
    </div>
    <div class="split-body">
      <section id="splitPages" aria-label="Pagine da separare">
        <p id="splitHint"></p><div id="splitGrid"></div>
      </section>
      <section id="splitResults" aria-label="File da scaricare">
        <h3 id="splitTotal"></h3><div id="splitRows"></div>
      </section>
    </div>
    <footer>
      <div class="split-feedback"><span id="splitStatus" role="status"></span>
        <progress id="splitProgress" max="1" aria-label="Avanzamento" hidden></progress></div>
      <button id="splitSwitch">Nomi e file</button>
      <button id="splitStop" class="button" hidden>Annulla</button>
      <button id="splitSave" class="button primary"></button>
    </footer>`;
  return dialog;
}

export async function openSplit(file, { download }) {
  const task = loadTask({ data: await readBytes(file), owner: 'workspace' });
  const dialog = createDialog();
  let unobserve, operation;
  try {
    const pdf = await task.promise;
    const count = pdf.numPages;
    const $ = id => dialog.querySelector('#split' + id);
    const stem = [...(pdfFilename(file.name) || 'Documento.pdf').slice(0, -4)].slice(0, 46).join('');
    const edits = new Map(), cuts = new Set();
    let mode = 'every', parts, groups = [], titles = new Map(), names = [];
    let maxBytes, validation;
    $('Count').max = count;
    $('Info').textContent = file.name + ' · ' + (count === 1 ? '1 pagina' : count + ' pagine') + ' · ' + bytes(file.size);
    const sheets = Array.from({ length: count }, (_, i) => {
      const n = i + 1;
      const el = document.createElement('div');
      el.className = 'split-page';
      el.innerHTML = '<button class="split-sheet" aria-label="Ingrandisci pagina ' + n + '"></button><span>' + n + '</span><b></b>';
      const button = el.querySelector('button');
      const badge = el.querySelector('b');
      let cut;
      if (n < count) {
        cut = document.createElement('button');
        cut.dataset.cut = n;
        cut.innerHTML = icon('scissors');
        cut.title = 'Taglio dopo pagina ' + n;
        cut.setAttribute('aria-label', cut.title);
        cut.onclick = () => {
          if (operation) return;
          if (cuts.has(n)) cuts.delete(n); else cuts.add(n);
          change('manual');
        };
        el.append(cut);
      }
      $('Grid').append(el);
      return { button, cut, badge };
    });

    function status(message = '', error = false) {
      $('Status').textContent = message;
      $('Status').classList.toggle('split-error', error);
    }

    function resolveNames() {
      names = uniqueNames(groups, stem, edits, mode === 'outline' ? titles : null);
    }

    function showResults(show) {
      dialog.classList.toggle('split-show-files', show);
      $('Switch').textContent = show ? 'Pagine' : 'Nomi e file';
    }

    function renderRows() {
      resolveNames();
      const total = groups.length;
      const measuring = mode === 'size' && !parts;
      $('Total').textContent = measuring ? 'Peso dei file' : total ? total + ' PDF' : 'Nessun file';
      $('Switch').hidden = !total;
      $('Save').disabled = !!validation;
      $('Save').innerHTML = measuring ? icon('search') + 'Trova i tagli' : icon('download') +
        (total > 1 ? 'Scarica ' + total + ' PDF · ZIP' : 'Scarica PDF');
      if (!total) {
        showResults(false);
        $('Rows').textContent = measuring ? 'Trova i tagli per verificare il peso effettivo di ogni PDF.' : '';
        return;
      }
      const rows = groups.map((group, i) => {
        const row = document.createElement('div');
        row.className = 'split-result';
        row.innerHTML = '<label></label><small>.pdf</small><input type="text" autocomplete="off" maxlength="100"><button>' + icon('download') + '</button>';
        const label = row.querySelector('label');
        const input = row.querySelector('input');
        const button = row.querySelector('button');
        label.htmlFor = input.id = 'splitName' + i;
        label.textContent = 'PDF ' + (i + 1) + ' · ' + (group.start === group.end ? 'Pag. ' : 'Pagg. ') + range(group) +
          (parts ? ' · ' + bytes(parts[i].blob.size) : '');
        input.value = names[i].slice(0, -4);
        input.oninput = () => edits.set(range(group), input.value);
        input.onchange = () => {
          resolveNames();
          $('Rows').querySelectorAll('input').forEach((field, j) => { field.value = names[j].slice(0, -4); });
        };
        input.onkeydown = event => { if (event.key === 'Enter') input.blur(); };
        button.title = 'Scarica solo PDF ' + (i + 1);
        button.setAttribute('aria-label', button.title);
        button.onclick = () => save(i);
        return row;
      });
      $('Rows').replaceChildren(...rows);
    }

    function render() {
      let number = 1;
      for (const [i, { cut, badge }] of sheets.entries()) {
        badge.textContent = groups.length ? 'PDF ' + number : '';
        badge.hidden = !groups.length;
        if (cut) {
          cut.setAttribute('aria-pressed', String(cuts.has(i + 1)));
          cut.disabled = !groups.length;
          if (cuts.has(i + 1)) number++;
        }
      }
      $('Hint').textContent = count === 1 ? 'Il documento contiene una sola pagina.' :
        mode === 'size' ? 'Il limite vale per ogni PDF prima della creazione dello ZIP.' :
        mode === 'outline' ? 'I titoli dei segnalibri diventano i nomi dei file.' :
        'Tocca le forbici per aggiungere o togliere un taglio.';
      renderRows();
      status(validation, !!validation);
    }

    function change(next) {
      if (operation) return;
      validation = '';
      mode = next;
      parts = undefined;
      for (const button of dialog.querySelectorAll('[data-mode]')) {
        button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
      }
      $('Interval').hidden = mode !== 'every';
      $('Limit').hidden = mode !== 'size';
      $('Clear').hidden = mode !== 'manual';
      $('Chapters').hidden = mode !== 'outline';
      if (mode !== 'manual') cuts.clear();
      if (mode === 'every') {
        const size = $('Count').valueAsNumber;
        $('Interval').lastElementChild.textContent = size === 1 ? 'pagina' : 'pagine';
        if (!Number.isInteger(size) || size < 1 || size > count) validation = 'Indica un numero intero da 1 a ' + count + '.';
        else for (let n = size; n < count; n += size) cuts.add(n);
      } else if (mode === 'outline') {
        for (const n of titles.keys()) if (n > 1) cuts.add(n - 1);
      } else if (mode === 'size') {
        const value = $('MB').value.trim().replace(',', '.');
        maxBytes = Math.round(Number(value) * 1e6);
        if (!/^\d+(?:\.\d{1,3})?$/.test(value) || maxBytes < 1000 || maxBytes > 105e6) {
          validation = 'Indica da 0,001 a 105 MB, con massimo tre decimali.';
        }
      }
      groups = [];
      if (mode !== 'size' && !validation) {
        let start = 1;
        for (let end = 1; end <= count; end++) {
          if (!cuts.has(end) && end !== count) continue;
          groups.push({ start, end });
          start = end + 1;
        }
      }
      render();
    }

    function lock(locked) {
      for (const node of dialog.querySelectorAll('.split-options,.split-body')) node.inert = locked;
      $('Close').disabled = locked;
      $('Stop').hidden = $('Progress').hidden = !locked;
      $('Save').hidden = locked;
      $('Switch').disabled = locked;
      if (locked) $('Stop').focus({ preventScroll: true });
    }

    async function save(index) {
      if (operation || validation) return;
      const trigger = document.activeElement;
      const measuring = mode === 'size' && !parts;
      const { signal } = operation = new AbortController();
      lock(true);
      function progress(message, fraction) {
        $('Progress').value = fraction;
        status(message);
      }
      try {
        resolveNames();
        const all = index === undefined && groups.length > 1;
        if (!parts) {
          const output = await splitDocument(file, {
            groups, maxBytes: measuring ? maxBytes : undefined, only: index, signal,
            progress: (message, fraction) => progress(message, fraction * (all ? .8 : 1)),
          });
          signal.throwIfAborted();
          if (index !== undefined) {
            if (download(output[0].blob, names[index]) === false) return status('Download annullato.');
            status('Download avviato · ' + names[index]);
            return;
          }
          parts = output;
          if (measuring) {
            groups = parts.map(({ start, end }) => ({ start, end }));
            cuts.clear();
            for (const part of parts) if (part.end !== count) cuts.add(part.end);
            render();
            status(groups.length === 1 ? 'Tutte le pagine rientrano in un PDF.' : 'Peso verificato per tutti i PDF.');
            return;
          }
          renderRows();
        }
        let blob, name;
        if (all) {
          const zip = new window.JSZip();
          for (const [i, part] of parts.entries()) {
            signal.throwIfAborted();
            zip.file(names[i], await part.blob.arrayBuffer());
          }
          signal.throwIfAborted();
          blob = await writeArchive(zip, { signal, update: (message, done, total) => progress(message, .8 + .2 * done / total) });
          name = stem + '-diviso.zip';
        } else {
          blob = parts[index ?? 0].blob;
          name = names[index ?? 0];
        }
        signal.throwIfAborted();
        if (download(blob, name) === false) return status('Download annullato.');
        status('Download avviato · ' + name);
      } catch (error) {
        status(signal.aborted ? 'Operazione annullata.' : error.message || 'Impossibile creare i PDF.', !signal.aborted);
      } finally {
        operation = null;
        lock(false);
        const target = trigger?.isConnected && trigger !== document.body ? trigger : $('Save');
        target.focus({ preventScroll: true });
      }
    }

    $('Count').oninput = () => change('every');
    $('MB').oninput = () => change('size');
    $('Clear').onclick = () => { cuts.clear(); change('manual'); };
    for (const button of dialog.querySelectorAll('[data-mode]')) button.onclick = () => {
      if (button.dataset.mode === mode) return;
      if (button.dataset.mode === 'manual') cuts.clear();
      change(button.dataset.mode);
      showResults(false);
    };
    $('Switch').onclick = () => showResults(!dialog.classList.contains('split-show-files'));
    $('Save').onclick = () => save();
    $('Stop').onclick = () => operation?.abort();
    $('Close').onclick = () => dialog.close();
    dialog.oncancel = event => { if (operation) { event.preventDefault(); operation.abort(); } };
    const closed = new Promise(resolve => dialog.onclose = resolve);
    document.body.append(dialog);
    change('every');
    dialog.showModal();
    unobserve = observePages(pdf, $('Pages'), sheets.map(item => item.button));
    void chapters(pdf).then(result => {
      titles = result;
      $('Outline').hidden = ![...titles.keys()].some(n => n > 1);
    }).catch(() => { /* An unreadable outline must not prevent manual cuts. */ });
    await closed;
  } finally {
    operation?.abort();
    unobserve?.();
    dialog.remove();
    await task.destroy();
  }
}
