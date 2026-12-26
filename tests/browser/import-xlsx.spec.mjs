import { test, expect } from '@playwright/test';
import JSZip from '../../vendor/jszip.min.js';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
const text = (ref, value, style = 0) => '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t>' + value + '</t></is></c>';

async function fixture({ data, from1904 = false, summary = false, sheet = 'Consegne', definitions = '' }) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file('xl/workbook.xml', '<workbook xmlns="' + main + '" xmlns:r="' + office + '">' +
    '<workbookPr date1904="' + Number(from1904) + '"/><sheets>' +
    '<sheet name="' + sheet + '" r:id="main" sheetId="1"/>' +
    '<sheet name="Privato" r:id="private" sheetId="2" state="veryHidden"/>' +
    (summary ? '<sheet name="Sintesi" r:id="last" sheetId="3"/>' : '') + '</sheets>' +
    (definitions ? '<definedNames>' + definitions + '</definedNames>' : '') + '</workbook>');
  zip.file('xl/_rels/workbook.xml.rels', '<Relationships xmlns="' + pkg + '">' +
    ['main', 'private', 'last'].map(id => '<Relationship Type="' + office + '/worksheet" Id="' + id +
      '" Target="worksheets/' + id + '.xml"/>').join('') +
    '<Relationship Type="' + office + '/externalLink" Id="extra" TargetMode="External" Target="https://example.invalid/esterno"/>' +
    '</Relationships>');
  zip.file('xl/styles.xml', '<styleSheet xmlns="' + main + '"><numFmts count="3">' +
    '<numFmt numFmtId="164" formatCode="#,##0.00 &quot;€&quot;"/>' +
    '<numFmt numFmtId="165" formatCode="00000"/>' +
    '<numFmt numFmtId="166" formatCode="dd/mm/yyyy hh:mm"/></numFmts>' +
    '<fonts><font/><font><b/><sz val="14"/><color rgb="FFFFFFFF"/></font></fonts>' +
    '<fills><fill/><fill><patternFill patternType="solid"><fgColor rgb="FF21395E"/></patternFill></fill></fills>' +
    '<cellXfs><xf/><xf fontId="1" fillId="1"><alignment horizontal="center"/></xf>' +
    '<xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="14"/><xf numFmtId="10"/><xf numFmtId="166"/></cellXfs></styleSheet>');
  zip.file('xl/sharedStrings.xml', '<sst xmlns="' + main + '"><si><r><t>Ordini</t></r><r><t> estivi</t></r>' +
    '<rPh><t>OMESSO</t></rPh></si></sst>');
  for (const [id, body] of Object.entries({
    main: data, private: '<sheetData><row r="1">' + text('A1', 'OMESSO') + '</row></sheetData>',
    last: '<sheetData><row r="1">' + text('A1', 'Riepilogo finale') + text('B1', 'Altri dati') + '</row></sheetData>',
  })) zip.file('xl/worksheets/' + id + '.xml', '<worksheet xmlns="' + main + '">' + body + '</worksheet>');
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

async function convert(page, contents, orientation = 'auto', printArea) {
  return page.evaluate(async ({ contents, orientation, printArea }) => {
    const source = document.querySelector('#entry').src;
    const { convertOffice } = await import(new URL('./office-import.mjs', source).href);
    const signal = new AbortController().signal;
    let input;
    if (contents) {
      input = Uint8Array.from(atob(contents), c => c.charCodeAt(0));
    } else {
      const { makeXlsx } = await import(new URL('./office-xlsx.mjs', source).href);
      const runs = [
        ['Codice', 'Descrizione', 'Data', 'Prezzo'],
        ['0012', 'Carta e penne', '29/02/2024', '1.234,56 €'],
        ['0013', 'Quaderno', '12/03/2024', '39,00 €'],
      ].flatMap((row, i) => row.map((text, j) => ({ text, x: 30 + 140 * j, y: 30 + 23 * i, width: 6 * text.length,
        height: 12, size: 12, angle: 0, bold: !i })));
      input = await makeXlsx([{ number: 7, width: 595, height: 842, runs }], { signal, mode: 'tables', progress() {} });
    }
    const { file, warnings } = await convertOffice(new File([input], 'esempio.xlsx'), { orientation, signal, printArea });
    const task = pdfjsLib.getDocument({ data: await file.arrayBuffer(), owner: 'workspace' });
    const pages = [];
    try {
      const pdf = await task.promise;
      for (let n = 1; n <= pdf.numPages; n++) {
        const sheet = await pdf.getPage(n);
        const items = (await sheet.getTextContent()).items.filter(item => item.str.trim());
        const viewport = sheet.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const context = canvas.getContext('2d');
        await sheet.render({ canvasContext: context, viewport }).promise;
        const pixel = [...context.getImageData(35, 65, 1, 1).data];
        pages.push({ text: items.map(item => item.str).join(' '), pixel, links: (await sheet.getAnnotations()).length,
          width: viewport.width, height: viewport.height,
          landscape: viewport.width > viewport.height, inside: items.every(item => item.transform[4] >= 28 &&
            item.transform[4] + item.width <= viewport.width - 26 && item.transform[5] > 28) });
        canvas.width = canvas.height = 0;
        sheet.cleanup();
      }
    } finally { await task.destroy(); }
    return { name: file.name, pages, warnings };
  }, { contents, orientation, printArea });
}

const area = (ref, id = 0) => `<definedName name="_xlnm.Print_Area" hidden="1" localSheetId="${id}">${ref}</definedName>`;
const titles = ref => `<definedName name="_xlnm.Print_Titles" localSheetId="0">${ref}</definedName>`;
const row = (n, cells, extra = '') => `<row r="${n}" ${extra}>${cells}</row>`;

test('disjoint areas, quoted names and hidden sheet positions keep unprinted data out of the PDF', async ({ page }) => {
  const sheet = "L'anno, 2026";
  const name = "'L''anno, 2026'!";
  const definitions = area(name + '$A$2:$C$4,' + name + '$E$2:$E$4') + titles(name + '$1:$1') +
    area('Privato!$A$1', 1) + area('Sintesi!$B$1', 2);
  const data = '<cols><col min="2" max="2" hidden="1"/></cols><sheetData>' +
    row(1, text('A1', 'FUORITITOLO')) +
    row(2, text('A2', 'Alfa') + text('B2', 'NASCOSTA') + text('C2', 'Beta') + text('D2', 'INTERNO') + text('E2', 'Gamma')) +
    row(3, text('A3', 'Unita') + text('D3', 'ESTERNA') + text('E3', 'COPERTA')) +
    row(4, text('A4', 'NASCOSTA') + text('E4', 'NASCOSTA'), 'hidden="true"') +
    row(5, text('E5', 'RISERVATO') + '<c r="F5"><f>1+1</f></c>') + '</sheetData>' +
    '<mergeCells><mergeCell ref="A3:C3"/><mergeCell ref="D3:E3"/></mergeCells>' +
    '<pageSetup paperSize="8" orientation="landscape"/>';
  const source = await fixture({ data, sheet, summary: true, definitions });
  const { pages, warnings } = await convert(page, source);
  expect(pages).toHaveLength(3);
  expect(pages[0]).toMatchObject({ width: 1191, height: 842, inside: true });
  expect(pages[0].text).toContain(sheet);
  expect(pages[0].text).toContain('Alfa Beta Unita');
  expect(pages[0].text).not.toContain('Gamma');
  expect(pages[1].text).toContain('Gamma');
  expect(pages[1].text).not.toContain('Alfa');
  expect(pages[2].text).toContain('Altri dati');
  expect(pages.map(p => p.text).join(' ')).not.toMatch(/NASCOSTA|OMESSO|INTERNO|ESTERNA|COPERTA|FUORITITOLO|RISERVATO|Riepilogo/);
  expect(warnings.join(' ')).toContain('titoli fuori');
  expect(warnings.join(' ')).not.toContain('formule');
  const all = await convert(page, source, 'portrait', 'all');
  expect(all.pages).toHaveLength(2);
  expect(all.pages[0]).toMatchObject({ width: 842, height: 1191 });
  for (const word of ['INTERNO', 'ESTERNA', 'FUORITITOLO', 'RISERVATO']) expect(all.pages[0].text).toContain(word);
  expect(all.pages[1].text).toContain('Riepilogo finale');
  expect(all.pages.map(p => p.text).join(' ')).not.toMatch(/NASCOSTA|OMESSO|COPERTA/);
  expect(all.warnings.join(' ')).toContain('fuori dalle aree');
});

test('unreadable print areas fail closed unless all visible cells were explicitly selected', async ({ page }) => {
  const data = '<sheetData>' + row(1, text('A1', 'Visibile') + text('C1', 'FUORI')) + '</sheetData>';
  for (const definitions of [
    area(''), area('Consegne!#REF!'), area('OFFSET(Consegne!$A$1,0,0,1,1)'),
    area('Consegne!A1,Consegne!#REF!'), area('Consegne!$A$1,'), area('Consegne!$XFE$1'),
    area('Consegne!$A$1048577'), area('Consegne!B2:A1'), area('Privato!A1'), area('Consegne!A1', 9),
    area("'[1]Consegne'!A1"), area('A1') + area('C1'),
  ]) {
    const input = await fixture({ data, definitions });
    await expect(convert(page, input)).rejects.toThrow(/area di stampa/i);
  }
  const invalid = await fixture({ data, definitions: area('#REF!') });
  await expect(convert(page, invalid, 'auto', 'ALL')).rejects.toThrow(/area di stampa/i);
  const explicit = await convert(page, invalid, 'auto', 'all');
  expect(explicit.pages[0].text).toContain('FUORI');
  await expect(convert(page, await fixture({ data, definitions: area('D3:F9') }))).rejects.toThrow(/celle visibili/);
  const mismatch = '<sheetData>' + row(1, text('A8', 'FUORI')) + '</sheetData>';
  await expect(convert(page, await fixture({ data: mismatch, definitions: area('A1') }))).rejects.toThrow(/coordinate/);
});

test('whole rows or columns, literal local references, and unconfigured sheets keep independent bounds', async ({ page }) => {
  const data = '<sheetData>' + row(1, text('A1', 'P01') + text('B1', 'P02')) +
    row(2, text('A2', 'P03') + text('B2', 'OMESSO')) +
    row(3, '<c r="B3" t="s"><v>999</v></c>') + '</sheetData>' +
    '<pageSetup orientation="portrait" paperSize="1"/>';
  const result = await convert(page, await fixture({ data, definitions: area('=$A:$A,$1:$1'), summary: true }));
  expect(result.pages).toHaveLength(3);
  expect(result.pages[0]).toMatchObject({ width: 612, height: 792 });
  expect(result.pages[0].text).toContain('P01 P03');
  expect(result.pages[1].text).toContain('P01 P02');
  expect(result.pages[2].text).toContain('Riepilogo finale Altri dati');
  expect(result.pages.every(p => !p.text.includes('OMESSO'))).toBe(true);
});

test('printed rows and columns repeat across bands and page breaks without bringing outside cells back', async ({ page }) => {
  const fields = Array.from({ length: 22 }, (_, i) => text(String.fromCharCode(65 + i) + '1', 'Col' + (i + 1)));
  const rows = Array.from({ length: 38 }, (_, i) => {
    const n = i + 3;
    return row(n, text('A' + n, 'ID' + n) + text('V' + n, 'END' + n) + text('W' + n, 'FUORI'));
  });
  const data = '<sheetData>' + row(1, fields.join('')) + row(2, text('A2', 'Codice') + text('B2', 'Serie')) +
    rows.join('') + '</sheetData><pageSetup orientation="portrait" paperSize="11"/>';
  const definitions = area('Consegne!$A$1:$V$40') + titles('Consegne!$A:$B,Consegne!$1:$2');
  const result = await convert(page, await fixture({ data, definitions }));
  expect(result.pages.length).toBeGreaterThan(3);
  for (const p of result.pages) {
    expect(p).toMatchObject({ inside: true, width: 420, height: 595 });
    expect(p.text).toContain('Col1 Col2');
    expect(p.text).toContain('Codice Serie');
    expect(p.text).not.toContain('FUORI');
  }
  expect(result.pages.at(-1).text).toContain('END40');
});

test('Excel manual page breaks use sheet coordinates and keep print titles, hidden cells and print areas intact', async ({ page }) => {
  const definitions = area('Consegne!$A$1:$D$6') + titles('Consegne!$A:$A,Consegne!$1:$1');
  const data = '<cols><col min="3" max="3" hidden="1"/></cols><sheetData>' +
    Array.from({ length: 7 }, (_, i) => row(i + 1, [...'ABCDE'].map(col =>
      text(col + (i + 1), col + (i + 1), i ? 0 : 1)).join(''), i === 3 ? 'hidden="1"' : '')).join('') +
    '</sheetData><rowBreaks count="4" manualBreakCount="3"><brk id="2" max="16383"/>' +
    '<brk id="3" max="16383" man="1"/><brk id="4" max="16383" man="1"/><brk id="6" max="16383" man="1"/></rowBreaks>' +
    '<colBreaks count="1" manualBreakCount="1"><brk id="2" max="1048575" man="true"/></colBreaks>';
  const { pages } = await convert(page, await fixture({ data, definitions }));
  expect(pages.map(p => p.text.replace(/^.*Pagina \d+ /, ''))).toEqual([
    'A1 B1 A2 B2 A3 B3', 'A1 B1 A5 B5 A6 B6', 'A1 D1 A2 D2 A3 D3', 'A1 D1 A5 D5 A6 D6',
  ]);
  expect(pages.every(p => p.inside)).toBe(true);
  for (const p of pages) expect(p.pixel).toEqual([33,57,94,255]);
});

test('Excel warns on partial breaks, merged rows and fit-to-page instead of splitting or revealing cells', async ({ page }) => {
  const data = '<sheetData>' +
    row(1, text('A1', 'Unita') + text('B1', 'Primo')) +
    row(2, text('A2', 'COPERTA') + text('B2', 'Secondo')) +
    row(3, text('A3', 'Saldo') + text('B3', 'Terzo')) +
    row(4, text('A4', 'Fine')) + '</sheetData><mergeCells><mergeCell ref="A1:A2"/></mergeCells>' +
    '<rowBreaks count="3" manualBreakCount="3"><brk id="1" max="16383" man="1"/>' +
    '<brk id="2" max="0" man="1"/><brk id="3" max="16383" man="1"/></rowBreaks>';
  const { pages, warnings } = await convert(page, await fixture({ data }));
  expect(pages).toHaveLength(2);
  expect(pages[0].text).toContain('Unita Primo Secondo Saldo Terzo');
  expect(pages[1].text).toContain('Fine');
  expect(warnings.join(' ')).toContain('celle unite');
  expect(warnings.join(' ')).toContain('parte della tabella');
  const fitted = await convert(page, await fixture({ data: '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' + data }));
  expect(fitted.pages).toHaveLength(1);
  expect(fitted.pages[0].text).toContain('Unita Primo Secondo Saldo Terzo Fine');
  expect(fitted.warnings.join(' ')).toContain('adattamento');
});

test('visible sheets keep merged title, repeated headings, wrapped text, formatted numbers and cached values', async ({ page }) => {
  const calls = [];
  await page.context().route('https://example.invalid/**', route => { calls.push(route.request().url()); return route.abort(); });
  const rows = Array.from({ length: 60 }, (_, i) => {
    const n = i + 3;
    if (i === 1) return '<row r="4" hidden="1">' + text('A4', 'OMESSO') + '</row>';
    return '<row r="' + n + '"><c r="A' + n + '" s="3"><v>' + n + '</v></c>' +
      text('B' + n, i ? 'Articolo ' + n : 'Carta di due colori per il laboratorio del giovedì') +
      '<c r="C' + n + '" s="4"><v>45351</v></c><c r="D' + n + '" s="5"><v>0.1225</v></c>' +
      '<c r="E' + n + '" s="2"><f>WEBSERVICE("https://example.invalid/calcola")</f><v>1083.33</v></c>' +
      text('F' + n, 'OMESSO') + '</row>';
  });
  const data = '<cols><col min="1" max="5" width="17"/><col min="6" max="6" hidden="1"/></cols>' +
    '<sheetData><row r="1" ht="35"><c r="A1" s="1" t="s"><v>0</v></c></row><row r="2">' +
    ['Codice','Articolo','Data','Sconto','Netto'].map((value, i) => text('ABCDE'[i] + '2', value)).join('') +
    '</row>' + rows.join('') + '</sheetData><autoFilter ref="A2:E62"/><mergeCells><mergeCell ref="A1:E1"/></mergeCells>';
  const { pages, warnings, name } = await convert(page, await fixture({ data, summary: true }));
  expect(name).toBe('esempio.pdf');
  expect(pages.length).toBeGreaterThan(2);
  expect(pages.at(-1).text).toContain('Riepilogo finale');
  expect(pages[0].pixel).toEqual([33,57,94,255]);
  expect(pages[0].text).toContain('Ordini estivi');
  expect(pages[0].text).toContain('00003 Carta di due colori per il laboratorio del giovedì 29/02/2024 12,25% 1.083,33 €');
  expect(pages.at(-2).text).toContain('00062');
  expect(pages.every(p => p.inside && !p.links && !p.landscape)).toBe(true);
  for (const p of pages.slice(0, -1)) expect(p.text).toContain('Codice Articolo Data Sconto Netto');
  expect(pages.map(p => p.text).join('')).not.toMatch(/Privato|OMESSO|WEBSERVICE|example\.invalid/);
  expect(warnings.join(' ')).toContain('risultati salvati');
  expect(calls).toEqual([]);
});

test('round trip from a real PdfDelta XLSX export keeps its table and header colour', async ({ page }) => {
  const { pages, warnings } = await convert(page, null, 'landscape');
  expect(warnings).toEqual([]);
  expect(pages).toHaveLength(1);
  expect(pages[0]).toMatchObject({ landscape: true, inside: true, pixel: [40,59,85,255] });
  expect(pages[0].text).toContain('Pagina 7');
  expect(pages[0].text).toContain('0012 Carta e penne 29/02/2024 1.234,56 €');
});

test('1904 dates, missing formula results and wide column groups are reported without clipping', async ({ page }) => {
  const fields = Array.from({ length: 22 }, (_, i) => text(String.fromCharCode(65 + i) + '1', 'Parametro ' + (i + 1)));
  const data = '<sheetData><row r="1">' + fields.join('') + '</row>' +
    '<row r="2"><c r="A2" s="6"><v>0.5</v></c><c r="B2"><f>2+2</f></c>' +
    text('V2', 'Estremo') + '</row></sheetData><drawing/>';
  const input = await fixture({ data, from1904: true });
  for (const mode of ['auto','portrait']) {
    const { pages, warnings } = await convert(page, input, mode);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.every(p => p.inside && p.landscape === (mode === 'auto'))).toBe(true);
    expect(pages[0].text).toContain('01/01/1904 12:00 Non calcolato');
    expect(pages.at(-1).text).toContain('Estremo');
    for (const value of ['colonne', 'Grafici', 'senza risultato']) expect(warnings.join(' ')).toContain(value);
  }
});
