import { createBatchReader } from './pdf-engine.mjs';
import { icon } from './icons.mjs';
import { examples, maxFiles, maxPresets, maxTotal, operations, outputName, processPdf, stepFor, validatePreset } from './workflow-model.mjs';

const key = 'pdfdelta-workflows-v1';
const size = n => new Intl.NumberFormat('it', { maximumFractionDigits: 1 }).format(n >= 1048576 ? n / 1048576 : n / 1024) + (n >= 1048576 ? ' MB' : ' KB');
const count = n => `${n} PDF`;

function loadPresets() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(saved) || saved.length > maxPresets) return [];
    return saved.map(validatePreset);
  } catch { return []; }
}

function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function button(label, symbol, handler) {
  const control = document.createElement('button');
  control.type = 'button';
  control.title = label;
  control.setAttribute('aria-label', label);
  if (symbol) control.innerHTML = icon(symbol);
  else control.textContent = label;
  control.onclick = handler;
  return control;
}

function archive(files, signal, report) {
  const zip = new window.JSZip();
  for (const file of files) zip.file(file.name, file);
  const stream = zip.generateInternalStream({ type: 'uint8array', streamFiles: true, compression: 'STORE' });
  return new Promise((resolve, reject) => {
    const chunks = [];
    const halt = () => {
      stream.pause();
      chunks.length = 0;
      reject(signal.reason);
    };
    signal.addEventListener('abort', halt, { once: true });
    stream.on('data', (chunk, meta) => {
      if (signal.aborted) return;
      chunks.push(chunk);
      report(meta.percent / 100);
    }).on('error', reject).on('end', () => {
      signal.removeEventListener('abort', halt);
      resolve(new File(chunks, 'PdfDelta-risultati.zip', { type: 'application/zip' }));
    }).resume();
  });
}

export function openWorkflow({ files = [], onApply, onExample, confirmExport = () => true } = {}) {
  const open = document.querySelector('#workflow[open]');
  if (open) return open;
  const dialog = document.createElement('dialog');
  dialog.id = 'workflow';
  dialog.setAttribute('aria-labelledby', 'wfTitle');
  dialog.innerHTML = `
    <header>
      <span class="wf-emblem">${icon('workflow')}</span>
      <div><h2 id="wfTitle">Automazioni PDF</h2>
      <p>Prepara una copia di ogni file con gli stessi passaggi.</p></div>
      <button class="dialog-close" aria-label="Chiudi automazioni">${icon('close')}</button>
    </header>
    <div class="wf-body">
      <section class="wf-settings" aria-label="Modello">
        <h3><label for="wfPreset">Modello</label></h3>
        <select id="wfPreset"></select>
        <ol id="wfSteps" aria-label="Passaggi in ordine di esecuzione"></ol>
        <label class="wf-add-step">${icon('plus')}<select id="wfStep" aria-label="Aggiungi passaggio"></select></label>
        <details id="wfManage">
          <summary>Salva o importa un modello</summary>
          <p>Il modello include i passaggi e il testo della filigrana. I PDF restano esclusi.</p>
          <label for="wfName">Nome del modello</label>
          <input id="wfName" maxlength="50" autocomplete="off" placeholder="Es. Invio preventivi">
          <div class="wf-tools">
            <button id="wfSave">Salva qui</button>
            <button id="wfExport">Esporta JSON</button>
            <button id="wfImport">Importa JSON</button>
            <button id="wfDelete" hidden>Elimina</button>
          </div>
          <input type="file" id="wfJson" accept=".json,application/json" hidden>
        </details>
      </section>
      <section class="wf-documents" aria-labelledby="wfQueueTitle">
        <div class="wf-row"><h3 id="wfQueueTitle">Documenti</h3><span id="wfCount"></span></div>
        <button id="wfAdd">${icon('upload')}<strong>Aggiungi PDF</strong><small>o trascinali qui</small></button>
        <button id="wfDemo" class="button">${icon('play')}Prova con 3 PDF di esempio</button>
        <input type="file" id="wfFiles" accept=".pdf,application/pdf" multiple hidden>
        <ul id="wfQueue"></ul>
        <p class="wf-limits">Fino a 50 PDF, 100 MB per file e 200 MB totali. Le copie restano disponibili finché questa finestra è aperta.</p>
      </section>
    </div>
    <footer>
      <div class="wf-information">
        <div id="wfNotice" role="status" aria-live="polite"></div>
        <progress id="wfProgress" aria-label="Avanzamento automazione" max="1" hidden></progress>
      </div>
      <div class="wf-actions">
        <button id="wfCancel" class="button" hidden>Interrompi</button>
        <button id="wfZip" class="button" hidden>${icon('download')}Scarica ZIP</button>
        <button id="wfRun" class="button primary">Esegui</button>
      </div>
    </footer>`;
  document.body.append(dialog);
  const $ = id => dialog.querySelector('#wf' + id);
  const queue = [];
  let saved = loadPresets(), steps = [], active, picked = -1;
  const ready = () => queue.filter(item => item.output);
  const notice = (text, error = false) => {
    $('Notice').textContent = text;
    $('Notice').classList.toggle('wf-error', error);
  };

  function updateButtons() {
    const completed = ready().length;
    const pending = queue.length - completed;
    $('Run').disabled = !!active || !pending || !steps.length;
    $('Run').hidden = !!active || (!pending && completed > 0);
    $('Run').textContent = !queue.length ? 'Esegui' : `Esegui su ${count(pending)}`;
    $('Zip').hidden = !!active || !completed;
    $('Count').textContent = queue.length ? count(queue.length) + ' · ' + size(queue.reduce((n, item) => n + item.file.size, 0)) : '';
    $('Add').classList.toggle('wf-compact', !!queue.length);
    $('Demo').hidden = !onExample || !!queue.length;
    $('Delete').hidden = picked < examples.length;
    $('Save').textContent = picked >= examples.length && saved[picked - examples.length]?.name === $('Name').value.trim() ? 'Aggiorna' : 'Salva qui';
  }

  function displayItem(item) {
    const row = document.createElement('li');
    row.dataset.state = item.state;
    row.innerHTML = `<span class="wf-file">${icon(item.output ? 'check' : 'files')}</span>
      <div class="wf-entry"><strong></strong><small></small></div><div class="wf-tools"></div>`;
    const title = row.querySelector('strong');
    title.textContent = item.output?.name || item.file.name;
    title.title = item.file.name;
    const detail = row.querySelector('small');
    detail.textContent = item.message || size(item.file.size);
    item.detail = detail;
    const tools = row.querySelector('.wf-tools');
    if (item.output) {
      const save = button('Scarica ' + item.output.name, 'download', () => confirmExport() && download(item.output));
      save.dataset.download = '';
      tools.append(save);
      if (onApply) {
        const apply = button('Apri', null, () => applyResult(item));
        apply.title = 'Apri questa copia nello spazio PDF e chiudi le automazioni';
        apply.dataset.apply = '';
        tools.append(apply);
      }
    }
    if (item.state === 'failed' || item.state === 'stopped') {
      const retry = button('Riprova', null, () => run([item]));
      retry.dataset.retry = '';
      tools.append(retry);
    }
    tools.append(button('Rimuovi ' + item.file.name, 'close', () => {
      if (active) return;
      queue.splice(queue.indexOf(item), 1);
      displayQueue();
      summary();
    }));
    if (item.row?.isConnected) item.row.replaceWith(row);
    else $('Queue').append(row);
    item.row = row;
  }

  function displayQueue() {
    $('Queue').replaceChildren();
    for (const item of queue) displayItem(item);
    updateButtons();
  }

  function summary() {
    if (!queue.length) return notice('I file vengono elaborati sul tuo dispositivo.');
    const failed = queue.filter(item => item.state === 'failed').length;
    const done = ready().length;
    const parts = [`${done} di ${queue.length} completati`];
    if (failed) parts.push(failed === 1 ? '1 errore' : failed + ' errori');
    if (queue.length - done - failed) parts.push((queue.length - done - failed) + ' in attesa');
    notice(parts.join(' · '));
  }

  function enqueue(inputs) {
    if (active || !inputs.length) return;
    if (queue.length + inputs.length > maxFiles) return notice('Scegli al massimo 50 PDF alla volta.', true);
    const total = [...queue.map(item => item.file), ...inputs].reduce((n, file) => n + file.size, 0);
    if (total > maxTotal) return notice('I file superano 200 MB. Rimuovi qualche file e riprova.', true);
    if (inputs.some(f => !/\.pdf$/i.test(f.name))) return notice('Seleziona solo file con estensione PDF.', true);
    const names = new Set(queue.map(item => item.name.normalize('NFC').toLowerCase()));
    for (const file of inputs) queue.push({ file, name: outputName(file.name, names), state: 'pending' });
    displayQueue();
    summary();
  }

  function invalidate() {
    if (queue.some(item => item.state !== 'pending')) {
      for (const item of queue) Object.assign(item, { output: null, message: '', state: 'pending' });
      displayQueue();
      notice('Passaggi aggiornati. Esegui di nuovo sugli originali.');
    }
    updateButtons();
  }
  function modified() {
    if (picked !== -1) {
      picked = -1;
      $('Preset').value = '-1';
    }
    invalidate();
  }
  function renderSteps() {
    const list = $('Steps');
    list.replaceChildren();
    steps.forEach((step, index) => {
      const { name, choices, hint } = operations[step.type];
      const row = document.createElement('li');
      row.dataset.step = step.type;
      row.innerHTML = `<span class="wf-order">${index + 1}</span><div class="wf-step"><strong>${name}</strong></div><div class="wf-tools"></div>`;
      const main = row.querySelector('.wf-step');
      if (choices || step.type === 'watermark') {
        const field = document.createElement(choices ? 'select' : 'input');
        field.setAttribute('aria-label', name);
        if (choices) {
          for (const [value, text] of Object.entries(choices)) field.add(new Option(text, value));
        } else {
          field.maxLength = 60;
          field.autocomplete = 'off';
          field.placeholder = 'Testo della filigrana';
        }
        field.value = step.value;
        field.oninput = () => { step.value = field.value; modified(); };
        main.append(field);
      }
      if (hint) {
        const note = document.createElement('small');
        note.textContent = hint;
        main.append(note);
      }
      const tools = row.querySelector('.wf-tools');
      const move = delta => {
        const target = index + delta;
        steps.splice(target, 0, ...steps.splice(index, 1));
        modified();
        renderSteps();
        list.children[target].querySelector('button:not(:disabled)').focus();
      };
      const up = button('Sposta prima ' + name, 'down', () => move(-1));
      up.className = 'wf-up';
      up.disabled = index === 0;
      const down = button('Sposta dopo ' + name, 'down', () => move(1));
      down.disabled = index === steps.length - 1;
      tools.append(up, down, button('Rimuovi ' + name, 'close', () => {
        steps.splice(index, 1);
        modified();
        renderSteps();
        $('Step').focus();
      }));
      list.append(row);
    });
    const add = $('Step');
    add.replaceChildren(new Option('Aggiungi passaggio', ''));
    for (const [type, action] of Object.entries(operations)) {
      if (!steps.some(step => step.type === type)) add.add(new Option(action.name, type));
    }
    add.parentElement.hidden = add.length === 1;
    updateButtons();
  }

  function selectPreset(index, custom) {
    const preset = custom || [...examples, ...saved][index];
    const changed = JSON.stringify(steps) !== JSON.stringify(preset.steps);
    picked = index;
    steps = preset.steps.map(step => ({ ...step }));
    $('Name').value = index >= 0 && index < examples.length ? '' : preset.name;
    const select = $('Preset');
    const customOption = new Option('Personalizzato', '-1');
    customOption.disabled = true;
    select.replaceChildren(customOption);
    for (const [i, entry] of [...examples, ...saved].entries()) {
      select.add(new Option((i < examples.length ? '' : '★  ') + entry.name, String(i)));
    }
    select.value = String(index);
    renderSteps();
    if (changed) invalidate();
  }
  $('Preset').onchange = () => selectPreset(Number($('Preset').value));
  $('Step').onchange = () => {
    if (!$('Step').value) return;
    steps.push(stepFor($('Step').value));
    modified();
    renderSteps();
    $('Steps').lastChild.querySelector('input,select,button:not(:disabled)').focus();
  };
  $('Name').oninput = updateButtons;

  function model(forStorage = false) {
    const name = $('Name').value.trim() || (forStorage ? '' : examples[picked]?.name || 'Personalizzato');
    return validatePreset({ version: 1, name, steps });
  }
  function store(next) {
    if (next.length > maxPresets) throw new Error('Hai raggiunto 20 modelli. Elimina un modello prima di salvarne un altro.');
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { throw new Error('Memoria locale non disponibile. Puoi esportare il modello in JSON.'); }
    saved = next;
  }
  $('Save').onclick = () => {
    try {
      const entry = model(true);
      const index = saved.findIndex(preset => preset.name.toLowerCase() === entry.name.toLowerCase());
      if (index >= 0 && picked !== index + examples.length && !confirm('Sostituire il modello «' + saved[index].name + '»?')) return;
      const next = [...saved];
      const target = index < 0 ? saved.length : index;
      next[target] = entry;
      store(next);
      selectPreset(examples.length + target);
      notice('Modello salvato su questo dispositivo.');
    } catch (error) { notice(error.message, true); }
  };
  $('Delete').onclick = () => {
    if (picked < examples.length || !confirm('Eliminare questo modello dal dispositivo?')) return;
    try {
      store(saved.filter((_, i) => i !== picked - examples.length));
      selectPreset(0);
      notice('Modello eliminato.');
    } catch (error) { notice(error.message, true); }
  };
  $('Export').onclick = () => {
    try {
      const entry = model();
      download(new File([JSON.stringify(entry, null, 2)], 'PdfDelta-modello.json', { type: 'application/json' }));
    } catch (error) { notice(error.message, true); }
  };
  $('Import').onclick = () => $('Json').click();
  $('Json').onchange = async () => {
    const file = $('Json').files[0];
    $('Json').value = '';
    if (!file || active) return;
    if (file.size > 16384) return notice('Il modello supera il limite di 16 KB.', true);
    try {
      const content = JSON.parse(await file.text());
      if (!dialog.open || active) return;
      selectPreset(-1, validatePreset(content));
      notice('Modello importato. Per conservarlo usa “Salva qui”.');
    } catch { notice('Modello non valido. Scegli un file JSON esportato da PdfDelta.', true); }
  };

  function lock(mode) {
    active = new AbortController();
    dialog.querySelector('.wf-body').inert = true;
    dialog.querySelector('.dialog-close').disabled = true;
    $('Progress').hidden = $('Cancel').hidden = mode === 'apply';
    $('Progress').value = 0;
    $('Cancel').disabled = false;
    updateButtons();
    if (!$('Cancel').hidden) $('Cancel').focus({ preventScroll: true });
    return active.signal;
  }
  function unlock() {
    active = null;
    dialog.querySelector('.wf-body').inert = false;
    dialog.querySelector('.dialog-close').disabled = false;
    $('Progress').hidden = $('Cancel').hidden = true;
    updateButtons();
  }
  function stop() {
    if (!active || $('Cancel').hidden) return;
    $('Cancel').disabled = true;
    notice('Interruzione in corso…');
    active.abort();
  }
  async function applyResult(item) {
    if (active || !item.output) return;
    lock('apply');
    notice('Apertura della copia…');
    try {
      if (await onApply(item.output, 'Automazione completata. Puoi continuare sul PDF elaborato.') === true) dialog.close();
      else notice('Non è stato possibile aprire la copia. Puoi scaricarla qui.', true);
    } catch { notice('Non è stato possibile aprire la copia. Puoi scaricarla qui.', true); }
    finally { unlock(); }
  }

  async function run(items) {
    if (active || !items.length) return;
    let preset;
    try { preset = model(); } catch (error) { return notice(error.message, true); }
    const signal = lock('run');
    const reader = createBatchReader(signal);
    let bytes = ready().reduce((n, item) => n + item.output.size, 0);
    try {
      for (const [index, item] of items.entries()) {
        if (signal.aborted) break;
        item.state = 'running';
        item.message = 'Apertura…';
        displayItem(item);
        const report = (message, fraction) => {
          if (signal.aborted) return;
          notice(`${index + 1} di ${items.length} · ${message}`);
          item.detail.textContent = message;
          $('Progress').value = Math.max($('Progress').value, (index + fraction) / items.length);
        };
        report('Apertura…', 0);
        try {
          const result = await processPdf(item.file, preset, item.name, signal, report, reader);
          signal.throwIfAborted();
          if (bytes + result.size > maxTotal) throw new Error('I risultati superano 200 MB. Scarica e rimuovi le copie già pronte.');
          bytes += result.size;
          item.output = result;
          item.state = 'done';
          item.message = size(item.file.size) + ' → ' + size(result.size);
        } catch (error) {
          item.state = signal.aborted ? 'stopped' : 'failed';
          item.message = signal.aborted ? 'Interrotto' : /parse|invalid pdf|malformed|No PDF header/i.test(error.message)
            ? 'PDF non leggibile. Prova con un altro file.' : error.message;
        }
        displayItem(item);
      }
    } finally {
      reader.dispose();
      unlock();
      if (signal.aborted) notice(`Interrotto. ${ready().length} di ${queue.length} PDF completati.`);
      else summary();
      const firstChanged = items.find(item => item.state === 'failed') || items[0];
      firstChanged.detail.closest('li')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      if (!$('Run').hidden) $('Run').focus({ preventScroll: true });
      else $('Zip').focus({ preventScroll: true });
    }
  }

  $('Add').onclick = () => $('Files').click();
  $('Demo').onclick = async () => {
    if (active || queue.length || !onExample) return;
    $('Demo').disabled = true;
    try {
      const samples = await onExample();
      if (!dialog.open || active || queue.length) return;
      enqueue(samples);
      $('Run').focus({ preventScroll: true });
    } catch { notice('Impossibile creare gli esempi. Riprova o scegli un PDF.', true); }
    finally { $('Demo').disabled = false; }
  };
  $('Files').onchange = () => { enqueue([...$('Files').files]); $('Files').value = ''; };
  dialog.ondragover = event => {
    event.preventDefault();
    if (!active) $('Add').classList.add('wf-drag');
  };
  dialog.ondragleave = event => {
    if (!dialog.contains(event.relatedTarget)) $('Add').classList.remove('wf-drag');
  };
  dialog.ondrop = event => {
    event.preventDefault();
    $('Add').classList.remove('wf-drag');
    enqueue([...event.dataTransfer.files]);
  };
  $('Run').onclick = () => run(queue.filter(item => !item.output));
  $('Cancel').onclick = stop;
  $('Zip').onclick = async () => {
    if (active || !ready().length || !confirmExport()) return;
    const signal = lock('zip');
    notice('Creazione dello ZIP…');
    try {
      const result = await archive(ready().map(item => item.output), signal, value => { $('Progress').value = value; });
      signal.throwIfAborted();
      download(result);
      summary();
    } catch { notice(signal.aborted ? 'Creazione ZIP interrotta.' : 'ZIP non disponibile. Scarica i PDF singolarmente.', true); }
    finally { unlock(); }
  };
  dialog.querySelector('.dialog-close').onclick = () => dialog.close();
  dialog.oncancel = event => {
    if (!active) return;
    event.preventDefault();
    stop();
  };
  dialog.onclose = () => { active?.abort(); dialog.remove(); };
  selectPreset(0);
  displayQueue();
  summary();
  enqueue(files);
  dialog.showModal();
  return dialog;
}
