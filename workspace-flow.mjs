import { exampleFields } from './studio-demo.mjs';
import { initStudio } from './studio.mjs';
import { stationery } from './stationery.mjs';
import { formats } from './home.mjs';
import { createMergePanel } from './workspace-merge.mjs';
import { icon, toolIcon } from './icons.mjs';
import { tools } from './tool-catalog.mjs';

const isOffice = file => /\.(docx|xlsx|pptx)$/i.test(file.name);
const isPdf = file => /\.pdf$/i.test(file.name);
const same = (a, b) => a.length === b.length && a.every((file, i) => file === b[i]);
const $ = id => document.getElementById(id);
function label(button, symbol, text) {
  button.innerHTML = icon(symbol) + '<span>' + text + '</span>';
}

// All entry points share one file list and a single, ordered PDF session.
export function initFlow(bridge, workspace, { home, selectGroup }, loadCompressionStyles) {
  bridge.setWorkspaceBusy(workspace.isBusy);
  const host = $('visualWorkspace');
  const sidebar = host.querySelector('.ws-sidebar');
  const actionPanel = document.querySelector('.run-card');
  const pagesArea = host.querySelector('.ws-canvas-area');
  const nav = document.querySelector('.home-nav');
  const heading = host.querySelector('.ws-heading');
  const emptyTitle = $('wsEmpty').querySelector('h1');
  const emptyHint = $('wsEmpty').querySelector('p');
  const art = host.querySelector('.ws-paper-symbol');
  let lastFiles = [], pending = Promise.resolve();
  let intent = null;
  const busy = () => bridge.isBusy() || workspace.isBusy();
  const body = host.querySelector('.ws-body');
  const top = () => {
    body.scrollTop = sidebar.scrollTop = pagesArea.scrollTop = 0;
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const quick = document.createElement('div');
  quick.className = 'flow-actions';
  quick.innerHTML = `
    <h2>Strumenti</h2>
    <button class="flow-scroll" type="button" aria-label="Strumenti precedenti">${icon('left')}</button>
    <div class="flow-strip" role="group" aria-label="Strumenti rapidi"></div>
    <button class="flow-scroll" type="button" aria-label="Altri strumenti rapidi">${icon('right')}</button>
    <button id="flowAllTools" aria-label="Tutti gli strumenti" data-short="Tutti">${icon('grid')}<span>Tutti gli strumenti</span>${icon('right')}</button>`;
  const strip = quick.querySelector('.flow-strip');
  const [previous, next] = quick.querySelectorAll('.flow-scroll');
  function quickLabel(button, symbol, text, short) {
    label(button, symbol, text);
    button.dataset.short = short;
    button.title = text;
    button.setAttribute('aria-label', text.toLowerCase().includes(short.toLowerCase()) ? text : short + ' · ' + text);
  }
  for (const [tool, symbol, text, short, id] of [
    ['edit-pdf', 'edit', 'Compila e firma', 'Firma'],
    ['compress-scan', 'compress', 'Comprimi PDF', 'Comprimi'],
    ['pdf-to-jpg', 'image', 'Converti in JPG', 'In JPG'],
    ['split', 'scissors', 'Dividi PDF', 'Dividi'],
    ['protect', 'shield', 'Proteggi PDF', 'Proteggi', 'quickProtect'],
    ['ocr', 'ocr', 'Riconosci testo', 'OCR', 'quickOcr'],
    ['redact', 'redact', 'Oscura dati', 'Oscura', 'quickRedact'],
    ['workflow', 'workflow', 'Automazioni', 'Flussi', 'quickWorkflow'],
    ['scan-to-pdf', 'camera', 'Scansiona foto', 'Scansiona', 'quickScan'],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.flowTool = tool;
    if (id) button.id = id;
    quickLabel(button, symbol, text, short);
    strip.append(button);
  }
  function scrollControls() {
    previous.disabled = strip.scrollLeft < 1;
    next.disabled = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1;
  }
  const scrollStrip = direction => strip.scrollBy({ left: direction * (strip.clientWidth + 2) });
  previous.onclick = () => scrollStrip(-1);
  next.onclick = () => scrollStrip(1);
  strip.onscroll = scrollControls;
  new ResizeObserver(() => requestAnimationFrame(scrollControls)).observe(strip);
  sidebar.prepend(actionPanel, quick);
  actionPanel.hidden = true;
  const fileDetails = document.createElement('details');
  fileDetails.className = 'flow-files';
  fileDetails.innerHTML = '<summary>File aperti</summary>';
  fileDetails.append($('fileList'), $('clearQueue'), sidebar.querySelector(':scope > details'));
  sidebar.append(fileDetails);
  const merge = createMergePanel(workspace);
  quick.before(merge.panel);
  // Keep the same buttons, focus targets and handlers on all screen sizes.
  const dock = document.createElement('div');
  dock.className = 'ws-dock';
  host.querySelector('.ws-status').after(dock);
  const toolActions = document.createElement('div');
  toolActions.className = 'ws-tool-actions';
  const run = $('runTool'), dismiss = $('dismissTool');
  dismiss.innerHTML = icon('close') + '<span>Chiudi</span>';
  const primaryActions = heading.querySelector('.ws-primary');
  const narrow = matchMedia('(max-width: 767px)');
  function placeActions() {
    const mobile = narrow.matches && host.classList.contains('flow-loaded');
    const active = mobile && !actionPanel.hidden;
    if (mobile && !dock.contains(quick)) dock.prepend(quick);
    if (!mobile && dock.contains(quick)) merge.panel.after(quick);
    // Keep the document download separate from executing a tool: an export
    // from the title bar always refers to the current, already applied PDF.
    const destination = mobile && !active ? dock : heading;
    if (primaryActions.parentElement !== destination) destination.append(primaryActions);
    if (active && !toolActions.isConnected) {
      toolActions.append(dismiss, run);
      dock.append(toolActions);
    } else if (!active && toolActions.isConnected) {
      actionPanel.prepend(dismiss);
      $('resultPanel').before(run);
      toolActions.remove();
    }
    host.classList.toggle('flow-configuring', active);
    requestAnimationFrame(scrollControls);
  }
  narrow.addEventListener('change', placeActions);
  const restoreQuick = () => {
    actionPanel.hidden = true;
    placeActions();
    quick.querySelectorAll('[data-flow-tool]').forEach(button => button.removeAttribute('aria-pressed'));
  };
  $('dismissTool').onclick = () => {
    if (!lastFiles.length) return goHome();
    restoreQuick();
    $('flowAllTools').focus();
  };
  $('wsReset').onclick = () => $('clearQueue').click();

  const pageBar = document.createElement('div');
  pageBar.className = 'ws-page-bar';
  pageBar.innerHTML = '<div><h2>Pagine</h2></div>';
  pageBar.firstChild.append($('wsSelectAll'), $('wsCompare'), $('wsFind'), $('wsHistory'));
  pageBar.append(host.querySelector('.ws-toolbar'));
  pagesArea.prepend(pageBar);
  pagesArea.append($('editor'));
  const back = document.createElement('button');
  back.id = 'flowBack';
  label(back, 'back', 'Torna alle pagine');
  $('editor').prepend(back);
  function showPages() {
    $('editor').hidden = true;
    $('wsPages').hidden = false;
    host.classList.remove('flow-editing');
  }
  back.onclick = () => {
    if (!bridge.hasAnnotations() || confirm('Tornare alle pagine e scartare le aggiunte non applicate?')) {
      showPages();
      restoreQuick();
      top();
      (quick.querySelector('[data-flow-tool="edit-pdf"]') || $('flowAllTools')).focus({ preventScroll: true });
    }
  };
  window.addEventListener('pdfdelta-editor', () => {
    actionPanel.hidden = true;
    placeActions();
    $('editor').hidden = false;
    $('wsPages').hidden = true;
    host.classList.add('flow-editing');
  });

  const picker = document.createElement('dialog');
  picker.id = 'flowToolPicker';
  picker.setAttribute('aria-label', 'Scegli uno strumento');
  picker.innerHTML = '<button aria-label="Chiudi" class="dialog-close">×</button>';
  picker.firstChild.onclick = () => picker.close();
  $('strumenti').hidden = false;
  picker.append($('strumenti'));
  document.body.append(picker);
  $('flowAllTools').onclick = () => {
    picker.showModal();
    $('toolSearch').focus();
    $('toolSearch').select();
  };
  function choose(id) {
    bridge.selectTool(id, { preview: true });
    if (id === 'edit-pdf') void bridge.run();
  }
  const isComparison = id => id === 'compare-visual' || id === 'compare-text';
  const target = document.createElement('button');
  target.id = 'wsCompressionTarget';
  target.className = 'button';
  target.type = 'button';
  target.hidden = true;
  target.setAttribute('aria-haspopup', 'dialog');
  $('toolOptions').before(target);
  target.onclick = () => openTarget();

  async function checkSources() {
    // Composing reordered pages can drop catalog-level signature dictionaries.
    const { assertUnsigned } = await import('./pdf-protect-worker.mjs');
    workspace.getDocuments().forEach(assertUnsigned);
  }

  async function openTarget(limit) {
    if (busy() || opening || !lastFiles.length || !lastFiles.every(isPdf)) return;
    opening = true;
    const current = workspace.getFiles();
    try {
      target.disabled = true;
      target.setAttribute('aria-busy', 'true');
      const [styled, { openCompression }] = await Promise.all([
        loadCompressionStyles(), import('./compression-dialog.mjs'), checkSources(),
      ]);
      if (!styled) throw new Error('Impossibile caricare l’anteprima. Riprova con “Imposta limite”.');
      if (busy() || host.hidden || actionPanel.hidden || target.hidden || !same(current, workspace.getFiles())) return;
      target.disabled = false;
      target.removeAttribute('aria-busy');
      const file = await workspace.prepareDocument();
      if (!file) return;
      const result = await openCompression(file, {
        limit, filename: $('wsTitle').textContent, download: bridge.download,
      });
      if (result) {
        if (await applyDocument(result.file, result.summary, 'Comprimi PDF')) $('wsExport').focus({ preventScroll: true });
      } else target.focus({ preventScroll: true });
    } catch (error) {
      inputError(error.message || 'Impossibile preparare la compressione.');
    } finally {
      target.disabled = false;
      target.removeAttribute('aria-busy');
      opening = false;
    }
  }
  const compareFiles = document.createElement('button');
  compareFiles.id = 'wsCompareFiles';
  compareFiles.type = 'button';
  compareFiles.className = 'button';
  compareFiles.hidden = true;
  $('toolOptions').before(compareFiles);
  compareFiles.onclick = () => {
    if (busy()) return;
    if (lastFiles.length === 1) return $('wsImport').click();
    workspace.compareFiles(compareFiles, actionPanel.dataset.activeTool === 'compare-text' ? 'text' : 'slider');
  };
  const formatPicker = $('wsFormatPicker');
  const trigger = $('wsOtherFormats');
  trigger.innerHTML = icon('down');
  const exportFormats = [
    ['pdf-to-word', 'Word', 'Documento DOCX'],
    ['pdf-to-excel', 'Excel', 'Foglio di calcolo XLSX'],
    ['pdf-to-powerpoint', 'PowerPoint', 'Presentazione PPTX'],
    ['pdf-to-jpg', 'JPG', 'Immagini in un file ZIP'],
    ['protect', 'PDF con password', 'Tutte le pagine in un solo PDF'],
  ];
  const choices = exportFormats.map(([id, name, hint]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.exportTool = id;
    button.innerHTML = toolIcon(tools.find(tool => tool.id === id)) +
      '<span>' + name + '<small>' + hint + '</small></span>' + icon('right');
    button.onclick = () => {
      formatPicker.close();
      if (busy() || trigger.disabled) return;
      if (id === 'protect') void protectCurrent(false);
      else choose(id);
    };
    return button;
  });
  formatPicker.querySelector('.ws-format-list').append(...choices);
  trigger.onclick = () => {
    if (busy() || !workspace.getFiles().length) return;
    trigger.focus({ preventScroll: true });
    formatPicker.showModal();
    choices[0].focus();
  };
  formatPicker.onkeydown = event => {
    const index = choices.indexOf(event.target);
    const destination = {
      ArrowDown: (index + 1) % choices.length,
      ArrowUp: index <= 0 ? choices.length - 1 : index - 1,
      Home: 0, End: choices.length - 1,
    }[event.key];
    if (!Number.isInteger(destination)) return;
    event.preventDefault();
    choices[destination].focus();
  };
  formatPicker.onclick = event => {
    if (event.target !== formatPicker) return;
    const { left, right, top, bottom } = formatPicker.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) formatPicker.close();
  };
  quick.addEventListener('click', event => {
    const button = event.target.closest('[data-flow-tool]');
    if (button) choose(button.dataset.flowTool);
  });
  window.addEventListener('pdfdelta-tool', event => {
    const { tool } = event.detail;
    studio.leave();
    resumeStudio = false;
    if (tool.id !== 'edit-pdf') showPages();
    picker.close();
    if (tool.id === 'merge' && lastFiles.length === 1 && isPdf(lastFiles[0])) {
      restoreQuick();
      workspace.status('Aggiungi il secondo PDF per unirli. Potrai scegliere l’ordine prima di scaricare.');
      $('wsImport').focus();
      return;
    }
    if (tool.id === 'merge' && lastFiles.length > 1 && lastFiles.every(isPdf)) {
      restoreQuick();
      merge.panel.open = true;
      merge.panel.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return;
    }
    actionPanel.hidden = false;
    actionPanel.dataset.activeTool = tool.id;
    placeActions();
    target.hidden = tool.id !== 'compress-scan' || !lastFiles.length || !lastFiles.every(isPdf);
    if (!target.hidden) label(target, 'compare', lastFiles.length > 1 ? 'Limite sul PDF unito' : 'Imposta limite in KB o MB');
    const pair = lastFiles.length === 2 && lastFiles.every(isPdf);
    const addSecond = isComparison(tool.id) && lastFiles.length === 1 && isPdf(lastFiles[0]);
    compareFiles.hidden = !addSecond && !(pair && (tool.id === 'merge' || isComparison(tool.id)));
    if (addSecond) label(compareFiles, 'plus', 'Aggiungi secondo PDF');
    else label(compareFiles, 'compare', 'Confronta i due PDF');
    compareFiles.classList.toggle('primary', isComparison(tool.id));
    quick.querySelectorAll('[data-flow-tool]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.flowTool === tool.id)));
    $('run-title').textContent = tool.name;
    const firstOption = $('toolOptions').querySelector('select, input') || $('runTool');
    (isComparison(tool.id) && !compareFiles.hidden ? compareFiles : firstOption).focus({ preventScroll: true });
    if (!host.hidden && tool.id !== 'edit-pdf') actionPanel.scrollIntoView({ block: 'start', behavior: 'instant' });
  });

  label($('wsImport'), 'plus', 'Aggiungi file');
  $('wsImport').setAttribute('aria-label', 'Aggiungi file');
  $('wsImport').title = 'Aggiungi file';
  label($('wsExport'), 'download', 'Scarica PDF');
  label($('wsUndo'), 'undo', 'Annulla');
  label($('wsRedo'), 'redo', 'Ripeti');
  for (const [id, text] of [['wsUndo', 'Annulla modifica'], ['wsRedo', 'Ripeti modifica']]) {
    $(id).setAttribute('aria-label', text);
    $(id).title = text;
    pageBar.firstChild.append($(id));
  }
  const editLabels = { left: 'Prima', right: 'Dopo', rotate: 'Ruota', duplicate: 'Duplica', remove: 'Rimuovi' };
  for (const button of host.querySelectorAll('[data-edit]')) {
    const action = button.dataset.edit;
    button.dataset.short = editLabels[action];
    button.setAttribute('aria-label', button.textContent);
    label(button, action === 'duplicate' ? 'copy' : action, button.textContent);
  }
  label($('wsExportSelection'), 'download', 'Scarica selezione');
  $('wsExportSelection').dataset.short = 'Estrai';
  $('wsExportSelection').setAttribute('aria-label', 'Estrai · Scarica selezione');
  $('wsExportSelection').title = 'Scarica selezione';
  host.querySelector('[data-edit="remove"]').before($('wsExportSelection'));
  label($('wsSelectAll'), 'grid', 'Seleziona tutto');
  label($('wsCompare'), 'compare', 'Prima / dopo');
  $('wsCompare').setAttribute('aria-label', 'Prima / dopo');
  $('editorSave').textContent = 'Applica modifiche';
  $('editor').querySelector('.section-head > p').textContent = 'Fai clic sul foglio per inserire testo e firme. Trascinali per spostarli.';
  heading.querySelector('.ws-kicker').innerHTML = icon('files');
  heading.querySelector('.ws-kicker').setAttribute('aria-hidden', 'true');
  heading.firstElementChild.append($('wsSummary'));
  const outcome = document.createElement('p');
  outcome.id = 'wsOutcome';
  heading.firstElementChild.append(outcome);
  const emptyUpload = document.createElement('button');
  emptyUpload.id = 'flowOpen';
  emptyUpload.className = 'button primary';
  label(emptyUpload, 'upload', 'Scegli file');
  emptyUpload.onclick = () => $('wsFiles').click();
  $('wsDemo').before(emptyUpload);
  $('wsDemo').textContent = 'Prova con un esempio';
  $('wsFiles').accept = formats;
  const actions = {
    receiveFiles,
    onTool(tool) {
      if (busy()) return;
      if (tool.id === 'office-to-pdf' || tool.id === 'scan-to-pdf') return choose(tool.id);
      if (tool.id === 'workflow' && !lastFiles.length) return choose(tool.id);
      home.hidden = true;
      host.hidden = false;
      if (lastFiles.length) {
        applyTool(tool);
      } else {
        intent = tool;
        $('wsDemo').dataset.compress = String(tool.id === 'compress-scan');
        $('wsDemo').dataset.scan = String(tool.id === 'ocr');
        $('wsDemo').dataset.split = String(tool.id === 'split');
        $('wsDemo').dataset.office = String(['pdf-to-word', 'pdf-to-excel', 'pdf-to-powerpoint'].includes(tool.id));
        const accepts = tool.accepts || [];
        $('wsFiles').accept = accepts.map(type => '.' + type).join(',') || formats;
        art.className = 'ws-paper-symbol feature-' + tool.id;
        art.innerHTML = stationery(tool.id) || toolIcon(tool);
        emptyTitle.textContent = tool.name;
        emptyHint.textContent = tool.description;
        const supported = accepts.join(', ').toUpperCase();
        const quantity = tool.minFiles === tool.maxFiles ? tool.minFiles + ' file ' : 'almeno ' + tool.minFiles + ' file ';
        if (supported) emptyHint.textContent += ' Trascina qui ' + (tool.minFiles > 1 ? quantity : 'i file ') + supported + '.';
        label(emptyUpload, 'upload', accepts.length === 1 && accepts[0] === 'pdf' ? 'Seleziona PDF' : 'Seleziona file');
        $('wsDemo').hidden = !accepts.includes('pdf') || tool.minFiles > 1;
        if (tool.minFiles === 0) {
          host.classList.add('creating');
          sidebar.hidden = false;
          bridge.selectTool(tool.id);
          $('toolOptions').querySelector('input')?.focus({ preventScroll: true });
        } else {
          emptyUpload.focus({ preventScroll: true });
        }
      }
      top();
    },
    onUpload() { intent = null; $('wsFiles').accept = formats; $('wsFiles').click(); },
    async onDemo(preparedWorker) {
      if (lastFiles.length || busy()) {
        preparedWorker?.destroy();
        return;
      }
      intent = null;
      const dialog = $('demoWait');
      const cancel = event => {
        event.preventDefault();
        $('wsCancel').click();
      };
      dialog.oncancel = $('demoCancel').onclick = cancel;
      dialog.showModal();
      try { await workspace.openDemo(preparedWorker); }
      finally {
        dialog.close();
        if (!$('wsError').hidden) inputError($('wsErrorMessage').textContent);
        else if (!home.hidden) $('homeDemo').focus({ preventScroll: true });
      }
    },
    onResume() { home.hidden = true; host.hidden = false; top(); if (resumeStudio) studio.open(); },
  };

  function goHome(category) {
    if (busy()) return;
    if (!$('editor').hidden && bridge.hasAnnotations() && !confirm('Scartare le aggiunte non applicate e uscire dall’editor?')) return;
    resumeStudio = studio.visible() && Boolean(lastFiles.length);
    studio.leave();
    showPages();
    intent = null;
    $('wsDemo').dataset.compress = 'false';
    $('wsDemo').dataset.scan = 'false';
    $('wsDemo').dataset.split = 'false';
    $('wsDemo').dataset.office = 'false';
    if (!lastFiles.length) update([]);
    host.classList.remove('creating');
    $('wsFiles').accept = formats;
    home.hidden = false;
    host.hidden = true;
    $('homeResume').hidden = !lastFiles.length;
    $('homeDemo').hidden = lastFiles.length > 0;
    label($('homeUpload'), 'upload', lastFiles.length ? 'Aggiungi file' : 'Apri un documento');
    if (!lastFiles.length) {
      sidebar.hidden = actionPanel.hidden = true;
      $('wsError').hidden = true;
    }
    if (category) selectGroup(category, true);
    else { selectGroup('Popolari'); top(); }
  }
  document.querySelector('.brand').onclick = event => { event.preventDefault(); goHome(); };
  nav.onclick = () => goHome('Tutti');
  label($('wsHome'), 'back', 'Tutti gli strumenti');
  $('wsHome').hidden = false;
  $('wsHome').onclick = () => goHome('Tutti');
  $('navFavorites').onclick = () => goHome('Preferiti');
  function inputError(message) {
    host.hidden = false;
    home.hidden = true;
    $('wsErrorMessage').textContent = message;
    $('wsError').hidden = false;
    $('wsError').focus();
  }
  $('wsDismissError').onclick = () => {
    $('wsError').hidden = true;
    if (!lastFiles.length && !intent) goHome();
    else if (studio.visible()) $('studioHome').focus({preventScroll:true});
  };
  window.addEventListener('pdfdelta-input-error', event => inputError(event.detail));
  function receiveFiles(files) {
    if (!files.length || busy()) return;
    if (files.some(isOffice) && !intent) {
      if (!files.every(isOffice)) return inputError('Converti prima i file Office. Potrai aggiungere gli altri documenti dopo la conversione.');
      void importOffice(files);
      return;
    }
    if (files.some(file => !/\.(pdf|jpg|jpeg|png|txt)$/i.test(file.name))) {
      return inputError('Scegli PDF, DOCX, XLSX, PPTX, immagini JPG o PNG oppure file TXT.');
    }
    if (intent?.accepts && files.some(file => !intent.accepts.includes(file.name.split('.').pop().toLowerCase()))) {
      return inputError('Per questo strumento scegli file ' + intent.accepts.join(', ').toUpperCase() + '.');
    }
    $('wsError').hidden = true;
    bridge.addFiles(files);
  }
  $('wsFiles').addEventListener('change', event => {
    event.stopImmediatePropagation();
    receiveFiles([...event.target.files]);
    event.target.value = '';
  }, true);
  // Only react to file drops. Page reordering uses text/plain.
  document.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (event.target.closest?.('#workflow,#officeDialog,#scanner')) return;
    if (!busy() && $('editor').hidden && !document.querySelector('dialog[open]')) $('dropHint').hidden = false;
  });
  document.addEventListener('dragleave', event => { if (!event.relatedTarget) $('dropHint').hidden = true; });
  document.addEventListener('drop', event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    if (event.target.closest?.('#workflow,#officeDialog,#scanner')) return;
    event.stopImmediatePropagation();
    $('dropHint').hidden = true;
    if ($('editor').hidden && !document.querySelector('dialog[open]')) receiveFiles([...event.dataTransfer.files]);
  }, true);

  // Keep the warning for derived documents, selections and older versions.
  // Discard the flag once the whole workspace (including history) is closed.
  let privateSession = false;
  const confirmExport = () => !privateSession || window.confirm(
    'Questo download sarà senza password. Per proteggere il PDF usa “Proteggi PDF”. Continuare senza password?');
  bridge.confirmExport = confirmExport;

  bridge.exportWorkspace = async (file, filename, documents, signal) => {
    if (privateSession) {
      const { chooseProtection, protectCopies } = await import('./protect-export.mjs');
      const choice = await chooseProtection(signal);
      if (choice === 'protected') return protectCopies([file], { filename, signal, documents, download: bridge.download });
      if (choice !== 'plain') return false;
    }
    bridge.download(file, filename, { confirmed: true });
    return true;
  };

  function update(files) {
    privateSession = Boolean(files.length && (privateSession || workspace.hasPasswordFiles));
    outcome.hidden = true;
    outcome.textContent = '';
    const loaded = files.length > 0;
    const hasPages = workspace.getFiles().length > 0;
    const multiple = hasPages && files.length > 1 && files.every(isPdf);
    host.classList.toggle('flow-multiple', multiple);
    label($('wsExport'), 'download', multiple ? 'Unisci e scarica' : 'Scarica PDF');
    $('wsExport').setAttribute('aria-label', $('wsExport').textContent);
    $('wsExport').title = multiple ? 'Unisci e scarica i PDF attuali' : 'Scarica il PDF attuale';
    merge.update(multiple);
    home.hidden = loaded || Boolean(intent);
    host.hidden = !home.hidden;
    $('homeResume').hidden = !loaded;
    $('homeDemo').hidden = loaded;
    host.classList.toggle('flow-loaded', loaded);
    host.classList.toggle('creating', !loaded && intent?.minFiles === 0);
    pageBar.hidden = $('wsExportGroup').hidden = $('wsExport').hidden = !hasPages;
    if (!hasPages && formatPicker.open) formatPicker.close();
    sidebar.hidden = !loaded;
    if (!intent || loaded) $('wsFiles').accept = formats;
    if (!loaded) restoreQuick();
    fileDetails.querySelector('summary').textContent = 'File aperti (' + files.length + ')';
    if (fileDetails.dataset.count !== String(files.length)) {
      fileDetails.dataset.count = String(files.length);
      fileDetails.open = !multiple && ((files.length > 1 && files.length <= 3) || (loaded && !hasPages));
    }
    const primary = quick.querySelector('[data-flow-tool]');
    const mixed = hasPages && files.some(file => !isPdf(file));
    $('studioOpen').hidden = mixed;
    if (mixed) studio.leave();
    const text = files.some(file => /\.txt$/i.test(file.name));
    if (loaded && !hasPages) {
      emptyTitle.textContent = files.length === 1 ? files[0].name : files.length + ' file da convertire';
      emptyHint.textContent = 'Scegli le opzioni e crea il tuo PDF.';
      primary.dataset.flowTool = text ? 'text-to-pdf' : 'images-to-pdf';
      quickLabel(primary, 'plus', 'Crea PDF', 'Crea PDF');
      art.innerHTML = icon(text ? 'files' : 'image');
    } else if (mixed) {
      primary.dataset.flowTool = text ? 'attach-files' : 'merge-mixed';
      quickLabel(primary, 'plus', text ? 'Allega file' : 'Unisci PDF e immagini', text ? 'Allega' : 'Unisci');
      workspace.status('Le anteprime e il download PDF includono solo le pagine PDF. Usa lo strumento per includere gli altri file.');
    } else {
      primary.dataset.flowTool = 'edit-pdf';
      quickLabel(primary, 'edit', 'Compila e firma', 'Firma');
      if (!intent) {
        art.innerHTML = icon('upload');
        emptyTitle.textContent = 'Apri un documento';
        emptyHint.textContent = 'Trascina un PDF, un’immagine o un file di testo.';
        $('wsDemo').hidden = false;
      }
    }
    quick.querySelectorAll('[data-flow-tool]').forEach((button, index) => {
      button.hidden = button.id === 'quickScan' ? !loaded || hasPages || text : index > 0 && (mixed || !hasPages);
    });
    placeActions();
  }

  function applyTool(tool, example = false) {
    if (tool.id === 'edit-pdf' && lastFiles.length === 1 && isPdf(lastFiles[0])) {
      studio.open(example ? lastFiles[0] : null);
      return;
    }
    choose(tool.id);
    if (tool.id === 'compress-scan' && (tool.target || example)) {
      void openTarget(tool.target || { amount: '500', unit: 'KB' });
    }
  }
  function applyIntent(example = false) {
    const tool = intent;
    intent = null;
    if (tool) applyTool(tool, example);
  }
  window.addEventListener('pdfdelta-demo', event => {
    lastFiles = [event.detail];
    bridge.replaceFiles(lastFiles);
    update(lastFiles);
    top();
    if (intent) queueMicrotask(() => applyIntent(true));
    else if (event.detail.name === 'Proposta-studio.pdf') studio.open(event.detail);
    else if (event.detail.name === 'Iscrizione-Forma.pdf') {
      workspace.studioMark(workspace.studioPages()[0].id,exampleFields(),'Campi di esempio');
      studio.open();
    }
  });

  // Preserve the slots of non-PDF files when the PDF engine prepares local copies.
  function withPdfs(files, pdfs) {
    const result = [], remaining = [...pdfs];
    for (const file of files) {
      if (!isPdf(file)) result.push(file);
      else if (remaining.length) result.push(remaining.shift());
    }
    return result.concat(remaining);
  }
  window.addEventListener('pdfdelta-files', event => {
    const files = event.detail;
    if (same(files, lastFiles)) return;
    const previous = lastFiles;
    lastFiles = [...files];
    if (files.length && !home.hidden) {
      home.hidden = true;
      host.hidden = false;
      top();
    }
    pending = pending.then(async () => {
      const pdfs = files.filter(isPdf);
      const current = workspace.getFiles();
      if (!pdfs.length) {
        await workspace.clear();
      } else if (!same(pdfs, current)) {
        const append = current.length > 0 && current.every(file => pdfs.includes(file));
        const subset = pdfs.length < current.length && pdfs.every(file => current.includes(file));
        const incoming = append ? pdfs.filter(file => !current.includes(file)) : pdfs;
        const success = subset ? await workspace.retainFiles(pdfs) : !incoming.length || await workspace.open(incoming, !append);
        if (!success) {
          lastFiles = previous;
          bridge.replaceFiles(previous);
          update(previous);
          home.hidden = true;
          host.hidden = false;
          if (!$('wsError').hidden) {
            $('wsError').focus({ preventScroll: true });
            $('wsError').scrollIntoView({ block: 'nearest', behavior: 'instant' });
          }
          return;
        }
      }
      const accepted = withPdfs(files, workspace.getFiles());
      if (!same(accepted, files)) {
        lastFiles = accepted;
        bridge.replaceFiles(accepted);
      }
      showPages();
      update(accepted);
      if (!accepted.length) {
        intent = null;
        if (!bridge.isBusy()) goHome();
      } else if (intent) {
        applyIntent();
      } else if (!bridge.isBusy()) {
        const comparing = !actionPanel.hidden && isComparison(actionPanel.dataset.activeTool);
        restoreQuick();
        if (comparing && pdfs.length === files.length) choose(actionPanel.dataset.activeTool);
        else if (!pdfs.length || pdfs.length !== files.length) choose(quick.querySelector('[data-flow-tool]').dataset.flowTool);
        else if (pdfs.length > 1) choose('merge');
        else if (!previous.length) studio.open();
      }
    }).catch(error => inputError(error.message));
  });
  window.addEventListener('pdfdelta-history', event => {
    lastFiles = withPdfs(bridge.getAllFiles(), event.detail);
    bridge.replaceFiles(lastFiles);
    showPages();
    update(lastFiles);
    restoreQuick();
  });
  bridge.beforeRun = async tool => {
    await pending;
    const current = workspace.getFiles();
    if (['compress-scan', 'optimize'].includes(tool.id) && workspace.hasEdits()) await checkSources();
    const needsOneDocument = current.length > 1 && ['edit-pdf', 'reorder-pages', 'nup', 'booklet'].includes(tool.id);
    if (!current.length || (!workspace.hasEdits() && !needsOneDocument)) return null;
    const separate = ['merge-mixed', 'pdf-to-word', 'pdf-to-excel', 'pdf-to-powerpoint'].includes(tool.id) || (tool.minFiles > 1 && tool.id !== 'merge');
    const pdfs = separate ? await workspace.materializeFiles() : [await workspace.materialize()];
    const prepared = withPdfs(bridge.getAllFiles(), pdfs);
    if (separate && prepared.filter(file => tool.accepts.includes(file.name.split('.').pop().toLowerCase())).length < tool.minFiles) {
      throw new Error('Aggiungi un altro file compatibile. Questo strumento richiede documenti separati.');
    }
    return prepared;
  };
  async function applyDocument(file, summary, operation) {
    if (!await workspace.open([file], true, { operation })) return false;
    intent = null;
    lastFiles = [file];
    bridge.replaceFiles(lastFiles);
    showPages();
    update(lastFiles);
    restoreQuick();
    if (summary) {
      outcome.textContent = summary;
      outcome.hidden = false;
    }
    workspace.status(summary || 'Modifica applicata. Puoi continuare oppure scaricare il PDF.');
    if (studio.visible()) studio.message(summary || 'Modifica applicata.');
    top();
    return true;
  }
  window.addEventListener('pdfdelta-output', event => {
    if (event.detail.unchanged && toolActions.isConnected) {
      restoreQuick();
      workspace.status(event.detail.summary);
      requestAnimationFrame(() => $('wsExport').focus({ preventScroll: true }));
    }
    if (!event.detail.apply) return;
    const file = new File([event.detail.blob], event.detail.filename, { type: 'application/pdf' });
    pending = pending.then(async () => {
      if (bridge.isBusy()) await new Promise(resolve => window.addEventListener('pdfdelta-busy', resolve, { once: true }));
      return applyDocument(file, event.detail.summary, event.detail.operation);
    }).catch(error => inputError(error.message));
  });

  let opening = false;
  async function scanPhotos(example = false) {
    if (opening || busy()) return;
    opening = true;
    picker.close();
    let recognize = false;
    try {
      const photos = lastFiles.filter(file => /\.(jpg|jpeg|png|webp)$/i.test(file.name));
      if (lastFiles.some(file => !isPdf(file)) && photos.length !== lastFiles.length) {
        return inputError('Per scansionare le foto, chiudi prima i file di altro tipo.');
      }
      const { openScanner } = await import('./scanner.mjs');
      await openScanner({
        files: photos, example, download: bridge.download,
        append: workspace.getFiles().length > 0,
        async add(file, ocr) {
          if (!await workspace.open([file], false, { operation: 'Scansione da foto' })) {
            throw new Error($('wsErrorMessage').textContent || 'Impossibile aprire la scansione. Puoi scaricarla qui.');
          }
          intent = null;
          lastFiles = workspace.getFiles();
          bridge.replaceFiles(lastFiles);
          showPages();
          update(lastFiles);
          restoreQuick();
          if (lastFiles.length > 1) merge.panel.open = true;
          recognize = ocr;
          workspace.status('Scansione aggiunta. Per cercare o copiare le parole scegli “Riconosci testo”.');
          top();
        },
      });
    } catch (reason) {
      inputError(reason.message || 'Impossibile aprire lo scanner. Riprova.');
    } finally { opening = false; }
    if (recognize) $('quickOcr').click();
  }

  async function importOffice(files = [], example) {
    if (opening || busy()) return;
    opening = true;
    picker.close();
    try {
      const { openOffice } = await import('./office-dialog.mjs');
      await openOffice({
        files, example, download: bridge.download,
        async add(results) {
          if (lastFiles.some(file => !isPdf(file))) throw new Error('Per aggiungere le pagine, prima converti o chiudi gli altri file.');
          if (!await workspace.open(results, false, { operation: 'Office in PDF' })) {
            throw new Error($('wsErrorMessage').textContent || 'Impossibile aggiungere le pagine. Puoi scaricare il PDF qui.');
          }
          intent = null;
          lastFiles = workspace.getFiles();
          bridge.replaceFiles(lastFiles);
          showPages();
          update(lastFiles);
          restoreQuick();
          if (lastFiles.length > 1) merge.panel.open = true;
          workspace.status('Conversione completata. Puoi modificare le pagine, firmare o scaricare.');
          top();
        },
      });
    } catch (error) {
      inputError(error.message || 'Impossibile aprire il convertitore Office.');
    } finally { opening = false; }
  }
  async function protectCurrent(separate) {
    if (opening || busy()) return;
    picker.close();
    if (lastFiles.some(file => !isPdf(file))) return inputError('Converti prima le immagini o i testi in PDF.');
    opening = true;
    const origin = separate ? $('quickProtect') : trigger;
    try {
      const current = workspace.getFiles();
      const { checkBatch, protectCopies } = await import('./protect-export.mjs');
      if (busy() || host.hidden || !same(current, workspace.getFiles())) return;
      const originals = workspace.getFiles();
      if (separate) checkBatch(originals);
      const documents = workspace.getDocuments();
      const batch = separate && originals.length > 1;
      const result = await workspace.prepareDocument({ separate: batch });
      if (!result) return;
      const files = batch ? result : [result];
      const filename = batch ? undefined : $('wsTitle').textContent;
      await workspace.runJob(async signal => {
        if (!await protectCopies(files, { filename, signal, documents, download: bridge.download })) {
          workspace.status('Protezione annullata. I file sono invariati.');
          return;
        }
        privateSession = true;
        restoreQuick();
        outcome.textContent = (batch ? files.length + ' PDF protetti nello ZIP.' : 'Copia protetta scaricata.') +
          ' La password serve per aprire il download. I file di lavoro restano qui.';
        outcome.hidden = false;
        workspace.status('Protezione completata. Puoi continuare a modificare le pagine.');
        top();
      });
      if ($('wsError').hidden) origin.focus({ preventScroll: true });
    } catch (error) {
      inputError(error.message || 'Impossibile proteggere i documenti.');
    } finally { opening = false; }
  }

  let batchExample = false;
  let mixedScan = false;
  let repeatQuery = '';
  window.addEventListener('pdfdelta-search-images', event => {
    if (opening || busy()) return;
    mixedScan = true;
    repeatQuery = event.detail;
    $('quickOcr').click();
  });
  window.addEventListener('pdfdelta-interactive', async event => {
    const tool = event.detail;
    if (tool === 'office-to-pdf') return importOffice();
    if (tool === 'scan-to-pdf') return scanPhotos();
    if (tool === 'protect') return protectCurrent(true);
    if (opening || busy()) return;
    picker.close();
    if (lastFiles.some(file => !isPdf(file))) return inputError('Converti prima le immagini o i testi in PDF.');
    opening = true;
    try {
      const onApply = (output, summary) => applyDocument(output, summary, tools.find(item => item.id === tool)?.name);
      if (tool === 'workflow') {
        const { openWorkflow } = await import('./workflow.mjs');
        const files = lastFiles.length ? await workspace.prepareDocument({ separate: true }) : [];
        if (files) {
          const dialog = openWorkflow({ files, onApply, confirmExport, onExample: workspace.createDemoBatch });
          if (batchExample) dialog.querySelector('#wfDemo').click();
        }
        return;
      }
      const file = await workspace.prepareDocument();
      if (!file) return;
      if (tool === 'split') {
        const { openSplit } = await import('./split.mjs');
        restoreQuick();
        await openSplit(file, { download: bridge.download });
        quick.querySelector('[data-flow-tool="split"]').focus({ preventScroll: true });
      } else if (tool === 'redact') {
        const { openRedaction } = await import('./redaction.mjs');
        await openRedaction(file, { onApply });
      } else if (tool === 'ocr') {
        const { openOcr } = await import('./ocr.mjs');
        let applied = false;
        await openOcr(file, {
          mixed: mixedScan, confirmExport,
          async onApply(output, summary) {
            applied = await onApply(output, summary);
            return applied;
          },
        });
        if (applied && repeatQuery && !host.hidden) {
          $('wsFind').click();
          const field = $('wsQuery');
          field.value = repeatQuery;
          field.dispatchEvent(new Event('input'));
        }
      }
    } catch (error) {
      inputError(error.message || 'Impossibile aprire lo strumento. Riprova.');
    } finally { opening = batchExample = mixedScan = false; repeatQuery = ''; }
  });
  let resumeStudio = false;
  const studio = initStudio({
    workspace, host, busy, pageBar, restoreQuick, showPages, goHome,
    async replace(file) {
      if (!await workspace.open([file], true, {operation:'Apertura di un altro PDF'})) return false;
      lastFiles = workspace.getFiles();
      bridge.replaceFiles(lastFiles);
      update(lastFiles);
      return true;
    },
  });
  update(bridge.getAllFiles());
  const reflectBusy = () => {
    const locked = busy();
    if (locked && formatPicker.open) formatPicker.close();
    host.setAttribute('aria-busy', String(locked));
    for (const panel of [home, quick, actionPanel, merge.panel, fileDetails, picker, $('editor'), $('studio')]) panel.inert = locked;
    // The editor becomes visible before rendering ends, while it is still inert.
    if (!locked && !$('editor').hidden && document.activeElement === document.body) back.focus({ preventScroll: true });
  };
  window.addEventListener('pdfdelta-busy', reflectBusy);
  window.addEventListener('pdfdelta-workspace-busy', reflectBusy);
  reflectBusy();
  host.dataset.flow = 'ready';

  return { ...actions, launchDemo };

  // Query links only select built-in examples. The catalog can already be
  // filtered, so actions cannot depend on the presence of a specific card.
  function launchDemo(demo) {
    if (demo === 'scanner') return void scanPhotos(true);
    if (demo === 'office') return void importOffice([], 'all');
    if (['docx', 'xlsx', 'pptx'].includes(demo)) return void importOffice([], demo);
    if (demo === 'proposta' || demo === 'confronto' || demo === 'modulo') {
      $('wsDemo').dataset.form = String(demo === 'modulo');
      if (demo === 'confronto') $('wsDemo').dataset.compare = 'true';
      return actions.onDemo();
    }
    if (demo === 'automazioni') {
      batchExample = true;
      return choose('workflow');
    }
    const id = new Map([
      ['compressione', 'compress-scan'], ['ocr', 'ocr'], ['misto', 'ocr'], ['oscuramento', 'redact'], ['firma', 'edit-pdf'],
      ['proteggi', 'protect'], ['dividi', 'split'], ['word', 'pdf-to-word'], ['excel', 'pdf-to-excel'], ['powerpoint', 'pdf-to-powerpoint'],
    ]).get(demo);
    if (!id) return;
    actions.onTool(tools.find(tool => tool.id === id));
    if (demo === 'misto') {
      $('wsDemo').dataset.mixed = 'true';
      mixedScan = true;
    }
    $('wsDemo').click();
  }
}
