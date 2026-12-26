import { expect, test } from '@playwright/test';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => {
  await new Promise(resolve => {
    site.server.close(resolve);
    site.server.closeAllConnections();
  });
});
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function fixture(variant) {
  const base = document.querySelector('#entry').src;
  const { makePptx } = await import(new URL('./office-pptx.mjs', base).href);
  const { convertOffice } = await import(new URL('./office-import.mjs', base).href);
  const ns = 'http://schemas.openxmlformats.org', r = `${ns}/officeDocument/2006/relationships`;
  const c = `${ns}/drawingml/2006/chart`, a = `${ns}/drawingml/2006/main`;
  const color = rgb => `<a:solidFill><a:srgbClr val="${rgb}"/></a:solidFill>`;
  const rich = text => `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${text}</a:t></a:r></a:p></c:rich></c:tx></c:title>`;
  const points = values => `<c:ptCount val="${values.length}"/>` + values.map((v, i) =>
    v === null ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).reverse().join('');
  const ref = (kind, values, field, code = '') => `<c:${kind}Ref><c:f>Riepilogo!${field}</c:f>` +
    `<c:${kind}Cache>${code}${points(values)}</c:${kind}Cache></c:${kind}Ref>`;
  const names = ['Nord', 'Centro', 'Sud', 'Isole'];
  const colors = ['145ABA', 'CA3C11', '309256', '8A36A4'];
  function series(kind, values, i) {
    const line = kind === 'lineChart', pie = kind === 'pieChart', pct = kind === 'barChart';
    const column = i ? 'C' : 'B', end = values.length + 1;
    const cat = ref('str', names.slice(0, values.length), `$A$2:$A$${end}`);
    const valuesXML = kind === 'lineChart' ? `<c:numLit>${points(values)}</c:numLit>` :
      ref('num', values, `$${column}$2:$${column}$${end}`, `<c:formatCode>${pct ? '0%' : 'General'}</c:formatCode>`);
    const ink = color(colors[i]);
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${ref('str', [i ? 'Budget' : 'Consuntivo'], `$${column}$1`)}</c:tx>` +
      `<c:spPr>${line ? `<a:ln w="25400">${ink}</a:ln>` : ink}</c:spPr>` +
      (pie ? values.map((v, j) => `<c:dPt><c:idx val="${j}"/>${j ? '<c:spPr>' + color(colors[j]) + '</c:spPr>' : ''}</c:dPt>`).join('') : '') +
      (line ? '<c:dLbls><c:showVal val="1"/></c:dLbls>' : '') +
      `<c:cat>${cat}</c:cat><c:val>${valuesXML}</c:val></c:ser>`;
  }
  function chart(title, kind, data, horizontal = false) {
    const pie = kind === 'pieChart', line = kind === 'lineChart';
    const props = pie ? '<c:varyColors val="1"/>' : line ? '<c:grouping val="standard"/>' :
      `<c:barDir val="${horizontal ? 'bar' : 'col'}"/><c:grouping val="clustered"/>`;
    const axis = (key, id, cross, pos) => `<c:${key}><c:axId val="${id}"/><c:scaling><c:orientation val="minMax"/></c:scaling>` +
      `<c:axPos val="${pos}"/><c:crossAx val="${cross}"/></c:${key}>`;
    const axes = axis('catAx', 1, 2, horizontal ? 'l' : 'b') + axis('valAx', 2, 1, horizontal ? 'b' : 'l');
    const options = pie ? '<c:dLbls><c:showPercent val="1"/></c:dLbls><c:firstSliceAng val="0"/>' : '<c:axId val="1"/><c:axId val="2"/>';
    return `<c:chartSpace xmlns:c="${c}" xmlns:a="${a}" xmlns:r="${r}"><c:lang val="it-IT"/><c:chart>${rich(title)}<c:plotArea><c:layout/>` +
      `<c:${kind}>${props}${data.map((v, i) => series(kind, v, i)).join('')}${options}</c:${kind}>${pie ? '' : axes}</c:plotArea>` +
      '<c:legend><c:legendPos val="b"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>' +
      '<c:externalData r:id="rIdWorkbook"><c:autoUpdate val="1"/></c:externalData></c:chartSpace>';
  }
  const column = chart('Margine per area', 'barChart', [[.2, -.1, .4, 0], [.1, .3, .2, .2]]);
  let charts = [
    column,
    chart('Andamento ordini', 'lineChart', [[31, 11, null, 40]]),
    chart('Utilizzo capacità', 'barChart', [[.2, .4, .1, .3]], true),
    chart('Ripartizione ricavi', 'pieChart', [[25, 50, 25]]),
  ];
  if (variant === 'errors') charts = [
    column.replace('clustered', 'stacked'),
    column.replace(/<c:numCache>.*?<\/c:numCache>/g, ''),
    column.replace('val="4"', 'val="9999999"'),
    column.replace('idx="3"', 'idx="1"'),
    charts[3].replace('<c:v>50</c:v>', '<c:v>-50</c:v>'),
    column.replace('</c:plotArea>', '<c:lineChart/></c:plotArea>'),
    column.replace('minMax', 'maxMin').replace('<c:valAx>', '<c:valAx><c:scaling><c:logBase val="10"/></c:scaling>'),
  ];
  const image = { type: 'png', bytes: new Uint8Array([0]) };
  const blank = await makePptx(charts.map(() => ({ width: 720, height: 405, image,
    runs: variant === 'errors' ? [{ text: 'Intestazione', x: 65, y: 8, size: 12, width: 76 }] : [] })));
  const zip = await JSZip.loadAsync(blank);
  const replace = async (name, pattern, result) => zip.file(name, (await zip.file(name).async('string')).replace(pattern, result));
  for (const [j, content] of charts.entries()) {
    const i = j + 1;
    const frame = '<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr name="Vendite" id="2"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="762000" y="381000"/><a:ext cx="7620000" cy="4318000"/></p:xfrm>' +
      `<a:graphic><a:graphicData uri="${c}"><c:chart xmlns:c="${c}" r:id="rId2"/></a:graphicData></a:graphic></p:graphicFrame>`;
    await replace(`ppt/slides/slide${i}.xml`, /<p:pic>.*?<\/p:pic>/, frame);
    await replace(`ppt/slides/_rels/slide${i}.xml.rels`, /<Relationship Id="rId2"[^>]+\/>/,
      `<Relationship Id="rId2" Type="${r}/chart" Target="../charts/chart${i}.xml"/>`);
    await replace('[Content_Types].xml', '</Types>',
      `<Override PartName="/ppt/charts/chart${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
    zip.remove(`ppt/media/image${i}.png`);
    zip.file(`ppt/charts/chart${i}.xml`, content);
    const target = j % 2 ? 'TargetMode="External" Target="https://outside.invalid/import.xlsx"' : 'Target="../embeddings/import.xlsx"';
    zip.file(`ppt/charts/_rels/chart${i}.xml.rels`, `<Relationships xmlns="${ns}/package/2006/relationships">` +
      `<Relationship Id="rIdWorkbook" Type="${r}/package" ${target}/></Relationships>`);
  }
  zip.file('ppt/embeddings/import.xlsx', 'NEVER_READ_THIS_WORKBOOK');
  const input = new File([await zip.generateAsync({ type: 'blob' })], 'Vendite.pptx');
  // Watch actual decompression, including attempts on the chart relationship files.
  const accessed = [];
  const proto = Object.getPrototypeOf(zip.file('ppt/presentation.xml'));
  const original = proto.internalStream;
  proto.internalStream = function (...args) {
    if (/^ppt\/(charts\/_rels|embeddings)\//.test(this.name)) accessed.push(this.name);
    return original.apply(this, args);
  };
  try {
    const { file, warnings } = await convertOffice(input);
    const task = window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
    const slides = [];
    try {
      const pdf = await task.promise;
      for (let i = 1; i <= pdf.numPages; i++) {
        const sheet = await pdf.getPage(i);
        const items = (await sheet.getTextContent()).items.filter(item => item.str.trim());
        const viewport = sheet.getViewport({ scale: 1 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const matches = (x, y, color) => {
          const index = (x + canvas.width * y) * 4;
          return [0, 1, 2].every(k => Math.abs(data[index + k] - parseInt(color.slice(2 * k, 2 * k + 2), 16)) < 8);
        };
        const counts = colors.slice(0, 3).map(color => {
          let n = 0;
          for (let y = 40; y < 328; y++) for (let x = 70; x < 650; x++) if (matches(x, y, color)) n++;
          return n;
        });
        const ops = (await sheet.getOperatorList()).fnArray, keys = pdfjsLib.OPS;
        const images = ops.filter(n => n === keys.paintImageXObject || n === keys.paintInlineImageXObject).length;
        slides.push({ text: items.map(p => p.str).join(' '), images, counts,
          vectors: ops.filter(n => n === keys.constructPath).length,
          inside: items.every(p => p.transform[4] >= 60 && p.transform[4] + p.width <= 661 && p.transform[5] > 35 && p.transform[5] <= 375),
          series: [171, 288, 410, 540].map(x => {
            const rows = [];
            for (let y = 80; y < 320; y++) if (matches(x, y, colors[0])) rows.push(y);
            return rows;
          }) });
      }
    } finally { await task.destroy(); }
    return { slides, warnings, accessed };
  } finally { proto.internalStream = original; }
}

async function inspect(page, variant) {
  const calls = [];
  await page.route('https://outside.invalid/**', route => {
    calls.push(route.request().url());
    return route.abort();
  });
  const result = await page.evaluate(fixture, variant);
  expect(calls).toEqual([]);
  expect(result.accessed).toEqual([]);
  return result;
}

test('cached chart data become vector columns, lines with gaps, horizontal bars and pie slices', async ({ page }) => {
  const { slides, warnings } = await inspect(page, 'charts');
  expect(slides).toHaveLength(4);
  expect(warnings.join(' ')).toMatch(/dati salvati/i);
  expect(warnings.join(' ')).toMatch(/lasciati vuoti/i);
  const [col, line, bar, pie] = slides;
  for (const slide of slides) {
    expect(slide.images).toBe(0);
    expect(slide.vectors).toBeGreaterThan(6);
    expect(slide.inside).toBe(true);
    for (const name of ['Nord', 'Centro', 'Sud']) expect(slide.text).toContain(name);
  }
  expect(col.text).toContain('Margine per area');
  expect(col.text).toContain('Consuntivo');
  expect(col.text).toContain('Budget');
  expect(col.text).toContain('-20%');
  expect(col.counts[0]).toBeGreaterThan(8000);
  expect(col.counts[1]).toBeGreaterThan(8000);
  // Positive 20%, negative 10%, positive 40%, zero. The first and third
  // columns end on the same baseline above the second column.
  const [a, b, c, zero] = col.series;
  expect(a.length).toBeGreaterThan(55);
  expect(b.length).toBeGreaterThan(25);
  expect(c.length / a.length).toBeCloseTo(2, 1);
  expect(Math.abs(a.at(-1) - c.at(-1))).toBeLessThan(3);
  expect(b[0]).toBeGreaterThan(a.at(-1));
  expect(zero).toHaveLength(0);
  expect(line.text).toContain('Andamento ordini');
  expect(line.text).toContain('31');
  expect(line.text).toContain('11');
  expect(line.counts[0]).toBeGreaterThan(200);
  expect(line.series[1].length).toBeGreaterThan(0);
  expect(line.series[2]).toHaveLength(0);
  expect(bar.text).toContain('Utilizzo capacità');
  expect(bar.counts[0]).toBeGreaterThan(32000);
  expect(bar.series[0].length / bar.series[3].length).toBeCloseTo(4, 0);
  expect(pie.text).toContain('Ripartizione ricavi');
  expect(pie.text).toMatch(/Nord\s+25%.*Centro\s+50%.*Sud\s+25%/);
  expect(pie.counts[0]).toBeGreaterThan(12000);
  expect(pie.counts[1] / pie.counts[0]).toBeGreaterThan(1.7);
  expect(pie.counts[2] / pie.counts[0]).toBeCloseTo(1, 1);
});

test('unsupported, missing, inconsistent and unbounded charts leave slide text in place', async ({ page }) => {
  const { slides, warnings } = await inspect(page, 'errors');
  expect(slides).toHaveLength(7);
  const messages = warnings.join(' ');
  for (const issue of [/affiancate/, /dati salvati insufficienti|dati salvati sufficienti/, /240 valori/, /categorie incoerenti/,
    /totale positivo/, /logaritmici/]) expect(messages).toMatch(issue);
  for (const slide of slides) {
    expect(slide.text).toBe('Intestazione');
    expect(slide.counts).toEqual([0, 0, 0]);
  }
});

test('chart drawing honours cancellation while plotting a series', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { drawChart } = await import(new URL('./import-pptx-chart.mjs', document.querySelector('#entry').src).href);
    const doc = await PDFLib.PDFDocument.create();
    const font = doc.embedStandardFont(PDFLib.StandardFonts.Helvetica);
    const chart = '<chartSpace><chart><plotArea><lineChart><ser><val><numLit>' +
      Array.from({ length: 40 }, (_, i) => '<pt idx="' + i + '"><v>' + i + '</v></pt>').join('') +
      '</numLit></val></ser></lineChart></plotArea></chart></chartSpace>';
    const controller = new AbortController();
    const { signal } = controller;
    let count = 0;
    const ctx = {
      signal, page: doc.addPage(), charts: { count: 0 }, colors: { accent1: '007788' }, font: () => font,
      xml: async () => new DOMParser().parseFromString(chart, 'application/xml'), clean: x => x ?? '',
      consume() {}, warn() {}, async step() {
        if (++count === 10) controller.abort();
        signal.throwIfAborted();
      },
    };
    try { await drawChart(ctx, 'ppt/charts/chart1.xml', 10, 10, 500, 300, () => undefined); }
    catch (error) { return [error.name, count]; }
  });
  expect(result).toEqual(['AbortError', 10]);
});
