// Paths use the same 24-unit grid for buttons, navigation and actions.
const paths = {
  form: 'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm1 5h3m4 0h3M7 14h10',
  box: 'M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm1 9 3 3 7-7',
  choices: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm2 7h3m3-1 2 2 2-2',
  list: 'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
  spark: 'M10 3c1.4 7 2 8 8 9-6 1-7 2-8 9-1-7-2-8-8-9 6-1 7-2 8-9ZM19 2v6m-3-3h6',
  chart: 'M4 3v17h17M9 15V9m5 6V5m5 10v-4',
  switch: 'M3 7h17l-4-4M21 17H4l4 4',
  camera: 'M3 7h3l2-3h8l2 3h3v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  frame: 'M6 2H2v4m16-4h4v4M2 18v4h4m12 0h4v-4M2 12h20',
  scan: 'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M8 10V7h8v3m-8 5v2h8v-2M5 12h14',
  history: 'M3 11a9 9 0 1 1 3 8M3 5v6h6M12 7v5l3 2',
  ocr: 'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M8 9V8h8v1m-4-1v8m-2 0h4',
  redact: 'M4 5h16M4 19h8M3 10h18v4H3zM7 10v4m4-4v4m4-4v4',
  workflow: 'M4 3h6v6H4zM14 15h6v6h-6zM10 6h6q1 0 1 1v5m-3-3 3 3 3-3M4 18h6m-3-3 3 3-3 3',
  minus: 'M5 12h14', expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  star: 'M12 2.6l3 6.1 6.8 1-4.9 4.8 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-4.9-4.8 6.8-1z',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM16 16l5 5',
  shield: 'M12 2.6 20 6v5.5c0 6-8 10-8 10s-8-4-8-10V6zM8.6 12l2.2 2.2 4.7-5',
  upload: 'M12 15V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4',
  play: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM10 8.5v7l5.5-3.5z',
  moon: 'M20.7 14.1A9.1 9.1 0 0 1 10 3.3a9 9 0 1 0 10.7 10.8Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4.5 21a7.5 6 0 0 1 15 0',
  help: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM9.1 9a3 3 0 1 1 4.5 2.4c-1.1.6-1.6 1-1.6 2.1M12 17v.1',
  close: 'M6 6l12 12M6 18 18 6',
  next: 'M4 12h16m-6-6 6 6-6 6',
  down: 'M6 9l6 6 6-6',
  scissors: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm0 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM8 8l13 13M8 16 21 3',
  back: 'M4 12h16M10 6l-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3',
  undo: 'M8 5 3 10l5 5M3 10h10a7 7 0 0 1 7 7',
  redo: 'M16 5 21 10l-5 5m5-5H11a7 7 0 0 0-7 7',
  edit: 'm15 4 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14z',
  compress: 'M8 3v5H3m13-5v5h5M8 21v-5H3m13 5v-5h5M2 2l6 6m8 8 6 6M2 22l6-6m8-8 6-6',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15 8v.1',
  files: 'M6 2h8l5 5v15H6zM14 2v6h5M9 13h7m-7 4h5',
  rotate: 'M20 9a8 8 0 1 0 0 6M20 3v6h-6',
  remove: 'M3 6h18M9 6V3h6v3m-10 0 1.5 15h11L19 6M10 10v7m4-7v7',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
  compare: 'M12 2v20M8 5H3v14h5M16 5h5v14h-5',
  check: 'M4 12l5 5L20 6',
};
export function icon(name) {
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

const colors = {
  Organizza: 'red', Converti: 'blue', Modifica: 'purple', Ottimizza: 'green', Privacy: 'teal', Analisi: 'orange',
  'pdf-to-excel': 'green', 'pdf-to-powerpoint': 'orange',
  'scan-to-pdf': 'teal', split: 'orange', 'images-to-pdf': 'pink', 'extract-pages': 'teal', rotate: 'blue', 'page-numbers': 'orange',
};
const sheet = '<path d="M7 3h17l8 8v25a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z"/><path d="M23 3v7q0 2 2 2h7"/>';
// Shared primitives on the 46-unit tool grid. Draw opaque shapes back to front
// so the illustrations also work on tinted cards and in the dark theme.
const panel = (x, y, w, h, r = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const disc = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const line = d => `<path class="detail" d="${d}"/>`;
const shape = d => `<path d="${d}"/>`;
const badge = d => sheet + panel(13, 17, 29, 24, 4) + line(d);
const pair = panel(4, 4, 25, 30) + panel(13, 12, 25, 30);
const minusBadge = disc(32, 32, 10) + line('M27 32h10');
const crossBadge = disc(32, 32, 10) + line('m28 28 8 8m0-8-8 8');
const clip = line('M36 21 20 37a10 10 0 0 1-14-14L24 5a7 7 0 0 1 10 10L16 33a4 4 0 0 1-6-6l16-16');
const type = line('M5 13V7h22v6M16 7v25m-6 0h12');
const splitLine = line('M23 3v4m0 7v5m0 7v5m0 7v5');
const blank = '<rect x="5" y="4" width="28" height="36" rx="3" stroke-dasharray="4 5"/>';
const symbols = {
  'scan-to-pdf': '<rect x="10" y="6" width="26" height="34" rx="3" stroke="none"/><path class="detail" d="M12 3H4v9m30-9h8v9M4 34v9h8m22 0h8v-9M4 23h38M16 13h12m-12 5h8m-8 11h12m-12 5h8"/>',
  ocr: '<rect x="7" y="7" width="32" height="32" rx="8" stroke="none"/><path class="detail" d="M15 4H4v11m27-11h11v11M4 31v11h11m16 0h11V31M14 18v-4h18v4m-9-4v18m-5 0h10"/>',
  workflow: '<rect x="3" y="4" width="15" height="15" rx="4"/><rect x="27" y="27" width="15" height="15" rx="4"/><path class="detail" d="M18 11h12q5 0 5 5v6m-5-5 5 5 5-5M4 34h15m-5-5 5 5-5 5"/>',
  protect: sheet + '<path class="detail" d="M22 24v-4a7 7 0 0 1 14 0v4"/><rect x="17" y="23" width="24" height="19" rx="4"/><path class="detail" d="M29 31v4"/><circle class="detail" cx="29" cy="31" r="1"/>',
  redact: sheet + '<rect x="12" y="19" width="30" height="10" rx="2"/><path class="detail" d="m19 19-4 10m11-10-4 10m11-10-4 10m11-10-4 10"/>',
  merge: '<rect x="3" y="4" width="23" height="30" rx="4"/><rect x="16" y="12" width="23" height="30" rx="4"/><path class="detail" d="M22 27h11m-5.5-5.5v11"/>',
  split: '<path d="M17 6H7Q3 6 3 10v24q0 4 4 4h10ZM27 6h10q4 0 4 4v24q0 4-4 4H27Z"/><path class="detail" d="M22 2v4m0 6v4m0 6v4m0 6v4m0 5v1"/>',
  'compress-scan': '<rect x="5" y="4" width="34" height="36" rx="5" stroke="none"/><path class="detail" d="M3 3l13 13m0-10v10H6M41 3 28 16m10 0H28V6M3 41l13-13M6 28h10v10m25 3L28 28m0 10V28h10"/>',
  'edit-pdf': sheet + '<path class="detail" d="M11 16h9m-9 6h6m-6 10h3"/><path d="M20 39l2-8 15-15q5-2 6 6L28 37zM33 20l6 6"/>',
  'pdf-to-jpg': sheet + '<rect x="14" y="18" width="28" height="22" rx="4"/><path class="detail" d="m15 35 7-7 6 6 5-5 8 8M34 24h.2"/>',
  'images-to-pdf': '<rect x="3" y="5" width="31" height="27" rx="4"/><path class="detail" d="m4 26 9-9 8 8 5-5 7 7M24 12h.2"/><path d="M19 19h15l7 7v15H19zM33 19v8h8m-17 5h10m-10 4h6"/>',
  'office-to-pdf': '<rect x="3" y="4" width="24" height="31" rx="4"/><path class="detail" d="M10 12h10m-10 6h6"/><path d="M17 11h15l9 9v20H17zM32 11v9h9"/><path class="detail" d="M23 27h11m-11 6h7"/>',
  'pdf-to-word': sheet + '<rect x="13" y="17" width="29" height="24" rx="4"/><path class="detail" d="m19 23 4 12 4.5-12L32 35l4-12"/>',
  'pdf-to-excel': sheet + '<rect x="13" y="17" width="29" height="24" rx="4"/><path class="detail" d="m19 23 10 12m0-12L19 35m15-11h3m-3 5h3m-3 5h3"/>',
  'pdf-to-powerpoint': sheet + '<rect x="13" y="17" width="29" height="24" rx="4"/><path class="detail" d="M20 35V23h5a4 4 0 0 1 0 8h-5m13-8v6h6M38 33h-5v4"/>',
  'extract-pages': '<rect x="4" y="9" width="26" height="31" rx="3" stroke-dasharray="4 5"/><rect x="15" y="3" width="24" height="29" rx="3"/><path class="detail" d="M22 11h10m-10 6h10m-10 6h5"/>',
  rotate: sheet + '<path class="detail" d="M40 23a11 11 0 1 0 .3 10M41 15v9h-9"/>',
  'page-numbers': sheet + '<path class="detail" d="M17 24h23m-24 9h23M26 18l-5 22m15-22-5 22"/>',
  watermark: sheet + '<path d="M30 14C28 19 19 27 19 32a11 11 0 1 0 22 0c0-5-9-13-11-18Z"/>',
  'clean-metadata': sheet + '<path d="M29 15l12 5v8q0 8-12 14-12-6-12-14v-8Z"/><path class="detail" d="m24 28 4 4 7-8"/>',

  // Organizza
  'merge-mixed': panel(3, 5, 28, 23) + line('M4 23l8-8 6 6m2-10h.2') +
    panel(17, 16, 24, 26) + line('M23 29h12m-6-6v12'),
  interleave: panel(5, 4, 24, 10) + panel(17, 18, 24, 10) + panel(5, 32, 24, 10) +
    line('M35 9h6m-3-3 3 3-3 3M11 23H5l3-3m-3 3 3 3m27 11h6l-3-3m3 3-3 3'),
  'split-ranges': panel(4, 7, 10, 23, 2) + panel(18, 7, 10, 23, 2) + panel(32, 7, 10, 23, 2) +
    line('M4 35v4h24v-4m6 4h8'),
  'split-odd-even': panel(3, 4, 17, 27) + panel(26, 15, 17, 27) +
    line('M8 14l4-3v13m19 2a3.5 3.5 0 1 1 6 2l-6 7h7'),
  'remove-pages': sheet + minusBadge,
  'reorder-pages': panel(4, 5, 15, 19) + panel(27, 22, 15, 19) +
    line('M25 10h15l-5-5m5 5-5 5M21 36H6l5-5m-5 5 5 5'),
  'reverse-pages': panel(4, 4, 19, 15) + panel(4, 27, 19, 15) +
    line('M10 11h7m-7 22h7m-7 4h7M34 6v34m-6-28 6-6 6 6M28 34l6 6 6-6'),
  'duplicate-pages': pair + line('M19 21h13m-13 6h13m-13 6h8'),

  // Ottimizza
  optimize: sheet + shape('M33 12 16 31h10l-2 12 18-21H31Z'),
  'enhance-scan': line('M15 5H5v10M5 31v10h10m16 0h10V31') +
    shape('M22 9Q24 22 36 24 24 26 22 38 20 26 8 24 20 22 22 9Z') + line('M36 4v10m-5-5h10'),
  'grayscale-raster': disc(23, 23, 18) + '<path fill="currentColor" d="M23 5a18 18 0 0 0 0 36Z"/>' +
    line('M29 13v20m6-16v12'),

  // Converti
  'text-to-pdf': type + shape('M23 18h12l7 7v17H23ZM35 18v7h7') + line('M28 31h9m-9 5h6'),
  'blank-pdf': sheet + disc(32, 32, 10) + line('M27 32h10m-5-5v10'),
  'extract-text': badge('M20 27v-4h15v4m-7.5-4v12m-4 0h8'),
  'pdf-to-markdown': badge('M18 35V23l5 7 5-7v12m7-12v11m-3.5-4 3.5 4 3.5-4'),
  'pdf-to-images': panel(3, 5, 30, 30) + line('M10 5v9M4 13h12M4 21h7') +
    panel(12, 13, 30, 28) + disc(33, 21, 2) + line('m13 34 8-9 7 8 5-4 8 8'),
  'pdf-to-webp': panel(3, 4, 31, 25) + line('m4 24 9-10 6 6M22 11h.2') +
    disc(29, 29, 13) + line('M16 29h26M29 16q-12 13 0 26 12-13 0-26'),
  'pdf-to-social': panel(6, 3, 32, 40, 6) + line('M17 9h10m-8 28h6') +
    shape('M22 31 13 22a5 5 0 0 1 9-5 5 5 0 0 1 9 5Z'),
  'pdf-to-long-jpg': panel(5, 3, 23, 40) +
    line('m6 19 7-8 7 8 4-4 4 4M6 24h21M11 30h11m-11 6h8M37 5v35m-5-5 5 5 5-5'),
  'contact-sheet': panel(4, 4, 16, 16) + panel(26, 4, 16, 16) + panel(4, 26, 16, 16) +
    panel(26, 26, 16, 16) + line('m5 16 6-6 8 8m12-8h6m-6 5h4M9 32h6m-6 5h4m14 1 6-6 8 8'),

  // Modifica e stampa
  'image-stamp': sheet + disc(29, 29, 13) + line('m18 35 8-9 5 6 3-3 6 6M33 23h.2'),
  'stamp-filename': shape('M8 25h30l4 9H4ZM17 25v-5c0-4-3-6-3-9a9 8 0 0 1 18 0c0 3-3 5-3 9v5Z') +
    line('M7 40h32m-23-20h14'),
  'cover-page': panel(7, 3, 32, 40) + shape('M25 3v15l5-4 5 4V3Z') + line('M14 4v38m6-15h13m-13 6h8'),
  'header-footer': panel(7, 3, 32, 40) + line('M7 12h32M7 34h32M14 20h18m-18 6h12'),
  letterhead: panel(7, 3, 32, 40) + disc(17, 13, 4) + line('M26 11h7m-7 5h5M13 24h20m-20 6h20m-20 6h11'),
  bates: badge('M18 29h11m-11 4h11m-7-10-2 12m7-12-2 12m8-9 3-3v12'),
  'sign-text': panel(4, 5, 37, 35, 5) +
    line('M9 34h26M8 27c6-1 18-20 10-16-5 2-7 22 1 16l7-9c-1 7-3 13 4 6l3-3q0 6 5 4'),
  nup: panel(3, 7, 40, 32) + panel(9, 14, 11, 18, 1) + panel(26, 14, 11, 18, 1),
  booklet: shape('M23 10Q13 4 3 7v30q10-3 20 3 10-6 20-3V7q-10-3-20 3ZM23 10v30') +
    line('M9 15l8 1m12 0 8-1M9 22l8 1m12 0 8-1'),
  'poster-tiles': panel(4, 4, 38, 38) + line('M23 4v38M4 23h38M10 17v-7h7m12 26h7v-7M10 10l26 26'),
  'qr-on-pdf': panel(4, 4, 14, 14, 1) + panel(27, 4, 14, 14, 1) + panel(4, 27, 14, 14, 1) +
    line('M11 11h.1M34 11h.1M11 34h.1M26 26h7v7h8m-15 0v8h7m8 0h.1M41 25v2'),
  'add-margins': panel(5, 3, 36, 40) + '<rect x="12" y="10" width="22" height="26" stroke-dasharray="4 4"/>' +
    line('M18 19h10m-10 7h8'),
  'print-safe-scale': panel(10, 4, 26, 16, 1) + panel(3, 15, 40, 18) + panel(10, 25, 26, 17, 1) +
    line('M34 20h2M16 31h14m-14 5h10'),
  'crop-marks': panel(11, 11, 24, 24, 1) +
    line('M11 7V3M7 11H3m32-4V3m4 8h4M7 35H3m8 4v4m24-4v4m4-8h4'),
  'add-blank-pages': pair + line('M19 27h13m-6.5-7v14'),
  'crop-margins': shape('M11 11h24v24H11Z') + line('M3 11h8V3m32 32h-8v8M17 29l24-24'),
  'auto-trim': line('M4 12h8V4M42 34h-8v8M12 12v22h22') +
    shape('M30 3q2 11 12 13-10 2-12 13-2-11-12-13Q28 14 30 3Z'),
  'normalize-size': panel(4, 5, 24, 29) + panel(18, 12, 24, 29) + line('M24 23h12m-12 7h12'),
  'flatten-forms': shape('M3 16 23 5l20 11-20 11Z') + line('m17 16 4 4 8-8M3 24l20 11 20-11M3 32l20 11 20-11'),

  // Privacy
  metadata: sheet + disc(29, 29, 13) + line('M29 22h.1M26 28h3v8m-3 0h6'),
  'set-metadata': panel(4, 5, 38, 36, 5) + line('M10 15h26M10 23h26M10 31h26') +
    disc(18, 15, 3) + disc(29, 23, 3) + disc(16, 31, 3),
  'remove-annotations': shape('M9 5h24q5 0 5 5v16q0 5-5 5H17L7 40v-9q-4 0-4-5V10q0-5 6-5Z') +
    line('M10 14h21m-21 7h9') + crossBadge,
  'clean-actions': shape('M5 4 34 16l-12 5-5 13Z') + crossBadge,
  'attachments-report': clip + disc(32, 32, 10) + line('M32 27h.1M30 32h2v5m-2 0h4'),
  'remove-attachments': clip + minusBadge,
  'attach-files': clip + disc(32, 32, 10) + line('M27 32h10m-5-5v10'),
  'sanitize-raster': shape('M23 3 40 9v12q0 13-17 22Q6 34 6 21V9Z') +
    line('M16 16h4v4h-4zM27 16h3m-3 7h4v4h-4zM16 27h3m3 5h.2'),

  // Analisi
  'compare-text': panel(3, 6, 17, 33) + panel(26, 6, 17, 33) +
    line('M8 13h7m-7 6h7M31 13h7m-7 6h7M8 29h7m16 0h7m-3.5-4v8'),
  'compare-visual': shape('M4 23q19-28 38 0-19 28-38 0Z') + disc(23, 23, 7) + line('M23 3v40'),
  audit: disc(23, 23, 20) + disc(23, 12, 3) + line('m10 18 13 3 13-3M23 21v5l-7 10m7-10 7 10'),
  'word-count': sheet + panel(12, 21, 31, 19) +
    line('m15 28 3-2v9m4-7a2.5 2.5 0 0 1 5 1l-5 6h6m5-9h3a2.3 2.3 0 0 1 0 4.5 2.3 2.3 0 0 1 0 4.5h-3'),
  'document-report': sheet + line('M11 31v-6m7 6V16m7 15V21'),
  'queue-report': pair + line('M19 21h1m5 0h7m-13 6h1m5 0h7m-13 6h1m5 0h7'),
  'extract-by-text': disc(19, 19, 15) + line('M30 30l12 12M12 16v-4h14v4m-7-4v14m-4 0h8'),
  'remove-by-text': type + minusBadge,
  'split-by-text': splitLine + line('M4 17v-5h13v5m-6.5-5v22m-4 0h8M29 12h13m-13 7h13m-13 7h13m-13 7h8'),
  'remove-blank-pages': blank + crossBadge,
  'split-blank-pages': '<rect x="4" y="6" width="38" height="34" rx="3" stroke-dasharray="4 5"/>' +
    line('M23 3v40M10 23h7l-4-4m4 4-4 4M36 23h-7l4-4m-4 4 4 4'),
  'split-orientation': panel(3, 4, 17, 26) + panel(16, 25, 27, 17) + line('M26 8q12 0 12 11l-5-5m5 5 5-5'),
  'page-size-report': sheet + panel(12, 26, 31, 13, 1) + line('M18 26v6m6-6v4m6-4v6m6-6v4'),
  'split-by-size': splitLine + panel(3, 17, 14, 20, 2) + panel(29, 7, 14, 30, 2),
  'remove-duplicates': pair + crossBadge,
};
export function toolIcon(tool) {
  const shape = symbols[tool.id] || sheet + '<path class="detail" d="M11 19h14m-14 6h14m-14 6h8"/>';
  return `<svg class="tool-art ${colors[tool.id] || colors[tool.category]}" viewBox="0 0 46 46" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}
