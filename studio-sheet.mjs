import { viewportFor } from './pdf-engine.mjs';
import { markBox, paintMarks, textWidth } from './studio-marks.mjs';
import { askStudioSignature } from './studio-signature.mjs';
import { glyph } from './studio-icons.mjs';
import { configureField, fillFields, nextFieldName } from './studio-fields.mjs';
import { initStudioTouch } from './studio-touch.mjs';

const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
const colors = { Nero: '#181820', Blu: '#1250c6', Rosso: '#b92430', Verde: '#117561' };
const inks = { Giallo: '#ffcf00', Menta: '#17cb9a', Rosa: '#fb607c', Azzurro: '#5aaeff' };
const angles = (x, y, angle) => {
  const rad = angle * Math.PI / 180;
  return { x: x * Math.cos(rad) - y * Math.sin(rad), y: y * Math.cos(rad) + x * Math.sin(rad) };
};
let serial = 0;
const fresh = () => 'studio-' + ++serial;
function canvas(width, height) {
  const el = document.createElement('canvas');
  el.width = Math.ceil(width);
  el.height = Math.ceil(height);
  return el;
}

export function createSheet({ workspace, root, active, jump, demoLine, busy }) {
  const $ = id => root.querySelector('#' + id);
  const area = $('studioArea'), paper = $('studioSheet'), popup = $('studioContext');
  const box = $('studioSelection'), viewportHint = $('studioHint'), status = $('studioFeedback');
  const trace = $('studioTrace');
  let revision = 0, currentTask, scale = 1, zoom, viewport, item, drawJob = 0;
  let mode = 'select', drag, selected, editing, timer, overlay, background;
  const message = (text, sticky = false) => {
    clearTimeout(timer);
    status.textContent = text;
    status.hidden = !text;
    if (text && !sticky) timer = setTimeout(() => { status.hidden = true; }, 3500);
  };
  const hints = {
    select: 'Tocca il foglio per scrivere o firmare in quel punto.',
    text: 'Scegli il punto in cui scrivere.',
    highlight: 'Trascina sul testo da evidenziare.',
    draw: 'Tieni premuto e disegna sulla pagina.',
  };
  function setting(value = 'select') {
    mode = value;
    paper.dataset.mode = mode;
    for (const button of root.querySelectorAll('[data-pen]')) button.setAttribute('aria-pressed', String(mode === button.dataset.pen));
    viewportHint.textContent = hints[mode];
    if (mode !== 'select' && matchMedia('(max-width: 767px)').matches) message(hints[mode]);
    else message('');
  }
  const visible = () => !root.hidden;
  function reset() {
    editing = selected = drag = undefined;
    popup.hidden = box.hidden = true;
    popup.replaceChildren();
    setting();
  }
  function stop() {
    touch.reset();
    revision++;
    drawJob++;
    currentTask?.cancel();
    currentTask = item = viewport = zoom = undefined;
    reset();
    for (const layer of [trace,overlay,background]) if (layer) layer.width = layer.height = 0;
    paper.hidden = true;
  }
  function selectBox(mark) {
    box.hidden = !mark;
    if (!mark) return;
    const rect = markBox(mark, item, viewport);
    Object.assign(box.style, { left: rect.x * scale + 'px', top: rect.y * scale + 'px',
      width: rect.w * scale + 'px', height: rect.h * scale + 'px' });
    return rect;
  }
  async function paint(draft) {
    if (!item || !viewport || !overlay) return;
    const ticket = ++drawJob;
    const marks = [...(item.marks || [])].filter(m => m.id !== draft?.id);
    if (draft) marks.push(draft);
    if (!marks.length) {
      overlay.getContext('2d').clearRect(0, 0, overlay.width, overlay.height);
      return;
    }
    const scratch = canvas(overlay.width, overlay.height);
    try {
      await paintMarks(scratch, { ...item, marks }, raster, () => ticket !== drawJob);
      if (ticket !== drawJob) return;
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      ctx.drawImage(scratch, 0, 0);
    } catch (error) {
      if (ticket === drawJob) message(error.message);
    } finally { scratch.width = scratch.height = 0; }
  }
  let raster;

  async function render(force = false) {
    const next = active();
    if (!next || !visible() || area.clientWidth < 10) return;
    const same = next.id === item?.id && next.rotation === item.rotation && next.source === item.source;
    if (!force && same && viewport) {
      const changed = item.marks !== next.marks;
      item = next;
      if (changed) {
        reset();
        void paint();
      }
      return;
    }
    if (!same) {
      touch.reset();
      zoom = null;
      area.scrollTop = area.scrollLeft = 0;
      reset();
      paper.hidden = true;
    }
    $('studioRetry').hidden = true;
    const ticket = ++revision;
    currentTask?.cancel();
    if (!same) viewport = null;
    item = next;
    paper.setAttribute('aria-busy', 'true');
    try {
      const page = await workspace.studioSource(next).reader.getPage(next.index + 1);
      if (ticket !== revision) return;
      const view = page.getViewport({ scale: 1, rotation: next.rotation });
      const fit = Math.min((area.clientWidth - 28) / view.width, (area.clientHeight - 26) / view.height);
      const ratio = zoom === 'width' ? (area.clientWidth - 30) / view.width : zoom || fit;
      const size = clamp(ratio, .001, 12);
      const rasterView = viewportFor(page, Math.min(2900, size * view.width * Math.max(1.7, Math.min(2.4, devicePixelRatio))), next.rotation);
      const temp = canvas(rasterView.width, rasterView.height);
      const task = currentTask = page.render({ canvasContext: temp.getContext('2d'), viewport: rasterView });
      await task.promise;
      if (ticket !== revision) return;
      currentTask = null;
      viewport = view;
      raster = rasterView;
      scale = size;
      paper.style.width = (size * view.width) + 'px';
      paper.style.height = (size * view.height) + 'px';
      background?.remove();
      overlay?.remove();
      temp.className = 'studio-preview';
      background = temp;
      overlay = canvas(temp.width, temp.height);
      paper.prepend(background, overlay);
      trace.width = temp.width;
      trace.height = temp.height;
      paper.hidden = false;
      paper.setAttribute('aria-label', 'Pagina ' + (workspace.studioPages().indexOf(active()) + 1) + '. Premi Invio per scrivere o firmare.');
      $('studioZoom').textContent = Math.round(size * 100) + '%';
      await paint(editing);
      if (ticket !== revision) return;
      selectBox(editing || selected);
      if (!popup.hidden) position();
    } catch (error) {
      if (ticket === revision && error.name !== 'RenderingCancelledException') {
        message('Anteprima non disponibile. Riprova o apri Pagine.', true);
        $('studioRetry').hidden = false;
      }
    } finally {
      if (ticket === revision) paper.setAttribute('aria-busy', 'false');
    }
  }
  $('studioRetry').onclick = () => { $('studioRetry').hidden = true; message(''); void render(true); };
  const touch = initStudioTouch({
    area, paper, canZoom: () => visible() && !!viewport && !busy() && !editing,
    scale: () => scale,
    interrupt: () => { clearTrace(); finish(true); },
    apply: value => { zoom = value; return render(true); },
  });
  function adjust(value) {
    if (!viewport) return;
    finish();
    touch.adjust(value);
  }
  $('studioZoom').onclick = () => adjust(null);
  $('studioFit').onclick = () => adjust(zoom ? null : 'width');
  $('studioMinus').onclick = () => adjust(.8);
  $('studioPlus').onclick = () => adjust(1.25);
  let resized;
  new ResizeObserver(() => {
    clearTimeout(resized);
    resized = setTimeout(() => { if (visible()) void render(true); }, 75);
  }).observe(area);

  function constrain(m) {
    const angle = item.rotation - m.rotation;
    const rotated = angle % 180 !== 0;
    const width = rotated ? viewport.height : viewport.width;
    const height = rotated ? viewport.width : viewport.height;
    const factor = Math.min(1, width / m.w, height / m.h);
    const w = m.w * factor, h = m.h * factor;
    return { ...m, w, h, x: clamp(m.x, 0, width - w), y: clamp(m.y, 0, height - h),
      ...(m.size ? {size:m.size * factor} : {}) };
  }
  function put(mark, label, keep = true) {
    if (!item || busy() || item.id !== active()?.id) return;
    const m = constrain(mark);
    const marks = item.marks || [];
    const updated = marks.some(x => x.id === m.id) ? marks.map(x => x.id === m.id ? m : x) : [...marks, m];
    reset();
    try {
      if (!workspace.studioMark(item.id, updated, label)) return;
    } catch (error) {
      void paint();
      message(error.message);
      return;
    }
    item = active();
    void paint();
    if (keep) select(m);
  }
  function remove() {
    if (!item || !selected || busy()) return;
    const marks = item.marks.filter(m => m.id !== selected.id);
    reset();
    workspace.studioMark(item.id, marks, 'Elemento eliminato');
    item = active();
    void paint();
  }
  function finish(cancel = false) {
    if (editing?.text.trim() && !cancel) put(editing, 'Testo aggiunto', false);
    else {
      const redraw = Boolean(editing || drag);
      reset();
      if (redraw) void paint();
    }
  }
  let anchor;
  function position(rect = anchor) {
    if (!rect || popup.hidden || !viewport) return;
    anchor = rect;
    const r = paper.getBoundingClientRect(), view = area.getBoundingClientRect();
    const x = r.left + scale * (rect.x + (rect.w || 0) / 2);
    const y = r.top + scale * rect.y;
    const ph = popup.offsetHeight, pw = popup.offsetWidth;
    const top = y - ph - 11 > view.top ? y - ph - 11 : y + scale * (rect.h || 0) + 10;
    popup.style.left = clamp(x - pw / 2, 6, innerWidth - pw - 6) + 'px';
    const visibleBottom = window.visualViewport ? visualViewport.offsetTop + visualViewport.height : innerHeight;
    const bottom = Math.min(view.bottom, visibleBottom) - ph - 4;
    popup.style.top = clamp(top, Math.min(view.top + 2, bottom), bottom) + 'px';
  }
  area.addEventListener('scroll', () => position(), { passive: true });
  window.visualViewport?.addEventListener('resize', () => position(), {passive:true});
  function menu() { message(''); popup.replaceChildren(); popup.hidden = false; }
  function button(icon, label, action, text = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.setAttribute('aria-label', label);
    b.innerHTML = glyph(icon);
    if (text) b.append(label);
    b.onclick = action;
    popup.append(b);
    return b;
  }
  function select(mark) {
    selected = mark;
    menu();
    const rect = selectBox(mark);
    viewportHint.textContent = 'Trascina per spostare. Canc per eliminare.';
    if (mark.kind === 'field') {
      button('form', 'Compila', () => fill(mark), true);
      button('edit', 'Modifica campo', () => field(null,mark));
    }
    if (mark.kind === 'text') button('TextT', 'Modifica testo', () => write(mark));
    if (mark.kind === 'text' || mark.kind === 'highlight') palette(mark);
    if (mark.kind !== 'highlight') {
      button('minus', 'Riduci elemento', () => resize(mark, .88));
      button('plus', 'Ingrandisci elemento', () => resize(mark, 1.14));
    }
    button('copy', 'Duplica elemento', () => {
      const copy = { ...mark, id:fresh(), x:mark.x+14, y:mark.y+mark.h+6 };
      if (mark.kind === 'field') copy.name = nextFieldName(workspace.studioPages(),mark.name);
      put(copy,'Elemento duplicato');
    });
    button('remove', 'Elimina elemento', remove).className = 'remove-mark';
    button('check', 'Fine', () => finish()).className = 'primary';
    position(rect);
  }
  function palette(mark) {
    for (const [label, color] of Object.entries(mark.kind === 'text' ? colors : inks)) {
      const b = button('check', label, () => {
        if (editing) {
          editing = { ...editing, color };
          for (const option of popup.querySelectorAll('.studio-color')) option.setAttribute('aria-pressed', String(option === b));
          void paint(editing);
          $('studioTextInput')?.focus();
        } else put({ ...mark, color }, 'Colore modificato');
      });
      b.className = 'studio-color';
      b.style.setProperty('--swatch', color);
      b.setAttribute('aria-pressed', String(mark.color === color));
    }
  }
  function resize(m, factor) {
    const w = m.w * factor, h = m.h * factor;
    if (h < 7 || w < 1) return;
    const next = { ...m, w, h, ...(m.size ? {size: m.size * factor} : {}) };
    put(next, 'Dimensione modificata');
  }
  const textMark = (pt, text = '') => ({id:fresh(),kind:'text',x:pt.x,y:pt.y-10,rotation:item.rotation,
    text,size:18,w:text ? textWidth(text, 18) : 1,h:22.5,color:colors.Nero});
  function write(mark) {
    selected = null;
    editing = { ...mark };
    menu();
    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.maxLength = 500;
    input.id = 'studioTextInput';
    input.placeholder = 'Scrivi il testo';
    input.setAttribute('aria-label', 'Testo da aggiungere');
    input.value = mark.text;
    popup.append(input);
    input.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); finish(); }
    };
    button('close', 'Annulla testo', () => finish(true));
    button('check', 'Conferma testo', () => finish()).className = 'primary';
    palette(mark);
    function refresh(size) {
      try {
        const w = Math.max(1, textWidth(input.value, size));
        editing = constrain({...editing,text:input.value,w,h:size * 1.25,size,x:mark.x,y:mark.y});
        void paint(editing);
        selectBox(editing);
      } catch {
        input.value = editing.text;
        message('Usa caratteri latini per questa riga.');
      }
    }
    input.oninput = () => refresh(editing.size);
    for (const n of [-2, 2]) button(n < 0 ? 'minus' : 'plus', n < 0 ? 'Testo più piccolo' : 'Testo più grande', () => {
      refresh(clamp(editing.size + n, 8, 120));
      input.focus();
    });
    input.onfocus = () => position();
    viewportHint.textContent = 'Premi Invio per confermare il testo.';
    position(selectBox(mark));
    input.focus({preventScroll:true});
    input.select();
  }
  // Keep the requested position for direct taps. Toolbar inserts can use
  // the closest free row, even when existing fields were made before a turn.
  function freeRow(mark) {
    const target = constrain(mark);
    const rows = (item.marks || []).filter(m => m.kind === 'field')
      .map(m => markBox(m,item,viewport))
      .filter(r => r.x < target.x + target.w && r.x + r.w > target.x)
      .sort((a,b) => a.y - b.y);
    let next = 0, best, distance = Infinity;
    function inspect(bottom) {
      if (bottom - next < target.h) return;
      const y = clamp(target.y,next,bottom - target.h);
      const delta = Math.abs(y - target.y);
      if (delta <= distance) { best = y; distance = delta; }
    }
    for (const rect of rows) {
      inspect(rect.y - 6);
      next = Math.max(next, rect.y + rect.h + 6);
    }
    inspect(viewport.height);
    return { ...target, y:best ?? target.y };
  }
  async function field(pt, original) {
    if (busy() || !item || !viewport) return;
    finish();
    const id = item.id;
    const data = await configureField(workspace.studioPages(), original);
    if (!data || !visible() || busy() || !viewport || active()?.id !== id) return;
    const rect = paper.getBoundingClientRect(), view = area.getBoundingClientRect();
    const center = point({
      clientX: (Math.max(view.left,rect.left)+Math.min(view.right,rect.right))/2,
      clientY: (Math.max(view.top,rect.top)+Math.min(view.bottom,rect.bottom))/2,
    });
    const target = original || { id:fresh(), rotation:item.rotation,
      x:pt?.x ?? center.x-data.w/2, y:(pt?.y ?? center.y)-data.h/2 };
    const mark = {...target,...data};
    put(pt || original ? mark : freeRow(mark), original ? 'Campo modificato' : 'Campo compilabile aggiunto');
    if (!box.hidden) box.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  async function fill(mark) {
    if (busy() || !visible()) return;
    finish();
    const changes = await fillFields(workspace.studioPages(),active()?.id,mark?.id);
    if (!changes?.size || !visible() || busy()) return;
    try {
      if (workspace.studioValues(changes)) {
        await render();
        message('Modulo compilato. Scarica il PDF per conservarlo.');
      }
    } catch (error) { message(error.message); }
  }
  async function sign(pt) {
    if (!item || busy()) return;
    finish();
    const page = active(), line = demoLine(), pages = workspace.studioPages();
    try {
      const data = await askStudioSignature({ lineNumber: pt ? 0 : line + 1, pageNumber: pages.indexOf(page) + 1 });
      if (!data || !visible() || page.id !== active()?.id) return;
      const jumpToLine = line >= 0 && data.goToLine;
      const target = jumpToLine ? pages[line] : page;
      // Use the target's PDF coordinates even if the screen is being resized.
      // No pending render is allowed to put a signature on a different page.
      if (jumpToLine) await jump(line);
      if (!visible()) return;
      if (target.id !== active()?.id || target.id !== item?.id || busy()) {
        message('Pagina cambiata. Riapri Firma per scegliere la posizione.');
        return;
      }
      const {src,w,h} = data;
      if (jumpToLine) {
        const mark = { id:fresh(),kind:'signature',src,w,h,rotation:0,x:52,y:738-h };
        if (!viewport) {
          workspace.studioMark(target.id,[...(target.marks || []),mark],'Firma grafica aggiunta');
          message('Firma aggiunta alla pagina ' + (line+1));
          return;
        }
        put(mark, 'Firma grafica aggiunta');
      } else {
        if (!viewport) { message('Attendi l’anteprima e riprova.'); return; }
        const rect = paper.getBoundingClientRect(), view = area.getBoundingClientRect();
        const cx = (Math.max(view.left,rect.left) + Math.min(view.right,rect.right))/2;
        const cy = (Math.max(view.top,rect.top) + Math.min(view.bottom,rect.bottom))/2;
        const center = pt || point({clientX:cx,clientY:cy});
        put({ id:fresh(),kind:'signature',src,w,h,rotation:item.rotation,x:pt ? pt.x : center.x-w/2,
          y:center.y-h/2 }, 'Firma grafica aggiunta');
      }
      box.scrollIntoView({block:'nearest',inline:'nearest'});
    } catch (error) { message(error.message || 'Impossibile inserire la firma.'); }
  }
  function at(pt) {
    menu();
    button('TextT', 'Scrivi qui', () => write(textMark(pt)), true);
    button('Signature', 'Firma qui', () => sign(pt), true);
    button('form', 'Campo', () => field(pt), true);
    button('CalendarBlank', 'Data', () => put(textMark(pt,new Date().toLocaleDateString('it-IT',
      {day:'2-digit',month:'2-digit',year:'numeric'})), 'Data aggiunta'), true);
    position(pt);
  }
  function point(e) {
    const r = paper.getBoundingClientRect();
    return { x: clamp((e.clientX-r.left)/scale,0,viewport.width), y:clamp((e.clientY-r.top)/scale,0,viewport.height) };
  }
  function moved(m, dx, dy) {
    const delta = angles(dx,dy,m.rotation - item.rotation);
    return constrain({...m,x:m.x+delta.x,y:m.y+delta.y});
  }
  function clearTrace() { trace.getContext('2d').clearRect(0,0,trace.width,trace.height); }
  paper.onpointerdown = e => {
    if (busy() || !viewport || !e.isPrimary || e.button !== 0 || paper.getAttribute('aria-busy') === 'true') return;
    if (editing) { finish(); return; }
    const pt = point(e), pad = (e.pointerType === 'touch' ? 8 : 3) / scale;
    const hit = mode === 'select' && [...(item.marks || [])].reverse().find(m => {
      const r = markBox(m, item, viewport);
      return pt.x >= r.x-pad && pt.x <= r.x+r.w+pad && pt.y >= r.y-pad && pt.y <= r.y+r.h+pad;
    });
    const wasOpen = !popup.hidden;
    popup.hidden = true;
    selected = hit || null;
    selectBox(hit);
    drag = { pt, hit, wasOpen, pointer:e.pointerId, minX:pt.x,minY:pt.y,maxX:pt.x,maxY:pt.y,
      startX:e.clientX, startY:e.clientY, left:area.scrollLeft, top:area.scrollTop };
    paper.setPointerCapture(e.pointerId);
    if (mode === 'draw') {
      clearTrace();
      const ctx = trace.getContext('2d');
      ctx.lineWidth = Math.max(1, 2.8 * raster.scale);
      ctx.strokeStyle = colors.Blu;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(pt.x*raster.scale,pt.y*raster.scale);
    }
  };
  paper.onpointermove = e => {
    if (!drag || e.pointerId !== drag.pointer || !viewport) return;
    const pt = point(e), dx = pt.x - drag.pt.x, dy = pt.y - drag.pt.y;
    if (!drag.moved && Math.hypot(dx,dy)*scale < 3) return;
    drag.moved = true;
    if (drag.hit) {
      drag.result = moved(drag.hit,dx,dy);
      selectBox(drag.result);
      void paint(drag.result);
    } else if (mode === 'select') {
      area.scrollLeft = drag.left - (e.clientX - drag.startX);
      area.scrollTop = drag.top - (e.clientY - drag.startY);
    } else if (mode === 'highlight') {
      drag.result = constrain({id:'preview',kind:'highlight',color:inks.Giallo,rotation:item.rotation,
        x:Math.min(drag.pt.x,pt.x),y:Math.min(drag.pt.y,pt.y),w:Math.max(1,Math.abs(dx)),h:Math.max(14,Math.abs(dy))});
      void paint(drag.result);
    } else if (mode === 'draw') {
      const ctx = trace.getContext('2d');
      ctx.lineTo(pt.x*raster.scale,pt.y*raster.scale);
      ctx.stroke();
      drag.minX = Math.min(drag.minX,pt.x);
      drag.minY = Math.min(drag.minY,pt.y);
      drag.maxX = Math.max(drag.maxX,pt.x);
      drag.maxY = Math.max(drag.maxY,pt.y);
    }
  };
  paper.onpointercancel = () => { clearTrace(); finish(true); };
  paper.onpointerup = e => {
    if (!drag || drag.pointer !== e.pointerId || busy()) return;
    const d = drag;
    drag = null;
    if (d.hit) {
      if (d.result) put(d.result,'Elemento spostato');
      else select(d.hit);
    } else if (mode === 'text') write(textMark(d.pt));
    else if (mode === 'highlight') put({...(d.result || {kind:'highlight',color:inks.Giallo,
      x:d.pt.x,y:d.pt.y-9,w:106,h:18,rotation:item.rotation}),id:fresh()},'Evidenziazione aggiunta');
    else if (mode === 'draw' && d.moved) {
      const x = Math.max(0,d.minX-3), y = Math.max(0,d.minY-3), w = d.maxX-x+3, h = d.maxY-y+3;
      const out = canvas(w*raster.scale,h*raster.scale);
      out.getContext('2d').drawImage(trace,-x*raster.scale,-y*raster.scale);
      clearTrace();
      put({id:fresh(),kind:'drawing',x,y,w,h,rotation:item.rotation,src:out.toDataURL()},'Disegno aggiunto');
      out.width = out.height = 0;
    } else if (mode === 'select' && !d.moved && !touch.tap(e) && !d.wasOpen) at(d.pt);
  };
  function outside(e) {
    if (!visible() || popup.hidden || popup.contains(e.target) || paper.contains(e.target)) return;
    finish();
  }
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside, true);
  for (const button of root.querySelectorAll('[data-pen]')) button.onclick = () => {
    const value = button.dataset.pen;
    const toggle = mode === value;
    finish();
    setting(toggle ? 'select' : value);
  };
  root.addEventListener('keydown', e => {
    if (busy() || !visible() || e.target.closest('dialog')) return;
    if (e.key === 'Escape') { finish(true); return; }
    if (e.target.matches('input,textarea,select')) return;
    if (e.target === paper && e.key === 'Enter' && viewport) {
      at({x:viewport.width/2,y:viewport.height/2});
      popup.firstElementChild.focus();
      e.preventDefault();
      return;
    }
    if (selected && ['Delete','Backspace'].includes(e.key)) { e.preventDefault(); remove(); return; }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const delta = {ArrowDown:[0,1],ArrowUp:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if (selected && delta) {
      e.preventDefault();
      put(moved(selected,delta[0]*(e.shiftKey?10:1),delta[1]*(e.shiftKey?10:1)),'Elemento spostato');
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      void jump(workspace.studioPages().indexOf(item) + (e.key === 'PageDown' ? 1 : -1));
    }
  });
  return { render, stop, sign, field, fill, finish, message };
}
