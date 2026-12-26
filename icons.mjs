// Paths use the same 24-unit grid for buttons, navigation and actions.
const paths = {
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
};
export function toolIcon(tool) {
  const shape = symbols[tool.id] || sheet + '<path class="detail" d="M11 19h14m-14 6h14m-14 6h8"/>';
  return `<svg class="tool-art ${colors[tool.id] || colors[tool.category]}" viewBox="0 0 46 46" stroke="currentColor" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;
}
