import { icon } from './icons.mjs';

const inks = [['Nero', '#191921'], ['Blu', '#1749b3']];
const font = '600 240px "Caveat", cursive';

function paint(canvas, strokes, ink) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = ctx.fillStyle = ink;
  ctx.lineWidth = 7.5;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const points of strokes) {
    const [start] = points;
    ctx.beginPath();
    if (points.length === 1) {
      ctx.arc(start.x, start.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.moveTo(start.x, start.y);
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    const last = points.at(-1);
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
}

function typeset(name, ink) {
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  const size = Math.min(1, 1660 / ctx.measureText(name).width);
  ctx.font = `600 ${240 * size}px "Caveat", cursive`;
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.fillText(name, canvas.width / 2, canvas.height / 2 + 60 * size);
  return canvas;
}

// Only ink is painted on the canvas. The guide and other details stay in CSS.
function crop(source) {
  const { width, height } = source;
  const { data } = source.getContext('2d').getImageData(0, 0, width, height);
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const png = document.createElement('canvas');
  png.width = right - left + 9;
  png.height = bottom - top + 9;
  png.getContext('2d').drawImage(source, 4 - left, 4 - top);
  const scale = Math.min(235 / png.width, 53 / png.height, .4);
  return {
    src: png.toDataURL('image/png'),
    w: Math.min(235, png.width * scale),
    h: Math.min(53, png.height * scale),
  };
}

function placement(lineNumber, pageNumber) {
  const page = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? `pagina ${pageNumber}` : 'pagina attuale';
  if (!Number.isSafeInteger(lineNumber) || lineNumber < 1) {
    return `<p class="sig-hint">Inserirai la firma nella ${page}. Potrai spostarla e ridimensionarla.</p>`;
  }
  return `<fieldset class="sig-location">
    <legend>Dove vuoi inserirla?</legend>
    <div class="sig-choices">
      <label>
        <input type="radio" name="placement" value="line" checked>
        <span><strong>Riga della firma</strong><small>Pagina ${lineNumber} · Allineamento automatico</small></span>
      </label>
      <label>
        <input type="radio" name="placement" value="page">
        <span><strong>Pagina attuale</strong><small>Scegli tu la posizione</small></span>
      </label>
    </div>
  </fieldset>`;
}

export async function askStudioSignature({ lineNumber = 0, pageNumber } = {}) {
  if (document.getElementById('studioSignatureDialog')) return null;
  const previous = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.id = 'studioSignatureDialog';
  dialog.className = 'sig-dialog';
  dialog.setAttribute('aria-labelledby', 'studioSignatureTitle');
  dialog.innerHTML = `<form class="sig-sheet" method="dialog" autocomplete="off">
    <header class="sig-head">
      <span class="sig-emblem">${icon('edit')}</span>
      <h2 id="studioSignatureTitle">Aggiungi firma</h2>
      <button type="button" class="sig-close" aria-label="Chiudi">${icon('close')}</button>
    </header>
    <div class="sig-options">
      <div class="sig-modes" role="group" aria-label="Come vuoi firmare?">
        <button type="button" id="studioSignatureDraw" aria-pressed="true" autofocus>${icon('edit')}Disegna</button>
        <button type="button" id="studioSignatureType" aria-pressed="false"><span aria-hidden="true">Aa</span>Digita il nome</button>
      </div>
      <div class="sig-inks" role="group" aria-label="Inchiostro">
        <span>Inchiostro</span>
        ${inks.map(([label, color]) => `<button type="button" aria-label="${label}" title="${label}" value="${color}">${icon('check')}</button>`).join('')}
      </div>
    </div>
    <div class="sig-pad">
      <canvas width="1680" height="510" aria-label="Disegna qui la firma con il dito, il mouse o la penna"></canvas>
      <span class="sig-prompt">Firma qui con il dito, il mouse o la penna</span>
      <input id="studioSignatureName" aria-label="Nome e cognome" placeholder="Nome e cognome"
        maxlength="70" autocomplete="off" autocapitalize="words" spellcheck="false" hidden>
    </div>
    <div class="sig-controls">
      <span>${icon('shield')}La firma resta su questo dispositivo.</span>
      <button type="button" class="sig-undo" title="Annulla ultimo tratto" aria-label="Annulla ultimo tratto">${icon('undo')}</button>
      <button type="button" class="sig-clear">${icon('remove')}Cancella</button>
    </div>
    ${placement(lineNumber, pageNumber)}
    <p class="sig-error" role="alert"></p>
    <footer class="sig-actions">
      <button type="button" class="sig-cancel">Annulla</button>
      <button type="submit" id="studioSignatureConfirm">${icon('check')}Inserisci firma</button>
    </footer>
  </form>`;

  const find = selector => dialog.querySelector(selector);
  const pad = find('canvas'), name = find('#studioSignatureName');
  const draw = find('#studioSignatureDraw'), type = find('#studioSignatureType');
  const confirm = find('#studioSignatureConfirm'), error = find('.sig-error');
  const undo = find('.sig-undo'), clear = find('.sig-clear'), prompt = find('.sig-prompt');
  const colors = dialog.querySelectorAll('.sig-inks button');
  const strokes = [];
  let ink = inks[0][1], typed = false, saving = false, result = null;
  let frame = 0, pointer = null;

  function refresh() {
    const empty = typed ? !name.value.trim() : !strokes.length;
    confirm.disabled = empty || saving || pointer !== null;
    clear.disabled = empty || saving || pointer !== null;
    undo.disabled = !strokes.length || saving || pointer !== null;
    prompt.hidden = typed || strokes.length > 0;
    name.style.setProperty('--sig-length', Math.max(12, name.value.length));
    error.textContent = '';
  }
  function repaint() {
    cancelAnimationFrame(frame);
    frame = 0;
    paint(pad, strokes, ink);
  }
  function setInk(color) {
    ink = color;
    for (const button of colors) {
      button.style.setProperty('--sig-ink', button.value);
      button.setAttribute('aria-pressed', String(button.value === color));
    }
    name.style.color = color;
    repaint();
  }
  function setMode(useText) {
    if (saving || pointer !== null) return;
    typed = useText;
    draw.setAttribute('aria-pressed', String(!typed));
    type.setAttribute('aria-pressed', String(typed));
    pad.hidden = undo.hidden = typed;
    name.hidden = !typed;
    refresh();
    if (typed) name.focus();
  }
  draw.onclick = () => setMode(false);
  type.onclick = () => setMode(true);
  name.oninput = refresh;
  for (const button of colors) button.onclick = () => setInk(button.value);
  undo.onclick = () => {
    strokes.pop();
    repaint();
    refresh();
  };
  clear.onclick = () => {
    if (typed) {
      name.value = '';
      name.focus();
    } else {
      strokes.length = 0;
      repaint();
    }
    refresh();
  };

  function trace(event) {
    if (pointer !== event.pointerId) return;
    const rect = pad.getBoundingClientRect();
    const stroke = strokes.at(-1);
    const add = sample => {
      const x = (sample.clientX - rect.left) * pad.width / rect.width;
      const y = (sample.clientY - rect.top) * pad.height / rect.height;
      const last = stroke.at(-1);
      if (!last || Math.hypot(x - last.x, y - last.y) >= 1) stroke.push({ x, y });
    };
    event.getCoalescedEvents?.().forEach(add);
    add(event);
    if (!frame) frame = requestAnimationFrame(repaint);
  }
  pad.onpointerdown = event => {
    if (pointer !== null || event.button !== 0 || saving) return;
    if (!strokes.length) {
      // Keep the drawn signature's proportions when the sheet changes width.
      const rect = pad.getBoundingClientRect();
      pad.height = Math.round(pad.width * rect.height / rect.width);
      pad.parentElement.style.aspectRatio = `${pad.width} / ${pad.height}`;
    }
    pad.setPointerCapture(event.pointerId);
    pointer = event.pointerId;
    strokes.push([]);
    trace(event);
    refresh();
  };
  pad.onpointermove = trace;
  pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = event => {
    if (pointer !== event.pointerId) return;
    if (event.type === 'pointerup') trace(event);
    pointer = null;
    refresh();
  };

  find('form').onsubmit = async event => {
    event.preventDefault();
    if (confirm.disabled) return;
    saving = true;
    refresh();
    try {
      if (typed) await document.fonts?.load(font).catch(() => {});
      if (!dialog.open) return;
      if (!typed) repaint();
      const image = crop(typed ? typeset(name.value.trim(), ink) : pad);
      if (!image) throw new Error();
      result = { ...image, goToLine: !!find('input[value="line"]:checked') };
      dialog.close();
    } catch {
      saving = false;
      refresh();
      error.textContent = 'Impossibile inserire la firma. Controlla il tratto o il nome e riprova.';
    }
  };
  find('.sig-close').onclick = find('.sig-cancel').onclick = () => dialog.close();
  setInk(ink);
  refresh();
  document.body.append(dialog);
  try {
    dialog.showModal();
    await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }));
    return result;
  } finally {
    cancelAnimationFrame(frame);
    name.value = '';
    pad.width = pad.height = 0;
    strokes.length = 0;
    dialog.remove();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }
}
