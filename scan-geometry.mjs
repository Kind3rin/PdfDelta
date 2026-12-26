// A projection profile peaks when lines of text share the same baseline.
// Work on a small copy and only rotate if the improvement is unambiguous.
export function estimateAngle(canvas) {
  const scale = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
  const thumb = document.createElement('canvas');
  const w = thumb.width = Math.round(canvas.width * scale);
  const h = thumb.height = Math.round(canvas.height * scale);
  if (Math.min(w, h) < 80) return 0;
  const ctx = thumb.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  thumb.width = thumb.height = 0;
  const xs = [], ys = [];
  const mx = Math.ceil(w * .035), my = Math.ceil(h * .035);
  for (let y = my; y < h - my; y++) {
    for (let x = mx; x < w - mx; x++) {
      const i = (y * w + x) * 4;
      if (pixels[i] + 2 * pixels[i+1] + pixels[i+2] < 640) {
        xs.push(x - w / 2);
        ys.push(y);
      }
    }
    if (xs.length > w * h * .22) return 0;
  }
  if (xs.length < 220) return 0;
  const offset = Math.ceil(w * .1) + 2;
  const rows = new Float32Array(h + offset * 2);
  function score(degrees) {
    const slope = Math.tan(degrees * Math.PI / 180);
    rows.fill(0);
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i] - slope * xs[i] + offset;
      const floor = Math.floor(y);
      rows[floor] += 1 - (y - floor);
      rows[floor + 1] += y - floor;
    }
    let energy = 0;
    for (let i = 1; i < rows.length; i++) energy += rows[i] * rows[i];
    return energy;
  }
  const flat = score(0);
  let best = flat, angle = 0;
  function tryAngle(candidate) {
    const value = score(candidate);
    if (value > best) { angle = candidate; best = value; }
  }
  for (let n = -16; n <= 16; n++) if (n) tryAngle(n / 2);
  const centre = angle;
  for (let n = -5; n <= 5; n++) tryAngle(centre + n / 10);
  return best > flat * 1.12 && Math.abs(angle) >= .4 && Math.abs(angle) <= 8 ? angle : 0;
}

// Correct only the OCR input. Return a small inverse affine map so extracted
// glyphs can be placed back on the untouched source, including cropped pages.
export function prepareScan(canvas) {
  const angle = estimateAngle(canvas);
  if (!angle) return { canvas, angle, inverse: null };
  const theta = angle * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
  const w = canvas.width, h = canvas.height;
  const width = Math.ceil(w * c + h * Math.abs(s));
  const height = Math.ceil(h * c + w * Math.abs(s));
  if (width * height > 9000000 || Math.max(width, height) > 8192) return { canvas, angle: 0, inverse: null };
  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const ctx = output.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-theta);
  ctx.drawImage(canvas, -w / 2, -h / 2);
  return { canvas: output, angle, inverse: [c, s, -s, c, (w - c * width + s * height) / 2, (h - s * width - c * height) / 2] };
}

export function originalPoint(inverse, x, y) {
  if (!inverse) return [x, y];
  const [a, b, c, d, tx, ty] = inverse;
  return [a * x + c * y + tx, b * x + d * y + ty];
}
