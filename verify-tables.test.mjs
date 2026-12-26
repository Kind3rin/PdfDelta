import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from './vendor/jszip.min.js';
import { detectTables, pageRows } from './office-tables.mjs';
import { makeXlsx } from './office-xlsx.mjs';

globalThis.JSZip = JSZip;
const page = runs => ({ number: 4, width: 595, height: 842, runs });
const run = (text, x, y, width = text.length * 5, extra = {}) => ({ text, x, y, width, size: 10, height: 10, angle: 0, ...extra });
const grid = data => page(data.flatMap((row, i) => row.flatMap((text, j) => text
  ? [run(text, 20 + j * 135, 80 + i * 19, text.length * 5, { bold: !i })] : [])));

async function workbook(pages, options = {}) {
  const blob = await makeXlsx(pages, options);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const zip = await JSZip.loadAsync(await blob.arrayBuffer(), { checkCRC32: true });
  const result = {};
  for (const [path, entry] of Object.entries(zip.files)) result[path] = await entry.async('string');
  return result;
}

const fragment = [
  run('Ordine', 20, 25), run('Cliente', 20, 50), run('Qtà', 160, 50), run('Prezzo', 256, 50),
  run('Ma', 20, 70), run('rio', 30, 70.5), run('Rossi', 48, 69), run('10', 160, 70), run('€', 242, 70), run('12,50', 250, 70, 36),
  run('Anna', 20, 90), run('1.234,56 €', 236, 90), run('Ciro', 20, 110),
  run('20', 160, 130), run('7,00 €', 256, 130), run('Saluti', 20, 168),
];

test('unordered fragments, word gaps, right alignment and missing cells share the same grid', () => {
  const source = page([...fragment].reverse());
  const rows = [['Cliente','Qtà','Prezzo'], ['Mario Rossi','10','€ 12,50'], ['Anna','','1.234,56 €'], ['Ciro','',''], ['','20','7,00 €']];
  assert.deepEqual(detectTables(source), [{ top: 50, bottom: 140, left: 20, right: 286, rows }]);
  assert.deepEqual(pageRows(source), [['Ordine'], ...rows, ['Saluti']]);
  assert.deepEqual(source.runs, [...fragment].reverse());
});

test('independent tables on the same sheet have separate bounds and retain empty leading columns', () => {
  const first = grid([['ID','Voce','Totale'], ['1','A','65'], ['','B','2']]);
  const second = grid([['Codice','CAP'],['2','00123']]);
  const source = page([...first.runs, ...second.runs.map(r => ({ ...r, y: r.y + 110 }))]);
  const tables = detectTables(source);
  assert.equal(tables.length, 2);
  assert.deepEqual(tables[0].rows[2], ['', 'B', '2']);
  assert.ok(tables[0].bottom < tables[1].top);
  assert.equal(tables[1].rows[1][1], '00123');
});

test('a paragraph or one isolated line is not a table and rows mode retains its content', () => {
  const source = page([run('Una', 20, 12), run('frase', 39, 12), run('su due righe', 20, 27), run('Nota', 20, 55), run('Pagina 1', 170, 55)]);
  assert.deepEqual(detectTables(source), []);
  assert.deepEqual(pageRows(source), [['Una frase'], ['su due righe'], ['Nota', 'Pagina 1']]);
});

test('XLSX package contains one worksheet per table, linked styles, header filter and frozen row', async () => {
  const source = grid([['Codice','Voce','Totale'], ['010','A','65'], ['020','','7']]);
  const doc = await workbook([source, { ...source, number: 8 }]);
  assert.match(doc['[Content_Types].xml'], /spreadsheetml\.sheet\.main\+xml/);
  assert.match(doc['_rels/.rels'], /Target="xl\/workbook.xml"/);
  assert.match(doc['xl/_rels/workbook.xml.rels'], /Target="worksheets\/sheet2.xml"/);
  assert.match(doc['xl/workbook.xml'], /name="Pagina 4".*name="Pagina 8"/);
  assert.match(doc['xl/styles.xml'], /<cellXfs\b/);
  const sheet = doc['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /<pane [^>]+state="frozen"/);
  assert.match(sheet, /<autoFilter ref="A1:C3"\/>/);
  assert.match(sheet, /<col min="3" max="3" width="/);
  assert.match(sheet, /<c r="C3" [^>]*t="n"><v>7<\/v>/);
});

test('Italian decimals, euros, percentages and valid dates are numbers, preserving precision', async () => {
  const source = grid([
    ['Descrizione', 'Importo', 'Data', 'Sconto'],
    ['Spese', '€ 1.234,56', '01/01/1900', '12,5 %'],
    ['Reso', '-12,30 €', '28.02.1900', '0,5%'],
    ['Extra', '1 234,00 EUR', '1900-03-01', '10%'],
    ['Servizio', '125,50', '29/02/2024', '0,125'],
    ['Verifica', '1.234', '29/02/2025', '12/13/2020'],
  ]);
  const doc = await workbook([source]);
  const sheet = doc['xl/worksheets/sheet1.xml'];
  const numbers = [...sheet.matchAll(/<c r="(\w+)" [^>]*t="n"><v>([^<]+)<\/v>/g)];
  const values = Object.fromEntries(numbers.map(([, ref, value]) => [ref, Number(value)]));
  assert.deepEqual(values, { B2: 1234.56, C2: 1, D2: .125, B3: -12.3, C3: 59, D3: .005,
    B4: 1234, C4: 61, D4: .1, B5: 125.5, C5: 45351, D5: .125, B6: 1234 });
  assert.match(sheet, /<t [^>]*>29\/02\/2025<\/t>/);
  assert.match(sheet, /<t [^>]*>12\/13\/2020<\/t>/);
  assert.match(doc['xl/styles.xml'], /#,##0\.00 &quot;€&quot;/);
  assert.match(doc['xl/styles.xml'], /dd\/mm\/yyyy/);
  assert.match(doc['xl/styles.xml'], /0\.0%/);
});

test('identifier columns, long numbers and unknown formats stay strings, with no executable formulas or external links', async () => {
  const data = [
    ['Codice cliente', 'ID', 'Contatto', 'Valore'],
    ['123', '0020', '+39 1234567', '=2+2'],
    ['00421', '341', 'https://example.org/', '@SUM(C3)'],
    ['345', '16', '+SUM(A1)', '-SUM(B2)'],
    ['7', '23', '1234567890123456', '12345678901234,56'],
    ['2', '1', 'A&B <C> "_x000A_"', '1,234.50'],
  ];
  const doc = await workbook([grid(data)]);
  const sheet = doc['xl/worksheets/sheet1.xml'];
  assert.doesNotMatch(Object.values(doc).join(''), /<f[ >]|<formula|TargetMode="External"|<hyperlink|<externalLink|<v>/);
  assert.match(sheet, /A&amp;B &lt;C&gt; &quot;_x005F_x000A_&quot;/);
  for (const text of ['0020', '341', '+39 1234567', '=2+2', '@SUM(C3)', 'https://example.org/', '1234567890123456']) {
    assert.ok(sheet.includes('>' + text + '</t>'));
  }
});

test('unstructured row export preserves text, non-BMP Unicode and columns beyond Z', async () => {
  const year = await workbook([page([run('Anno', 0, 4), run('2026', 140, 4)])], { mode: 'rows' });
  assert.match(year['xl/worksheets/sheet1.xml'], /<v>2026<\/v>/);
  assert.match(year['xl/styles.xml'], /formatCode="0"/);
  const row = Array.from({ length: 28 }, (_, i) => run(i === 27 ? '🔎 café' : 'ABC', 40 * i, 26));
  const source = page([run('Titolo', 5, 4), ...row]);
  const doc = await workbook([page([]), source], { mode: 'rows' });
  assert.match(doc['xl/workbook.xml'], /name="Pagina 4"/);
  assert.ok(!doc['xl/worksheets/sheet2.xml']);
  const sheet = doc['xl/worksheets/sheet1.xml'];
  assert.match(sheet, /r="AB2".*🔎 café/);
  assert.doesNotMatch(sheet, /<autoFilter|<pane/);
});

test('a separated total joins only when its label and amount align with the data', () => {
  const input = grid([['Voce','Ore','Importo'], ['Stampa','3','125,00'], ['Carta','2','25,00']]);
  const total = run('Totale', 20, 162);
  const matched = page([...input.runs, total, run('150,00 €', 290, 162)]);
  const apart = page([...input.runs, total, run('150,00 €', 450, 162)]);
  assert.deepEqual(detectTables(matched)[0].rows.at(-1), ['Totale','','150,00 €']);
  assert.equal(detectTables(apart)[0].rows.length, 3);
});

test('a trailing value in the last column stays in that column at the expected row spacing', () => {
  const rows = [['Codice', 'Descrizione', 'Qta'], ['0007', 'Carta', '2'], ['', '', '5']];
  assert.deepEqual(detectTables(grid(rows))[0].rows, rows);
});

test('rotated page, table in prose and euro column labels preserve the original values in both modes', async () => {
  const source = grid([['Codice','Importo (€)'],['344','19,50'], ['355', '21,00']]);
  source.runs.unshift(run('Titolo', 20, 20));
  source.runs.push(run('Riepilogo', 20, 220));
  const rotated = page(source.runs.map(r => ({ ...r, angle: 90, x: source.width - r.y, y: r.x })));
  for (const mode of ['tables', 'rows']) {
    const doc = await workbook([rotated], { mode });
    const xml = doc['xl/worksheets/sheet1.xml'];
    assert.match(xml, /<pageSetUpPr fitToPage="1"/);
    assert.match(xml, /<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/);
    assert.match(xml, /t="inlineStr"><is><t xml:space="preserve">344<\/t>/);
    assert.match(xml, /t="n"><v>19.50<\/v>/);
    assert.match(doc['xl/styles.xml'], /#,##0\.00 &quot;€&quot;/);
    assert.equal(xml.includes('Riepilogo'), mode === 'rows');
  }
});

test('readable guidance for non-tables and empty scans, and cancellation before and during compression', async () => {
  const source = page([run('Testo', 55, 55)]);
  await assert.rejects(() => makeXlsx([source]), /Nessuna tabella.*righe/);
  await assert.rejects(() => makeXlsx([page([])], { mode: 'rows' }), /OCR/);
  for (const threshold of [-1, 0, .8, .82]) {
    const controller = new AbortController();
    if (threshold < 0) controller.abort();
    await assert.rejects(() => makeXlsx([source], {
      mode: 'rows', signal: controller.signal,
      progress: value => { if (value >= threshold) controller.abort(); },
    }), { name: 'AbortError' });
  }
});
