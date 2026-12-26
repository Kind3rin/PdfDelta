import { findTools } from './tool-search.mjs';
import { stationery } from './stationery.mjs';
import { tools } from './tool-catalog.mjs';
import { icon, toolIcon } from './icons.mjs';

export const formats = '.pdf,.jpg,.jpeg,.png,.txt,.docx,.xlsx,.pptx';
const active = tools.filter(tool => ['attivo', 'parziale'].includes(tool.status));
const popular = [
  'merge', 'split', 'compress-scan', 'edit-pdf', 'scan-to-pdf', 'office-to-pdf', 'images-to-pdf',
  'ocr', 'protect', 'redact', 'workflow', 'pdf-to-word', 'pdf-to-excel',
  'pdf-to-powerpoint', 'pdf-to-jpg', 'rotate',
].map(id => active.find(tool => tool.id === id));
const labels = {
  merge: ['Unisci PDF', 'Combina più file in un unico PDF.'],
  split: ['Dividi PDF', 'Scegli i tagli o il peso massimo.'],
  'compress-scan': ['Comprimi PDF', 'Riduci il peso o imposta un limite in KB o MB.'],
  'edit-pdf': ['Compila e firma', 'Aggiungi testo, disegni e firme.'],
  'pdf-to-jpg': ['PDF in JPG', 'Trasforma le pagine in immagini JPG.'],
  'scan-to-pdf': ['Scanner PDF', 'Ritaglia e raddrizza le foto di documenti.'],
  'images-to-pdf': ['Immagini in PDF', 'Riunisci foto JPG e PNG in un PDF.'],
  'office-to-pdf': ['Office in PDF', 'Da Word, Excel e PowerPoint.'],
  'pdf-to-word': ['PDF in Word', 'Modifica testi e tabelle in un DOCX.'],
  'pdf-to-excel': ['PDF in Excel', 'Porta i dati delle tabelle in Excel.'],
  'pdf-to-powerpoint': ['PDF in PowerPoint', 'Crea diapositive con testi modificabili.'],
  'extract-pages': ['Estrai pagine', 'Salva solo le pagine che ti servono.'],
  rotate: ['Ruota PDF', 'Cambia l’orientamento delle pagine.'],
  'page-numbers': ['Numera pagine', 'Aggiungi i numeri alle pagine.'],
  watermark: ['Filigrana', 'Inserisci un testo in sovrimpressione.'],
  'clean-metadata': ['Pulisci metadati', 'Rimuovi autore, titolo e altri dettagli.'],
  ocr: ['Riconosci testo', 'Rendi ricercabile una scansione con OCR.'],
  protect: ['Proteggi PDF', 'Aggiungi una password di apertura.'],
  redact: ['Oscura dati', 'Elimina le aree sensibili dalla copia.'],
  workflow: ['Automazioni', 'Ripeti più operazioni su tanti PDF.'],
};
const filterIcons = {
  Popolari: 'spark', Tutti: 'grid', Preferiti: 'star', Organizza: 'files', Converti: 'switch',
  Modifica: 'edit', Ottimizza: 'compress', Privacy: 'shield', Analisi: 'chart',
};
const featured = new Set(['merge', 'split', 'compress-scan', 'edit-pdf']);

export function createHome({ bridge, onTool, onUpload, onDemo, onResume }) {
  const home = document.createElement('section');
  home.id = 'toolHome';
  home.setAttribute('aria-labelledby', 'homeTitle');
  home.innerHTML = `
    <div class="home-hero">
      <div class="hero-copy">
        <h1 id="homeTitle">Il tuo <span><em>studio</em> PDF.</span></h1>
        <p>Unisci, modifica e firma gratis. I tuoi file restano sul dispositivo.</p>
        <div class="hero-actions">
          <button id="homeUpload" class="button primary">${icon('plus')}Apri un documento</button>
          <button id="homeScan" class="button">${icon('camera')}Scansiona</button>
          <span class="drop-note">o trascinalo qui</span>
        </div>
      </div>
      <div class="paper-stage">
        <img class="paper-art" src="${new URL('./studio-paper.svg', import.meta.url).href}" alt="" draggable="false">
        <button id="homeDemo" class="button demo">${icon('play')}Prova con un esempio</button>
        <button id="homeResume" class="button demo" hidden>Riprendi il documento ${icon('next')}</button>
      </div>
    </div>
    <div class="search-slot">
      <label class="home-search">${icon('search')}
        <input id="homeSearch" type="search" placeholder="Cerca tra ${active.length} strumenti" aria-label="Cerca uno strumento PDF" autocomplete="off" enterkeyhint="go" aria-keyshortcuts="/" aria-describedby="homeSearchHelp">
        <kbd aria-hidden="true">/</kbd>
      </label>
      <span class="sr-only" id="homeSearchHelp">Premi Invio per usare il primo risultato, Freccia giù per esplorare i risultati ed Esc per cancellare.</span>
    </div>
    <div class="home-filters" role="group" aria-label="Categorie strumenti"></div>
    <div id="catalogo">
      <div class="home-catalog-head">
        <h2 id="toolGroup">In evidenza</h2>
        <span class="sr-only" id="homeCount" role="status"></span>
        <div class="view-switch" role="group" aria-label="Visualizzazione">
          <button aria-pressed="true" aria-label="Griglia" title="Griglia">${icon('grid')}</button>
          <button aria-pressed="false" aria-label="Elenco" title="Elenco">${icon('list')}</button>
        </div>
      </div>
      <div class="home-grid"></div>
      <div id="homeNoResults" hidden><h3></h3><p></p><button class="button">Mostra tutti gli strumenti</button></div>
      <button id="seeAll" class="button">Tutti gli ${active.length} strumenti ${icon('next')}</button>
    </div>`;
  const $ = sel => home.querySelector(sel);
  const filters = $('.home-filters'), search = $('#homeSearch'), grid = $('.home-grid');
  const searchSlot = $('.search-slot');
  const bar = document.querySelector('.topbar-inner');
  const desktop = matchMedia('(min-width: 941px)');
  const switcher = $('.view-switch');
  function placeSearch() {
    (desktop.matches ? $('.home-catalog-head') : searchSlot).append(switcher);
    if (desktop.matches) bar.querySelector('.brand').after(searchSlot);
    else $('.home-hero').after(searchSlot);
  }
  desktop.addEventListener('change', placeSearch);
  placeSearch();
  $('.paper-art').onclick = () => ($('#homeDemo').hidden ? $('#homeResume') : $('#homeDemo')).click();
  const views = [...switcher.children];
  function view(list) {
    grid.classList.toggle('as-list', list);
    views.forEach((button, index) => button.setAttribute('aria-pressed', String(index === Number(list))));
  }
  try { view(localStorage.getItem('pdfdelta-catalog-view') === 'list'); } catch { /* Optional preference */ }
  views.forEach((button, index) => button.onclick = () => {
    view(Boolean(index));
    try { localStorage.setItem('pdfdelta-catalog-view', index ? 'list' : 'grid'); } catch { /* Private browsing */ }
  });
  let category = 'Popolari';
  const categories = ['Popolari', 'Tutti', 'Organizza', 'Converti', 'Modifica', 'Ottimizza', 'Privacy', 'Analisi', 'Preferiti'];
  const compact = document.createElement('select');
  compact.setAttribute('aria-label', 'Filtra per categoria');
  compact.add(new Option('Categorie', ''));
  compact.options[0].disabled = true;
  for (const name of categories.slice(2, -1)) compact.add(new Option(name, name));
  compact.onchange = () => selectGroup(compact.value);
  for (const name of categories) {
    const button = document.createElement('button');
    button.dataset.group = name;
    button.innerHTML = icon(filterIcons[name]) + name;
    if (name === 'Organizza') filters.insertAdjacentHTML('beforeend', '<span class="filter-label">Categorie</span>');
    button.onclick = () => selectGroup(name, desktop.matches);
    if (name === 'Preferiti') {
      button.setAttribute('aria-label', name);
      filters.append(compact);
    }
    filters.append(button);
  }

  function selectGroup(name, scroll = false) {
    category = name;
    search.value = '';
    render();
    if (scroll) {
      firstResult().focus({ preventScroll: true });
      $('#catalogo').scrollIntoView({ block: 'start' });
    }
  }
  const firstResult = () => grid.querySelector('[data-home-tool]') || $('#homeNoResults button');

  function showFavorite(button, saved) {
    button.setAttribute('aria-pressed', String(saved));
    button.title = saved ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti';
  }

  function render() {
    const favorites = bridge.getPreferences().favorites;
    const query = search.value.trim();
    const pool = category === 'Popolari' && !query ? popular : active;
    const items = pool.filter(tool => category === 'Preferiti' ? favorites.includes(tool.id)
      : ['Popolari', 'Tutti'].includes(category) || tool.category === category);
    const list = findTools(items, query, labels);
    const single = query && list.length === 1;
    home.classList.toggle('is-searching', !!query);
    home.classList.toggle('one-result', !!single);
    $('#homeTitle').classList.toggle('sr-only', !!query);
    $('#toolGroup').textContent = query ? 'Risultati' : category === 'Popolari' ? 'In evidenza'
      : category === 'Tutti' ? 'Tutti gli strumenti' : category;
    for (const button of filters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.group === category));
    compact.value = categories.slice(2, -1).includes(category) ? category : '';
    compact.classList.toggle('active', !!compact.value);
    grid.replaceChildren();
    for (const tool of list) {
      const [name, baseDescription] = labels[tool.id] || [tool.name, tool.description];
      const description = describe(tool, baseDescription);
      const card = document.createElement('article');
      const feature = category === 'Popolari' && featured.has(tool.id);
      card.className = 'home-card' + (feature ? ' featured feature-' + tool.id : '');
      card.innerHTML = `
        <button class="home-tool" data-home-tool="${tool.id}">
          ${feature ? stationery(tool.id) : ''}${toolIcon(tool)}<strong>${name}</strong><span>${description}</span>
        </button>
        <button class="save-tool" data-save="${tool.id}" aria-label="Preferito · ${name}">${icon('star')}</button>`;
      if (single) {
        const cta = document.createElement('b');
        cta.className = 'result-action';
        cta.textContent = needsFile(tool)
          ? (tool.accepts.join() === 'pdf' ? 'Seleziona PDF' : 'Seleziona file') : 'Apri strumento';
        cta.insertAdjacentHTML('beforeend', icon('next'));
        card.firstElementChild.append(cta);
      }
      if (tool.id === 'workflow') card.firstElementChild.id = 'homeWorkflow';
      card.firstElementChild.onclick = () => activate(tool);
      showFavorite(card.lastElementChild, favorites.includes(tool.id));
      card.lastElementChild.onclick = () => bridge.toggleFavorite(tool.id);
      grid.append(card);
    }
    const emptyFavorites = !query && category === 'Preferiti';
    $('#homeCount').textContent = list.length === 1 ? '1 strumento' : list.length + ' strumenti';
    $('#homeNoResults').hidden = list.length > 0;
    $('#homeNoResults h3').textContent = emptyFavorites ? 'I tuoi preferiti' : 'Nessuno strumento trovato';
    $('#homeNoResults p').textContent = emptyFavorites ? 'Usa la stella su uno strumento per ritrovarlo qui.' : 'Prova con “firma”, “JPG” o “pagine”.';
    $('#seeAll').hidden = category !== 'Popolari' || Boolean(query);
  }
  window.addEventListener('pdfdelta-favorites', () => {
    if (category !== 'Preferiti') {
      const { favorites } = bridge.getPreferences();
      for (const button of grid.querySelectorAll('[data-save]')) showFavorite(button, favorites.includes(button.dataset.save));
      return;
    }
    // The favorites list can change locally or after account synchronization.
    const focused = document.activeElement;
    const index = Array.from(grid.children).indexOf(focused?.closest('article'));
    render();
    if (focused === $('#homeNoResults button')) firstResult().focus();
    else if (index >= 0) {
      const attr = focused.hasAttribute('data-save') ? 'data-save' : 'data-home-tool';
      const same = grid.querySelector(`[${attr}="${focused.getAttribute(attr)}"]`);
      const next = grid.children[index] || grid.lastElementChild;
      (same || next?.querySelector(`[${attr}]`) || firstResult()).focus();
    }
  });
  function requestedSize(tool) {
    const limit = tool.id === 'compress-scan' && search.value.match(/\b(\d{1,6}(?:[.,]\d{1,3})?)\s*(kb|mb)\b/i);
    return limit ? { amount: limit[1], unit: limit[2].toUpperCase() } : null;
  }
  function describe(tool, description) {
    const target = requestedSize(tool);
    return target ? 'Confronta le pagine con un limite di ' + target.amount + ' ' + target.unit + '.' : description;
  }
  function needsFile(tool) {
    return $('#homeResume').hidden && tool.minFiles !== 0 &&
      !['office-to-pdf', 'scan-to-pdf', 'workflow'].includes(tool.id);
  }
  function activate(tool) {
    const [name, description] = labels[tool.id] || [tool.name, tool.description];
    onTool({ ...tool, name, description: describe(tool, description), target: requestedSize(tool) }, needsFile(tool));
  }
  search.oninput = () => {
    if (search.value.trim()) category = 'Tutti';
    else category = 'Popolari';
    render();
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
  };
  search.onkeydown = event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter' && search.value.trim() && grid.firstChild) {
      event.preventDefault();
      activate(active.find(tool => tool.id === firstResult().dataset.homeTool));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      firstResult().focus();
    } else if (event.key === 'Escape' && search.value) {
      event.preventDefault();
      selectGroup('Popolari');
    }
  };
  $('#homeUpload').onclick = onUpload;
  $('#homeDemo').onclick = onDemo;
  $('#homeScan').onclick = () => onTool(active.find(tool => tool.id === 'scan-to-pdf'));
  $('#homeResume').onclick = onResume;
  $('#homeNoResults button').onclick = $('#seeAll').onclick = () => selectGroup('Tutti', true);
  document.addEventListener('keydown', event => {
    if (home.hidden || event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey ||
        document.querySelector('dialog[open]') || event.target.matches('input, textarea, select')) return;
    event.preventDefault();
    search.focus();
    search.select();
  });
  render();
  return { home, selectGroup };
}
