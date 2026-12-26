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

async function fixture({ data, from1904 = false, summary = false }) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="xml" ContentType="application/xml"/></Types>');
  zip.file('xl/workbook.xml', '<workbook xmlns="' + main + '" xmlns:r="' + office + '">' +
    '<workbookPr date1904="' + Number(from1904) + '"/><sheets>' +
    '<sheet name="Consegne" r:id="main" sheetId="1"/>' +
    '<sheet name="Privato" r:id="private" sheetId="2" state="veryHidden"/>' +
    (summary ? '<sheet name="Sintesi" r:id="last" sheetId="3"/>' : '') + '</sheets></workbook>');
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
    last: '<sheetData><row r="1">' + text('A1', 'Riepilogo finale') + '</row></sheetData>',
  })) zip.file('xl/worksheets/' + id + '.xml', '<worksheet xmlns="' + main + '">' + body + '</worksheet>');
  return zip.generateAsync({ type: 'base64', compression: 'DEFLATE' });
}

async function convert(page, contents, orientation = 'auto') {
  return page.evaluate(async ({ contents, orientation }) => {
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
    const { file, warnings } = await convertOffice(new File([input], 'esempio.xlsx'), { orientation, signal });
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
          landscape: viewport.width > viewport.height, inside: items.every(item => item.transform[4] >= 28 &&
            item.transform[4] + item.width <= viewport.width - 26 && item.transform[5] > 28) });
        canvas.width = canvas.height = 0;
        sheet.cleanup();
      }
    } finally { await task.destroy(); }
    return { name: file.name, pages, warnings };
  }, { contents, orientation });
}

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
