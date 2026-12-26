// Highest detail first. In automatic mode pdf-compress bounds the long edge
// at twice the page length in points times scale, without upsampling.
const profiles = [
  { quality: .86, scale: 1.35 },
  { quality: .72, scale: 1.1 },
  { quality: .63, scale: .9 },
  { quality: .55, scale: .8 },
  { quality: .45, scale: .6 },
];

// Each encode must start from the original PDF. Some image streams are
// replaced only above a savings threshold, so byte sizes need not decrease
// monotonically. The first fit is the best profile even in that case.
export async function chooseTarget({ originalBytes, limitBytes, encode, signal, onProgress, canRetry = () => true }) {
  signal?.throwIfAborted();
  if (!Number.isSafeInteger(originalBytes) || originalBytes < 0 ||
      !Number.isSafeInteger(limitBytes) || limitBytes < 1) {
    throw new RangeError('Indica una dimensione valida in byte.');
  }
  let best = { bytes: null, quality: null, scale: null };
  if (originalBytes <= limitBytes) return { ...best, status: 'already', attempts: 0 };

  const total = profiles.length;
  let attempts = 0;
  for (const { quality, scale } of profiles) {
    // With no eligible images, changing the JPEG settings cannot help.
    if (attempts && !canRetry()) break;
    const attempt = ++attempts;
    await onProgress?.({ attempt, total, quality, scale });
    signal?.throwIfAborted();
    const bytes = await encode({ quality, scale }, attempt);
    signal?.throwIfAborted();
    if (bytes === null) continue;
    if (!(bytes instanceof Uint8Array)) throw new TypeError('Risultato della compressione non valido.');
    // Keep only the smallest fallback. For equal sizes keep the higher detail.
    if (!bytes.byteLength || bytes.byteLength >= (best.bytes?.byteLength ?? originalBytes)) continue;
    best = { bytes, quality, scale };
    if (bytes.byteLength <= limitBytes) return { ...best, status: 'fits', attempts };
  }
  return { ...best, status: 'miss', attempts };
}
