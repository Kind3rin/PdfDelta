import { icon, toolIcon } from './icons.mjs';
import { loadTask, readBytes, viewportAtScale } from './pdf-engine.mjs';
import { convertOffice } from './office-import.mjs';
import { officeResult, selectedCount } from './office-results.mjs';
import { writeArchive } from './tool-progress.mjs';
import { pdfFilename } from './workspace-model.mjs';

const formats = new Map([
  ['docx', ['Word', 'pdf-to-word']],
  ['xlsx', ['Excel', 'pdf-to-excel']],
  ['pptx', ['PowerPoint', 'pdf-to-powerpoint']],
]);
const extension = file => file.name.split('.').pop().toLowerCase();
const size = n => new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 })
  .format(n / (n >= 1000000 ? 1000000 : 1000)) + (n >= 1000000 ? ' MB' : ' kB');
const MiB = 1024 * 1024;
const artwork = ext => toolIcon({ id: formats.get(ext)[1], category: 'Converti' });
function makeDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'officeDialog';
  dialog.setAttribute('aria-labelledby', 'officeTitle');
  dialog.innerHTML = `
    <header>
      <div><h2 id="officeTitle" tabindex="-1" autofocus>Office in PDF</h2>
      <p id="officeSummary" aria-live="polite">Word, Excel e PowerPoint</p></div>
      <button id="officeClose" class="icon-button" aria-label="Chiudi">${icon('close')}</button>
    </header>
    <input id="officeInput" type="file" accept=".docx,.xlsx,.pptx" multiple hidden>
    <section id="officeWelcome" aria-label="Scegli i documenti">
      <div class="office-drop">
        <div class="office-art" aria-hidden="true">${['docx','xlsx','pptx'].map(artwork).join('')}</div>
        <h3>Da documento a PDF</h3>
        <p>Trascina fino a 10 file DOCX, XLSX o PPTX.<br>Ogni file può pesare fino a 25 MiB.</p>
        <button id="officePick" class="button primary">${icon('upload')}Scegli i file</button>
      </div>
      <h3>Prova con un esempio</h3>
      <div class="office-samples">
        ${[...formats].map(([ext, [label]]) => '<button data-office-demo="' + ext + '">' + artwork(ext) + label + '</button>').join('')}
      </div>
      <button id="officeAllSamples">Prova tutti e tre i formati ${icon('next')}</button>
    </section>
    <div id="officeReview" hidden>
      <section id="officePaper" aria-label="Anteprima PDF">
        <div id="officeViewport" tabindex="0" role="region" aria-label="Pagina ingrandibile"><div id="officeSheet"></div></div>
        <div class="office-navigation">
          <button id="officePrevious" class="icon-button" aria-label="Pagina precedente">${icon('left')}</button>
          <span id="officeNumber" aria-live="polite"></span>
          <button id="officeNext" class="icon-button" aria-label="Pagina successiva">${icon('right')}</button>
          <button id="officeZoom" aria-label="Zoom anteprima" aria-pressed="false">${icon('search')}<span>Zoom</span></button>
          <label id="officeSelection" hidden><input type="checkbox" id="officeInclude" aria-label="Includi questa pagina nel PDF"><span></span></label>
        </div>
      </section>
      <aside>
        <div class="office-queue-head"><h3 id="officeFilesTitle">Documenti</h3>
          <div id="officeOrder" role="group" aria-label="Ordine dei documenti" hidden>
            <button id="officeEarlier" class="icon-button" title="Sposta prima" aria-label="Sposta il documento prima">${icon('back')}</button>
            <button id="officeLater" class="icon-button" title="Sposta dopo" aria-label="Sposta il documento dopo">${icon('next')}</button>
          </div>
          <button id="officeAdd">${icon('plus')}Aggiungi</button>
        </div>
        <div id="officeList" role="group" aria-labelledby="officeFilesTitle"></div>
        <div id="officeDetail">
          <div id="officeOrientation" hidden>
            <label>Contenuto
              <select id="officeArea" aria-describedby="officeAreaHint">
                <option value="print">Area di stampa</option><option value="all">Tutte le celle visibili</option>
              </select>
            </label>
            <label>Orientamento
              <select id="officeLayout">
                <option value="auto">Automatico</option><option value="portrait">Verticale</option><option value="landscape">Orizzontale</option>
              </select>
            </label>
            <p id="officeAreaHint"></p>
          </div>
          <button id="officeRestore" hidden>${icon('redo')}Reincludi tutte le pagine</button>
          <p id="officeProblem" hidden></p>
          <details id="officeWarnings" hidden><summary></summary><ul></ul></details>
          <div class="office-item-actions">
            <button id="officeSingle">${icon('download')}Scarica questo PDF</button>
            <button id="officeRetry">${icon('redo')}Riprova</button>
            <button id="officeRemove">${icon('remove')}Rimuovi</button>
          </div>
        </div>
      </aside>
    </div>
    <div id="officeReport" role="status" aria-live="polite"></div>
    <footer>
      <div id="officeProgress" hidden><span></span><progress max="1" aria-label="Avanzamento"></progress></div>
      <button class="button" id="officeCancel" hidden>Annulla</button>
      <p id="officeNotice">${icon('shield')}I file restano sul dispositivo.</p>
      <button id="officeOpen" class="button" hidden>Apri e modifica</button>
      <button id="officeSave" class="button primary" hidden></button>
      <button id="officeJoin" class="button primary" hidden>${icon('download')}Unisci in PDF</button>
    </footer>`;
  return dialog;
}

function preview($, onPage) {
  let source, task, drawing, current = 1, revision = 0, zoomed = false;
  function clear() {
    revision++;
    drawing?.cancel();
    drawing = null;
    const canvas = $('Sheet').querySelector('canvas');
    if (canvas) canvas.width = canvas.height = 0;
    $('Sheet').replaceChildren();
  }
  async function release() {
    clear();
    const previous = task;
    task = source = null;
    await previous?.destroy().catch(() => {});
  }
  async function display(file, index = 1, zoom = false) {
    clear();
    const id = revision;
    zoomed = zoom;
    $('Zoom').setAttribute('aria-pressed', String(zoom));
    $('Zoom').title = zoom ? 'Adatta alla pagina' : 'Ingrandisci anteprima';
    $('Viewport').classList.toggle('office-zoom', zoom);
    $('Viewport').scrollTo(0, 0);
    for (const key of ['Previous', 'Next', 'Zoom']) $(key).disabled = true;
    $('Number').textContent = '—';
    let sheet, canvas;
    try {
      if (!file || file !== source) {
        const previous = task;
        task = source = null;
        await previous?.destroy().catch(() => {});
        if (revision !== id || !file) return;
        const data = await readBytes(file);
        if (revision !== id) return;
        task = loadTask({ data, owner: 'workspace' });
        source = file;
      }
      const pdf = await task.promise;
      if (revision !== id) return;
      current = Math.max(1, Math.min(index, pdf.numPages));
      onPage(current);
      $('Number').textContent = current + ' / ' + pdf.numPages;
      $('Previous').disabled = current === 1;
      $('Next').disabled = current === pdf.numPages;
      $('Zoom').disabled = false;
      sheet = await pdf.getPage(current);
      if (revision !== id) return;
      const box = sheet.getViewport({ scale: 1 });
      const longest = zoom ? 2600 : 1580;
      const viewport = viewportAtScale(sheet, longest / Math.max(box.width, box.height));
      canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('aria-label', 'Pagina ' + current + ' di ' + pdf.numPages);
      drawing = sheet.render({ canvasContext: canvas.getContext('2d'), viewport, background: '#fff' });
      await drawing.promise;
      if (revision !== id) return;
      $('Sheet').append(canvas);
      if (zoom) {
        const viewport = $('Viewport');
        const inset = canvas.getBoundingClientRect().left - viewport.getBoundingClientRect().left;
        const margin = Math.max(12, (viewport.clientWidth - canvas.clientWidth) / 2);
        viewport.scrollLeft = Math.max(0, inset - margin);
      }
      canvas = null;
    } catch {
      if (revision === id) $('Sheet').textContent = 'Impossibile mostrare questa anteprima.';
    } finally {
      if (canvas) canvas.width = canvas.height = 0;
      if (revision === id) drawing = null;
      sheet?.cleanup();
    }
  }
  $('Previous').onclick = () => display(source, current - 1, zoomed);
  $('Next').onclick = () => display(source, current + 1, zoomed);
  $('Zoom').onclick = () => display(source, current, !zoomed);
  return { display, release };
}

export async function openOffice({ files = [], example, download, add }) {
  const dialog = makeDialog();
  const $ = id => dialog.querySelector('#office' + id);
  let rows = [], selected, active, applying = false;
  const reader = preview($, index => {
    selected.page = index;
    selection();
  });
  const ready = () => rows.filter(row => row.output);
  const closed = new Promise(resolve => dialog.onclose = resolve);
  function message(text = '', error = false) {
    $('Report').textContent = text;
    $('Report').classList.toggle('office-error', error);
  }
  function progress(text, value) {
    $('Progress').querySelector('span').textContent = text;
    $('Progress').querySelector('progress').value = value;
  }
  function buttons() {
    const loading = !!active;
    const count = ready().length;
    $('Welcome').inert = $('Review').inert = loading;
    $('Progress').hidden = !loading;
    $('Cancel').hidden = !loading || applying;
    $('Close').disabled = loading;
    $('Notice').hidden = loading || !!count;
    $('Open').hidden = $('Save').hidden = loading || !count;
    $('Join').hidden = loading || count < 2;
    $('Open').textContent = count > 1 ? 'Apri ' + count + ' PDF' : 'Apri e modifica';
    $('Save').classList.toggle('primary', count < 2);
    $('Save').innerHTML = count > 1 ? 'Scarica ZIP' : icon('download') + 'Scarica PDF';
    $('Add').disabled = rows.length >= 10;
  }
  function selection() {
    const row = selected;
    $('Selection').hidden = !row?.output || row.pageCount < 2;
    const excluded = row?.excluded.has(row.page);
    $('Include').checked = !excluded;
    $('Selection').querySelector('span').textContent = excluded ? 'Esclusa' : 'Includi';
    $('Paper').classList.toggle('office-excluded', !!excluded);
    $('Restore').hidden = !row?.excluded.size;
    $('Area').disabled = $('Layout').disabled = !!row?.excluded.size;
    $('AreaHint').textContent = row?.excluded.size ? 'Reincludi tutte le pagine per cambiare le impostazioni.' :
      row?.printArea === 'all' ? 'Il PDF include anche i dati visibili fuori dall’area di stampa.' :
        'Per i fogli senza area di stampa si usano tutte le celle visibili.';
  }
  function order() {
    const index = rows.indexOf(selected);
    $('Order').hidden = rows.length < 2;
    $('Earlier').disabled = index <= 0;
    $('Later').disabled = index === rows.length - 1;
    selected?.button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function select(row) {
    selected = row;
    order();
    selection();
    for (const item of rows) item.button.setAttribute('aria-pressed', String(item === row));
    $('Detail').hidden = !row;
    $('Paper').classList.toggle('office-unavailable', !row?.output);
    $('Paper').classList.toggle('office-excel', !!row && extension(row.input) === 'xlsx');
    void reader.display(row?.output, row?.page);
    if (!row) return;
    $('Problem').setAttribute('role', row.error ? 'alert' : 'status');
    $('Orientation').hidden = extension(row.input) !== 'xlsx';
    $('Layout').value = row.orientation;
    $('Area').value = row.printArea;
    $('Single').hidden = !row.output || ready().length < 2;
    $('Problem').hidden = !row.error;
    $('Problem').textContent = row.error || '';
    $('Retry').hidden = !!row.output;
    const details = $('Warnings');
    details.hidden = !row.warnings.length;
    details.open = false;
    details.querySelector('summary').textContent = 'Cosa può cambiare (' + row.warnings.length + ')';
    details.querySelector('ul').replaceChildren(...row.warnings.map(value => {
      const item = document.createElement('li');
      item.textContent = value;
      return item;
    }));
  }
  function summary() {
    const count = ready().reduce((n, item) => n + selectedCount(item), 0);
    $('Summary').textContent = !rows.length ? 'Word, Excel e PowerPoint' :
      ready().length + ' di ' + rows.length + ' file · ' + count + (count === 1 ? ' pagina' : ' pagine') + ' nel PDF';
    for (const item of rows) {
      const pages = item.excluded.size ? selectedCount(item) + ' di ' + item.pageCount : item.pageCount;
      item.button.querySelector('small').textContent = item.error ? 'Da verificare' :
        item.output ? pages + (item.pageCount === 1 ? ' pagina' : ' pagine') +
          (item.excluded.size ? '' : ' · ' + size(item.output.size)) + (item.warnings.length ? ' · Note' : '') : 'In attesa';
      item.button.classList.toggle('office-issue', !!item.error);
    }
  }
  function render(row) {
    $('Welcome').hidden = !!rows.length;
    $('Review').hidden = !rows.length;
    dialog.classList.toggle('office-loaded', !!rows.length);
    dialog.classList.toggle('office-batch', rows.length > 1);
    summary();
    $('List').replaceChildren(...rows.map(item => item.button));
    select(row || ready()[0] || rows[0]);
    buttons();
  }
  function makeRow(input) {
    const button = document.createElement('button');
    button.innerHTML = artwork(extension(input)) + '<span><b></b><small></small></span>';
    button.querySelector('b').textContent = button.title = input.name;
    const row = { input, button, output: null, warnings: [], orientation: 'auto', printArea: 'print',
      page: 1, pageCount: 0, excluded: new Set() };
    button.onclick = () => select(row);
    return row;
  }

  async function job(action, commit = false) {
    if (active) return;
    active = new AbortController();
    applying = commit;
    const { signal } = active;
    message();
    progress('Preparazione…', 0);
    buttons();
    if (!commit) $('Cancel').focus({ preventScroll: true });
    try { await action(signal); }
    catch (error) {
      message(signal.aborted ? 'Operazione annullata. I PDF già pronti restano disponibili.' : error.message, !signal.aborted);
    } finally {
      applying = false;
      active = null;
      buttons();
      if (dialog.open && (!dialog.querySelector(':focus') || document.activeElement === $('Cancel'))) {
        const target = rows.length ? selected?.button : $('Pick');
        target?.focus({ preventScroll: true });
      }
    }
  }

  async function convert(list, signal) {
    try {
      for (const [i, row] of list.entries()) {
        signal.throwIfAborted();
        row.error = '';
        row.button.querySelector('small').textContent = 'Conversione…';
        try {
          const result = await convertOffice(row.input, {
            signal, orientation: row.orientation, printArea: row.printArea,
            progress: (text, fraction) => progress((i + 1) + '/' + list.length + ' · ' + text, (i + fraction) / list.length),
          });
          signal.throwIfAborted();
          const retained = ready().reduce((sum, item) => item === row ? sum : sum + item.output.size, 0);
          if (retained + result.file.size > 100 * MiB) throw new Error('I risultati superano 100 MiB. Rimuovi qualche file e riprova.');
          row.output = result.file;
          row.pageCount = result.pageCount;
          row.warnings = result.warnings;
          row.button.querySelector('small').textContent = 'Pronto';
        } catch (error) {
          if (signal.aborted) throw error;
          row.error = error.message || 'Impossibile leggere il file.';
        }
      }
    } finally {
      render(list.find(item => item.error) || list.find(item => item.output) || list[0]);
      const failed = rows.length - ready().length;
      if (failed) message('I file da verificare sono esclusi dal risultato.', true);
    }
  }

  async function receive(inputs, signal) {
    if (!inputs.length) return;
    if (inputs.some(file => !formats.has(extension(file)))) throw new Error('Scegli solo documenti DOCX, XLSX e PPTX.');
    if (rows.length + inputs.length > 10) throw new Error('Scegli fino a 10 documenti per volta.');
    if ([...rows.map(item => item.input), ...inputs].reduce((n, file) => n + file.size, 0) > 100 * MiB) {
      throw new Error('Seleziona meno file. Il totale supera 100 MiB.');
    }
    const items = inputs.map(makeRow);
    rows.push(...items);
    render(items[0]);
    await convert(items, signal);
  }
  function examples(key) {
    return job(async signal => {
      const { officeExample } = await import('./office-examples.mjs');
      const inputs = [];
      for (const ext of key === 'all' ? formats.keys() : [key]) {
        signal.throwIfAborted();
        progress('Creazione esempio ' + ext.toUpperCase() + '…', 0);
        inputs.push(await officeExample(ext, signal));
      }
      await receive(inputs, signal);
    });
  }
  function names() {
    const used = new Set();
    return ready().map(row => {
      const original = pdfFilename(row.output.name);
      let name = original, n = 1;
      while (used.has(name.normalize('NFC').toLowerCase())) name = original.slice(0, -4) + '-' + (++n) + '.pdf';
      used.add(name.normalize('NFC').toLowerCase());
      return name;
    });
  }
  function save(list, name) {
    return job(async signal => {
      const file = await officeResult(list, signal, progress);
      signal.throwIfAborted();
      download(file, name || file.name);
      message('Download avviato.');
    });
  }
  $('Join').onclick = () => save(ready());
  $('Single').onclick = () => save([selected]);
  $('Save').onclick = () => {
    const results = ready(), filenames = names();
    if (results.length === 1) return save(results, filenames[0]);
    return job(async signal => {
      const zip = new window.JSZip();
      for (const [index, item] of results.entries()) {
        const file = await officeResult([item], signal, progress);
        zip.file(filenames[index], await file.arrayBuffer());
      }
      signal.throwIfAborted();
      const blob = await writeArchive(zip, { signal, update: (text, done, total) => progress(text, done / total) });
      signal.throwIfAborted();
      download(blob, 'Documenti-Office.zip');
      message('Download avviato.');
    });
  };
  $('Open').onclick = () => job(async signal => {
    const filenames = names(), inputs = [];
    for (const [i, row] of ready().entries()) {
      const file = await officeResult([row], signal, progress);
      inputs.push(new File([file], filenames[i], { type: 'application/pdf' }));
    }
    progress('Apertura dei PDF…', 1);
    await add(inputs);
    dialog.close();
  }, true);
  function move(delta) {
    const from = rows.indexOf(selected);
    const to = from + delta;
    if (from < 0 || !rows[to]) return;
    [rows[from], rows[to]] = [rows[to], rows[from]];
    $('List').replaceChildren(...rows.map(item => item.button));
    order();
    message('Documento spostato in posizione ' + (to + 1) + ' di ' + rows.length + '.');
  }
  $('Earlier').onclick = () => move(-1);
  $('Later').onclick = () => move(1);
  $('Include').onchange = () => {
    if ($('Include').checked) selected.excluded.delete(selected.page);
    else if (selectedCount(selected) === 1) {
      $('Include').checked = true;
      return message('Conserva almeno una pagina oppure rimuovi il documento.', true);
    } else selected.excluded.add(selected.page);
    message();
    selection();
    summary();
  };
  $('Restore').onclick = () => {
    selected.excluded.clear();
    message();
    selection();
    summary();
    $('Include').focus();
  };
  $('Retry').onclick = () => job(signal => convert([selected], signal));
  $('Remove').onclick = () => {
    rows = rows.filter(item => item !== selected);
    message();
    render();
    (selected?.button || $('Pick')).focus({ preventScroll: true });
  };
  $('Layout').onchange = $('Area').onchange = () => {
    selected.orientation = $('Layout').value;
    selected.printArea = $('Area').value;
    // Drop the previous copy before trying the new scope, even on failure
    // or cancellation. It may include data outside the print area.
    selected.output = null;
    selected.page = 1;
    selected.pageCount = 0;
    selected.warnings = [];
    select(selected);
    job(signal => convert([selected], signal));
  };
  $('Pick').onclick = $('Add').onclick = () => $('Input').click();
  $('Input').onchange = () => {
    const inputs = [...$('Input').files];
    $('Input').value = '';
    if (inputs.length) job(signal => receive(inputs, signal));
  };
  dialog.addEventListener('dragover', event => { event.preventDefault(); });
  dialog.addEventListener('drop', event => {
    event.preventDefault();
    if (!active && event.dataTransfer.files.length) job(signal => receive([...event.dataTransfer.files], signal));
  });
  for (const button of dialog.querySelectorAll('[data-office-demo]')) button.onclick = () => examples(button.dataset.officeDemo);
  $('AllSamples').onclick = () => examples('all');
  $('Close').onclick = () => dialog.close();
  $('Cancel').onclick = () => active?.abort();
  dialog.oncancel = event => {
    if (!active) return;
    event.preventDefault();
    if (!applying) active.abort();
  };
  document.body.append(dialog);
  dialog.showModal();
  const queueResize = new ResizeObserver(order);
  queueResize.observe($('List'));
  try {
    if (example) await examples(example);
    else if (files.length) await job(signal => receive(files, signal));
    await closed;
  } finally {
    active?.abort();
    queueResize.disconnect();
    dialog.remove();
    await reader.release();
  }
}
