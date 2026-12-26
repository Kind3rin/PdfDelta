// Compare the text layer in PDF content order, page by page. Bound both the
// input stream and the longest-common-subsequence tables before allocating.
const maxChars = 40000, maxItems = 16000, maxLines = 800;
const maxWords = 160, maxVisible = 100;

async function extract(page, signal, additions = []) {
  const reader = page.streamTextContent().getReader();
  const cancel = () => reader.cancel(new Error('Confronto interrotto')).catch(() => {});
  signal?.addEventListener('abort', cancel, { once: true });
  let count = 0, chars = 0, line = '', last;
  const lines = [];
  function flush() {
    const text = line.replace(/\s+/gu, ' ').trim().normalize('NFC');
    if (text) lines.push(text);
    last = null;
    line = '';
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      for (const item of value.items) {
        chars += item.str?.length || 0;
        if (++count > maxItems || chars > maxChars || lines.length > maxLines) {
          cancel();
          return { status: 'limit' };
        }
        // A missing glyph could otherwise make two different strings equal.
        if (item.str?.includes('\ufffd')) {
          cancel();
          return { status: 'partial' };
        }
        if (item.str?.trim()) {
          if (last) {
            // Separate columns, split font runs and OCR words may have no
            // explicit space. Project the next origin onto the prior baseline.
            const [a, b, , , x, y] = last.transform;
            const dx = item.transform[4] - x, dy = item.transform[5] - y;
            const length = Math.hypot(a, b) || 1;
            const size = Math.max(last.height, item.height, 1);
            if (Math.abs(dy * a - dx * b) / length > size * .5) flush();
            else if ((dx * a + dy * b) / length - last.width > size * .12) line += ' ';
          }
          line += item.str;
          last = item;
        } else if (item.str) line += ' ';
        if (item.hasEOL) flush();
      }
    }
    flush();
    // The studio appends its single-line text runs after the source streams.
    // Count those additions against the same limits as embedded PDF text.
    for (const text of additions) {
      chars += text.length;
      if (++count > maxItems || chars > maxChars || lines.length > maxLines) return { status: 'limit' };
      line = text;
      flush();
    }
    return lines.length > maxLines ? { status: 'limit' } : { lines };
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

// Equal lines anchor neighbouring edits, so a new line at the top doesn't
// mark the rest of the page as changed. Reuse this for word highlighting.
function matches(a, b) {
  const rows = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      rows[i][j] = a[i] === b[j] ? 1 + rows[i + 1][j + 1] : Math.max(rows[i + 1][j], rows[i][j + 1]);
    }
  }
  const pairs = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (rows[i + 1][j] >= rows[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

function changedRows(a, b) {
  const changes = [];
  const line = (rows, index) => ({ number: index + 1, text: rows[index] });
  let i = 0, j = 0;
  for (const [left, right] of [...matches(a, b), [a.length, b.length]]) {
    while (i < left || j < right) {
      changes.push({ before: i < left ? line(a, i++) : null, after: j < right ? line(b, j++) : null });
    }
    i++;
    j++;
  }
  return changes;
}

function element(tag, value) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  return node;
}

function describe(status, summary, title, detail) {
  const content = document.createDocumentFragment();
  const message = element('div');
  message.className = 'cmp-text-message';
  message.append(element('h3', title), element('p', detail));
  content.append(message);
  return { status, summary, changes: [], content };
}

function renderChange({ before, after }) {
  const item = element('li');
  item.append(element('h3', !before ? 'Aggiunta' : !after ? 'Rimozione' : 'Modifica'));
  const words = [before, after].map(row => row?.text.split(' ') || []);
  const pairs = words.every(row => row.length <= maxWords) ? matches(...words) : [];
  [before, after].forEach((row, i) => {
    if (!row) return;
    const side = element('div');
    side.append(element('b', (i ? 'Dopo' : 'Prima') + ' · Riga ' + row.number));
    const paragraph = element('p');
    paragraph.dir = 'auto';
    const common = new Set(pairs.map(pair => pair[i]));
    for (let start = 0; start < words[i].length;) {
      let end = start + 1;
      while (end < words[i].length && common.has(start) === common.has(end)) end++;
      const phrase = words[i].slice(start, end).join(' ');
      if (start) paragraph.append(' ');
      paragraph.append(common.has(start) ? phrase : element(i ? 'ins' : 'del', phrase));
      start = end;
    }
    side.append(paragraph);
    item.append(side);
  });
  return item;
}

// Both the dialog and report consume these page-local results. The structured
// list is complete within the input limits, even if the display is abbreviated.
export async function compareText([before, after], signal, additions = []) {
  signal?.throwIfAborted();
  let a, b;
  try {
    a = await extract(before, signal, additions[0]);
    signal?.throwIfAborted();
    if (!a.status) b = await extract(after, signal, additions[1]);
  } catch {
    signal?.throwIfAborted();
    a = { status: 'partial' };
  }
  signal?.throwIfAborted();
  if ((a.status || b.status) === 'limit') {
    return describe('limit', 'Limite di estrazione raggiunto.', 'Troppo testo su questa pagina',
      'Per il confronto locale il limite è di 40.000 caratteri, 800 righe o 16.000 frammenti per pagina. Usa Differenze per il confronto visivo.');
  }
  if (a.status || b.status) {
    return describe('partial', 'Estrazione incompleta.', 'Testo non leggibile per intero',
      'Non è possibile confrontare il testo con affidabilità. Controlla entrambe le versioni con Differenze.');
  }
  if (!a.lines.length || !b.lines.length) {
    const neither = !a.lines.length && !b.lines.length;
    const title = neither ? 'Nessun testo estraibile' : 'Testo assente nella versione «' + (a.lines.length ? 'Dopo' : 'Prima') + '»';
    return describe(neither ? 'empty' : 'partial', 'Confronto del testo non disponibile.', title,
      'Se le pagine sono scansioni, applica prima il riconoscimento del testo (OCR). Per confrontare le immagini usa Differenze.');
  }
  const changes = changedRows(a.lines, b.lines);
  if (!changes.length) {
    return describe('same', 'Nessuna variazione nel testo estratto.', 'Testo estratto invariato',
      'Spazi ripetuti e righe vuote vengono ignorati. Per verificare grafica, rotazione e impaginazione usa Differenze.');
  }
  const content = document.createDocumentFragment();
  const list = element('ol');
  list.className = 'cmp-changes';
  for (const change of changes.slice(0, maxVisible)) list.append(renderChange(change));
  content.append(list);
  const count = changes.length;
  const summary = (count === 1 ? '1 variazione' : count + ' variazioni') + ' nel testo estratto' +
    (count > maxVisible ? ' · Prime ' + maxVisible + ' visibili.' : ' · Le righe seguono l’ordine del PDF.');
  return { status: 'changed', summary, changes, content };
}
