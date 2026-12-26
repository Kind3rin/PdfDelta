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
const normalize = text => text.toLocaleLowerCase('it').normalize('NFD').replace(/\p{M}/gu, '');

export function createHome({ bridge, onTool, onUpload, onDemo, onResume }) {
  const home = document.createElement('section');
  home.id = 'toolHome';
  home.setAttribute('aria-labelledby', 'homeTitle');
  home.innerHTML = `
    <div class="home-hero">
      <div class="hero-copy">
        <h1 id="homeTitle">Il tuo spazio <em>PDF.</em></h1>
        <p>Unisci, dividi, comprimi e firma i tuoi documenti. <br>Gratis, direttamente nel tuo browser.</p>
        <div class="hero-actions">
          <button id="homeUpload" class="button primary">${icon('upload')}Apri un documento</button>
          <button id="homeScan" class="button demo">${icon('camera')}Scansiona</button>
          <button id="homeDemo" class="button demo">${icon('play')}Prova con un esempio</button>
          <button id="homeResume" class="button demo" hidden>Riprendi il documento ${icon('next')}</button>
        </div>
      </div>
      <img class="paper-art" src="${new URL('./paper.svg', import.meta.url).href}" alt="" draggable="false">
    </div>
    <div id="catalogo">
      <div class="home-catalog-head">
        <h2>Strumenti PDF</h2>
        <label class="home-search">${icon('search')}
          <input id="homeSearch" type="search" placeholder="Cerca tra ${active.length} strumenti" aria-label="Cerca uno strumento PDF" autocomplete="off" aria-keyshortcuts="/" aria-describedby="homeSearchHelp">
          <kbd aria-hidden="true">/</kbd>
        </label>
        <span class="sr-only" id="homeSearchHelp">Premi Freccia giù per passare ai risultati, Esc per cancellare la ricerca.</span>
      </div>
      <div class="home-filters" role="group" aria-label="Categorie strumenti"></div>
      <span class="sr-only" id="homeCount" role="status"></span>
      <div class="home-grid"></div>
      <div id="homeNoResults" hidden><h3></h3><p></p><button class="button">Mostra tutti gli strumenti</button></div>
      <button id="seeAll" class="button">Tutti gli ${active.length} strumenti ${icon('next')}</button>
    </div>`;
  const $ = sel => home.querySelector(sel);
  const filters = $('.home-filters'), search = $('#homeSearch'), grid = $('.home-grid');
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
    button.innerHTML = (name === 'Preferiti' ? icon('star') : '') + name;
    button.onclick = () => selectGroup(name);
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
    const query = normalize(search.value.trim());
    const list = (category === 'Popolari' && !query ? popular : active).filter(tool => {
      if (category === 'Preferiti' && !favorites.includes(tool.id)) return false;
      if (category !== 'Preferiti' && category !== 'Tutti' && category !== 'Popolari' && category !== tool.category) return false;
      const keywords = normalize([tool.name, tool.description, tool.category, ...labels[tool.id] || []].join(' '));
      return !query || query.split(/\s+/).every(word => keywords.includes(word));
    });
    for (const button of filters.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.group === category));
    compact.value = categories.slice(2, -1).includes(category) ? category : '';
    compact.classList.toggle('active', !!compact.value);
    grid.replaceChildren();
    for (const tool of list) {
      const [name, description] = labels[tool.id] || [tool.name, tool.description];
      const card = document.createElement('article');
      card.className = 'home-card';
      card.innerHTML = `
        <button class="home-tool" data-home-tool="${tool.id}">
          ${toolIcon(tool)}<strong>${name}</strong><span>${description}</span>
        </button>
        <button class="save-tool" data-save="${tool.id}" aria-label="Preferito · ${name}">${icon('star')}</button>`;
      if (tool.id === 'workflow') card.firstElementChild.id = 'homeWorkflow';
      card.firstElementChild.onclick = () => onTool({ ...tool, name, description });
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
  search.oninput = () => {
    if (search.value.trim()) category = 'Tutti';
    else category = 'Popolari';
    render();
  };
  search.onkeydown = event => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowDown') {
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
