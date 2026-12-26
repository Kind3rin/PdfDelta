import fs from 'node:fs';
import { tools } from '../tool-catalog.mjs';

const report = JSON.parse(fs.readFileSync(process.argv[2] || 'dist/verification/output-report.json', 'utf8'));
const checks = report.value?.outputChecks;
if (!report.ok || !checks) throw new Error('Serve una verifica completata con successo.');
const active = tools.filter(tool => tool.status !== 'bloccato');
if (active.some(tool => !checks[tool.id])) throw new Error('Copertura incompleta del catalogo attivo.');
const rows = active.map(tool => {
  const check = checks[tool.id];
  let evidence = 'Contenuto testuale non vuoto';
  if (check.format === 'pdf') {
    evidence = check.pages === 1 ? '1 pagina riaperta e renderizzata' : `${check.pages} pagine riaperte e renderizzate`;
    if (tool.id === 'scan-to-pdf') evidence = 'Due foto raddrizzate, controllo di carta, inchiostro, colore e proporzioni';
    if (tool.id === 'protect') evidence = 'Password richiesta e 3 pagine riaperte in ordine con la password corretta';
  } else if (check.format === 'zip') {
    const n = check.entries.length;
    evidence = n === 1 ? '1 file interno riaperto con CRC valido' : `${n} file interni riaperti con CRC valido`;
  } else if (['docx', 'pptx'].includes(check.format)) {
    evidence = `Testo modificabile e sfondo decodificato a ${check.background.join(' × ')}`;
  } else if (check.format === 'xlsx') {
    evidence = 'Testo nella cella A1 verificato, nessuna formula inattesa';
  } else if (check.width) {
    evidence = `Immagine decodificata a ${check.width} × ${check.height}`;
  }
  return `| ${tool.name} | ${check.format.toUpperCase()} | ${evidence} |`;
});
fs.writeFileSync('docs/OUTPUT-VERIFICATION.md', `# Verifica degli output

${active.length}/${active.length} strumenti attivi con almeno un caso sintetico riuscito per strumento.
Generato da verify-local.js e scripts/report-output-verification.mjs.

I PDF sono riaperti con pdf-lib e PDF.js, verificati nel numero di pagine e renderizzati.
Per il PDF cifrato viene usato PDF.js sia senza password sia con quella generata per la prova.
Controlli mirati verificano ordine/estrazione pagine, testo della firma e dei moduli,
metadati, annotazioni, allegati e suddivisioni ZIP. L'export finale senza modifiche
alle pagine è verificato anche byte per byte dalla suite workspace.

Per DOCX, XLSX e PPTX la suite controlla il CRC dell’archivio, legge le parti XML
e verifica che le relazioni puntino a file interni. Il caso Excel usa tutte le righe.
Word e PowerPoint usano il layout con testo modificabile. L’apertura nelle applicazioni
Office richiede una verifica separata.

Questa è copertura del caso di successo, non di ogni opzione o documento possibile.
I controlli su CSV, TXT e HTML coprono le proprietà di base. La suite degli strumenti gira in Chrome desktop. Il workspace dispone
anche di prove responsive ed editor mobile, ma queste non sostituiscono la prova
manuale di ciascuno strumento su telefono e altri browser.

| Strumento | Formato | Evidenza |
| --- | --- | --- |
${rows.join('\n')}
`);
