import { expect, test } from '@playwright/test';
import JSZip from '../../vendor/jszip.min.js';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
const base = 'http://schemas.openxmlformats.org/';
const rel = base + 'officeDocument/2006/relationships';
const ns = ' xmlns:w="' + base + 'wordprocessingml/2006/main" xmlns:r="' + rel +
  '" xmlns:wp="' + base + 'drawingml/2006/wordprocessingDrawing" xmlns:a="' + base + 'drawingml/2006/main"';
const p = (content, style = '') => '<w:p><w:pPr>' + style + '</w:pPr>' + content + '</w:p>';
const text = value => '<w:r><w:t>' + value + '</w:t></w:r>';
const simple = code => '<w:fldSimple w:instr="' + code + '"><w:r><w:t>999</w:t></w:r></w:fldSimple>';
const field = code => '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
  '<w:r><w:instrText> ' + code.slice(0, 2) + '</w:instrText></w:r><w:r><w:instrText>' + code.slice(2) + ' </w:instrText></w:r>' +
  '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' + text('999') + text(' OLD') +
  '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
const tab = '<w:r><w:tab/></w:r>';
const size = '<w:pgSz w:w="8400" w:h="10800"/>' +
  '<w:pgMar w:left="640" w:right="640" w:top="800" w:bottom="800" w:header="280" w:footer="300"/>';
const ref = (kind, id, type = 'default') => '<w:' + kind + 'Reference w:type="' + type + '" r:id="' + id + '"/>';
const sect = layout => '<w:sectPr>' + layout + size + '</w:sectPr>';
const next = '<w:pageBreakBefore/>';
const image = (id, hidden = '') => '<w:r><w:drawing><wp:inline><wp:extent cx="609600" cy="381000"/>' +
  '<wp:docPr id="1" name="Marchio" ' + hidden + '/><a:graphic><a:blip r:embed="' + id +
  '"/></a:graphic></wp:inline></w:drawing></w:r>';

async function convert(page, { body, parts, settings = '', styles = '' }) {
  const unexpected = [];
  const url = new URL(process.env.PDFDELTA_TEST_URL || site.origin);
  page.on('request', request => {
    const target = new URL(request.url());
    if (/^https?:$/.test(target.protocol) && (target.origin !== url.origin || request.method() !== 'GET')) {
      unexpected.push(target.href);
    }
  });
  await page.goto(url.href);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<Types xmlns="' + base + 'package/2006/content-types">' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file('word/document.xml', '<w:document' + ns + '><w:body>' + body + '</w:body></w:document>');
  zip.file('word/settings.xml', '<w:settings' + ns + '>' + settings + '</w:settings>');
  zip.file('word/styles.xml', '<w:styles' + ns + '>' + styles + '</w:styles>');
  const relationships = list => '<Relationships xmlns="' + base + 'package/2006/relationships">' + list + '</Relationships>';
  const img = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 75;
    const context = canvas.getContext('2d');
    context.fillStyle = '#e52919'; context.fillRect(0, 0, 120, 75);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  zip.file('word/media/logo.png', Buffer.from(img, 'base64'));
  let links = '<Relationship Id="remote" Type="' + rel + '/header" Target="https://invalid.invalid/header.xml" TargetMode="External"/>';
  for (const [id, content] of Object.entries(parts)) {
    const kind = id.startsWith('h') ? 'header' : 'footer';
    const root = kind === 'header' ? 'hdr' : 'ftr';
    zip.file('word/' + id + '.xml', '<w:' + root + ns + '>' + content + '</w:' + root + '>');
    links += '<Relationship Id="' + id + '" Type="' + rel + '/' + kind + '" Target="' + id + '.xml"/>';
    zip.file('word/_rels/' + id + '.xml.rels', relationships(
      '<Relationship Id="logo" Type="' + rel + '/image" Target="media/logo.png"/>' +
      '<Relationship Id="external" Type="' + rel + '/image" TargetMode="External" Target="https://invalid.invalid/photo.png"/>'));
  }
  zip.file('word/_rels/document.xml.rels', relationships(links));
  const result = await page.evaluate(async data => {
    const { convertOffice } = await import(new URL('office-import.mjs', document.querySelector('#entry').src).href);
    const input = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], 'Esempio.docx');
    const { file, warnings } = await convertOffice(input);
    const task = pdfjsLib.getDocument({ data: await file.arrayBuffer(), owner: 'workspace' });
    const pages = [];
    try {
      const reader = await task.promise;
      for (let i = 1; i <= reader.numPages; i++) {
        const sheet = await reader.getPage(i);
        const viewport = sheet.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width; canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let red = 0, redBottom = -1;
        for (let pixel = 0; pixel < rgba.length; pixel += 4) {
          if (rgba[pixel] > rgba[pixel + 1] + 120) {
            red++;
            redBottom = Math.floor(pixel / 4 / canvas.width);
          }
        }
        const runs = (await sheet.getTextContent()).items.filter(item => item.str.trim()).map(item => ({
          text: item.str.trim(), x: item.transform[4], y: viewport.height - item.transform[5],
          end: item.transform[4] + item.width, height: item.height,
        })).sort((a, b) => a.y - b.y || a.x - b.x);
        pages.push({ text: runs.map(item => item.text).join(' ').replace(/\s+/g, ' '), runs, red, redBottom });
        canvas.width = canvas.height = 0;
        sheet.cleanup();
      }
    } finally { await task.destroy(); }
    return { pages, warnings };
  }, await zip.generateAsync({ type: 'base64' }));
  expect(unexpected).toEqual([]);
  return result;
}

test('Word cover, inherited header logo and right-aligned page counters follow section boundaries', async ({ page }) => {
  const first = sect(ref('header', 'h1', 'first') + ref('header', 'h2') +
    ref('footer', 'f1', 'first') + ref('footer', 'f2') + '<w:titlePg/>');
  const last = sect(ref('footer', 'f3') + '<w:pgNumType w:start="7" w:fmt="upperRoman"/>');
  const { pages } = await convert(page, {
    body: p(text('Titolo')) + p(text('Progetto'), next + first) +
      p(text('Materiali')) + p(text('Consegna'), next) + last,
    parts: {
      h1: p(text('Copertina')), h2: p(image('logo') + text(' Studio Forma')),
      f1: p(text('Indice ') + simple('PAGE') + text(' di ') + simple('NUMPAGES')),
      f2: p(text('Pagina ') + field('PAGE') + text(' di ') + field('NUMPAGES'), '<w:jc w:val="right"/>'),
      f3: p(text('Allegato ') + simple('PAGE') + text(' su ') + field('SECTIONPAGES')),
    },
  });
  expect(pages.map(page => page.text)).toEqual([
    'Copertina Titolo Indice 1 di 4', 'Studio Forma Progetto Pagina 2 di 4',
    'Studio Forma Materiali Allegato VII su 2', 'Studio Forma Consegna Allegato VIII su 2',
  ]);
  expect(pages[0].red).toBe(0);
  for (const sheet of pages.slice(1)) {
    expect(sheet.red).toBeGreaterThan(1200);
    expect(sheet.redBottom).toBeLessThan(sheet.runs[1].y - sheet.runs[1].height);
  }
  expect(pages[1].runs.at(-1).end).toBeCloseTo(388, 0);
});

test('Word odd and even headers, invisible fields and a missing reference do not leak stale values or linked assets', async ({ page }) => {
  const s1 = sect(ref('header', 'hOdd') + ref('header', 'hEven', 'even') +
    ref('header', 'hUnused', 'first') + '<w:titlePg w:val="0"/>');
  const { pages, warnings } = await convert(page, {
    settings: '<w:evenAndOddHeaders/>',
    styles: '<w:style w:type="character" w:styleId="secret"><w:rPr><w:vanish/></w:rPr></w:style>',
    body: p(text('Uno')) + p(text('Due'), next + s1) + p(text('Tre')) + sect(ref('header', 'remote')),
    parts: {
      hOdd: p(text('Dispari') + tab + field('PAGE'), '<w:tabs><w:tab w:val="right" w:pos="7120"/></w:tabs>'),
      hEven: p(text('Pari') + image('external') + image('logo', 'hidden="true"') +
        '<w:r><w:rPr><w:rStyle w:val="secret"/></w:rPr><w:t>Segreto</w:t></w:r>' +
        '<w:del>' + text('Cancellato') + '</w:del><w:moveFrom>' + text('Vecchio') + '</w:moveFrom>' +
        '<w:fldSimple w:instr="PAGE"><w:r><w:rPr><w:vanish/></w:rPr><w:t>99</w:t></w:r></w:fldSimple>'),
      hUnused: p(image('logo') + text('Non visualizzare')),
    },
  });
  expect(pages.map(item => item.text)).toEqual(['Dispari 1 Uno', 'Pari Due', 'Tre']);
  expect(pages[0].runs[1].end).toBeCloseTo(388, 0);
  expect(pages.every(item => !item.red)).toBe(true);
  expect(warnings.join(' ')).toMatch(/estern/);
});

test('header and footer tables reserve space and page numbers track automatic page breaks', async ({ page }) => {
  const col = '<w:gridCol w:w="3560"/>';
  const table = (left, right) => '<w:tbl><w:tblGrid>' + col + col + '</w:tblGrid><w:tr>' +
    '<w:tc>' + p(left) + '</w:tc><w:tc>' + p(right, '<w:jc w:val="right"/>') + '</w:tc></w:tr></w:tbl>';
  const labels = Array.from({ length: 95 }, (_, i) => 'Riga-' + (i + 1));
  const { pages } = await convert(page, {
    body: labels.map(label => p(text(label))).join('') + sect(ref('header', 'h') + ref('footer', 'f')),
    parts: {
      h: table(image('logo'), text('Rapporto')),
      f: p(text('Riservato')) + table(text('Pagina'), field('PAGE') + text(' di ') + simple('NUMPAGES')),
    },
  });
  expect(pages.length).toBeGreaterThan(2);
  const found = [];
  for (const [index, sheet] of pages.entries()) {
    const body = sheet.runs.filter(run => run.text.startsWith('Riga-'));
    found.push(...body.map(run => run.text));
    expect(sheet.text).toContain('Rapporto');
    expect(sheet.text).toContain('Pagina ' + (index + 1) + ' di ' + pages.length);
    expect(sheet.redBottom).toBeLessThan(body[0].y - body[0].height);
    const footer = sheet.runs.find(run => run.text === 'Riservato');
    expect(body.at(-1).y).toBeLessThan(footer.y - footer.height);
  }
  expect(found).toEqual(labels);
});

test('a blank part breaks inheritance and a large header is omitted instead of obscuring the body', async ({ page }) => {
  const { pages, warnings } = await convert(page, {
    body: p(text('Uno'), sect(ref('header', 'h1') + ref('footer', 'f1'))) +
      p(text('Due'), sect(ref('header', 'hBlank'))) + p(text('Tre')) + sect(ref('header', 'hBig')),
    parts: {
      h1: p(text('Marchio')) + '<w:tbl><w:tr><w:trPr><w:hidden/></w:trPr><w:tc>' +
        p(text('Privato') + image('logo')) + '</w:tc></w:tr></w:tbl>',
      hBlank: p(''),
      hBig: p(text('Troppo alto')).repeat(70),
      f1: p(text('Foglio ') + '<w:r><w:pgNum/></w:r>' +
        '<w:fldSimple w:instr="DATE">' + text(' Maggio') + '</w:fldSimple>'),
    },
  });
  expect(pages.map(item => item.text)).toEqual([
    'Marchio Uno Foglio 1 Maggio', 'Due Foglio 2 Maggio', 'Tre Foglio 3 Maggio',
  ]);
  expect(pages.every(item => !item.red)).toBe(true);
  expect(warnings.join(' ')).toContain('troppo grandi');
});
