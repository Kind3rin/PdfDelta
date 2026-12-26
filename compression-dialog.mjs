import { icon } from './icons.mjs';
import { pdfFilename } from './workspace-model.mjs';
import { createBatchReader } from './pdf-engine.mjs';
import { compressPdf } from './pdf-compress.mjs';
import { chooseTarget } from './compression-target.mjs';
import { mountComparison } from './compression-preview.mjs';

const number = n => n.toLocaleString('it-IT', { maximumFractionDigits: 3 });
const size = n => n < 1000 ? number(n) + ' B' : n < 1e6 ? number(n / 1000) + ' KB' :
  number(Math.round(n / 10000) / 100) + ' MB';

// Decimal units match attachment limits. Convert the fractional part as
// integers, so e.g. 1.001 MB never loses a byte to floating point rounding.
function limitInBytes(value, unit) {
  const match = /^(\d{0,6})(?:[,.](\d{1,3}))?$/.exec(value.trim());
  if (!match) return 0;
  const kb = Number(match[1]) * 1000 + Number((match[2] || '').padEnd(3, '0'));
  return unit === 'MB' ? kb * 1000 : kb;
}

async function shrink(file, limitBytes, signal, report) {
  const batch = createBatchReader(signal);
  let retry = true;
  let attemptLabel;
  const progress = {
    signal,
    onImages(count) { retry = count > 0; },
    update(detail) { report(attemptLabel + ' · ' + detail); },
    async step(index, total, title) {
      signal.throwIfAborted();
      this.update(title + ' ' + index + '/' + total);
      if (index % 8 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
    },
  };
  try {
    return await chooseTarget({
      originalBytes: file.size, limitBytes, signal,
      canRetry: () => retry,
      async onProgress({ attempt, total }) {
        attemptLabel = 'Prova ' + attempt + ' di ' + total;
        report(attemptLabel);
        await new Promise(resolve => setTimeout(resolve, 0));
      },
      encode: profile => compressPdf(file, { method: 'auto', ...profile }, progress, null, undefined, batch),
    });
  } finally { batch.dispose(); }
}

export function openCompression(file, { filename, limit: initialLimit, download }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'compressionDialog';
  dialog.setAttribute('aria-labelledby', 'ctTitle');
  dialog.innerHTML = `
    <header>
      <div class="ct-symbol">${icon('compress')}</div>
      <div><h2 id="ctTitle">Comprimi PDF</h2><p id="ctName"></p></div>
      <button id="ctClose" aria-label="Chiudi" class="dialog-close" autofocus>${icon('close')}</button>
    </header>
    <div class="ct-grid">
      <div id="ctPreview"></div>
      <div class="ct-controls">
        <form id="ctForm">
          <label for="ctValue">Peso massimo</label>
          <div class="ct-input">
            <input id="ctValue" inputmode="decimal" maxlength="10" autocomplete="off" aria-describedby="ctStatus">
            <select id="ctUnit" aria-label="Unità di misura"><option>KB</option><option>MB</option></select>
            <button type="submit" class="button" id="ctRun">Calcola</button>
          </div>
          <div class="ct-presets" role="group" aria-label="Calcola con un limite rapido">
            <button type="button" data-limit="200">200 KB</button>
            <button type="button" data-limit="500">500 KB</button>
            <button type="button" data-limit="1000">1 MB</button>
            <button type="button" data-limit="2000">2 MB</button>
          </div>
        </form>
        <div class="ct-metrics">
          <div class="ct-numbers"><span>Originale</span><strong id="ctBefore"></strong></div>
          <div class="ct-track"></div>
          <div id="ctResult" hidden>
            <div class="ct-numbers"><span>Compresso</span><strong id="ctAfter"></strong><b id="ctGain"></b></div>
            <div class="ct-track"><div id="ctBar"></div></div>
          </div>
          <progress id="ctProgress" hidden aria-label="Compressione in corso"></progress>
          <p id="ctStatus" role="status" aria-atomic="true"></p>
        </div>
        <div class="ct-buttons">
          <button id="ctStop" class="button" hidden>Interrompi</button>
          <button id="ctDownload" class="button primary" hidden>${icon('download')}<span></span></button>
          <button id="ctApply" class="button" hidden>Applica al documento</button>
        </div>
      </div>
    </div>`;
  const get = id => dialog.querySelector('#ct' + id);
  const input = get('Value'), unit = get('Unit'), status = get('Status');
  const stop = get('Stop'), save = get('Download'), apply = get('Apply');
  const presets = [...dialog.querySelectorAll('[data-limit]')];
  const name = pdfFilename(filename) || 'documento.pdf';
  get('Name').textContent = name;
  get('Name').title = name;
  get('Before').textContent = size(file.size);
  get('Before').title = number(file.size) + ' byte';
  unit.value = initialLimit?.unit || 'KB';
  input.value = initialLimit?.amount ?? String(Math.max(1, Math.min(500, Math.floor(file.size / 2000))));
  let result, run, preview;
  const closed = new Promise(resolve => {
    dialog.onclose = () => {
      run?.abort();
      preview?.abort();
      dialog.remove();
      resolve(dialog.returnValue === 'apply' ? result : null);
    };
  });

  function showPreview(after) {
    preview?.abort();
    preview = new AbortController();
    const { signal } = preview;
    const container = get('Preview');
    container.replaceChildren();
    mountComparison(container, { before: file, after, signal }).catch(() => {
      if (!signal.aborted) container.textContent = 'Anteprima non disponibile.';
    });
  }
  function options() {
    const limit = limitInBytes(input.value, unit.value);
    for (const button of presets) button.setAttribute('aria-pressed', String(limit === Number(button.dataset.limit) * 1000));
    return limit;
  }
  function clear() {
    get('Result').hidden = apply.hidden = save.hidden = true;
    if (result && result.file !== file) showPreview(null);
    result = null;
    input.removeAttribute('aria-invalid');
    options();
    dialog.dataset.state = 'ready';
    status.textContent = 'Scegli un limite o premi Calcola. Il testo resta selezionabile. 1 MB equivale a 1.000 KB.';
  }
  function working(active) {
    for (const control of get('Form').elements) control.disabled = active;
    stop.hidden = get('Progress').hidden = !active;
  }
  function display({ bytes, status: state }, limit) {
    const after = bytes ? new File([bytes], name.slice(0, -4) + '-compresso.pdf', { type: 'application/pdf' }) : file;
    const gain = Math.round(1000 * (1 - after.size / file.size)) / 10;
    const savings = gain ? '−' + number(gain) + '%' : '−' + size(file.size - after.size);
    dialog.dataset.state = state;
    if (!bytes && !preview) showPreview(null);
    if (bytes) {
      get('Result').hidden = apply.hidden = false;
      get('After').textContent = size(after.size);
      get('After').title = number(after.size) + ' byte';
      get('Gain').textContent = savings;
      get('Bar').style.width = (100 * after.size / file.size) + '%';
      showPreview(after);
    }
    const message = state === 'fits' ? 'Entro il limite di ' + size(limit) + '. Controlla i dettagli prima di scaricare.'
      : state === 'already' ? 'Il PDF è già entro il limite. Nessuna modifica necessaria.'
      : bytes ? 'Limite superato di ' + size(after.size - limit) + '. Questa è la copia più piccola ottenuta.'
      : 'Nessuna riduzione possibile con questo metodo. Prova a dividere il PDF.';
    status.textContent = message;
    if (!bytes && state === 'miss') return;
    const summary = size(file.size) + ' → ' + size(after.size) + ' · ' + savings + (state === 'miss' ? ' · Limite superato' : '');
    result = { file: after, summary };
    save.hidden = false;
    save.querySelector('span').textContent = bytes ? 'Scarica PDF · ' + size(after.size) : 'Scarica PDF invariato';
  }
  async function calculate() {
    if (run) return;
    clear();
    const limit = options();
    if (limit < 1000 || limit > 1e9) {
      input.setAttribute('aria-invalid', 'true');
      status.textContent = 'Indica da 1 KB a 1.000 MB, con al massimo tre decimali. Per esempio 0,5 MB.';
      input.focus();
      return;
    }
    run = new AbortController();
    const { signal } = run;
    working(true);
    dialog.dataset.state = 'working';
    if (dialog.contains(document.activeElement) && document.activeElement !== get('Close')) stop.focus({ preventScroll: true });
    try {
      const outcome = await shrink(file, limit, signal, text => { if (!signal.aborted) status.textContent = text; });
      signal.throwIfAborted();
      display(outcome, limit);
    } catch (error) {
      if (dialog.open && !preview) showPreview(null);
      dialog.dataset.state = signal.aborted ? 'stopped' : 'error';
      status.textContent = signal.aborted ? 'Compressione interrotta. Il PDF è invariato.' :
        error.message || 'Impossibile comprimere il documento.';
    } finally {
      run = null;
      const focus = document.activeElement === stop;
      working(false);
      if (focus) (save.hidden ? get('Run') : save).focus({ preventScroll: true });
    }
  }
  get('Close').onclick = () => dialog.close();
  stop.onclick = () => { run?.abort(); status.textContent = 'Interruzione in corso…'; };
  input.oninput = unit.onchange = clear;
  get('Form').onsubmit = event => { event.preventDefault(); void calculate(); };
  for (const button of presets) button.onclick = () => {
    const kb = Number(button.dataset.limit);
    input.value = String(kb >= 1000 ? kb / 1000 : kb);
    unit.value = kb >= 1000 ? 'MB' : 'KB';
    void calculate();
  };
  save.onclick = () => {
    if (result) download(result.file, result.file === file ? name : result.file.name);
  };
  apply.onclick = () => { if (result) dialog.close('apply'); };
  document.body.append(dialog);
  dialog.showModal();
  clear();
  if (initialLimit) void calculate();
  else showPreview(null);
  return closed;
}
