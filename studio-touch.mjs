const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const point = event => ({ x: event.clientX, y: event.clientY });
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Single-finger drawing, selection and panning belong to the sheet. Intercept
// two fingers before the sheet can commit a stroke or move a signature.
export function initStudioTouch({ area, paper, canZoom, scale, interrupt, apply }) {
  const fingers = new Map();
  const stage = area.parentElement;
  let page, pinch, previousTap, frame, timeout, revision = 0;

  function reset() {
    revision++;
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
    delete stage.dataset.magnification;
    fingers.clear();
    frame = page = pinch = previousTap = undefined;
  }

  // Keep the PDF dimensions across successive gestures. The CSS preview
  // can be ahead of the raster when tapping + several times in succession.
  function anchor(target) {
    const sheet = paper.getBoundingClientRect();
    page ??= { width: sheet.width / scale(), height: sheet.height / scale() };
    const fit = clamp(Math.min((area.clientWidth - 28) / page.width,
      (area.clientHeight - 26) / page.height), .001, 12);
    return {
      x: clamp((target.x - sheet.left) / sheet.width, 0, 1),
      y: clamp((target.y - sheet.top) / sheet.height, 0, 1),
      start: sheet.width / page.width,
      min: fit,
      // Fitting a narrow receipt to width can already exceed 400%. A tap
      // on + must never make that receipt smaller.
      max: Math.min(12, Math.max(4, fit * 4, (area.clientWidth - 30) / page.width)),
    };
  }

  function preview(origin, size, target) {
    paper.style.width = page.width * size + 'px';
    paper.style.height = page.height * size + 'px';
    // Measure after layout: the flex container centres short or narrow pages.
    const sheet = paper.getBoundingClientRect();
    area.scrollLeft += sheet.left + origin.x * sheet.width - target.x;
    area.scrollTop += sheet.top + origin.y * sheet.height - target.y;
    stage.dataset.magnification = Math.round(size * 100) + '%';
    clearTimeout(timeout);
  }

  async function commit(value) {
    const ticket = ++revision;
    timeout = setTimeout(() => { delete stage.dataset.magnification; }, 750);
    await apply(value);
    if (ticket !== revision || pinch || !page) return;
    // If rendering failed, match the sheet's last usable coordinate system.
    paper.style.width = page.width * scale() + 'px';
    paper.style.height = page.height * scale() + 'px';
  }

  function adjust(value, target) {
    if (!canZoom() || pinch || paper.hidden) return;
    previousTap = undefined;
    if (!target) {
      const rect = area.getBoundingClientRect();
      target = { x: rect.left + area.clientWidth / 2, y: rect.top + area.clientHeight / 2 };
    }
    const origin = anchor(target);
    let size;
    if (typeof value === 'number') size = clamp(origin.start * value, origin.min, origin.max);
    else if (value === 'width') size = clamp((area.clientWidth - 30) / page.width, .001, 12);
    else size = origin.min;
    preview(origin, size, target);
    void commit(typeof value === 'number' ? (size === origin.min ? null : size) : value);
  }

  // The first tap still opens the contextual menu immediately. A nearby
  // second tap on unmarked paper dismisses it and zooms about the tap.
  function tap(event) {
    if (event.pointerType !== 'touch' || !canZoom()) return false;
    const target = point(event);
    if (previousTap && event.timeStamp - previousTap.time < 320 && distance(previousTap, target) < 24) {
      const origin = anchor(target);
      interrupt();
      adjust(origin.start > origin.min * 1.08 ? null : 2, target);
      return true;
    }
    previousTap = { ...target, time: event.timeStamp };
    return false;
  }

  function updatePinch() {
    frame = undefined;
    const [a, b] = fingers.values();
    const { origin, initial } = pinch;
    pinch.size = clamp(origin.start * distance(a, b) / initial, origin.min, origin.max);
    preview(origin, pinch.size, midpoint(a, b));
  }

  area.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !canZoom() || paper.hidden) return;
    if (pinch) { event.stopPropagation(); return; }
    fingers.set(event.pointerId, point(event));
    if (fingers.size === 1) return;
    event.stopPropagation();
    area.setPointerCapture(event.pointerId);
    const [a, b] = fingers.values();
    const center = midpoint(a, b);
    const origin = anchor(center);
    pinch = { origin, center, initial: Math.max(1, distance(a, b)), size: origin.start };
    previousTap = undefined;
    interrupt();
  }, true);

  area.addEventListener('pointermove', event => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, point(event));
    if (!pinch) return;
    event.stopPropagation();
    if (!frame) frame = requestAnimationFrame(updatePinch);
  }, true);

  function end(event) {
    if (!fingers.has(event.pointerId)) return;
    if (pinch) {
      event.stopPropagation();
      cancelAnimationFrame(frame);
      frame = undefined;
      if (event.type === 'pointerup' && canZoom()) {
        updatePinch();
        void commit(pinch.size === pinch.origin.min ? null : pinch.size);
      } else {
        preview(pinch.origin, pinch.origin.start, pinch.center);
        delete stage.dataset.magnification;
      }
      pinch = undefined;
    }
    fingers.delete(event.pointerId);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    area.addEventListener(type, end, true);
  }
  return { adjust, reset, tap };
}
