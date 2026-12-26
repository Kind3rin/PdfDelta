import { originalPoint } from './scan-geometry.mjs';

// A high confidence score can still hide a wrong date, price or reference.
function uncertain(word) {
  return !word.edited && (word.confidence < 80 || /\d/.test(word.text));
}

export function createReview(panel, { getEntries, getIndex, showPage }) {
  const $ = id => panel.querySelector('#' + id);
  const detail = $('ocrEdit');
  const input = $('ocrCorrection');
  const sample = detail.querySelector('canvas');
  const wordBox = $('ocrWords');
  const start = $('ocrReview');
  const undo = $('ocrUndo');
  const confirm = $('ocrConfirm');
  const skip = $('ocrSkip');
  const changes = [];
  const buttons = new Map();
  let current, queue, pending, turn = 0;

  // A long scan should take one Tab stop, even with hundreds of words.
  wordBox.addEventListener('focusin', event => {
    if (event.target === wordBox) return;
    const active = wordBox.querySelector('button[tabindex="0"]');
    if (active) active.tabIndex = -1;
    event.target.tabIndex = 0;
  });
  wordBox.onkeydown = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    const next = {
      ArrowRight: target === wordBox ? wordBox.firstElementChild : target.nextElementSibling,
      ArrowLeft: target === wordBox ? wordBox.lastElementChild : target.previousElementSibling,
      Home: wordBox.firstElementChild,
      End: wordBox.lastElementChild,
    }[event.key];
    if (next instanceof HTMLButtonElement) {
      event.preventDefault();
      next.focus();
    }
  };

  function crop(entry, word) {
    const source = panel.querySelector('.ocr-view canvas');
    const box = word.bbox, { width, height } = entry.viewport;
    const [cx, cy] = originalPoint(entry.inverse, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
    const w = (box.x1 - box.x0) / width * source.width;
    const h = (box.y1 - box.y0) / height * source.height;
    const scale = Math.min(4, 56 / h, 530 / w);
    sample.width = 600;
    sample.height = 136;
    const ctx = sample.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 600, 136);
    ctx.translate(300, 68);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.rotate(-entry.angle * Math.PI / 180);
    ctx.drawImage(source, -cx / width * source.width, -cy / height * source.height);
    ctx.restore();
    ctx.strokeStyle = '#db333b';
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6);
  }

  function refresh() {
    start.hidden = !pending;
    $('ocrPending').textContent = pending === 1 ? 'Controlla 1 parola' : 'Controlla ' + pending + ' parole';
    undo.hidden = !changes.length;
    $('ocrActions').hidden = !pending && !changes.length;
  }

  function update(button, word) {
    button.textContent = word.text;
    button.classList.toggle('uncertain', uncertain(word));
    button.classList.toggle('edited', !!word.edited);
    button.title = uncertain(word) ? 'Da controllare' : 'Correggi parola';
  }

  function show(entry) {
    const heading = $('ocrHeading');
    heading.textContent = 'Testo della pagina ' + entry.number;
    if (entry.angle) heading.textContent += ' · ' + Math.abs(entry.angle).toLocaleString('it-IT') + '° corretti';
    wordBox.replaceChildren();
    wordBox.tabIndex = entry.words.length ? -1 : 0;
    buttons.clear();
    pending ??= getEntries().reduce((n, page) => n + page.words.filter(uncertain).length, 0);
    refresh();
    const hint = $('ocrConfidence');
    if (!entry.words.length) {
      hint.textContent = entry.existing ? 'Testo già presente nel PDF.' : 'Nessun testo rilevato.';
      wordBox.textContent = entry.text || 'Prova a ruotare il foglio o a scegliere un’altra lingua.';
      return;
    }
    hint.textContent = entry.mixed ? 'Puoi correggere le parole lette nelle immagini.' : 'Tocca una parola per correggerla.';
    let previous;
    const content = document.createDocumentFragment();
    for (const word of entry.segments || entry.words) {
      if (typeof word === 'string') {
        content.append(word);
        continue;
      }
      if (!entry.mixed && previous) {
        const { x0, y0, y1 } = word.bbox;
        const newLine = x0 < previous.x0 || y0 > previous.y1 || y1 < previous.y0;
        content.append(newLine ? '\n' : ' ');
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = previous ? -1 : 0;
      update(button, word);
      button.onclick = () => {
        if (wordBox.inert) return;
        queue = null;
        open({ index: getIndex(), word });
      };
      content.append(button);
      buttons.set(word, button);
      previous = word.bbox;
    }
    wordBox.replaceChildren(content);
    wordBox.scrollTop = 0;
  }

  function open(item) {
    current = item;
    const { word, index } = item;
    const entry = getEntries()[index];
    crop(entry, word);
    const reason = /\d/.test(word.text) ? 'Contiene cifre' : uncertain(word) ? 'Lettura incerta' : 'Correzione';
    $('ocrReason').textContent = 'Pagina ' + entry.number + ' · ' + reason;
    $('ocrEditTitle').textContent = queue ? 'Verifica ' + queue.position + ' di ' + queue.items.length : 'Controlla la parola';
    input.value = word.text;
    confirm.disabled = false;
    confirm.textContent = queue && queue.position < queue.items.length ? 'Conferma e continua' : 'Conferma';
    skip.hidden = !queue;
    if (!detail.open) detail.showModal();
    input.focus();
    input.select();
  }

  async function advance() {
    if (!queue || queue.position === queue.items.length) {
      detail.close();
      if (start.hidden && !undo.hidden) undo.focus({ preventScroll: true });
      return;
    }
    const next = queue.items[queue.position++];
    const id = ++turn;
    if (next.index !== getIndex()) {
      confirm.disabled = skip.disabled = input.disabled = true;
      $('ocrReason').textContent = 'Caricamento pagina…';
      await showPage(next.index);
      if (id !== turn) return;
      confirm.disabled = skip.disabled = input.disabled = false;
    }
    if (wordBox.inert || !panel.open) {
      if (detail.open) detail.close();
      return;
    }
    open(next);
  }
  start.onclick = () => {
    const items = [];
    getEntries().forEach((page, index) => {
      for (const word of page.words) if (uncertain(word)) items.push({ index, word });
    });
    queue = { items, position: 0 };
    void advance();
  };
  skip.onclick = advance;
  detail.oncancel = event => event.stopPropagation();
  detail.onclose = () => {
    turn++;
    queue = current = null;
    sample.width = sample.height = 0;
    confirm.disabled = skip.disabled = input.disabled = false;
  };
  $('ocrDiscard').onclick = () => detail.close();
  input.oninput = () => { confirm.disabled = !input.value.trim(); };
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); confirm.click(); }
  };
  confirm.onclick = () => {
    const value = input.value.trim();
    if (!value || !current) return;
    const { word } = current;
    if (!word.edited || word.text !== value) {
      changes.push({ ...current, text: word.text, edited: word.edited });
      if (uncertain(word)) pending--;
      word.text = value;
      word.edited = true;
      update(buttons.get(word), word);
      refresh();
    }
    void advance();
  };
  undo.onclick = async () => {
    const { index, word, text, edited } = changes.pop();
    word.text = text;
    word.edited = edited;
    if (uncertain(word)) pending++;
    if (index !== getIndex()) await showPage(index);
    else update(buttons.get(word), word);
    if (!buttons.has(word)) return;
    refresh();
    buttons.get(word).focus();
  };
  return {
    show,
    reset() {
      turn++;
      pending = queue = current = null;
      buttons.clear();
      changes.length = 0;
      wordBox.replaceChildren();
      sample.width = sample.height = 0;
    },
  };
}
