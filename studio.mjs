import { glyph } from './studio-icons.mjs';
import { createSheet } from './studio-sheet.mjs';

const $ = id => document.getElementById(id);
function button(id, icon, title, caption = '') {
  return `<button type="button" id="${id}" title="${title}" aria-label="${title}">${glyph(icon)}${caption}</button>`;
}

// Share one document, one history and one export path with the page organizer.
// Borrow its controls while editing, preserving their events, state and order.
export function initStudio({workspace, host, busy, pageBar, restoreQuick, showPages, goHome, replace}) {
  const root = document.createElement('div');
  root.id = 'studio';
  root.hidden = true;
  root.innerHTML = `
    <div class="studio-head">
      <button id="studioHome" aria-label="PdfDelta · Torna alla home"><img alt="">PdfDelta</button>
      <div id="studioName">${glyph('FilePdf')}</div>
      ${button('studioPrivacy','shield','File sul dispositivo · Privacy del documento','File sul dispositivo')}
      ${button('studioFile','FolderOpen','Apri PDF · Apri un altro documento','Apri PDF')}
      <input id="studioFileInput" type="file" accept=".pdf,application/pdf" hidden>
      <div id="studioUtilities"></div>
      ${button('studioHelp','help','Come funziona')}
      ${button('studioMenu','DotsThree','Altre azioni')}
    </div>
    <aside class="studio-side" aria-label="Miniature">
      <div class="studio-side-head">Pagine <span id="studioCount"></span></div>
      <div id="studioRail"></div>
    </aside>
    <div class="studio-stage">
      ${button('studioSidebar','SidebarSimple','Mostra o nascondi le miniature')}
      <div class="studio-pens" role="group" aria-label="Modifica pagina">
        <button data-pen="select">${glyph('Cursor')}Seleziona</button>
        <button data-pen="text">${glyph('TextT')}Testo</button>
        <button data-pen="highlight">${glyph('Highlighter')}Evidenzia</button>
        <button data-pen="draw">${glyph('edit')}Disegna</button>
        <button id="studioFields" aria-label="Campi compilabili" title="Campi compilabili">${glyph('form')}Campi</button>
        <button id="studioSign">${glyph('Signature')}Firma</button>
        <button id="studioRotate">${glyph('rotate')}Ruota</button>
        <button id="studioPages" title="Organizza le pagine">${glyph('grid')}Pagine</button>
        <button id="studioTools" aria-label="Tutti gli strumenti">${glyph('ListBullets')}<span>Strumenti</span></button>
      </div>
      <div id="studioArea">
        <div class="studio-center">
          <div id="studioSheet" hidden role="group" tabindex="0">
            <canvas id="studioTrace" aria-hidden="true"></canvas>
            <div id="studioSelection" hidden></div>
          </div>
        </div>
      </div>
      <div class="studio-bottom">
        <div class="studio-pager">
          ${button('studioPrev','CaretLeft','Pagina precedente')}
          <button id="studioNum" title="Vai a pagina" aria-haspopup="dialog"></button>
          ${button('studioNext','CaretRight','Pagina successiva')}
        </div>
        <div id="studioHint"></div>
        <button id="studioFill" hidden>${glyph('form')}Compila<span>modulo</span></button>
        <div class="studio-zoom">
          ${button('studioMinus','minus','Riduci')}
          <button id="studioZoom" title="Adatta la pagina">100%</button>
          ${button('studioPlus','plus','Ingrandisci')}
          ${button('studioFit','expand','Adatta alla larghezza o alla pagina')}
        </div>
      </div>
    </div>
    <div id="studioDownloads">${button('studioLine','Signature','Vai alla firma','Vai alla firma')}</div>
    <div id="studioContext" hidden role="group" aria-label="Opzioni elemento"></div>
    <div id="studioFeedback" hidden role="status"></div>
    <button id="studioRetry" hidden class="button">Riprova</button>
    <dialog id="studioMore" aria-label="Azioni"></dialog>
    <dialog id="studioGo" aria-label="Vai a pagina">
      <form method="dialog"><label>Vai a pagina <input type="number" inputmode="numeric" min="1" required></label>
        <button value="cancel" formnovalidate>Annulla</button><button class="primary" value="go">Vai</button>
      </form>
    </dialog>`;
  host.append(root);
  $('studioHome').firstElementChild.src = document.querySelector('.brand img').src;
  pageBar.firstChild.insertAdjacentHTML('afterbegin', button('studioOpen','edit','Modifica pagina','Modifica pagina'));
  const mobile = matchMedia('(max-width: 767px)');
  const grid = $('wsPages'), more = $('studioMore'), go = $('studioGo');
  const pages = workspace.studioPages;
  let index = 0, currentId, proposal;
  const active = () => pages()[index];
  const demoLine = () => proposal ? pages().findIndex(p => p.index === 2 &&
    workspace.studioSource(p)?.file === proposal && !p.marks?.some(m => m.kind === 'signature')) : -1;
  const sheet = createSheet({workspace,root,active,jump,demoLine,busy});

  const slots = new Map();
  function borrow(node, destination) {
    const marker = document.createComment('studio');
    node.before(marker);
    slots.set(node, marker);
    destination.append(node);
  }
  const tablet = matchMedia('(min-width: 768px) and (max-width: 979px)');
  function positionControls() {
    if (root.hidden) return;
    const touch = mobile.matches;
    if (tablet.matches) root.classList.remove('collapsed');
    const pens = root.querySelector('.studio-pens');
    const side = root.querySelector('.studio-side');
    const downloads = $('studioDownloads');
    const head = root.querySelector('.studio-head');
    const bottom = root.querySelector('.studio-bottom');
    (touch ? bottom : head).insertBefore($('studioUtilities'),touch ? null : $('studioHelp'));
    (touch ? downloads : head).append($('wsExportGroup'));
    if (touch) downloads.prepend($('studioFill'));
    else $('studioHint').after($('studioFill'));
    (touch ? downloads : side).append($('wsImport'));
    if (touch || root.classList.contains('collapsed')) pens.insertBefore($('studioPages'),$('studioTools'));
    else root.querySelector('.studio-side-head').append($('studioPages'));
    if (touch) head.after($('studioName'));
    else $('studioHome').after($('studioName'));
    root.classList.toggle('has-line', demoLine() >= 0);
  }
  mobile.addEventListener('change', positionControls);
  tablet.addEventListener('change', positionControls);
  function open(file) {
    if (busy() || !pages().length || !root.hidden) return;
    if (file) proposal = file;
    const chosen = grid.querySelector('[aria-pressed=true][data-page]');
    if (chosen) currentId = chosen.dataset.page;
    restoreQuick();
    showPages();
    workspace.studioSelect(null);
    root.hidden = false;
    host.classList.add('studio-live');
    borrow(host.querySelector('.ws-name'), $('studioName'));
    for (const id of ['wsUndo','wsRedo','wsCompare','wsFind','wsHistory']) borrow($(id), $('studioUtilities'));
    for (const id of ['wsExportGroup','wsImport']) borrow($(id), $('studioDownloads'));
    for (const node of [grid,$('wsMore')]) borrow(node, $('studioRail'));
    positionControls();
    sheet.finish(true);
    void sync(true);
    $('studioHome').focus({preventScroll:true});
  }
  function leave() {
    if (root.hidden) return;
    sheet.finish();
    root.hidden = true;
    sheet.stop();
    more.close();
    go.close();
    for (const [node, marker] of slots) marker.replaceWith(node);
    slots.clear();
    for (const el of grid.querySelectorAll('.studio-options')) el.remove();
    for (const el of grid.querySelectorAll('[data-page]')) {
      el.removeAttribute('aria-current');
      el.title = el.dataset.hint || '';
      delete el.dataset.hint;
    }
    host.classList.remove('studio-live');
    workspace.studioSelect(null);
    window.scrollTo({top:0,behavior:'instant'});
  }
  async function sync(reveal = false) {
    if (root.hidden) return;
    const list = pages();
    if (!list.length) { leave(); return; }
    const position = list.findIndex(p => p.id === currentId);
    index = position < 0 ? Math.min(index,list.length - 1) : position;
    currentId = active().id;
    workspace.studioShow(index);
    root.classList.toggle('has-line', demoLine() >= 0);
    $('studioCount').textContent = list.length;
    const hasFields = list.some(p => p.marks?.some(m => m.kind === 'field'));
    root.classList.toggle('has-fields',hasFields);
    $('studioFill').hidden = !hasFields;
    $('studioNum').textContent = (index + 1) + ' di ' + list.length;
    $('studioPrev').disabled = index === 0;
    $('studioNext').disabled = index === list.length-1;
    $('studioName').dataset.pages = list.length === 1 ? '1 pagina' : list.length + ' pagine';
    for (const card of grid.querySelectorAll('[data-page]')) {
      const current = card.dataset.page === currentId;
      card.setAttribute('aria-current', String(current));
      if (!card.parentElement.querySelector('.studio-options')) {
        card.dataset.hint = card.title;
        card.title = 'Apri pagina ' + (Number(card.dataset.position) + 1);
        const b = document.createElement('button');
        b.className = 'studio-options';
        b.innerHTML = glyph('DotsThree');
        b.setAttribute('aria-label','Azioni pagina ' + (Number(card.dataset.position) + 1));
        b.onclick = () => options(card.dataset.page);
        card.parentElement.append(b);
      }
      if (current && reveal) card.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    await sheet.render();
  }
  async function jump(next) {
    if (busy() || !pages()[next]) return;
    sheet.finish();
    currentId = pages()[next].id;
    await sync(true);
  }
  function edit(id, action) {
    if (busy()) return;
    sheet.finish();
    currentId = workspace.studioAction(id, action) || currentId;
    workspace.studioSelect(null);
    void sync(true);
  }
  function options(id, general = false) {
    const n = pages().findIndex(p => p.id === id);
    if (n < 0 || busy()) return;
    more.replaceChildren();
    function add(label, symbol, fn, disabled = false) {
      const b = document.createElement('button');
      b.innerHTML = glyph(symbol);
      b.append(label);
      b.disabled = disabled;
      b.onclick = () => { more.close(); fn(); };
      more.append(b);
    }
    if (general) {
      add('Disegna','edit',() => root.querySelector('[data-pen=draw]').click());
      add('Cerca nel documento','search',() => $('wsFind').click());
      add('Cronologia','history',() => $('wsHistory').click());
      add('Prima / dopo','compare',() => $('wsCompare').click(),$('wsCompare').disabled);
      add('Apri un altro PDF','FolderOpen',() => $('studioFile').click());
      add('Aggiungi file','plus',() => $('wsImport').click());
    }
    const label = document.createElement('strong');
    label.textContent = 'Pagina ' + (n + 1);
    more.append(label);
    add('Ruota di 90°','rotate',() => edit(id,'rotate'));
    add('Duplica','copy',() => edit(id,'duplicate'));
    add('Sposta prima','left',() => edit(id,'left'),n === 0);
    add('Sposta dopo','right',() => edit(id,'right'),n === pages().length-1);
    add('Scarica pagina','download',() => edit(id,'extract'));
    add('Elimina pagina','remove',() => edit(id,'remove'),pages().length === 1);
    add('Chiudi','close',() => {});
    more.showModal();
  }
  more.onclick = e => { if (e.target === more) more.close(); };
  $('studioMenu').onclick = () => options(currentId,true);
  $('studioPrev').onclick = () => jump(index-1);
  $('studioNext').onclick = () => jump(index+1);
  $('studioNum').onclick = () => {
    const input = go.querySelector('input');
    input.max = pages().length;
    input.value = index+1;
    go.returnValue = '';
    go.showModal();
    input.select();
  };
  go.onclose = () => { if (go.returnValue === 'go') void jump(Number(go.querySelector('input').value)-1); };
  $('studioSign').onclick = () => sheet.sign();
  $('studioFields').onclick = () => sheet.field();
  $('studioFill').onclick = () => sheet.fill();
  $('studioLine').onclick = async () => {
    const line = demoLine();
    if (line < 0) return;
    await jump(line);
    if (!root.hidden && index === line) void sheet.sign();
  };
  $('studioRotate').onclick = () => edit(currentId,'rotate');
  $('studioPages').onclick = () => {
    leave();
    const card = grid.querySelector('[data-position="' + index + '"]');
    card?.focus({preventScroll:true});
    if (index <= (mobile.matches ? 1 : 2) ||
        (mobile.matches && grid.clientHeight < host.querySelector('.ws-body').clientHeight - pageBar.offsetHeight)) {
      host.querySelector('.ws-body').scrollTop = 0;
      host.querySelector('.ws-canvas-area').scrollTop = 0;
    } else card?.scrollIntoView({block:'center'});
  };
  $('studioOpen').onclick = () => open();
  $('studioTools').onclick = () => $('flowAllTools').click();
  $('studioSidebar').onclick = () => {
    const hidden = root.classList.toggle('collapsed');
    $('studioSidebar').setAttribute('aria-expanded', String(!hidden));
    positionControls();
  };
  $('studioHelp').onclick = () => $('navHelp').click();
  $('studioPrivacy').onclick = () => $('localInfo').click();
  $('studioHome').onclick = () => goHome();
  $('studioFile').onclick = () => $('studioFileInput').click();
  $('studioFileInput').onchange = async e => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file || busy()) return;
    if (await replace(file)) {
      index = 0;
      void jump(0);
    }
  };
  grid.addEventListener('click', e => {
    const card = e.target.closest('[data-page]');
    if (root.hidden || !card) return;
    e.stopImmediatePropagation();
    void jump(Number(card.dataset.position));
  },true);
  grid.addEventListener('keydown', e => {
    if (!root.hidden && e.target.matches('[data-page]') && (e.key === 'Enter' || e.ctrlKey && e.key === 'a')) e.stopPropagation();
  });
  window.addEventListener('pdfdelta-pages', () => queueMicrotask(() => { void sync(); }));
  return {open,leave,message:sheet.message,visible:() => !root.hidden};
}
