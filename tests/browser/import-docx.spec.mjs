import { expect, test } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  await page.evaluate(async () => {
    const url = path => new URL(path, document.getElementById('entry').src).href;
    const { convertOffice } = await import(url('./office-import.mjs'));
    const { makeDocx } = await import(url('./office-docx.mjs'));
    const open = 'http://schemas.openxmlformats.org/';
    const w = open + 'wordprocessingml/2006/main', rel = open + 'officeDocument/2006/relationships';
    const image = async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 72;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#184DDF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      return new Uint8Array(await blob.arrayBuffer());
    };
    async function documentFile(content) {
      const zip = new JSZip();
      zip.file('[Content_Types].xml', '<Types xmlns="' + open + 'package/2006/content-types">' +
        '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      zip.file('_rels/.rels', '<Relationships xmlns="' + open + 'package/2006/relationships"><Relationship Id="main" Type="' +
        rel + '/officeDocument" Target="word/document.xml"/></Relationships>');
      zip.file('word/document.xml', '<w:document xmlns:w="' + w + '" xmlns:r="' + rel +
        '" xmlns:wp="' + open + 'drawingml/2006/wordprocessingDrawing" xmlns:a="' + open + 'drawingml/2006/main">' +
        '<w:body>' + content + '</w:body></w:document>');
      zip.file('word/styles.xml', '<w:styles xmlns:w="' + w + '">' +
        '<w:style w:type="paragraph" w:styleId="Base" w:default="1"><w:rPr><w:sz w:val="24"/></w:rPr></w:style>' +
        '<w:style w:type="paragraph" w:styleId="Titolo"><w:basedOn w:val="Base"/><w:pPr><w:jc w:val="center"/></w:pPr>' +
        '<w:rPr><w:b/><w:color w:val="CF0B17"/><w:sz w:val="42"/></w:rPr></w:style>' +
        '<w:style w:type="character" w:styleId="Nascosto"><w:rPr><w:vanish/></w:rPr></w:style></w:styles>');
      zip.file('word/numbering.xml', '<w:numbering xmlns:w="' + w + '">' +
        '<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="decimal"/>' +
        '<w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="7"><w:abstractNumId w:val="2"/></w:num></w:numbering>');
      zip.file('word/_rels/document.xml.rels', '<Relationships xmlns="' + open + 'package/2006/relationships">' +
        '<Relationship Id="local" Type="' + rel + '/image" Target="media/swatch.png"/>' +
        '<Relationship Id="external" Type="' + rel + '/image" TargetMode="External" Target="https://invalid.invalid/not-requested.png"/></Relationships>');
      zip.file('word/media/swatch.png', await image());
      return zip.generateAsync({ type: 'blob' });
    }
    async function inspect(blob) {
      const input = new File([blob], 'preventivo.docx');
      const { file, warnings } = await convertOffice(input, { orientation: 'auto', signal: new AbortController().signal });
      const pdf = pdfjsLib.getDocument({ data: await file.arrayBuffer(), owner: 'workspace' });
      const pages = [];
      try {
        const reader = await pdf.promise;
        for (let i = 1; i <= reader.numPages; i++) {
          const sheet = await reader.getPage(i);
          const viewport = sheet.getViewport({ scale: 1 });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext('2d');
          await sheet.render({ canvasContext: ctx, viewport }).promise;
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let blue = 0, red = 0, green = 0;
          for (let k = 0; k < pixels.length; k += 4) {
            if (pixels[k + 2] > pixels[k] + 120) blue++;
            if (pixels[k] > pixels[k + 1] + 120) red++;
            if (pixels[k + 1] > pixels[k] + 120) green++;
          }
          canvas.width = canvas.height = 0;
          const { items } = await sheet.getTextContent();
          const runs = items.filter(item => item.str.trim()).map(item => ({
            text: item.str.trim(), x: item.transform[4], y: item.transform[5], width: item.width, height: item.height,
            angle: Math.round(Math.atan2(item.transform[1], item.transform[0]) * 180 / Math.PI),
            font: sheet.commonObjs.has(item.fontName) ? sheet.commonObjs.get(item.fontName).name : '',
          }));
          const text = items.map(item => item.str).join(' ').replace(/\s+/g, ' ').trim();
          pages.push({ text, runs, blue, red, green, width: viewport.width, height: viewport.height });
        }
      } finally { await pdf.destroy(); }
      return { pages, warnings, name: file.name };
    }
    window.fixture = { inspect, image, documentFile, makeDocx };
  });
});

test('DOCX imports visible styles, lists, table cells and images without visiting remote URLs', async ({ page }) => {
  const external = [];
  page.on('request', request => { if (request.url().includes('invalid.invalid')) external.push(request.url()); });
  const result = await page.evaluate(async () => {
    const run = text => '<w:r><w:t>' + text + '</w:t></w:r>';
    const item = text => '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="7"/></w:numPr></w:pPr>' + run(text) + '</w:p>';
    const cell = text => '<w:tc><w:tcPr><w:shd w:fill="1AB850"/></w:tcPr><w:p>' + run(text) + '</w:p></w:tc>';
    const image = id => '<w:p><w:r><w:drawing><wp:inline><wp:extent cx="914400" cy="457200"/><a:graphic>' +
      '<a:graphicData><a:blip r:embed="' + id + '"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    return fixture.inspect(await fixture.documentFile(
      '<w:p><w:pPr><w:pStyle w:val="Titolo"/></w:pPr>' + run('Ordine stampa') + '</w:p>' +
      '<w:p><w:r><w:rPr><w:i/><w:u w:val="single"/></w:rPr><w:t>Caffè e tè</w:t></w:r>' +
      '<w:r><w:rPr><w:rStyle w:val="Nascosto"/></w:rPr><w:t>SEGRETO</w:t></w:r>' +
      '<w:r><w:rPr><w:webHidden/></w:rPr><w:t>INVISIBILE</w:t></w:r>' +
      '<w:del>' + run('REVISIONE') + '</w:del><w:moveFrom>' + run('VECCHIO') + '</w:moveFrom>' +
      '<w:ins>' + run(' approvato') + '</w:ins></w:p>' + item('Carta') + item('Stampa') +
      '<w:tbl><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="3200"/></w:tblGrid>' +
      '<w:tr>' + cell('Importo') + cell('123,40 €') + '</w:tr>' +
      '<w:tr><w:trPr><w:del/></w:trPr>' + cell('ELIMINATO') + '</w:tr></w:tbl>' +
      image('local') + image('external') +
      '<w:p><w:r><w:br w:type="page"/><w:t>Pagina finale</w:t></w:r></w:p>' +
      '<w:sectPr><w:pgSz w:w="8400" w:h="10800"/><w:pgMar w:left="600" w:top="560" w:right="600" w:bottom="540"/>' +
      '<w:headerReference r:id="header"/></w:sectPr>'));
  });
  expect(result.name).toBe('preventivo.pdf');
  expect(result.pages).toHaveLength(2);
  const [first, second] = result.pages;
  expect(first).toMatchObject({ width: 420, height: 540 });
  expect(first.text).toBe('Ordine stampa Caffè e tè approvato 3. Carta 4. Stampa Importo 123,40 €');
  expect(second.text).toBe('Pagina finale');
  const heading = first.runs[0];
  expect(heading.height).toBeCloseTo(21);
  expect(heading.font).toMatch(/bold/i);
  expect(heading.x + heading.width / 2).toBeCloseTo(210, 0);
  expect(first.runs[1].font).toMatch(/italic|oblique/i);
  expect(first.runs[1].x).toBeCloseTo(30);
  const columns = first.runs.slice(-2);
  expect(columns[0].y).toBeCloseTo(columns[1].y);
  expect(columns[1].x - columns[0].x).toBeCloseTo(200);
  expect(first.blue).toBeGreaterThan(2400);
  expect(first.red).toBeGreaterThan(80);
  expect(first.green).toBeGreaterThan(3500);
  expect(result.warnings.join(' ')).toMatch(/estern/i);
  expect(result.warnings.join(' ')).toMatch(/Intestazioni/);
  expect(external).toEqual([]);
});

test('DOCX wraps long paragraphs and paginates a table without losing or repeating rows', async ({ page }) => {
  const { pages } = await page.evaluate(async () => {
    const p = text => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
    const words = Array.from({ length: 130 }, (_, i) => 'Voce' + i).join(' ');
    const rows = Array.from({ length: 25 }, (_, i) => '<w:tr><w:tc>' + p('Riga' + i) +
      '</w:tc><w:tc>' + p(i === 3 ? 'Dettaglio '.repeat(70) + 'Fine' : 'Importo') + '</w:tc></w:tr>').join('');
    return fixture.inspect(await fixture.documentFile(p(words) + '<w:tbl><w:tblGrid><w:gridCol w:w="1300"/>' +
      '<w:gridCol w:w="3100"/></w:tblGrid>' + rows + '</w:tbl><w:sectPr><w:pgSz w:w="5200" w:h="4800"/>' +
      '<w:pgMar w:left="400" w:right="400" w:top="400" w:bottom="400"/></w:sectPr>'));
  });
  expect(pages.length).toBeGreaterThan(4);
  const text = pages.map(p => p.text).join(' ');
  expect(text.match(/Voce\d+/g)).toEqual(Array.from({ length: 130 }, (_, i) => 'Voce' + i));
  expect(text.match(/Riga\d+/g)).toEqual(Array.from({ length: 25 }, (_, i) => 'Riga' + i));
  expect(text.match(/Dettaglio/g)).toHaveLength(70);
  expect(text).toContain('Fine');
  expect(pages.every(p => p.runs.every(r => r.x >= 19 && r.x + r.width <= 241 && r.y >= 19 && r.y <= 221))).toBe(true);
});

test('Word repeats consecutive table headings with their fill, height and alignment on every page', async ({ page }) => {
  const { pages } = await page.evaluate(async () => {
    const p = text => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
    const cell = (text, align) => '<w:tc><w:tcPr><w:shd w:fill="1AB850"/><w:vAlign w:val="' + align +
      '"/></w:tcPr>' + p(text) + '</w:tc>';
    const head = (a, b) => '<w:tr><w:trPr><w:tblHeader/><w:trHeight w:val="800"/></w:trPr>' +
      cell(a, 'top') + cell(b, 'bottom') + '</w:tr>';
    const data = Array.from({ length: 10 }, (_, n) =>
      '<w:tr><w:trPr><w:tblHeader w:val="0"/><w:trHeight w:val="600"/></w:trPr>' +
      '<w:tc>' + p('Riga' + n) + '</w:tc><w:tc>' + p('Valore' + n) + '</w:tc></w:tr>').join('');
    return fixture.inspect(await fixture.documentFile(p('Nota').repeat(8) +
      '<w:tbl><w:tblGrid><w:gridCol w:w="2200"/><w:gridCol w:w="2200"/></w:tblGrid>' +
      head('Ordine', 'Stampa') + head('Codice', 'Prezzo') + data + '</w:tbl>' +
      '<w:sectPr><w:pgSz w:w="5200" w:h="4800"/><w:pgMar w:left="400" w:right="400" w:top="400" w:bottom="400"/></w:sectPr>'));
  });
  expect(pages).toHaveLength(4);
  expect(pages[0].text).toBe(Array(8).fill('Nota').join(' '));
  for (const p of pages.slice(1)) {
    expect(p.text).toMatch(/^Ordine Stampa Codice Prezzo Riga/);
    expect(p.green).toBeGreaterThan(15000);
    const [order, print, code] = p.runs;
    expect(order.y - print.y).toBeCloseTo(18.2, 1);
    expect(order.y - code.y).toBeCloseTo(40, 1);
    expect(p.runs.every(r => r.y >= 20 && r.y < 220)).toBe(true);
  }
  const all = pages.map(p => p.text).join(' ');
  expect(all.match(/Riga\d+/g)).toEqual(Array.from({ length: 10 }, (_, i) => 'Riga' + i));
  expect(all.match(/Valore\d+/g)).toEqual(Array.from({ length: 10 }, (_, i) => 'Valore' + i));
});

test('a Word row spanning several sheets keeps its column, without a page of headings alone', async ({ page }) => {
  const { pages } = await page.evaluate(async () => {
    const p = text => '<w:p><w:r><w:t>' + text + '</w:t></w:r></w:p>';
    const details = Array.from({ length: 28 }, (_, i) => p('Voce' + i)).join('');
    return fixture.inspect(await fixture.documentFile(
      '<w:tbl><w:tblGrid><w:gridCol w:w="1800"/><w:gridCol w:w="2600"/></w:tblGrid>' +
      '<w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc>' + p('Data') + '</w:tc><w:tc>' + p('Dettagli') + '</w:tc></w:tr>' +
      '<w:tr><w:trPr><w:gridBefore w:val="1"/></w:trPr><w:tc>' + details + '</w:tc></w:tr></w:tbl>' +
      '<w:sectPr><w:pgSz w:w="5200" w:h="4800"/><w:pgMar w:left="400" w:right="400" w:top="400" w:bottom="400"/></w:sectPr>'));
  });
  expect(pages).toHaveLength(3);
  for (const p of pages) {
    expect(p.text).toMatch(/^Data Dettagli Voce/);
    for (const run of p.runs.slice(1)) expect(run.x).toBeCloseTo(114);
  }
  expect(pages.map(p => p.text).join(' ').match(/Voce\d+/g)).toEqual(Array.from({ length: 28 }, (_, i) => 'Voce' + i));
});

test('a Word page break inherited in every table cell only starts the table on a fresh page', async ({ page }) => {
  const { pages } = await page.evaluate(async () => {
    const heading = label => '<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:pageBreakBefore/></w:pPr>' +
      '<w:r><w:t>' + label + '</w:t></w:r></w:p>';
    const row = (a, b) => '<w:tr><w:tc>' + heading(a) + '</w:tc><w:tc>' + heading(b) + '</w:tc></w:tr>';
    return fixture.inspect(await fixture.documentFile(
      heading('Progetto Forma') + '<w:tbl><w:tblGrid><w:gridCol w:w="4440"/><w:gridCol w:w="4440"/></w:tblGrid>' +
      row('Voce', 'Importo') + row('Carta', '120,00') + row('Stampa', '250,00') + '</w:tbl>' +
      heading('Materiali consegnati') + '<w:sectPr><w:pgSz w:w="10800" w:h="14400"/>' +
      '<w:pgMar w:left="960" w:right="960" w:top="1080" w:bottom="1080"/></w:sectPr>'));
  });
  expect(pages.map(p => p.text)).toEqual([
    'Progetto Forma', 'Voce Importo Carta 120,00 Stampa 250,00', 'Materiali consegnati',
  ]);
  expect(pages.every(p => p.width === 540 && p.height === 720)).toBe(true);
});

test('PdfDelta DOCX backgrounds and rotated text boxes restore the original sheets', async ({ page }) => {
  const { pages } = await page.evaluate(async () => {
    const bytes = await fixture.image();
    const image = { type: 'png', bytes };
    const run = { text: 'Totale 4.990,00 €', x: 30, y: 62, width: 144, height: 18, size: 18,
      font: 'Arial', bold: true, italic: false, angle: 0, color: 'FFFFFF' };
    const source = [{ width: 300, height: 480, image, runs: [run] },
      { width: 480, height: 300, image, runs: [{ ...run, text: 'Consegna', x: 230, y: 35, angle: 90 }] }];
    const blob = await fixture.makeDocx(source, { mode: 'editable', signal: new AbortController().signal, progress() {} });
    return fixture.inspect(blob);
  });
  expect(pages).toHaveLength(2);
  expect(pages[0]).toMatchObject({ width: 300, height: 480, text: 'Totale 4.990,00 €' });
  expect(pages[1]).toMatchObject({ width: 480, height: 300, text: 'Consegna' });
  expect(pages.every(p => p.blue > 140000)).toBe(true);
  const normal = pages[0].runs[0], rotated = pages[1].runs[0];
  expect(normal.x).toBeCloseTo(30, 1);
  expect(normal.width).toBeCloseTo(144, 1);
  expect(rotated.angle).toBe(-90);
  expect(rotated.y).toBeCloseTo(265, 1);
  expect(Math.abs(rotated.x - (230 - 18 * .718))).toBeLessThan(1.5);
});
