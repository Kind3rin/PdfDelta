import { projectPoint, validCorners } from './scanner-engine.mjs';

const names = ['alto a sinistra', 'alto a destra', 'basso a destra', 'basso a sinistra'];
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const clone = points => points.map(({ x, y }) => ({ x, y }));
const unit = value => Math.max(0, Math.min(1, value));
const coordinate = p => `${p.x * 1000} ${p.y * 1000}`;
const dpr = () => Math.min(3, window.devicePixelRatio || 1);
let sequence = 0;

// The grid is a projection of the output thirds, not thirds of the photo.
function gridPath(corners) {
  const pos = (u, v) => coordinate(projectPoint(corners, u, v));
  return [1 / 3, 2 / 3].map(t => `M${pos(t, 0)}L${pos(t, 1)}M${pos(0, t)}L${pos(1, t)}`).join('');
}

// Draw directly from the source at three times the preview scale, including
// the two adjoining edges. Leave the centre clear for precise positioning.
function magnify(lens, source, points, index, width, height, size) {
  const resolution = Math.round(size * dpr());
  if (lens.width !== resolution || lens.height !== resolution) {
    lens.width = lens.height = resolution;
    lens.style.width = lens.style.height = size + 'px';
  }
  const ctx = lens.getContext('2d');
  ctx.setTransform(resolution / size, 0, 0, resolution / size, 0, 0);
  const mid = size / 2, w = width * 3, h = height * 3;
  const { x, y } = points[index];
  ctx.fillStyle = '#20232a';
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(source, mid - w * x, mid - h * y, w, h);
  ctx.beginPath();
  for (const neighbor of [points[(index + 1) % 4], points[(index + 3) % 4]]) {
    const dx = (neighbor.x - x) * w, dy = (neighbor.y - y) * h;
    const length = Math.hypot(dx, dy);
    if (length <= 6) continue;
    ctx.moveTo(mid + 6 * dx / length, mid + 6 * dy / length);
    ctx.lineTo(mid + dx, mid + dy);
  }
  ctx.moveTo(mid + 5.5, mid);
  ctx.arc(mid, mid, 5.5, 0, 2 * Math.PI);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#10242bcc';
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#50f7df';
  ctx.stroke();
}

export function createCrop(container, { onChange }) {
  const id = 'cropGuide' + ++sequence;
  const root = document.createElement('div');
  root.className = 'scanner-crop';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Ritaglio prospettico');
  root.innerHTML = `
    <span class="sr-only" id="${id}">Trascina un angolo o usa le frecce per spostarlo di un pixel.
      Tieni premuto Maiusc per spostarlo di dieci pixel. Premi Invio per usare la lente.</span>
    <div class="scanner-crop-frame">
      <canvas class="scanner-crop-preview" aria-hidden="true"></canvas>
      <svg class="scanner-crop-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
        <path class="scanner-crop-mask" fill-rule="evenodd"/>
        <path class="scanner-crop-grid-shadow"/>
        <path class="scanner-crop-grid"/>
        <path class="scanner-crop-outline"/>
        <path class="scanner-crop-edge"/>
      </svg>
    </div>
    <canvas class="scanner-crop-lens" aria-hidden="true" hidden></canvas>
    <span class="sr-only" role="status"></span>`;
  const find = name => root.querySelector('.scanner-crop-' + name);
  const frame = find('frame'), preview = find('preview'), lens = find('lens');
  const status = root.querySelector('[role=status]');
  const mask = find('mask'), grid = find('grid'), gridShadow = find('grid-shadow');
  const outline = find('outline'), edge = find('edge');
  let source, corners, drag, lensTimer, zoomed = -1;
  let width, height, lensSize;

  function position(i) {
    const { x, y } = corners[i];
    return `${Math.round(x * source.width)} pixel da sinistra, ${Math.round(y * source.height)} dall’alto.`;
  }
  function draw() {
    const border = 'M' + corners.map(coordinate).join('L') + 'Z';
    mask.setAttribute('d', 'M0 0H1000V1000H0Z' + border);
    edge.setAttribute('d', border);
    outline.setAttribute('d', border);
    const lines = gridPath(corners);
    grid.setAttribute('d', lines);
    gridShadow.setAttribute('d', lines);
    for (const [i, handle] of handles.entries()) {
      handle.style.left = corners[i].x * 100 + '%';
      handle.style.top = corners[i].y * 100 + '%';
      handle.querySelector('span').textContent = position(i);
    }
    if (zoomed >= 0) drawLens();
  }
  function drawLens() {
    if (!width || !height) return;
    // Keep the lens away from the finger. A dead band around the centre
    // avoids a distracting side switch when correcting a nearly centred point.
    const { x } = corners[zoomed];
    if (lens.hidden || Math.abs(x - .5) > .09) lens.classList.toggle('at-left', x > .5);
    magnify(lens, source, corners, zoomed, width, height, lensSize);
    lens.hidden = false;
  }
  function hideLens() {
    clearTimeout(lensTimer);
    lens.hidden = true;
    if (zoomed >= 0) handles[zoomed].classList.remove('adjusting');
    zoomed = -1;
  }
  function showLens(i, timed = false) {
    if (i !== zoomed) hideLens();
    clearTimeout(lensTimer);
    zoomed = i;
    handles[i].classList.add('adjusting');
    drawLens();
    if (timed) lensTimer = setTimeout(hideLens, 1200);
  }
  function layout(force = false) {
    if (!source) return;
    const w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) {
      release();
      // If the user changes sheets while the stage is hidden, the next
      // resize must redraw even for a photo of exactly the same dimensions.
      if (force) preview.width = preview.height = 0;
      return;
    }
    const inset = Math.min(26, w / 4, h / 4);
    const scale = Math.min((w - inset * 2) / source.width, (h - inset * 2) / source.height);
    if (drag && (width !== source.width * scale || height !== source.height * scale)) release();
    width = source.width * scale;
    height = source.height * scale;
    frame.style.width = width + 'px';
    frame.style.height = height + 'px';
    lensSize = Math.round(Math.min(156, Math.min(w, h) * .35));
    const density = Math.min(dpr() * scale, 1, 2400 / Math.max(source.width, source.height));
    const pw = Math.max(1, Math.round(source.width * density)), ph = Math.max(1, Math.round(source.height * density));
    if (force || preview.width !== pw || preview.height !== ph) {
      preview.width = pw;
      preview.height = ph;
      const ctx = preview.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(source, 0, 0, pw, ph);
    }
    draw();
  }

  function move(i, x, y) {
    const next = { x: unit(x), y: unit(y) };
    if (next.x === corners[i].x && next.y === corners[i].y) return;
    const proposed = [...corners];
    proposed[i] = next;
    if (!validCorners(proposed)) {
      status.textContent = 'Scegli un punto che mantenga i quattro angoli separati e i lati senza incroci.';
      return;
    }
    corners = proposed;
    draw();
    if (!drag) status.textContent = position(i);
    onChange(clone(corners));
  }
  function pointerMove(event) {
    if (!drag || drag.id !== event.pointerId) return;
    event.preventDefault();
    // Offset from the initial contact, so grabbing the edge of a handle
    // never snaps the corner to the centre of a finger.
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    move(drag.index, drag.point.x + dx / drag.width, drag.point.y + dy / drag.height);
  }
  function release(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const { id, index, events } = drag;
    drag = null;
    events.abort();
    const handle = handles[index];
    if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
    hideLens();
    status.textContent = position(index);
  }
  function start(event, index) {
    if (drag || event.button !== 0 || !source) return;
    event.preventDefault();
    const handle = handles[index], rect = frame.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    handle.focus({ preventScroll: true });
    const events = new AbortController();
    drag = { id: event.pointerId, index, startX: event.clientX, startY: event.clientY, point: corners[index],
      width: rect.width, height: rect.height, events };
    const options = { signal: events.signal, capture: true, passive: false };
    document.addEventListener('pointermove', pointerMove, options);
    document.addEventListener('pointerup', e => { pointerMove(e); release(e); }, options);
    document.addEventListener('pointercancel', release, options);
    handle.addEventListener('lostpointercapture', release, options);
    window.addEventListener('blur', () => release(), options);
    try { handle.setPointerCapture(event.pointerId); } catch { /* Document listeners also handle uncaptured input. */ }
    showLens(index);
  }
  const handles = names.map((name, i) => {
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'scanner-crop-handle';
    handle.dataset.corner = String(i);
    handle.setAttribute('aria-label', 'Angolo in ' + name);
    handle.setAttribute('aria-describedby', id + ' ' + id + '-' + i);
    const coordinates = document.createElement('span');
    coordinates.className = 'sr-only';
    coordinates.id = id + '-' + i;
    handle.append(coordinates);
    handle.onpointerdown = event => start(event, i);
    handle.onkeydown = event => {
      if (drag || !source || event.ctrlKey || event.metaKey || event.altKey || !Object.hasOwn(arrows, event.key)) return;
      event.stopPropagation();
      event.preventDefault();
      const [x, y] = arrows[event.key], step = event.shiftKey ? 10 : 1;
      showLens(i, true);
      move(i, corners[i].x + x * step / source.width, corners[i].y + y * step / source.height);
    };
    handle.onclick = event => {
      if (!drag && !event.detail && source) {
        if (zoomed === i) hideLens();
        else showLens(i);
      }
    };
    handle.onblur = () => { if (!drag && zoomed === i) hideLens(); };
    frame.append(handle);
    return handle;
  });

  const observer = new ResizeObserver(() => layout());
  function show(canvas, points) {
    if (!canvas?.width || !canvas?.height || !validCorners(points)) throw new Error('Controlla la foto e i quattro angoli del foglio.');
    release();
    hideLens();
    lens.width = lens.height = 0;
    status.textContent = '';
    source = canvas;
    corners = clone(points);
    if (root.parentNode !== container || container.childNodes.length !== 1) container.replaceChildren(root);
    observer.disconnect();
    observer.observe(root);
    layout(true);
  }
  function destroy() {
    observer.disconnect();
    release();
    hideLens();
    root.remove();
    source = corners = null;
    preview.width = preview.height = lens.width = lens.height = 0;
  }
  return { show, destroy };
}
