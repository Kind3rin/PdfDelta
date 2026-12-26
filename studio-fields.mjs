import { glyph } from './studio-icons.mjs';
import { validateField } from './studio-marks.mjs';

const types = { text:'Testo', checkbox:'Casella', dropdown:'Elenco' };
const optionsOf = raw => raw.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean);
const namesOf = pages => new Set(pages.flatMap(p => (p.marks || []).filter(m => m.kind === 'field').map(m => m.name)));

export function nextFieldName(pages, base) {
  const names = namesOf(pages);
  const stem = base.slice(0, 72).trim();
  let n = 1;
  while (names.has(stem + ' ' + n)) n++;
  return stem + ' ' + n;
}

function windowFor(title, content, submit) {
  const dialog = document.createElement('dialog');
  dialog.className = 'field-dialog';
  dialog.setAttribute('aria-labelledby','fieldTitle');
  dialog.innerHTML = `<form autocomplete="off" novalidate>
    <header><span>${glyph('form')}</span><h2 id="fieldTitle">${title}</h2>
      <button type="button" class="field-close" aria-label="Chiudi">${glyph('close')}</button>
    </header>
    <div class="field-controls">${content}</div>
    <p role="alert" hidden class="field-alert"></p>
    <footer><button type="button" class="field-cancel">Annulla</button>
      <button class="primary" type="submit">${glyph('check')}${submit}</button></footer>
  </form>`;
  const q = selector => dialog.querySelector(selector);
  q('.field-close').onclick = q('.field-cancel').onclick = () => dialog.close();
  function error(message, target) {
    const warning = q('.field-alert');
    warning.hidden = !message;
    warning.textContent = message;
    if (message) {
      target?.focus({preventScroll:true});
      warning.scrollIntoView({block:'nearest'});
    }
  }
  async function ask(onSubmit) {
    const previous = document.activeElement;
    let result;
    q('form').onsubmit = event => {
      event.preventDefault();
      result = onSubmit();
      if (result) dialog.close();
    };
    document.body.append(dialog);
    try {
      dialog.showModal();
      await new Promise(resolve => dialog.addEventListener('close', resolve, {once:true}));
      return result;
    } finally {
      dialog.remove();
      if (previous?.isConnected) previous.focus({preventScroll:true});
    }
  }
  return {dialog, q, ask, error};
}

function selectOptions(select, choices, value, empty) {
  select.replaceChildren(new Option(empty, ''));
  for (const option of choices) select.add(new Option(option, option));
  if (choices.includes(value)) select.value = value;
}

// Only the new widget is being configured. Existing PDF field dictionaries
// are retained by the writer when the complete original is exported.
export function configureField(pages, original) {
  const {q,dialog,error,ask} = windowFor(original ? 'Modifica campo' : 'Campo compilabile', `
    <div class="field-types" role="group" aria-label="Tipo di campo">
      <button type="button" data-type="text">${glyph('TextT')}Testo</button>
      <button type="button" data-type="checkbox">${glyph('box')}Casella</button>
      <button type="button" data-type="dropdown">${glyph('choices')}Elenco</button>
    </div>
    <label>Nome del campo<input id="fieldName" maxlength="80" placeholder="Es. Nome e cognome" required></label>
    <label id="fieldTextRow">Valore iniziale<input id="fieldText" maxlength="500" placeholder="Lascia vuoto per chi compila"></label>
    <label id="fieldCheckRow" class="field-toggle"><input id="fieldChecked" type="checkbox">Selezionata all’apertura</label>
    <div id="fieldListRow">
      <label>Voci, una per riga<textarea id="fieldChoices" rows="3" maxlength="10100" placeholder="In presenza&#10;Online"></textarea></label>
      <label>Scelta iniziale<select id="fieldChoice"></select></label>
    </div>
    <label class="field-width"><span id="fieldDimension">Larghezza</span>
      <input id="fieldWidth" type="range" min="48" max="520" step="1"><output for="fieldWidth"></output>
    </label>
    <label class="field-toggle"><input type="checkbox" id="fieldRequired">Campo obbligatorio</label>
    <p class="field-note">Il campo rimane compilabile nel PDF scaricato. Puoi trascinarlo per spostarlo.</p>`,
    original ? 'Salva modifiche' : 'Inserisci campo');
  let type, suggested;
  const name = q('#fieldName'), width = q('#fieldWidth'), choices = q('#fieldChoices');
  const select = q('#fieldChoice'), text = q('#fieldText');
  const sizes = { text:190, checkbox:22, dropdown:190 };
  if (original) {
    sizes[original.fieldType] = original.w;
    name.value = original.name;
    q('#fieldRequired').checked = original.required;
    if (original.fieldType === 'checkbox') q('#fieldChecked').checked = original.value === 'yes';
    if (original.fieldType === 'text') text.value = original.value;
    if (original.fieldType === 'dropdown') choices.value = original.choices;
  }
  choices.oninput = () => selectOptions(select, optionsOf(choices.value).slice(0,100),select.value,'Nessuna selezione');
  choices.oninput();
  if (original?.fieldType === 'dropdown') select.value = original.value;
  width.oninput = () => {
    sizes[type] = Number(width.value);
    q('output').textContent = width.value + ' pt';
  };
  function choose(next) {
    type = next;
    for (const b of dialog.querySelectorAll('[data-type]')) b.setAttribute('aria-pressed',String(b.dataset.type === type));
    q('#fieldTextRow').hidden = type !== 'text';
    q('#fieldCheckRow').hidden = type !== 'checkbox';
    q('#fieldListRow').hidden = type !== 'dropdown';
    if (!name.value.trim() || name.value === suggested) {
      suggested = nextFieldName(pages, types[type]);
      name.value = suggested;
    }
    const check = type === 'checkbox';
    q('#fieldDimension').textContent = check ? 'Dimensione' : 'Larghezza';
    width.min = check ? 10 : 48;
    width.max = Math.max(check ? 60 : 520, Math.round(sizes[type]));
    width.value = Math.round(sizes[type]);
    width.oninput();
    error('');
  }
  for (const b of dialog.querySelectorAll('[data-type]')) b.onclick = () => choose(b.dataset.type);
  choose(original?.fieldType || 'text');
  name.onfocus = () => { if (name.value === suggested) name.select(); };
  return ask(() => {
    const w = sizes[type];
    const value = type === 'text' ? text.value : type === 'dropdown' ? select.value : q('#fieldChecked').checked ? 'yes' : '';
    const data = {
      kind:'field', fieldType:type, name:name.value.trim(), value,
      required:q('#fieldRequired').checked,
      choices:type === 'dropdown' ? optionsOf(choices.value).join('\n') : '',
      w, h:type === 'checkbox' ? w : original && original.fieldType !== 'checkbox' ? original.h : 30,
    };
    const issue = validateField(data);
    if (issue) return error(issue, !data.name || data.name.includes('.') ? name : type === 'dropdown' ? choices : text);
    if (data.name !== original?.name && namesOf(pages).has(data.name)) return error('Questo nome è già in uso. Scegline un altro.',name);
    return data;
  });
}

// Preview and fill all newly created fields in reading order. Commit once,
// so a single Undo restores every page, even after a page was duplicated.
export function fillFields(pages, focusPage, focusField) {
  const {q,ask,error} = windowFor('Compila modulo',`
    <p class="field-note">I valori saranno inclusi nel PDF. Chi lo riceve potrà modificarli.</p>
    <div id="fieldRows"></div>`, 'Applica valori');
  const inputs = new Map(), rows = q('#fieldRows');
  for (const [i,page] of pages.entries()) {
    const fields = (page.marks || []).filter(m => m.kind === 'field').sort((a,b) => a.y-b.y || a.x-b.x);
    if (!fields.length) continue;
    const title = document.createElement('h3');
    title.textContent = 'Pagina ' + (i+1);
    rows.append(title);
    const group = new Map();
    for (const field of fields) {
      const row = document.createElement('label');
      const control = document.createElement(field.fieldType === 'dropdown' ? 'select' : 'input');
      if (field.fieldType === 'checkbox') {
        row.className = 'field-toggle';
        control.type = 'checkbox';
        control.checked = field.value === 'yes';
      } else if (field.fieldType === 'dropdown') {
        selectOptions(control,optionsOf(field.choices),field.value,'Scegli una voce');
      } else {
        control.maxLength = 500;
        control.value = field.value;
      }
      control.required = field.required;
      if (page.id === focusPage && field.id === focusField) control.autofocus = true;
      row.append(field.name + (field.required ? ' *' : ''), control);
      if (field.fieldType === 'checkbox') row.prepend(control);
      rows.append(row);
      group.set(field.id, control);
    }
    inputs.set(page.id, group);
  }
  if (rows.querySelector('[required]')) rows.insertAdjacentHTML('beforeend','<small>* Campo obbligatorio</small>');
  return ask(() => {
    const changes = new Map();
    for (const page of pages) {
      const controls = inputs.get(page.id);
      if (!controls) continue;
      const updated = [];
      let changed = false;
      for (const mark of page.marks) {
        const input = controls.get(mark.id);
        if (!input) { updated.push(mark); continue; }
        const value = input.type === 'checkbox' ? (input.checked ? 'yes' : '') : input.value;
        if (input.required && !value.trim()) return error('Completa il campo “' + mark.name + '”.',input);
        const field = {...mark,value};
        const issue = validateField(field);
        if (issue) return error(issue,input);
        changed ||= mark.value !== value;
        updated.push(field);
      }
      if (changed) changes.set(page.id,updated);
    }
    return changes;
  });
}
