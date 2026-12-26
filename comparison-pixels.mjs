// Evaluate the actual rendered pages at a common scale. Outside each page
// getImageData returns transparent pixels, so a change of paper size is visible.
export async function comparePixels(before, after, cancelled, threshold = 12, regions) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.max(before.width, after.width);
  const height = canvas.height = Math.max(before.height, after.height);
  const left = before.getContext('2d'), right = after.getContext('2d'), output = canvas.getContext('2d');
  const strip = Math.max(1, Math.floor(160000 / width));
  let changed = 0;
  for (let y = 0; y < height; y += strip) {
    if (cancelled()) { canvas.width = canvas.height = 0; return null; }
    const rows = Math.min(strip, height - y);
    const a = left.getImageData(0, y, width, rows).data;
    const pixels = right.getImageData(0, y, width, rows), b = pixels.data;
    for (let i = 0; i < b.length; i += 4) {
      // Ignore tiny differences in anti-aliasing. A single highlighted pixel
      // may be an addition, a removal or a colour change.
      if (a[i+3] !== b[i+3] || Math.max(Math.abs(a[i]-b[i]), Math.abs(a[i+1]-b[i+1]), Math.abs(a[i+2]-b[i+2])) >= threshold) {
        b[i] = 224; b[i+1] = 34; b[i+2] = 52; b[i+3] = 255;
        changed++;
        if (regions) {
          const x = (i / 4) % width;
          const row = y + Math.floor(i / 4 / width);
          regions.cells[Math.floor(row * regions.rows / height) * regions.columns + Math.floor(x * regions.columns / width)] = 1;
        }
      } else {
        const gray = 148 + (b[i] + 2 * b[i+1] + b[i+2]) * 107 / 1020;
        b[i] = b[i+1] = b[i+2] = gray;
      }
    }
    output.putImageData(pixels, 0, y);
    if (y + rows < height) await new Promise(resolve => setTimeout(resolve, 0));
  }
  return { canvas, changed };
}
