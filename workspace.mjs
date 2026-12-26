import { PageHistory, needsComposition, pdfFilename } from './workspace-model.mjs';
import { createReaderWorker, waitForReader, limits, readEditableSource, readBytes, viewportFor } from './pdf-engine.mjs';
import { createPageReader, createComparison, iconButton } from './workspace-reader.mjs';
import { createDemo, createDemoBatch, createOfficeDemo, createMixedDemo, createSplitDemo } from './demo.mjs';
import { createHistory } from './workspace-history.mjs';
import { createMarkWriter, paintMarks, validateMarks } from './studio-marks.mjs';

async function requestPassword(options) {
  const { askForPassword } = await import('./password-dialog.mjs');
  return askForPassword(options);
}

export function initWorkspace(bridge) {
  const host = document.querySelector('#visualWorkspace');
  const $ = id => host.querySelector('#' + id);
  const history = new PageHistory();
  const sources = new Map();
  // PDF.js multiplexes document IDs on an explicitly supplied worker. A
  // workspace with dozens of files should not allocate dozens of JS heaps.
  let readerWorker;
  const releaseWorker = () => {
    readerWorker?.destroy();
    readerWorker = undefined;
  };
  const selected = new Set();
  $('wsSummary').setAttribute('role', 'status');
  const openReader = createPageReader(host, history, sources);
  const search = iconButton('search', 'Cerca nel documento');
  search.id = 'wsFind';
  search.onclick = () => openReader(0, search, true);
  host.querySelector('.ws-toolbar').append(search);
  const compare = createComparison(host, sources);
  const historyButton = createHistory(host, history, sources, {
    compare, restore: goToVersion, download: downloadVersion,
    discard() {
      history.discardOthers();
      bridge.releasePrevious();
      render();
      status('Conservata solo la versione in uso.');
    },
  });
  host.querySelector('.ws-toolbar').append(historyButton);
  const getFiles = () => [...new Set(history.pages.map(page => sources.get(page.source).file))];
  const getDocuments = (pages = history.pages) => [...new Set(pages.map(page => sources.get(page.source).doc))];
  const publishFiles = () => window.dispatchEvent(new CustomEvent('pdfdelta-history', { detail: getFiles() }));
  let serial = 0, busy = false, cancel = false, generation = 0, limit = 60;
  let selectedAnchor;
  const renderTasks = new Map();
  const thumbnailMarks = new WeakMap();
  let jobAbort;
  const pageHint = 'Seleziona o trascina le pagine per riordinarle.';
  const selectionHint = 'Estrai la selezione o modifica le pagine.';
  const status = message => {
    $('wsStatus').toggleAttribute('data-hint', message === pageHint || message === selectionHint);
    $('wsStatus').toggleAttribute('data-duplicate', Boolean(message) && $('wsOutcome')?.textContent === message);
    $('wsStatus').textContent = message;
  };
  const showError = message => {
    status(message);
    $('wsErrorMessage').textContent = message;
    $('wsError').hidden = false;
    $('wsError').focus({ preventScroll: true });
    $('wsError').scrollIntoView({ block: 'nearest', behavior: 'instant' });
  };
  // Appended sources share one output name. Replacing the document starts a
  // new group, so undo/redo also restores the right name without retaining files.
  const currentGroup = () => sources.get(history.pages[0]?.source)?.group;
  const title = () => currentGroup()?.name || (getFiles().length > 1 ? 'Documenti-uniti.pdf' : sources.get(history.pages[0]?.source)?.file.name) || 'Il tuo documento';
  const nameRow = document.createElement('div');
  nameRow.className = 'ws-name';
  $('wsTitle').before(nameRow);
  const rename = iconButton('edit', 'Rinomina il PDF da scaricare');
  rename.id = 'wsRename';
  const filename = document.createElement('input');
  filename.id = 'wsFilename';
  filename.setAttribute('aria-label', 'Nome del PDF da scaricare');
  filename.maxLength = 100;
  filename.autocomplete = 'off';
  filename.hidden = true;
  nameRow.append($('wsTitle'), rename, filename);
  rename.onclick = () => {
    filename.value = title().replace(/\.pdf$/i, '');
    rename.hidden = $('wsTitle').hidden = true;
    filename.hidden = false;
    filename.focus();
    filename.select();
  };
  filename.onblur = () => {
    const group = currentGroup();
    if (group) group.name = pdfFilename(filename.value) || group.name;
    filename.hidden = true;
    $('wsTitle').hidden = false;
    $('wsTitle').textContent = title();
    rename.hidden = !history.pages.length;
  };
  filename.onkeydown = event => {
    if (event.isComposing || !['Enter', 'Escape'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') filename.value = '';
    filename.blur();
    rename.focus();
  };
  const duplicate = document.createElement('button');
  duplicate.type = 'button';
  duplicate.dataset.edit = 'duplicate';
  duplicate.textContent = 'Duplica';
  host.querySelector('[data-edit="remove"]').before(duplicate);
  const exportSelection = document.createElement('button');
  exportSelection.type = 'button';
  exportSelection.id = 'wsExportSelection';
  exportSelection.textContent = 'Scarica selezione';
  $('wsCompare').after(exportSelection);

  function comparisonTarget() {
    if (!history.canUndo) return null;
    const position = history.pages.findIndex(item => selected.has(item.id));
    const steps = history.steps;
    return {
      before: history.entries[history.cursor - 1], after: history.pages,
      position: position < 0 ? steps[history.cursor].position : position,
      beforeLabel: steps[history.cursor - 1].label, afterLabel: steps[history.cursor].label,
    };
  }

  function controls() {
    const locked = busy || bridge.isBusy();
    host.dataset.selected = String(selected.size > 0);
    host.querySelectorAll('[data-edit]').forEach(button => {
      button.disabled = locked || !selected.size;
      if (button.disabled) return;
      const direction = { left: -1, right: 1 }[button.dataset.edit];
      if (direction) button.disabled = !history.pages.some((page, i, pages) =>
        selected.has(page.id) && pages[i + direction] && !selected.has(pages[i + direction].id));
      if (button.dataset.edit === 'remove') {
        button.disabled = selected.size === history.pages.length;
        button.title = button.disabled ? 'Mantieni almeno una pagina nel documento.' : 'Rimuovi le pagine selezionate';
      }
    });
    exportSelection.hidden = !selected.size;
    exportSelection.disabled = locked || !selected.size;
    rename.hidden = !history.pages.length || !filename.hidden;
    rename.disabled = locked;
    const allSelected = selected.size > 0 && selected.size === history.pages.length;
    const selectButton = $('wsSelectAll');
    const selectLabel = selectButton.querySelector('span') || selectButton;
    selectLabel.textContent = allSelected ? 'Deseleziona tutto' : 'Seleziona tutto';
    selectButton.setAttribute('aria-label', selectLabel.textContent);
    selectButton.dataset.short = allSelected ? 'Deseleziona' : 'Tutto';
    $('wsUndo').disabled = locked || !history.canUndo;
    $('wsRedo').disabled = locked || !history.canRedo;
    for (const id of ['wsExport', 'wsOtherFormats', 'wsSelectAll', 'wsFind', 'wsHistory']) $(id).disabled = locked || !history.pages.length;
    historyButton.dataset.changed = String(history.canUndo || history.canRedo);
    const target = comparisonTarget();
    $('wsCompare').disabled = locked || !target;
    $('wsCompare').title = target ? `Confronta pagina ${target.position + 1}` : 'Ruota una pagina o applica una modifica per confrontarla.';
    for (const id of ['wsImport', 'wsDemo', 'wsReset']) $(id).disabled = locked;
    $('wsFiles').disabled = locked;
    $('wsCancel').hidden = !busy;
    const count = getFiles().length;
    const pages = (count > 1 ? count + ' PDF · ' : '') + (history.pages.length === 1 ? '1 pagina' : `${history.pages.length} pagine`);
    const summary = selected.size ? `${pages} · ${selected.size === 1 ? '1 selezionata' : selected.size + ' selezionate'}` : pages;
    if ($('wsSummary').textContent !== summary) $('wsSummary').textContent = summary;
    window.dispatchEvent(new CustomEvent('pdfdelta-workspace-busy', { detail: busy }));
  }
  window.addEventListener('pdfdelta-busy', controls);
  host.addEventListener('click', event => {
    if (bridge.isBusy() || (busy && !event.target.closest('#wsCancel'))) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, true);
  function checkCancelled() { if (cancel) throw new DOMException('Operazione annullata. Il documento precedente è intatto.', 'AbortError'); }
  async function job(action) {
    if (busy) return;
    busy = true; cancel = false; jobAbort = new AbortController(); $('wsError').hidden = true; controls();
    try { await action(jobAbort.signal); return true; } catch (error) { if (error.name === 'AbortError') status(error.message); else showError(error.message); return false; }
    finally { busy = false; controls(); }
  }
  async function open(files, replace = false, options = {}) {
    const success = await job(() => importFiles(files, replace, options));
    if (!success && !busy && $('wsError').hidden) {
      (history.pages.length ? $('wsImport') : $('flowOpen'))?.focus({ preventScroll: true });
    }
    return success;
  }
  async function importFiles(files, replace, { operation } = {}) {
    const incoming = [...files];
    if (!incoming.length) throw new Error('Seleziona almeno un PDF o caricalo dagli strumenti.');
    // A successful import discards redo and may evict an old snapshot. Count
    // only sources that will be retained. Do not lose undo on failed imports.
    const keep = new Set(history.entries.slice(Math.max(0, history.cursor - 49), history.cursor + 1)
      .flatMap(pages => pages.map(item => item.source)));
    const total = [...keep].reduce((n, key) => n + sources.get(key).file.size, 0) + incoming.reduce((n, f) => n + f.size, 0);
    if (total > 200 * 1024 * 1024) throw new Error('La sessione supera 200 MB. Apri Cronologia per rimuovere le vecchie versioni oppure usa meno file.');
    let preparedTotal = total;
    const staged = [], pages = replace ? [] : [...history.pages];
    const group = pages.length ? currentGroup() : { name: '' };
    try {
      for (const [i, original] of incoming.entries()) {
        checkCancelled();
        status(`Apertura documento ${i + 1} di ${incoming.length}: ${original.name}`);
        const { file, document: doc, hadPassword } = await readEditableSource(original, { signal: jobAbort.signal, requestPassword });
        checkCancelled();
        preparedTotal += file.size - original.size;
        if (preparedTotal > 200 * 1024 * 1024) throw new Error('Le copie modificabili superano 200 MB. Apri meno documenti insieme.');
        if (pages.length + doc.getPageCount() > limits.pages) throw new Error('La sessione supporta fino a 1000 pagine.');
        const rotations = doc.getPages().map(page => page.getRotation().angle);
        readerWorker ??= createReaderWorker();
        const [data] = await Promise.all([readBytes(file), waitForReader(jobAbort.signal, readerWorker.promise)]);
        checkCancelled();
        const task = window.pdfjsLib.getDocument({
          data, owner: 'workspace', worker: readerWorker,
        });
        const reader = await waitForReader(jobAbort.signal, task.promise, task);
        const key = `source-${++serial}`;
        staged.push({ key, file, doc, reader, task, rotations, hadPassword, group });
        rotations.forEach((rotation, index) => pages.push({ id: `${key}-${index}`, source: key, index, rotation }));
      }
      checkCancelled();
      staged.forEach(s => sources.set(s.key, s));
      const label = history.pages.length ? (incoming.length === 1 ? 'Aggiunta di un PDF' : 'Aggiunta di più PDF')
        : incoming.length === 1 ? 'Documento originale' : 'Documenti originali';
      history.commit(pages, operation || label);
      selected.clear();
      selectedAnchor = null;
      limit = 60;
      render();
      status(pageHint);
    } catch (error) {
      await Promise.allSettled(staged.filter(s => !sources.has(s.key)).map(s => s.task.destroy()));
      if (!sources.size) releaseWorker();
      throw error;
    }
  }
  async function retainFiles(files) {
    const active = getFiles();
    if (busy || bridge.isBusy() || !files.length || !files.every(file => active.includes(file))) return false;
    const keep = new Set(files);
    history.commit(history.pages.filter(page => keep.has(sources.get(page.source).file)), 'Rimozione di un PDF');
    selected.clear();
    selectedAnchor = null;
    render();
    status('File rimosso. Puoi annullare la modifica.');
    return true;
  }
  // Keep the grid responsive even when a session contains hundreds of pages.
  // Offscreen cards keep their accessible names but release their pixel buffers.
  let observer;
  function releaseThumbnail(canvas) {
    renderTasks.get(canvas)?.cancel();
    if (canvas.width || canvas.height) canvas.width = canvas.height = 0;
  }
  function stopThumbnails() {
    generation++;
    observer?.disconnect();
    observer = null;
    for (const canvas of renderTasks.keys()) releaseThumbnail(canvas);
    renderTasks.clear();
  }
  function render() {
    stopThumbnails();
    const epoch = generation;
    const retained = history.sourceIds;
    const obsolete = [...sources.entries()].filter(([id]) => !retained.has(id));
    obsolete.forEach(([id]) => sources.delete(id));
    void Promise.allSettled(obsolete.map(([, source]) => source.task.destroy()));
    const grid = $('wsPages');
    const cache = new Map();
    for (const card of grid.querySelectorAll('[data-page]')) {
      const canvas = card.querySelector('canvas');
      if (!card.hasAttribute('data-loading')) cache.set(card.dataset.page, canvas);
      else releaseThumbnail(canvas);
    }
    grid.replaceChildren();
    $('wsEmpty').hidden = history.pages.length > 0;
    window.dispatchEvent(new Event('pdfdelta-pages'));
    // A listener can reveal a later page synchronously via studioShow().
    // Only the innermost pass should attach a grid and a thumbnail observer.
    if (epoch !== generation) {
      cache.forEach(releaseThumbnail);
      return;
    }
    $('wsTitle').textContent = title();
    const more = Math.min(history.pages.length - limit, 60);
    $('wsMore').hidden = more <= 0;
    if (more > 0) $('wsMore').textContent = more === 1 ? 'Mostra l’ultima pagina' : `Mostra altre ${more} pagine`;
    if (!busy) controls();
    if (!history.pages.length) {
      cache.forEach(releaseThumbnail);
      return;
    }
    const queue = new Set();
    const nearby = new Set();
    let drawing = false;
    async function paint() {
      if (drawing) return;
      drawing = true;
      while (queue.size && epoch === generation) {
        const card = queue.values().next().value;
        queue.delete(card);
        const item = history.pages[Number(card.dataset.position)];
        const canvas = card.querySelector('canvas');
        try {
          const page = await sources.get(item.source).reader.getPage(item.index + 1);
          if (epoch !== generation || !nearby.has(card) || !card.hasAttribute('data-loading')) continue;
          // A long receipt can be thousands of pixels tall at a fixed width.
          // Cap both axes. Preserve the aspect ratio while the canvas is empty.
          const box = page.getViewport({ scale: 1, rotation: item.rotation });
          const viewport = viewportFor(page, Math.min(440, 712 * box.width / box.height), item.rotation);
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
          const task = page.render({ canvasContext: canvas.getContext('2d'), viewport });
          renderTasks.set(canvas, task);
          try { await task.promise; } finally {
            renderTasks.delete(canvas);
            page.cleanup();
          }
          const stale = () => epoch !== generation || !nearby.has(card);
          if (item.marks?.length) await paintMarks(canvas, item, viewport, stale);
          if (!stale() && canvas.width) delete card.dataset.loading;
          else releaseThumbnail(canvas);
        } catch (error) {
          releaseThumbnail(canvas);
          if (epoch !== generation || error.name === 'RenderingCancelledException') continue;
          card.title = 'Anteprima non disponibile. Riprova con il pulsante di ingrandimento.';
          status(card.title);
        }
      }
      drawing = false;
    }
    observer = new IntersectionObserver(entries => {
      if (epoch !== generation) return;
      for (const { target: card, isIntersecting } of entries) {
        if (isIntersecting) {
          nearby.add(card);
          if (card.hasAttribute('data-loading')) queue.add(card);
        } else {
          nearby.delete(card);
          queue.delete(card);
          releaseThumbnail(card.querySelector('canvas'));
          card.dataset.loading = '';
        }
      }
      void paint();
    }, { rootMargin: '600px 0px' });
    for (const [position, item] of history.pages.slice(0, limit).entries()) {
      const source = sources.get(item.source);
      const cell = document.createElement('div');
      cell.className = 'page-cell';
      const card = document.createElement('button');
      card.type = 'button'; card.className = 'page-tile'; card.dataset.page = item.id;
      card.dataset.position = position;
      card.draggable = true;
      card.setAttribute('aria-pressed', String(selected.has(item.id)));
      card.setAttribute('aria-label', `Pagina ${position + 1}, ${source.file.name}, originale ${item.index + 1}`);
      card.title = 'Seleziona pagina · Maiusc per un intervallo · Invio per l’anteprima';
      const reused = cache.get(item.id);
      const canvas = reused || document.createElement('canvas');
      cache.delete(item.id);
      if (!reused || Number(canvas.dataset.rotation) !== item.rotation || thumbnailMarks.get(canvas) !== item.marks) {
        canvas.width = canvas.height = 0;
        canvas.dataset.rotation = item.rotation;
        thumbnailMarks.set(canvas, item.marks);
        card.dataset.loading = '';
      }
      canvas.setAttribute('aria-hidden', 'true');
      const caption = document.createElement('span'); caption.className = 'page-caption';
      // Separate the position from the next text node (the source file name).
      caption.textContent = `${position + 1} `;
      const label = document.createElement('small'); label.textContent = source.file.name;
      const expand = iconButton('expand', `Ingrandisci pagina ${position + 1}`);
      expand.className = 'page-expand';
      expand.setAttribute('aria-haspopup', 'dialog');
      expand.onclick = () => openReader(position, expand);
      card.append(canvas, caption, label);
      cell.append(card, expand);
      grid.append(cell);
      observer.observe(card);
    }
    cache.forEach(releaseThumbnail);
  }
  async function composeSources() {
    const files = [];
    const ids = new Set(history.pages.map(page => page.source));
    for (const source of ids) {
      const name = ids.size === 1 ? currentGroup().name : '';
      files.push(await compose(history.pages.filter(page => page.source === source), name || sources.get(source).file.name));
    }
    return files;
  }
  async function compose(pages = history.pages, filename) {
    checkCancelled();
    const first = sources.get(pages[0]?.source);
    const whole = first && pages.length === first.rotations.length &&
      pages.every((page, i) => page.source === first.key && page.index === i);
    if (whole && !needsComposition(pages, sources)) {
      return filename && filename !== first.file.name
        ? new File([first.file], filename, { type: 'application/pdf' }) : first.file;
    }
    const { PDFDocument, PDFObjectCopier, PDFPage, degrees } = window.PDFLib;
    // Keep the catalog (form fields, bookmarks, attachments, metadata) for a
    // complete document. Never stamp the original object retained for undo.
    let result;
    if (whole) {
      const { assertUnsigned } = await import('./pdf-protect-worker.mjs');
      assertUnsigned(first.doc);
      checkCancelled();
      const data = await readBytes(first.file);
      checkCancelled();
      result = await PDFDocument.load(data, { updateMetadata: false });
    } else result = await PDFDocument.create();
    const stamp = createMarkWriter(result, window.PDFLib, getDocuments(pages));
    // copyPages() creates a fresh reference map on every call. Keep its copier
    // per source for this export so interleaved pages share fonts and images.
    // Each copy of a page still has its own dictionary and rotation.
    const copiers = new Map();
    for (const [i, item] of pages.entries()) {
      checkCancelled();
      const { doc, reader } = sources.get(item.source);
      let page;
      if (whole) page = result.getPage(i);
      else {
        if (!copiers.has(doc)) {
          await doc.flush();
          checkCancelled();
          copiers.set(doc, PDFObjectCopier.for(doc.context, result.context));
        }
        const node = copiers.get(doc).copy(doc.getPage(item.index).node);
        page = PDFPage.of(node, result.context.register(node), result);
        result.addPage(page);
      }
      if (!whole || page.getRotation().angle !== item.rotation) page.setRotation(degrees(item.rotation));
      if (item.marks?.length) {
        const source = await reader.getPage(item.index + 1);
        checkCancelled();
        await stamp(page, item, source, checkCancelled);
      }
      status(`Preparazione pagina ${i + 1} di ${pages.length}`);
      if (i % 10 === 0) await new Promise(resolve => setTimeout(resolve, 0));
    }
    copiers.clear();
    checkCancelled();
    const bytes = await result.save({ updateFieldAppearances: false });
    checkCancelled();
    return new File([bytes], filename || 'pdfdelta-workspace.pdf', { type: 'application/pdf' });
  }
  $('wsImport').onclick = () => $('wsFiles').click();
  $('wsCancel').onclick = () => { cancel = true; jobAbort?.abort(); status('Annullamento in corso…'); };
  $('wsErrorRetry').onclick = () => $('wsFiles').click();
  function goToVersion(index, message) {
    if (busy || bridge.isBusy() || !history.goTo(index)) return;
    selected.clear();
    selectedAnchor = null;
    $('wsError').hidden = true;
    publishFiles();
    render();
    status(message || 'Versione ripristinata. ' + history.steps[index].label);
  }
  function restoreHistory(redo = false) {
    goToVersion(history.cursor + (redo ? 1 : -1), redo ? 'Modifica ripristinata.' : 'Modifica annullata.');
  }
  function downloadVersion(index) {
    if (busy || bridge.isBusy()) return;
    const pages = history.entries[index];
    const name = pdfFilename(sources.get(pages[0].source).file.name) || 'documento.pdf';
    void job(async () => {
      const file = await compose(pages);
      checkCancelled();
      const filename = name.replace(/\.pdf$/i, '-versione-' + (index + 1) + '.pdf');
      if (!await bridge.exportWorkspace(file, filename, getDocuments(pages), jobAbort.signal)) {
        status('Download annullato. I file sono invariati.'); return;
      }
      status('Versione scaricata. Il documento aperto è invariato.');
    });
  }
  $('wsUndo').onclick = () => restoreHistory();
  $('wsRedo').onclick = () => restoreHistory(true);
  $('wsSelectAll').onclick = () => {
    selectedAnchor = null;
    if (selected.size === history.pages.length) selected.clear();
    else history.pages.forEach(p => selected.add(p.id));
    updateSelection();
  };
  function updateSelection() {
    $('wsPages').querySelectorAll('[data-page]').forEach(card => card.setAttribute('aria-pressed', String(selected.has(card.dataset.page))));
    controls();
    if ($('wsStatus').hasAttribute('data-hint')) status(selected.size ? selectionHint : pageHint);
  }
  $('wsPages').onclick = event => {
    const card = event.target.closest('[data-page]');
    if (!card || busy || bridge.isBusy()) return;
    const id = card.dataset.page;
    const anchor = history.pages.findIndex(page => page.id === selectedAnchor);
    if (event.shiftKey && anchor >= 0) {
      const position = Number(card.dataset.position);
      if (!event.ctrlKey && !event.metaKey) selected.clear();
      for (let i = Math.min(position, anchor); i <= Math.max(position, anchor); i++) selected.add(history.pages[i].id);
    } else {
      selected.has(id) ? selected.delete(id) : selected.add(id);
      selectedAnchor = selected.has(id) ? id : null;
    }
    updateSelection();
  };
  // Keep contiguous runs distinct. Grouping by filename would silently undo
  // a manual interleave, or merge two different files with the same name.
  function blocks() {
    const runs = [];
    for (const [index, page] of history.pages.entries()) {
      if (runs.at(-1)?.source !== page.source) {
        runs.push({ source: page.source, name: sources.get(page.source).file.name, index, length: 0 });
      }
      runs.at(-1).length++;
    }
    return runs;
  }
  function moveBlock(position, direction) {
    if (busy || bridge.isBusy()) return;
    const runs = blocks();
    const run = runs[position], target = runs[position + direction];
    if (!run || !target || Math.abs(direction) !== 1) return;
    const previousFiles = getFiles();
    const pages = [...history.pages];
    const moved = pages.splice(run.index, run.length);
    pages.splice(run.index + direction * target.length, 0, ...moved);
    history.commit(pages, 'Ordine dei PDF');
    afterEdit(previousFiles, 'Ordine aggiornato. Puoi annullare la modifica.');
    return blocks().findIndex(block => block.index + block.length > pages.indexOf(moved[0]));
  }
  function afterEdit(previousFiles, message) {
    const files = getFiles();
    if (files.length !== previousFiles.length || files.some((file, i) => file !== previousFiles[i])) publishFiles();
    const first = history.pages.findIndex(page => selected.has(page.id));
    if (first >= limit) limit = 60 * Math.ceil((first + 1) / 60);
    render();
    status(message);
  }
  function editSelection(action) {
    if (busy || bridge.isBusy() || !selected.size) return;
    try {
      const previousFiles = getFiles();
      let message = 'Modifica applicata. Puoi annullarla.';
      if (action === 'rotate') history.rotate(selected);
      if (action === 'remove') { history.remove(selected); selected.clear(); selectedAnchor = null; }
      if (action === 'duplicate') {
        const copies = history.duplicate(selected, limits.pages);
        selected.clear();
        copies.forEach(id => selected.add(id));
        selectedAnchor = copies.values().next().value;
        message = copies.size === 1 ? 'Pagina duplicata. La copia è selezionata.' : 'Pagine duplicate. Le copie sono selezionate.';
      }
      if (action === 'left') history.move(selected, -1);
      if (action === 'right') history.move(selected, 1);
      afterEdit(previousFiles, message);
    } catch (error) { status(error.message); }
  }
  host.querySelectorAll('[data-edit]').forEach(button => button.onclick = () => editSelection(button.dataset.edit));

  function studioShow(index) {
    if (!Number.isInteger(index) || !history.pages[index]) return false;
    if (index >= limit) {
      limit = 60 * Math.ceil((index + 1) / 60);
      render();
    }
    return true;
  }
  function studioSelect(id) {
    // Extraction snapshots the selected pages before starting its async job.
    // The studio may immediately clear that temporary selection.
    if (id != null && (busy || bridge.isBusy() || !history.pages.some(page => page.id === id))) return false;
    selected.clear();
    selectedAnchor = id;
    if (id != null) selected.add(id);
    updateSelection();
    return true;
  }
  function studioAction(id, action) {
    const index = history.pages.findIndex(page => page.id === id);
    if (index < 0 || !['rotate', 'remove', 'duplicate', 'left', 'right', 'extract'].includes(action) || !studioSelect(id)) return;
    if (action === 'extract') download(true);
    else if (!host.querySelector(`[data-edit="${action}"]`).disabled) editSelection(action);
    return selectedAnchor || history.pages[Math.min(index, history.pages.length - 1)]?.id;
  }
  function studioMark(id, marks, label = 'Modifica pagina') {
    if (busy || bridge.isBusy() || !history.pages.some(page => page.id === id)) return false;
    validateMarks(marks);
    if (!history.mark(id, marks, label)) return false;
    render();
    status(label + '. Puoi annullare la modifica.');
    return true;
  }
  function studioValues(changes) {
    if (busy || bridge.isBusy() || !changes?.size) return false;
    const pages = history.pages.map(page => {
      if (!changes.has(page.id)) return page;
      const marks = changes.get(page.id);
      validateMarks(marks);
      return { ...page, marks };
    });
    // A stale dialog must never commit only a subset of its values.
    const matched = pages.filter(page => changes.has(page.id)).length;
    if (matched !== changes.size || !history.commit(pages, 'Modulo compilato')) return false;
    render();
    status('Modulo compilato. Puoi annullare la modifica.');
    return true;
  }
  let dragged, marker;
  function clearMarker() {
    if (marker) delete marker.dataset.drop;
    marker = null;
  }
  $('wsPages').ondragstart = event => {
    if (busy || bridge.isBusy()) { event.preventDefault(); return; }
    dragged = event.target.closest('[data-page]')?.dataset.page;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', dragged || '');
  };
  $('wsPages').ondragover = event => {
    if (!dragged) return;
    event.preventDefault();
    clearMarker();
    const cell = event.target.closest('.page-cell');
    if (!cell || cell.querySelector('[data-page]').dataset.page === dragged) return;
    const rect = cell.getBoundingClientRect();
    marker = cell;
    marker.dataset.drop = event.clientX > rect.left + rect.width / 2 ? 'after' : 'before';
  };
  $('wsPages').ondragleave = event => {
    if (!$('wsPages').contains(event.relatedTarget)) clearMarker();
  };
  $('wsPages').ondrop = event => {
    if (!dragged || busy || bridge.isBusy()) return;
    event.preventDefault();
    if (marker) {
      const previousFiles = getFiles();
      history.moveTo(dragged, marker.querySelector('[data-page]').dataset.page, marker.dataset.drop === 'after');
      afterEdit(previousFiles, 'Pagina spostata. Puoi annullare la modifica.');
    }
    dragged = null;
    clearMarker();
  };
  $('wsPages').ondragend = () => { dragged = null; clearMarker(); };
  function download(selectionOnly) {
    if (busy || bridge.isBusy() || !history.pages.length || (selectionOnly && !selected.size)) return;
    const pages = selectionOnly ? history.pages.filter(page => selected.has(page.id)) : history.pages;
    const name = pdfFilename(title()) || 'documento.pdf';
    const filename = selectionOnly ? name.replace(/\.pdf$/i, '-selezione.pdf') : name;
    void job(async () => {
      const file = await compose(pages);
      checkCancelled();
      if (!await bridge.exportWorkspace(file, filename, getDocuments(pages), jobAbort.signal)) {
        status('Download annullato. I file sono invariati.'); return;
      }
      status(selectionOnly ? 'Selezione scaricata. Il documento è rimasto intatto.' : 'PDF esportato. Le modifiche restano disponibili.');
    });
  }
  $('wsExport').onclick = () => download(false);
  exportSelection.onclick = () => download(true);
  $('wsMore').onclick = () => { limit += 60; render(); };
  const clear = () => job(async () => {
    stopThumbnails();
    $('wsPages').querySelectorAll('canvas').forEach(releaseThumbnail);
    await Promise.allSettled([...sources.values()].map(s => s.task.destroy()));
    releaseWorker();
    sources.clear(); history.clear(); selected.clear();
    selectedAnchor = null;
    filename.value = '';
    render(); status('Sessione svuotata. Aggiungi un PDF per iniziare.');
  });
  $('wsReset').onclick = clear;
  $('wsDemo').onclick = () => openDemo();
  async function openDemo(preparedWorker) {
    const empty = !sources.size;
    let file;
    const example = $('wsDemo').dataset;
    const compareQuotes = example.compare === 'true';
    delete example.compare;
    const mixed = example.mixed === 'true';
    delete example.mixed;
    const success = await job(async () => {
      if (readerWorker) preparedWorker?.destroy();
      else readerWorker = preparedWorker ?? createReaderWorker();
      status('Creazione del documento di esempio…');
      file = example.form === 'true' ? await (await import('./studio-demo.mjs')).createFormDemo()
        : example.compress === 'true' ? await (await import('./compression-demo.mjs')).createCompressionDemo()
        : example.split === 'true' ? await createSplitDemo() : mixed ? await createMixedDemo() : example.scan === 'true'
        ? await (await import('./ocr-document.mjs')).createScanDemo()
        : compareQuotes || example.office === 'true' ? await createOfficeDemo() : await createDemo();
      example.form = example.compress = example.office = example.split = 'false';
      example.scan = 'false';
      await importFiles([file], true);
      if (compareQuotes) {
        file = await createOfficeDemo(true);
        await importFiles([file], true, { operation: 'Preventivo aggiornato' });
      }
    });
    if (!success) {
      if (empty && sources.size) {
        // A comparison can be stopped between its two revisions.
        const message = $('wsError').hidden ? '' : $('wsErrorMessage').textContent;
        await clear();
        if (message) showError(message);
      } else if (empty) releaseWorker();
      return false;
    }
    window.dispatchEvent(new CustomEvent('pdfdelta-demo', { detail: file }));
    if (compareQuotes) $('wsCompare').click();
    return true;
  }
  $('wsCompare').onclick = () => {
    const target = comparisonTarget();
    if (target) void compare(target);
  };
  host.addEventListener('keydown', event => {
    if (busy || bridge.isBusy() || event.target.closest('dialog,#editor') || event.target.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(key)) {
      event.preventDefault(); restoreHistory(key === 'y' || event.shiftKey);
    } else if (key === 'enter' && event.target.matches('[data-page]')) {
      event.preventDefault();
      openReader(Number(event.target.dataset.position), event.target);
    } else if (key === 'escape' && selected.size) {
      selected.clear();
      selectedAnchor = null;
      updateSelection();
    } else if ((event.ctrlKey || event.metaKey) && key === 'a' && event.target.closest('.ws-page-bar,#wsPages')) {
      event.preventDefault();
      history.pages.forEach(page => selected.add(page.id));
      updateSelection();
    }
  });
  render();
  return {
    isBusy: () => busy,
    runJob: job,
    getDocuments,
    get hasPasswordFiles() { return history.pages.some(page => sources.get(page.source).hadPassword); },
    open,
    openDemo,
    clear,
    retainFiles,
    getFiles,
    blocks, moveBlock,
    studioPages: () => history.pages,
    studioSource: item => sources.get(item.source),
    studioMark, studioValues, studioAction, studioSelect, studioShow,
    compareFiles(trigger, initialMode) {
      if (busy || bridge.isBusy()) return;
      const groups = new Map();
      for (const page of history.pages) {
        if (!groups.has(page.source)) groups.set(page.source, []);
        groups.get(page.source).push(page);
      }
      if (groups.size !== 2) return;
      const [before, after] = groups.values();
      void compare({
        before, after, trigger, initialMode,
        beforeLabel: sources.get(before[0].source).file.name,
        afterLabel: sources.get(after[0].source).file.name,
      });
    },
    createDemoBatch,
    async prepareDocument({ separate = false } = {}) {
      let file;
      const prepared = await job(async () => {
        file = separate ? await composeSources() : await compose(history.pages, pdfFilename(title()) || 'documento.pdf');
        checkCancelled();
      });
      return prepared ? file : null;
    },
    hasEdits: () => needsComposition(history.pages, sources) || Boolean(currentGroup()?.name && getFiles().length === 1),
    async materialize() {
      if (busy) throw new Error('Attendi il caricamento del documento.');
      cancel = false;
      return compose(history.pages, pdfFilename(title()) || 'documento.pdf');
    },
    async materializeFiles() {
      if (busy) throw new Error('Attendi il caricamento del documento.');
      cancel = false;
      return composeSources();
    },
    status,
  };
}
