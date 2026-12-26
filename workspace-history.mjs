import { viewportFor } from './pdf-engine.mjs';
import { icon } from './icons.mjs';
import { paintMarks } from './studio-marks.mjs';

const pagesText = count => count === 1 ? '1 pagina' : count + ' pagine';
const number = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const sizeText = bytes => bytes < 1024 * 1024
  ? number.format(Math.max(1, bytes / 1024)) + ' KB' : number.format(bytes / 1048576) + ' MB';

// This dialog owns a single disposable preview. Browsing the timeline never
// moves the cursor or creates another copy of a document.
export function createHistory(host, history, sources, { compare, restore, discard, download }) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'wsHistory';
  button.title = 'Cronologia delle modifiche';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'wsHistoryDialog');
  button.setAttribute('aria-label', button.title);
  button.innerHTML = icon('history') + '<span>Cronologia</span>';
  const dialog = document.createElement('dialog');
  dialog.id = 'wsHistoryDialog';
  dialog.setAttribute('aria-labelledby', 'versionsTitle');
  dialog.innerHTML = `
    <header>
      <div><h2 id="versionsTitle">Cronologia</h2><p id="versionsInfo"></p></div>
      <button id="versionsClear" type="button" title="Cancella le altre versioni" aria-label="Cancella le altre versioni">${icon('remove')}</button>
      <button id="versionsClose" type="button" aria-label="Chiudi cronologia">${icon('close')}</button>
    </header>
    <div class="versions-body">
      <div id="versionsList" role="group" aria-label="Versioni, dalla più recente"></div>
      <section class="version-preview" aria-label="Anteprima della versione selezionata">
        <div id="versionPaper"></div>
        <div class="version-nav">
          <button id="versionPrev" type="button" aria-label="Pagina precedente">${icon('left')}</button>
          <span id="versionPage"></span>
          <button id="versionNext" type="button" aria-label="Pagina successiva">${icon('right')}</button>
        </div>
      </section>
    </div>
    <footer>
      <p id="versionHint" role="status"></p>
      <div class="version-actions">
        <button id="versionDownload" class="button" type="button" aria-label="Scarica questa versione" title="Scarica questa versione">${icon('download')}<span>Scarica</span></button>
        <button id="versionCompare" class="button" type="button">${icon('compare')}Confronta</button>
        <button id="versionRestore" class="button primary" type="button">Ripristina</button>
      </div>
    </footer>
    <dialog id="versionsConfirm" aria-labelledby="versionsConfirmTitle">
      <h2 id="versionsConfirmTitle">Conservare solo la versione in uso?</h2>
      <p>Le altre versioni di questa sessione verranno rimosse e non potrai più ripristinarle. I file sul dispositivo resteranno intatti.</p>
      <form method="dialog">
        <button class="button" id="versionsKeep" value="cancel" autofocus>Annulla</button>
        <button class="button primary" id="versionsDiscard" value="discard">Rimuovi le altre</button>
      </form>
    </dialog>`;
  host.append(dialog);
  const $ = id => dialog.querySelector('#' + id);
  const list = $('versionsList'), paper = $('versionPaper');
  const confirm = $('versionsConfirm');
  let chosen = 0, page = 0, task, generation = 0, steps = [];

  function release() {
    generation++;
    task?.cancel();
    task = null;
    const canvas = paper.querySelector('canvas');
    if (canvas) canvas.width = canvas.height = 0;
    paper.replaceChildren();
    paper.removeAttribute('aria-busy');
  }

  async function draw(position) {
    const pages = history.entries[chosen];
    if (!pages[position]) return;
    release();
    page = position;
    const epoch = generation;
    const item = pages[page], source = sources.get(item.source);
    $('versionPrev').disabled = page === 0;
    $('versionNext').disabled = page === pages.length - 1;
    $('versionPage').textContent = (page + 1) + ' / ' + pages.length;
    $('versionHint').textContent = chosen === history.cursor
      ? 'Stai usando questa versione. La cronologia resta in questa scheda.'
      : 'Se ripristini e poi modifichi, perderai le versioni successive.';
    paper.setAttribute('aria-busy', 'true');
    try {
      const pdfPage = await source.reader.getPage(item.index + 1);
      if (epoch !== generation || !dialog.open) return;
      const viewport = viewportFor(pdfPage, 820, item.rotation);
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', source.file.name + ' · Pagina ' + (page + 1));
      task = pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport });
      await task.promise;
      if (item.marks?.length) await paintMarks(canvas, item, viewport, () => epoch !== generation || !dialog.open);
      if (epoch === generation && dialog.open) paper.replaceChildren(canvas);
      else canvas.width = canvas.height = 0;
    } catch {
      if (epoch === generation) paper.textContent = 'Anteprima non disponibile';
    } finally {
      if (epoch === generation) {
        task = null;
        paper.removeAttribute('aria-busy');
      }
    }
  }

  function select(index, focus) {
    chosen = index;
    for (const row of list.children) {
      const selected = Number(row.dataset.version) === index;
      row.setAttribute('aria-pressed', String(selected));
      row.tabIndex = selected ? 0 : -1;
      if (selected && focus) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
      }
    }
    $('versionRestore').disabled = chosen === history.cursor;
    $('versionCompare').disabled = chosen === history.cursor && steps.length < 2;
    void draw(Math.min(steps[index].position, steps[index].pages - 1));
  }

  function show() {
    if (!history.pages.length || dialog.open || button.disabled) return;
    steps = history.steps;
    const bytes = [...sources.values()].reduce((sum, source) => sum + source.file.size, 0);
    $('versionsInfo').textContent = (steps.length === 1 ? '1 versione' : steps.length + ' versioni') +
      ' · ' + sizeText(bytes) + ' di PDF in questa scheda';
    $('versionsClear').disabled = steps.length < 2;
    list.replaceChildren();
    for (let i = steps.length - 1; i >= 0; i--) {
      const step = steps[i];
      const row = document.createElement('button');
      row.type = 'button';
      row.dataset.version = i;
      row.innerHTML = '<strong></strong><small></small>';
      row.firstChild.textContent = step.label;
      row.lastChild.textContent = pagesText(step.pages);
      if (i === history.cursor) {
        row.setAttribute('aria-current', 'step');
        const badge = document.createElement('span');
        badge.textContent = 'In uso';
        row.append(badge);
      }
      row.onclick = () => select(i, true);
      list.append(row);
    }
    dialog.showModal();
    select(history.cursor, true);
  }
  list.onkeydown = event => {
    const target = { ArrowUp: chosen + 1, ArrowDown: chosen - 1, Home: steps.length - 1, End: 0 }[event.key];
    if (!Number.isInteger(target)) return;
    event.preventDefault();
    if (steps[target]) select(target, true);
  };
  $('versionPrev').onclick = () => void draw(page - 1);
  $('versionNext').onclick = () => void draw(page + 1);
  $('versionsClose').onclick = () => dialog.close();
  $('versionsClear').onclick = () => {
    confirm.returnValue = '';
    confirm.showModal();
  };
  confirm.onclose = () => {
    if (confirm.returnValue !== 'discard' || !dialog.open) return;
    dialog.close();
    discard();
  };
  $('versionRestore').onclick = () => {
    dialog.close();
    restore(chosen);
  };
  $('versionDownload').onclick = () => {
    dialog.close();
    download(chosen);
  };
  $('versionCompare').onclick = () => {
    const other = chosen === history.cursor ? (chosen > 0 ? chosen - 1 : 1) : history.cursor;
    const first = Math.min(chosen, other), last = Math.max(chosen, other);
    void compare({
      before: history.entries[first], after: history.entries[last], position: page,
      beforeLabel: steps[first].label, afterLabel: steps[last].label,
    });
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    release();
    list.replaceChildren();
    steps = [];
  };
  button.onclick = show;
  return button;
}
