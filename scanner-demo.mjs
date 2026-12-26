// Synthetic photographs. The reference coordinates are never passed to the
// detector. They describe the four physical corners in the finished JPEG.
const width = 1350, height = 1800;
export const scannerTruth = [
  [[.176, .054], [.919, .119], [.837, .954], [.053, .850]],
  [[.172, .148], [.730, .063], [.892, .873], [.287, .949]],
].map(sheet => sheet.map(([x, y]) => ({ x, y })));

const ink = '#161717', muted = '#565751', rule = '#b2afa7', red = '#ee3c20';
const lines = [
  ['Ricerca e strategia', '12', '65,00', '780,00'],
  ['Identità visiva', '24', '80,00', '1.920,00'],
  ['Segnaletica', '16', '70,00', '1.120,00'],
  ['Stampa e affissioni', '10', '65,00', '650,00'],
  ['Formati digitali', '8', '65,00', '520,00'],
];

function canvas(w, h) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el.getContext('2d', { alpha: false, willReadFrequently: true });
}

function stationery(ctx) {
  const text = (value, x, y, size, weight = 600, color = ink, align = 'left') => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.font = weight + ' ' + size + 'px Manrope, sans-serif';
    ctx.fillText(value, x, y);
  };
  function box(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function mark(x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 72, size / 72);
    ctx.fillStyle = red;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const top = 26 * i, right = 72 - 21 * i;
      ctx.moveTo(0, top);
      ctx.lineTo(right, top);
      ctx.lineTo(right - 12, top + 20);
      ctx.lineTo(0, top + 20);
      ctx.fill();
    }
    ctx.restore();
  }
  return { text, box, mark };
}

function order(ctx) {
  const { text, box, mark } = stationery(ctx);
  box(0, 0, 1080, 1528, '#fffefa');
  mark(78, 71, 61);
  text('Studio Forma', 151, 119, 43, 800);
  text('SF  /  026', 1002, 114, 28, 750, ink, 'right');
  box(78, 168, 924, 3, ink);

  text('Ordine', 70, 350, 150, 800);
  text('Festival Forma 2026', 78, 424, 47, 600);
  // A radial print with tapered vanes and an open centre.
  ctx.save();
  ctx.translate(868, 331);
  for (let i = 0; i < 24; i++) {
    ctx.rotate(Math.PI / 12);
    ctx.beginPath();
    ctx.moveTo(26, 34);
    ctx.quadraticCurveTo(88, 52, 140, 0);
    ctx.lineTo(136, -23);
    ctx.quadraticCurveTo(87, 39, 31, 29);
    ctx.fillStyle = red;
    ctx.fill();
  }
  ctx.restore();

  const metadata = [
    [78, 'Data ordine', '8 aprile 2026'],
    [406, 'Progetto', 'Identità visiva'],
    [728, 'Consegna', '20 maggio 2026'],
  ];
  for (const [x, label, value] of metadata) {
    text(label, x, 540, 25, 650, muted);
    text(value, x, 590, 32, 750);
  }
  box(78, 659, 924, 3, ink);
  const xs = [78, 599, 782, 1002];
  [['Attività', 'Ore', 'Tariffa (€)', 'Importo (€)'], ...lines].forEach((row, i) => {
    const y = 715 + i * 83;
    row.forEach((value, j) => text(value, xs[j], y, i ? 31 : 26, i ? (j === 3 ? 700 : 550) : 780,
      i ? ink : muted, j === 0 ? 'left' : 'right'));
    if (i < lines.length) box(78, y + 29, 924, i ? 1.5 : 2, i ? rule : ink);
  });
  box(78, 1172, 924, 4, red);
  box(78, 1176, 924, 144, '#ffebe2');
  text('Totale ordine', 108, 1264, 36, 750);
  text('4.990,00 €', 970, 1273, 70, 800, ink, 'right');
  box(78, 1405, 924, 2, ink);
  text('STUDIO FORMA', 78, 1458, 24, 800);
  text('Documento di esempio', 456, 1458, 23, 600, muted);
  text('01   /   01', 1002, 1458, 23, 750, ink, 'right');
}

function receipt(ctx) {
  const { text, box, mark } = stationery(ctx);
  box(0, 0, 780, 1460, '#fffef9');
  function dash(y) {
    for (let x = 56; x < 722; x += 22) box(x, y, 13, 3, ink);
  }
  mark(185, 71, 62);
  text('Studio Forma', 259, 123, 51, 800);
  text('Ricevuta', 390, 253, 71, 730, ink, 'center');
  text('R-026   /   27 maggio 2026', 390, 321, 33, 680, muted, 'center');
  dash(392);
  const pair = (label, value, y, size = 34, weight = 600) => {
    text(label, 56, y, size, weight);
    text(value, 724, y, size, weight, ink, 'right');
  };
  pair('Ordine SF-026', 'Importo (€)', 465, 31, 800);
  lines.forEach(([label, , , amount], i) => pair(label, amount, 545 + 71 * i));
  dash(878);
  pair('Totale', '4.990,00 €', 986, 60, 800);
  box(56, 1031, 668, 4, ink);
  pair('Pagamento', 'Bonifico', 1110, 32);
  // Decorative bars, not a payment code.
  let state = 441;
  for (let x = 98; x < 677;) {
    state = Math.imul(state, 1664525) + 1013904223;
    const bar = 3 + ((state >>> 20) & 3) * 2;
    box(x, 1182, bar, 104, ink);
    x += bar + 3 + ((state >>> 16) & 3);
  }
  text('F   0 2 6     2 7 0 5 2 6     0 1', 390, 1328, 24, 700, ink, 'center');
  text('Esempio senza valore fiscale', 390, 1404, 25, 650, muted, 'center');
}

// Coordinates in the top and left edge basis, with a projective denominator
// fixed by the opposite corner. Sampling backwards leaves no gaps in the print.
function projection(corners) {
  const [a, b, c, d] = corners.map(p => ({ x: p.x * width, y: p.y * height }));
  const det = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
  const sx = (d.y - a.y) / det, sy = (a.x - d.x) / det;
  const tx = (a.y - b.y) / det, ty = (b.x - a.x) / det;
  const h = sx * (c.x - a.x) + sy * (c.y - a.y);
  const k = tx * (c.x - a.x) + ty * (c.y - a.y);
  const u = (h + k - 1) / h, v = (h + k - 1) / k;
  return {
    a, ux: sx * u, uy: sy * u, vx: tx * v, vy: ty * v,
    zx: sx * (u - 1) + tx * (v - 1), zy: sy * (u - 1) + ty * (v - 1),
  };
}

function texture(index) {
  let state = 2831 + index * 137;
  const field = Float32Array.from({ length: 65536 }, () => {
    state = Math.imul(state, 1664525) + 1013904223;
    return (state >>> 0) / 2147483648 - 1;
  });
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    const k = (i + 256 * j) & 65535;
    x -= i;
    y -= j;
    return (field[k] * (1 - x) + field[(k + 1) & 65535] * x) * (1 - y) +
      (field[(k + 256) & 65535] * (1 - x) + field[(k + 257) & 65535] * x) * y;
  };
}

async function photograph(index, target, signal) {
  const w = index ? 780 : 1080, h = index ? 1460 : 1528;
  const page = canvas(w, h);
  (index ? receipt : order)(page);
  const print = page.getImageData(0, 0, w, h).data;
  page.canvas.width = page.canvas.height = 0;
  const { a, ux, uy, vx, vy, zx, zy } = projection(scannerTruth[index]);
  const noise = texture(index);
  const picture = target.createImageData(width, height), pixels = picture.data;
  let state = 1389, offset = 0, last = performance.now();
  for (let y = 0; y < height; y++) {
    // Let the browser paint the busy state and dispatch a cancellation even
    // when the first shot is still being prepared on a low-end phone.
    if (y % 16 === 0 && performance.now() - last >= 14) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise(resolve => setTimeout(resolve, 0));
      signal?.throwIfAborted();
      last = performance.now();
    }
    renderRow(y);
  }
  target.putImageData(picture, 0, 0);

  // Keep the pixel loop synchronous so engines can optimise it independently
  // from the asynchronous scheduler.
  function renderRow(y) {
    const dy = y + .5 - a.y;
    for (let x = 0; x < width; x++, offset += 4) {
      const dx = x + .5 - a.x;
      const scale = 1 / (1 + zx * dx + zy * dy);
      const u = (ux * dx + uy * dy) * scale, v = (vx * dx + vy * dy) * scale;
      const edge = Math.min(u * w, (1 - u) * w, v * h, (1 - v) * h);
      state = Math.imul(state, 1664525) + 1013904223;
      const grain = (state >>> 0) / 2147483648 - 1;
      const falloff = ((x - 295) / width) ** 2 + ((y - 245) / height) ** 2;
      if (edge >= 0) {
        const px = Math.max(0, Math.min(w - 1.001, u * w - .5));
        const py = Math.max(0, Math.min(h - 1.001, v * h - .5));
        const left = Math.floor(px), top = Math.floor(py);
        const src = 4 * (top * w + left), next = src + 4 * w;
        const fx = px - left, fy = py - top;
        const light = .992 - .077 * falloff + .009 * noise(x / 190, y / 155);
        const fibre = 3.2 * grain + 1.5 * noise(x / 6, y / 3);
        for (let k = 0; k < 3; k++) {
          const upper = print[src + k] * (1 - fx) + print[src + k + 4] * fx;
          const lower = print[next + k] * (1 - fx) + print[next + k + 4] * fx;
          pixels[offset + k] = (upper * (1 - fy) + lower * fy) * light + fibre + 1 - k * 1.6;
        }
      } else {
        const along = x + index * 677;
        const across = y - x * (index ? -.106 : .065);
        const z = across + 21 * noise(along / 494, across / 223) + 3 * noise(along / 168, across / 77);
        const fibres = z + noise(along / 42, z / 48) * 1.4;
        const ring = 6 * Math.sin(z * .53 + 6 * noise(along / 487, z / 27));
        const timber = 95 + ring + 14 * noise(along / 576, z / 31) + 13 * noise(along / 186, fibres / 5) +
          9 * noise(along / 93, fibres / 1.7) + 8 * noise(along / 8, fibres);
        const seam = Math.abs((across + 355) % 432 - 216);
        const planks = seam < 2 ? .4 + .25 * seam : seam < 3 ? 1.15 : 1;
        const shade = Math.min(0, u * w - 12, (1 - u) * w + 12, v * h - 17, (1 - v) * h + 17);
        const shadow = edge < -245 ? 1 :
          1 - .25 * Math.exp(edge / 5) - .45 * Math.exp(shade / 18) - .12 * Math.exp(shade / 52);
        const level = timber * (1.13 - .32 * falloff) * planks * shadow + grain * 5;
        pixels[offset] = level;
        pixels[offset + 1] = level * .636 + 2;
        pixels[offset + 2] = level * .417 + 4;
      }
      pixels[offset + 3] = 255;
    }
  }
}

export async function scannerExample({ signal } = {}) {
  signal?.throwIfAborted();
  await document.fonts.load('700 36px Manrope');
  const files = [];
  for (const [index, name] of ['Ordine-Forma.jpg', 'Ricevuta-Forma.jpg'].entries()) {
    signal?.throwIfAborted();
    const context = canvas(width, height);
    try {
      await photograph(index, context, signal);
      const jpeg = await new Promise(resolve => context.canvas.toBlob(resolve, 'image/jpeg', .945));
      signal?.throwIfAborted();
      if (!jpeg) throw new Error('Impossibile creare la foto di esempio.');
      files.push(new File([jpeg], name, { type: 'image/jpeg' }));
    } finally { context.canvas.width = context.canvas.height = 0; }
  }
  return files;
}
