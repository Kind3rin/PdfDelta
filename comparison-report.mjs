import { loadTask, readBytes } from './pdf-engine.mjs';
import { comparePixels } from './comparison-pixels.mjs';
import { compareText } from './comparison-text.mjs';

const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const count = new Intl.NumberFormat('it-IT');
const fraction = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 3, style: 'percent' });
const label = (n, noun, plural) => count.format(n) + ' ' + (n === 1 ? noun : plural);

// Inline styles only. All document text and names are escaped, and the report
// can be opened or printed offline without running code or loading any URL.
const styles = `
*{box-sizing:border-box}
body{font:16px/1.5 system-ui,sans-serif;color:#20202a;max-width:900px;margin:auto;padding:clamp(16px,5vw,56px);overflow-wrap:anywhere}
header{border-top:5px solid #d02530;padding-top:18px}header b{color:#c1202b}h1{font-size:clamp(26px,5vw,42px);line-height:1.15;letter-spacing:-.04em;margin:12px 0 24px}
.files,.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.files div,.row div{padding:10px 14px;background:#f2f3f6;border-radius:8px}
small{display:block;color:#575864;font-size:13px;font-weight:600;margin-bottom:3px}
p{margin:.5em 0;color:#575864}.summary{font-size:18px;font-weight:700;color:#20202a;margin:24px 0 8px}
section{padding:16px 0;border-top:1px solid #d8d9de}h2{font-size:17px;margin:0}section h2 span{color:#bd1d2b}
.row{margin-top:8px}.row div{white-space:pre-wrap;font-size:15px}.row div:last-child{background:#e8f6ef}
.map{display:flex;align-items:center;gap:18px}svg{width:78px;max-height:112px;flex:none;border:1px solid #d8d9de;background:#fafafa}
footer{padding-top:18px;color:#575864;border-top:1px solid #d8d9de;font-size:14px}
@media(max-width:500px){.row,.files{grid-template-columns:1fr}.row{margin-top:16px}}
@media print{body{padding:0;font-size:11pt}section,h2,.row,.files{break-inside:avoid}h2{break-after:avoid}}
`;

// Mark changed regions on a coarse grid without embedding either original PDF.
function locationMap(cells, columns, rows) {
  const tiles = Array.from(cells, (value, i) => value
    ? `M${i % columns} ${Math.floor(i / columns)}h1v1h-1z` : '').join('');
  return `<svg role="img" aria-label="Zone diverse sulla pagina" viewBox="0 0 ${columns} ${rows}"><path fill="#d02530" d="${tiles}"/></svg>`;
}

async function visualResult(pages, job, render, threshold) {
  const sizes = pages.map(page => page.getViewport({ scale: 1 }));
  const width = Math.max(...sizes.map(s => s.width)), height = Math.max(...sizes.map(s => s.height));
  const scale = Math.min(2048 / Math.max(width, height), Math.sqrt(2000000 / (width * height)));
  const columns = Math.max(1, Math.round(width * 24 / Math.max(width, height)));
  const rows = Math.max(1, Math.round(height * 24 / Math.max(width, height)));
  const regions = { cells: new Uint8Array(columns * rows), columns, rows };
  let before, after;
  try {
    before = await render(pages[0], scale);
    after = await render(pages[1], scale);
    const difference = await comparePixels(before, after, () => job.signal.aborted, threshold, regions);
    job.signal.throwIfAborted();
    const { changed, canvas } = difference;
    const ratio = changed / (canvas.width * canvas.height);
    canvas.width = canvas.height = 0;
    if (!changed) return { status: 'same' };
    const rate = ratio < 0.00001 ? '&lt;0,001%' : fraction.format(ratio);
    const summary = label(changed, 'pixel diverso', 'pixel diversi');
    return {
      status: 'changed',
      html: `<div class="map">${locationMap(regions.cells, columns, rows)}<div><strong>${summary}</strong><p>${rate} della superficie confrontata</p></div></div>`,
    };
  } finally {
    for (const canvas of [before, after]) if (canvas) canvas.width = canvas.height = 0;
  }
}

async function textResult(pages, job) {
  const { status, summary, changes } = await compareText(pages, job.signal);
  const cell = (item, title) => item
    ? `<div><small>${title} · Riga ${item.number}</small>${escape(item.text)}</div>`
    : `<div><small>${title}</small>—</div>`;
  const rows = changes.map(change => '<div class="row">' + cell(change.before, 'Prima') + cell(change.after, 'Dopo') + '</div>');
  const heading = changes.length ? label(changes.length, 'variazione nel testo estratto', 'variazioni nel testo estratto') : summary;
  return { status, html: '<p>' + escape(heading) + '</p>' + rows.join('') };
}

export async function comparisonReport(files, job, render, sensitivity) {
  const visual = sensitivity !== undefined;
  const [first, second] = files;
  const readers = [];
  for (const file of files) {
    job.signal.throwIfAborted();
    readers.push(await loadTask({ data: await readBytes(file) }).promise);
  }
  const total = Math.max(...readers.map(pdf => pdf.numPages));
  const level = { 18: ['alta', 6], 32: ['media', 12], 54: ['bassa', 24] }[sensitivity] || ['media', 12];
  const sections = [];
  let different = 0, incomplete = 0, length = 0;
  for (let number = 1; number <= total; number++) {
    await job.step(number, total);
    const pages = await Promise.all(readers.map(pdf => number <= pdf.numPages ? pdf.getPage(number) : null));
    try {
      let result;
      if (!pages[0] || !pages[1]) {
        result = { status: 'changed', html: pages[0] ? 'Assente nel secondo PDF' : 'Assente nel primo PDF' };
      } else {
        result = visual ? await visualResult(pages, job, render, level[1]) : await textResult(pages, job);
      }
      if (result.status === 'same') continue;
      const changed = result.status === 'changed';
      if (changed) different++;
      else incomplete++;
      const heading = changed ? 'Differenze' : 'Da verificare';
      const section = `<section><h2>Pagina ${number} · <span>${heading}</span></h2>${result.html}</section>`;
      length += section.length;
      if (length > 12000000) throw new Error('Il report è troppo esteso. Dividi i PDF in sezioni e riprova.');
      sections.push(section);
    } finally {
      pages.forEach(page => page?.cleanup());
    }
  }
  job.signal.throwIfAborted();
  const title = visual ? 'Confronto visivo' : 'Confronto del testo';
  const detail = visual
    ? `Sensibilità ${level[0]}. Le aree rosse indicano le zone con pixel diversi. Anche piccole variazioni di resa possono essere segnalate.`
    : 'Il confronto usa il testo estratto, che può includere contenuti nascosti. Verifica le scansioni e le immagini con il confronto visivo.';
  const intro = `<!doctype html><html lang="it"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · PdfDelta</title><style>${styles}</style></head>
    <body><header><b>PdfDelta</b><h1>${title}</h1>
    <div class="files"><div><small>Prima</small>${escape(first.name)}</div><div><small>Dopo</small>${escape(second.name)}</div></div>
    <p class="summary">${label(different, 'pagina con differenze', 'pagine con differenze')} su ${total}</p>
    ${incomplete ? '<p>' + label(incomplete, 'pagina da verificare', 'pagine da verificare') + ' manualmente.</p>' : ''}
    <p>${detail}</p></header><main>`;
  const end = '</main><footer>Le pagine sono confrontate per posizione. Il report omette le pagine senza differenze rilevate e non verifica firme, allegati o metadati.</footer></body></html>';
  return new Blob([intro, ...sections, end], { type: 'text/html;charset=utf-8' });
}
