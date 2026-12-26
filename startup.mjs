import { createHome, formats } from './home.mjs';
import { initPreferences, preferences } from './preferences.mjs';
import { icon } from './icons.mjs';

const $ = id => document.getElementById(id);
const examples = new Set([
  'compressione', 'scanner', 'office', 'docx', 'xlsx', 'pptx', 'proposta', 'modulo', 'confronto', 'automazioni',
  'ocr', 'misto', 'oscuramento', 'firma', 'proteggi', 'dividi', 'word', 'excel', 'powerpoint',
]);

// Mount one catalog, then attach the workspace to it. Do not lose a search,
// focus, or files chosen during the asynchronous part of startup.
export function startCatalog(retry) {
  initPreferences();
  const early = new AbortController();
  const { signal } = early;
  const input = $('wsFiles');
  const dialog = $('engineWait');
  const banner = $('engineBanner');
  const restore = $('engineRetry');
  let actions, pending, failed = false, reload = false, slow = false;
  let timer, slowTimer;
  const catalog = createHome({
    bridge: preferences,
    onTool(tool, pickFile = false) {
      // Keep the contextual upload view if the picker is cancelled. Only a
      // synchronous gesture can open it, never a delayed engine callback.
      request('onTool', tool, tool.name);
      if (!pickFile || !navigator.userActivation?.isActive) return;
      if (pending?.value === tool && !failed) {
        input.accept = tool.accepts.map(type => '.' + type).join(',') || formats;
        input.click();
      } else if (actions && !$('flowOpen').hidden && !$('visualWorkspace').hidden && !$('wsEmpty').hidden) input.click();
    },
    onDemo: () => request('onDemo', null, 'Documento di esempio'),
    onUpload() {
      if (actions) return actions.onUpload();
      // A file chooser opened after an await can lose the gesture on mobile.
      clearRequest();
      input.click();
    },
    onResume: () => actions?.onResume(),
  });
  $('visualWorkspace').before(catalog.home);
  input.accept = formats;
  input.addEventListener('change', event => {
    event.stopImmediatePropagation();
    const files = [...input.files];
    input.value = '';
    if (!files.length) return;
    if (pending?.key === 'onTool') pending.files = files;
    else receive(files);
  }, { capture: true, signal });

  function receive(files) {
    request('receiveFiles', files, files.length > 1 ? files.length + ' file selezionati' : files[0].name);
  }
  document.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (!document.querySelector('dialog[open]')) $('dropHint').hidden = false;
  }, { signal });
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) $('dropHint').hidden = true;
  }, { signal });
  document.addEventListener('drop', event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    $('dropHint').hidden = true;
    if (!document.querySelector('dialog[open]')) receive([...event.dataTransfer.files]);
  }, { signal });

  function show() {
    if (!pending) return;
    const hasFiles = pending.key === 'receiveFiles' || pending.files?.length;
    $('engineTitle').textContent = pending.label;
    $('engineText').textContent = failed
      ? (reload ? 'Caricamento interrotto. Ricarica la pagina per riprovare.' +
        (hasFiles ? ' Dovrai scegliere di nuovo i file.' : '')
        : 'Alcuni strumenti non sono disponibili. Controlla la connessione e riprova.')
      : slow ? 'La connessione è lenta. Puoi aspettare o tornare al catalogo.' +
        (hasFiles ? ' Se ricarichi la pagina dovrai scegliere di nuovo i file.' : '')
        : 'Preparazione degli strumenti PDF. I file restano sul dispositivo.';
    dialog.querySelector('progress').hidden = failed;
    restore.hidden = !failed && !slow;
    if (!dialog.open) dialog.showModal();
  }
  function request(key, value, label) {
    if (actions) return actions[key](value);
    if (pending && pending.key !== 'launchDemo') return;
    clearRequest();
    const task = pending = { key, value, label };
    // Only the explicit example needs a reader before the engine is ready.
    // Pass this exact worker to the workspace, avoiding a second download.
    if (key === 'onDemo' && !failed) {
      import('./pdf-engine.mjs').then(({ createReaderWorker }) => {
        if (pending === task && !failed) task.worker = createReaderWorker();
      }).catch(() => { /* Preparation reports any module failures. */ });
    }
    // Avoid flashing a modal on an already cached, fast launch.
    if (failed) show();
    else timer = setTimeout(show, 200);
  }
  function clearRequest() {
    clearTimeout(timer);
    pending?.worker?.destroy();
    pending = null;
    input.accept = formats;
    $('engineTitle').textContent = '';
    if (dialog.open) dialog.close();
  }
  $('engineCancel').onclick = clearRequest;
  dialog.oncancel = event => { event.preventDefault(); clearRequest(); };
  restore.onclick = banner.querySelector('button').onclick = () => {
    if (reload || slow) location.reload();
    else retry();
  };

  function home(group) {
    clearRequest();
    catalog.selectGroup(group || 'Popolari', !!group);
    if (!group) window.scrollTo({ top: 0, behavior: 'instant' });
  }
  document.querySelector('.brand').onclick = event => { event.preventDefault(); home(); };
  document.querySelector('.home-nav').onclick = () => home('Tutti');
  $('navFavorites').onclick = () => home('Preferiti');
  $('navFavorites').insertAdjacentHTML('afterbegin', icon('star'));
  $('navHelp').insertAdjacentHTML('afterbegin', icon('help'));
  $('themeToggle').innerHTML = icon('moon') + icon('sun');
  $('localInfo').innerHTML = icon('shield') + '<span>File sul dispositivo</span>';
  $('localInfo').setAttribute('aria-label', 'File sul dispositivo · Come vengono trattati i file');
  $('navHelp').onclick = $('localInfo').onclick = () => {
    if (!actions) clearRequest();
    $('guide').showModal();
  };
  document.querySelector('.nav-links').hidden = false;
  document.querySelector('.header-actions').hidden = false;
  const demo = new URLSearchParams(location.search).get('demo');
  if (examples.has(demo)) request('launchDemo', demo, 'Esempio di PdfDelta');
  // Explicit interaction takes precedence over an example in a shared URL.
  for (const type of ['pointerdown', 'keydown', 'input']) {
    document.addEventListener(type, () => {
      if (!dialog.open && pending?.key === 'launchDemo') clearRequest();
    }, { capture: true, signal });
  }

  return {
    ...catalog,
    loading() {
      slow = failed = reload = false;
      banner.hidden = true;
      if (dialog.open) show();
      slowTimer = setTimeout(() => {
        slow = true;
        restore.textContent = 'Ricarica';
        if (dialog.open) show();
      }, 8000);
    },
    failed(needsReload) {
      clearTimeout(slowTimer);
      if (pending?.worker) {
        pending.worker.destroy();
        pending.worker = null;
      }
      failed = true;
      slow = false;
      reload = needsReload;
      banner.querySelector('span').textContent = 'Catalogo disponibile. Caricamento degli strumenti PDF interrotto.';
      restore.textContent = banner.querySelector('button').textContent = reload ? 'Ricarica' : 'Riprova';
      banner.hidden = false;
      show();
    },
    connect(controls) {
      clearTimeout(slowTimer);
      early.abort();
      actions = controls;
      const task = pending;
      pending = null;
      clearRequest();
      if (task) actions[task.key](task.worker ?? task.value);
      if (task?.files) actions.receiveFiles(task.files);
    },
  };
}
