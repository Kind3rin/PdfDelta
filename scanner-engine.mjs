// Corners are fractions of the unrotated source, starting at top left in
// clockwise order. A unit square and the overlay use the same homography.
const full = () => [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const length = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function area(points) {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = points[i], b = points[(i + 1) % 4];
    sum += a.x * b.y - a.y * b.x;
  }
  return sum / 2;
}

export function validCorners(points) {
  if (!Array.isArray(points) || points.length !== 4) return false;
  const unit = n => Number.isFinite(n) && n >= 0 && n <= 1;
  for (const point of points) if (!unit(point?.x) || !unit(point?.y)) return false;
  for (let i = 0; i < 4; i++) {
    const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (length(a, b) < .025 || cross < .08 * length(a, b) * length(b, c)) return false;
  }
  return area(points) >= .0125;
}

function projection([a, b, c, d]) {
  const x = b.x - c.x, y = b.y - c.y, u = d.x - c.x, v = d.y - c.y;
  const dx = a.x - b.x + c.x - d.x, dy = a.y - b.y + c.y - d.y;
  const det = x * v - y * u;
  const g = (dx * v - dy * u) / det, h = (dy * x - dx * y) / det;
  return { ax: b.x * (1 + g) - a.x, bx: d.x * (1 + h) - a.x, cx: a.x,
    ay: b.y * (1 + g) - a.y, by: d.y * (1 + h) - a.y, cy: a.y, g, h };
}

export function projectPoint(corners, u, v) {
  const m = projection(corners);
  const w = 1 + m.g * u + m.h * v;
  return { x: (m.ax * u + m.bx * v + m.cx) / w, y: (m.ay * u + m.by * v + m.cy) / w };
}

export function paperSize(canvas, corners, rotation = 0, maxSide = 2400) {
  if (!validCorners(corners)) throw new Error('Controlla i quattro angoli del foglio.');
  if (![0, 90, 180, 270].includes(rotation)) throw new Error('Rotazione non valida.');
  if (!canvas.width || !canvas.height || !Number.isFinite(maxSide) || maxSide < 1) {
    throw new Error('Dimensione della scansione non valida.');
  }
  const [a, b, c, d] = corners.map(p => ({ x: p.x * canvas.width, y: p.y * canvas.height }));
  const w = Math.max(length(a, b), length(d, c)), h = Math.max(length(a, d), length(b, c));
  const scale = Math.min(1, Math.min(4000, Math.floor(maxSide)) / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
  return rotation % 180 ? { width: height, height: width } : { width, height };
}

// A microtask does not give input events or an AbortController a turn.
function scheduler(signal) {
  signal?.throwIfAborted();
  let last = performance.now();
  return async (force = false) => {
    signal?.throwIfAborted();
    if (force || performance.now() - last >= 9) {
      await new Promise(resolve => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      last = performance.now();
    }
  };
}

function canvasFor(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export async function detectPaper(canvas, { signal } = {}) {
  const tick = scheduler(signal);
  const fallback = () => ({ corners: full(), detected: false });
  if (Math.min(canvas.width, canvas.height) < 64) return fallback();
  const scale = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
  const w = Math.round(canvas.width * scale), h = Math.round(canvas.height * scale);
  if (Math.min(w, h) < 48) return fallback();
  const thumb = canvasFor(w, h);
  try {
    await tick(true);
    const ctx = thumb.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    await tick();
    const corners = await findPage(data, w, h, tick);
    return corners ? { corners: await refinePage(canvas, corners, tick), detected: true } : fallback();
  } finally { thumb.width = thumb.height = 0; }
}

export async function rectify(canvas, corners, { filter = 'color', rotation = 0, maxSide = 2400, signal } = {}) {
  const tick = scheduler(signal);
  const { width, height } = paperSize(canvas, corners, rotation, maxSide);
  if (!['original', 'color', 'gray', 'mono'].includes(filter)) throw new Error('Filtro non valido.');
  if (canvas.width * canvas.height > 16000000 || Math.max(canvas.width, canvas.height) > 8192) {
    throw new Error('La foto supera 16 milioni di pixel o 8.192 pixel per lato. Riducila prima del ritaglio.');
  }
  const m = projection(corners);
  const result = canvasFor(width, height);
  try {
    await tick(true);
    const ctx = result.getContext('2d');
    if (!ctx) throw new Error('Memoria insufficiente per la scansione. Prova con una foto più piccola.');
    const image = ctx.createImageData(width, height);
    await resample(canvas, image, m, rotation, tick);
    if (filter !== 'original') await enhance(image, filter, tick);
    signal?.throwIfAborted();
    ctx.putImageData(image, 0, 0);
    return result;
  } catch (error) {
    result.width = result.height = 0;
    throw error;
  }
}

// Inverse map output pixel centres. Express the final rotation in (u,v)
// so it needs neither an intermediate full-size canvas nor a second resample.
async function resample(canvas, { data, width, height }, m, rotation, tick) {
  const w = canvas.width, h = canvas.height;
  const input = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const du = rotation === 0 ? 1 / width : rotation === 180 ? -1 / width : 0;
  const dv = rotation === 270 ? 1 / width : rotation === 90 ? -1 / width : 0;
  const stepX = m.ax * du + m.bx * dv, stepY = m.ay * du + m.by * dv;
  const stepZ = m.g * du + m.h * dv;
  for (let y = 0; y < height; y++) {
    if (!(y % 8)) await tick();
    const t = (y + .5) / height;
    const u = rotation === 90 ? t : rotation === 270 ? 1 - t : (rotation === 180 ? 1 : 0) + du * .5;
    const v = rotation === 0 ? t : rotation === 180 ? 1 - t : (rotation === 90 ? 1 : 0) + dv * .5;
    let nx = m.ax * u + m.bx * v + m.cx, ny = m.ay * u + m.by * v + m.cy, z = m.g * u + m.h * v + 1;
    for (let x = 0, p = y * width * 4; x < width; x++, p += 4) {
      const fx = clamp(w * nx / z - .5, 0, w - 1), fy = clamp(h * ny / z - .5, 0, h - 1);
      const ix = Math.floor(fx), iy = Math.floor(fy), dx = fx - ix, dy = fy - iy;
      const a = 4 * (iy * w + ix), b = ix + 1 < w ? a + 4 : a;
      const down = iy + 1 < h ? w * 4 : 0;
      for (let k = 0; k < 4; k++) {
        const top = input[a + k] * (1 - dx) + input[b + k] * dx;
        const bottom = input[a + down + k] * (1 - dx) + input[b + down + k] * dx;
        data[p + k] = top * (1 - dy) + bottom * dy;
      }
      nx += stepX;
      ny += stepY;
      z += stepZ;
    }
  }
}

const luma = (d, p) => (d[p] * 54 + d[p + 1] * 183 + d[p + 2] * 19) >> 8;

// Estimate paper rather than ink using the upper luminance quintile in
// each tile. Exclude strongly coloured artwork from the white-balance map.
async function background({ data, width, height }, cols, rows, tick) {
  const tiles = new Float32Array(3 * cols * rows);
  const hist = new Uint32Array(64);
  for (let j = 0; j < rows; j++) {
    await tick();
    const top = Math.floor(j * height / rows), bottom = Math.floor((j + 1) * height / rows);
    for (let i = 0; i < cols; i++) {
      const left = Math.floor(i * width / cols), right = Math.floor((i + 1) * width / cols);
      hist.fill(0);
      for (let y = top; y < bottom; y++) {
        for (let x = left, p = (y * width + left) * 4; x < right; x++, p += 4) hist[luma(data, p) >> 2]++;
      }
      let needed = Math.ceil((right - left) * (bottom - top) / 5), k = 63;
      while (k && hist[k] < needed) needed -= hist[k--];
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left, p = (y * width + left) * 4; x < right; x++, p += 4) {
          if (luma(data, p) < Math.max(92, k * 4)) continue;
          const red = data[p], green = data[p + 1], blue = data[p + 2];
          if (Math.max(red, green, blue) - Math.min(red, green, blue) > 68) continue;
          r += red; g += green; b += blue; n++;
        }
      }
      if (n) tiles.set([r / n, g / n, b / n], (j * cols + i) * 3);
    }
  }
  const field = new Float32Array(tiles.length);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const at = (j * cols + i) * 3;
    let weight = 0;
    for (let y = Math.max(0, j - 1); y <= Math.min(j + 1, rows - 1); y++) {
      for (let x = Math.max(0, i - 1); x <= Math.min(i + 1, cols - 1); x++) {
        const pos = (y * cols + x) * 3;
        if (!tiles[pos + 1]) continue;
        const w = pos === at ? 8 : 1;
        weight += w;
        for (let c = 0; c < 3; c++) field[at + c] += tiles[pos + c] * w;
      }
    }
    for (let c = 0; c < 3; c++) field[at + c] = weight ? clamp(field[at + c] / weight, 96, 255) : 248;
  }
  return field;
}

async function enhance(image, filter, tick) {
  const { data, width, height } = image;
  const tile = Math.max(16, Math.ceil(Math.max(width, height) / 44));
  const cols = Math.ceil(width / tile), rows = Math.ceil(height / tile);
  const field = await background(image, cols, rows, tick);
  const mono = filter === 'mono';
  for (let y = 0; y < height; y++) {
    if (!(y % 8)) await tick();
    const fy = clamp((y + .5) * rows / height - .5, 0, rows - 1);
    const j = Math.floor(fy), dy = fy - j, down = j + 1 < rows ? 3 * cols : 0;
    for (let x = 0, p = y * width * 4; x < width; x++, p += 4) {
      const fx = clamp((x + .5) * cols / width - .5, 0, cols - 1);
      const i = Math.floor(fx), dx = fx - i, a = (j * cols + i) * 3, b = i + 1 < cols ? a + 3 : a;
      for (let c = 0; c < 3; c++) {
        const top = field[a + c] * (1 - dx) + field[b + c] * dx;
        const bottom = field[a + down + c] * (1 - dx) + field[b + down + c] * dx;
        const white = top * (1 - dy) + bottom * dy;
        // A small black point keeps ink dark even on a shadowed page.
        data[p + c] = 270 * data[p + c] / white - 18;
      }
      if (filter !== 'color') {
        const gray = luma(data, p);
        // The threshold follows the local paper intensity via the map above.
        data[p] = data[p + 1] = data[p + 2] = mono ? (gray < 206 ? 0 : 255) : gray;
      }
    }
  }
}

// Vote for straight edges in a small range around the Sobel gradient normal.
// The intercept is measured on the centre row/column, not at a distant
// origin. Independent opposing lines allow convergence under perspective.
const steps = 96, span = 110;
function vote(acc, extent, intercept, offset, gradient, across) {
  const centre = Math.round(-steps * across / gradient);
  const amplitude = Math.min(80, Math.abs(gradient));
  const start = Math.max(-span, centre - 18), end = Math.min(span, centre + 18);
  for (let i = start; i <= end; i++) {
    const k = Math.round(intercept - i * offset / steps);
    if (k < 2 || k > extent - 2) continue;
    const brighter = k < extent / 2 ? gradient > 0 : gradient < 0;
    acc[(i + span) * extent + k] += amplitude * (brighter ? 1 : .65);
  }
}

function refine(line, axis, w, h, gx, gy) {
  const count = axis ? w : h, extent = axis ? h : w;
  let { m, k } = line;
  for (const radius of [3.5, 2]) {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 1; i < count - 1; i++) {
      const t = i + .5 - count / 2, pos = k + m * t;
      let best = 6, point = 0;
      for (let j = Math.max(1, Math.floor(pos - radius)); j <= Math.min(extent - 2, pos + radius); j++) {
        const index = axis ? j * w + i : i * w + j;
        const gradient = axis ? gy[index] : gx[index], across = axis ? gx[index] : gy[index];
        if (Math.abs(across + m * gradient) > .6 * Math.abs(gradient) + 3) continue;
        const score = Math.abs(gradient) / (1 + .25 * (j + .5 - pos) ** 2);
        if (score > best) { best = score; point = j + .5; }
      }
      if (!point) continue;
      const weight = Math.min(best, 70);
      n += weight; sx += t * weight; sy += point * weight;
      sxx += t * t * weight; sxy += t * point * weight;
    }
    const det = n * sxx - sx * sx;
    if (det <= 0) break;
    m = (n * sxy - sx * sy) / det;
    k = (sy - m * sx) / n;
  }
  return { m, b: k - m * count / 2 };
}

async function candidates(acc, axis, w, h, gx, gy, tick) {
  const extent = axis ? h : w, count = axis ? w : h;
  const peaks = [[], []];
  for (let slope = -span; slope <= span; slope++) {
    if (!(slope % 32)) await tick();
    for (let k = 2, i = (slope + span) * extent + k; k <= extent - 2; k++, i++) {
      const value = acc[i];
      if (value < 1.8 * count || value < acc[i - 1] || value <= acc[i + 1] ||
          value < acc[i - extent] || value <= acc[i + extent]) continue;
      peaks[Number(k > extent / 2)].push({ k, m: slope / steps, value });
    }
  }
  const sides = [];
  for (const list of peaks) {
    await tick();
    list.sort((a, b) => b.value - a.value);
    const chosen = [];
    for (const candidate of list) {
      if (chosen.some(line => Math.abs(candidate.k - line.k) + count * .32 * Math.abs(candidate.m - line.m) < 8)) continue;
      chosen.push(candidate);
      if (chosen.length >= 6) break;
    }
    const lines = [];
    for (const line of chosen) {
      await tick();
      lines.push(refine(line, axis, w, h, gx, gy));
    }
    sides.push(lines);
  }
  return sides;
}

function crossing(vertical, horizontal, w, h) {
  const det = 1 - vertical.m * horizontal.m;
  if (det < .35) return null;
  const x = (vertical.b + vertical.m * horizontal.b) / det;
  const y = horizontal.m * x + horizontal.b;
  if (x < 0 || y < 0 || x > w || y > h) return null;
  return { x: x / w, y: y / h };
}

function boundary(a, b, sample, w, h) {
  const dx = (b.x - a.x) * w, dy = (b.y - a.y) * h;
  const size = Math.hypot(dx, dy), nx = -dy / size, ny = dx / size;
  let positive = 0, negative = 0, contrast = 0, sustained = 0;
  const checks = 32;
  for (let j = 0; j < checks; j++) {
    const t = .04 + .92 * (j + .5) / checks;
    const x = a.x * w + dx * t, y = a.y * h + dy * t;
    const inside = sample(x + nx * 2.5, y + ny * 2.5);
    const delta = inside - sample(x - nx * 2.5, y - ny * 2.5);
    if (Math.abs(delta) < 8) continue;
    if (delta > 0) positive++;
    else negative++;
    contrast += Math.min(Math.abs(delta), 64);
    const wide = sample(x + nx * 6, y + ny * 6) - sample(x - nx * 6, y - ny * 6);
    if (wide * Math.sign(delta) >= 5) sustained++;
  }
  const reliable = Math.max(positive, negative);
  if (positive + negative < checks * .6 || reliable < checks * .48 || sustained < checks * .35) return 0;
  return (reliable + sustained * .45 + contrast / 90 + positive * .25) / checks;
}

async function findPage(pixels, w, h, tick) {
  const light = new Uint8Array(w * h), gx = new Int16Array(w * h), gy = new Int16Array(w * h);
  const vx = new Float32Array(w * (span * 2 + 1)), vy = new Float32Array(h * (span * 2 + 1));
  for (let i = 0, p = 0; i < light.length; i++, p += 4) {
    if (!(i % 32768)) await tick();
    light[i] = (2 * luma(pixels, p) + Math.min(pixels[p], pixels[p + 1], pixels[p + 2])) / 3;
  }
  for (let y = 1; y < h - 1; y++) {
    if (!(y % 20)) await tick();
    for (let x = 1, i = y * w + x; x < w - 1; x++, i++) {
      const a = light[i + w + 1] - light[i - w - 1], b = light[i + w - 1] - light[i - w + 1];
      const dx = gx[i] = (a - b + 2 * (light[i + 1] - light[i - 1])) / 4;
      const dy = gy[i] = (a + b + 2 * (light[i + w] - light[i - w])) / 4;
      if (Math.abs(dx) >= 6) vote(vx, w, x + .5, y + .5 - h / 2, dx, dy);
      if (Math.abs(dy) >= 6) vote(vy, h, y + .5, x + .5 - w / 2, dy, dx);
    }
  }
  await tick();
  const [left, right] = await candidates(vx, 0, w, h, gx, gy, tick);
  const [top, bottom] = await candidates(vy, 1, w, h, gx, gy, tick);
  const sample = (x, y) => light[clamp(Math.floor(y), 0, h - 1) * w + clamp(Math.floor(x), 0, w - 1)];
  let best = 0, corners = null;
  for (const a of left) for (const b of right) {
    await tick();
    for (const c of top) for (const d of bottom) {
      const points = [crossing(a, c, w, h), crossing(b, c, w, h), crossing(b, d, w, h), crossing(a, d, w, h)];
      if (!validCorners(points)) continue;
      const coverage = area(points);
      if (coverage < .14) continue;
      let evidence = 0;
      for (let i = 0; i < 4; i++) {
        const quality = boundary(points[i], points[(i + 1) % 4], sample, w, h);
        if (!quality) { evidence = 0; break; }
        evidence += quality;
      }
      if (!evidence) continue;
      let bright = 0;
      for (let y = 1; y <= 7; y++) for (let x = 1; x <= 7; x++) {
        const p = projectPoint(points, x / 8, y / 8);
        if (sample(p.x * w, p.y * h) >= 136) bright++;
      }
      if (bright < 28) continue;
      const score = evidence * Math.sqrt(coverage);
      if (score > best) { best = score; corners = points; }
    }
  }
  return corners;
}

// Refine only four narrow strips at source resolution. The thumbnail can
// quantize a corner by several original pixels and leave a sliver of desk.
function edgeFit(canvas, a, b, wide = false) {
  const size = length(a, b), ux = (b.x - a.x) / size, uy = (b.y - a.y) / size;
  const radius = clamp(Math.ceil(Math.max(canvas.width, canvas.height) * (wide ? .032 : .014)), 5, 96);
  const w = Math.min(480, Math.round(size)), h = 2 * radius, scale = w / size;
  const strip = canvasFor(w, h);
  const ctx = strip.getContext('2d', { willReadFrequently: true });
  ctx.setTransform(scale * ux, -uy, scale * uy, ux,
    -scale * (ux * a.x + uy * a.y), radius + uy * a.x - ux * a.y);
  ctx.drawImage(canvas, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  strip.width = strip.height = 0;
  const points = [];
  for (let x = Math.floor(w * .05); x < .95 * w; x++) {
    let best = 7, offset = 0;
    for (let y = 1; y < h - 1; y++) {
      const p = (y * w + x) * 4;
      if (!data[p - 4 * w + 3] || !data[p + 4 * w + 3]) continue;
      const diff = luma(data, p + 4 * w) - luma(data, p - 4 * w);
      const distance = y + .5 - radius;
      const score = Math.abs(diff) / (1 + 3 * (distance / radius) ** 2);
      if (score > best) {
        best = score;
        // Interpolate the half-intensity crossing between adjacent samples.
        offset = distance + .5 - (luma(data, p) - luma(data, p - 4 * w)) / diff;
      }
    }
    if (best > 7) points.push({ t: (x + .5) / w - .5, offset, weight: Math.min(best, 96) });
  }
  let m = 0, k = 0;
  for (const tolerance of [radius, 2.5, 1.4]) {
    let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, count = 0;
    for (const { t, offset, weight } of points) {
      if (Math.abs(offset - m * t - k) > tolerance) continue;
      n += weight; sx += t * weight; sy += offset * weight;
      sxx += t * t * weight; sxy += t * offset * weight;
      count++;
    }
    // A soft shadow on a pale table can draw the first fit off the page.
    // Search farther only when the narrow strip lacks a consistent edge.
    if (count < .45 * w || n * sxx <= sx * sx) return wide ? [a, b] : edgeFit(canvas, a, b, true);
    m = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    k = (sy - m * sx) / n;
  }
  // The outside half of a boundary pixel belongs to the desk.
  return [a, b].map((p, i) => {
    const shift = k + (i - .5) * m + .55;
    return { x: p.x - uy * shift, y: p.y + ux * shift };
  });
}

async function refinePage(canvas, corners, tick) {
  const { width, height } = canvas;
  const points = corners.map(p => ({ x: p.x * width, y: p.y * height }));
  const edges = [];
  for (let i = 0; i < 4; i++) {
    await tick();
    edges.push(edgeFit(canvas, points[i], points[(i + 1) % 4]));
  }
  const refined = edges.map(([a, b], i) => {
    const [c, d] = edges[(i + 3) % 4];
    const x = b.x - a.x, y = b.y - a.y, u = d.x - c.x, v = d.y - c.y;
    const t = ((c.x - a.x) * v - (c.y - a.y) * u) / (x * v - y * u);
    return { x: clamp((a.x + t * x) / width, 0, 1), y: clamp((a.y + t * y) / height, 0, 1) };
  });
  return validCorners(refined) && refined.every((p, i) => length(p, corners[i]) < .06) ? refined : corners;
}
