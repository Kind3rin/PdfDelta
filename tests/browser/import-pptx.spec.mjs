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

async function convert(page, variant) {
  const requests = [];
  await page.route('https://outside.invalid/**', route => {
    requests.push(route.request().url());
    return route.abort();
  });
  const result = await page.evaluate(async variant => {
    const base = document.querySelector('#entry').src;
    const { convertOffice } = await import(new URL('./office-import.mjs', base).href);
    const { makePptx } = await import(new URL('./office-pptx.mjs', base).href);
    const mode = variant === 'visual' ? 'visual' : 'editable';
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#cf1304';
    ctx.fillRect(0, 0, 80, 80);
    const image = { type: 'png', bytes: new Uint8Array(await (await new Promise(r => canvas.toBlob(r))).arrayBuffer()) };
    ctx.font = 'italic bold 100px Arial';
    const run = text => ({ text, x: 90, y: 30, size: 24, height: 24, width: ctx.measureText(text).width * .24,
      color: '132881', bold: true, italic: true, font: 'Arial' });
    const mixed = variant === 'layers';
    const pages = [{ width: 480, height: 270, image, runs: [
      run('Caffè e tè'), { ...run('Ruotato'), x: 410, y: 70, angle: 90 },
    ] }, { width: 270, height: 480, image, runs: [run('Seconda')] }];
    if (mixed) pages.push(pages[0]);
    let blob = await makePptx(pages, { mode });
    if (mixed) {
      // Reorder slide references. A directory scan would include slide 2 and
      // output the visible slides in the wrong order.
      const zip = await JSZip.loadAsync(blob);
      const replace = async (name, pattern, value) => zip.file(name, (await zip.file(name).async('string')).replace(pattern, value));
      await replace('ppt/presentation.xml', /<p:sldIdLst>.*?<\/p:sldIdLst>/,
        '<p:sldIdLst><p:sldId id="258" r:id="rId4"/><p:sldId id="257" r:id="rId3"/><p:sldId id="256" r:id="rId2"/></p:sldIdLst>');
      await replace('ppt/slides/slide2.xml', '<p:sld ', '<p:sld show="0" ');
      const box = (x, y, w, h) => `<a:off x="${x * 12700}" y="${y * 12700}"/><a:ext cx="${w * 12700}" cy="${h * 12700}"/>`;
      const title = '<p:nvSpPr><p:cNvPr name="Titolo" id="3"/><p:cNvSpPr/><p:nvPr><p:ph type="title" idx="4"/></p:nvPr></p:nvSpPr>';
      await replace('ppt/slideMasters/slideMaster1.xml', 'val="FFFFFF"', 'val="F0F7FD"');
      await replace('ppt/slideMasters/slideMaster1.xml', '</p:spTree>',
        `<p:sp><p:spPr><a:xfrm>${box(0, 0, 40, 270)}</a:xfrm><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></p:spPr></p:sp></p:spTree>`);
      await replace('ppt/slideLayouts/slideLayout1.xml', '</p:spTree>',
        `<p:sp>${title}<p:spPr><a:xfrm>${box(45, 10, 410, 46)}</a:xfrm></p:spPr><p:txBody><a:bodyPr/><a:lstStyle>` +
        '<a:lvl1pPr><a:defRPr sz="2400" b="1"><a:solidFill><a:schemeClr val="accent2"/></a:solidFill><a:latin typeface="Aptos Display"/></a:defRPr></a:lvl1pPr>' +
        '</a:lstStyle><a:p><a:r><a:t>Non stampare il segnaposto</a:t></a:r></a:p></p:txBody></p:sp></p:spTree>');
      const row = values => '<a:tr h="508000">' + values.map(value =>
        `<a:tc><a:txBody><a:bodyPr/><a:p><a:r><a:t>${value}</a:t></a:r></a:p></a:txBody><a:tcPr/></a:tc>`).join('') + '</a:tr>';
      await replace('ppt/slides/slide3.xml', /<p:spTree>.*?<\/p:spTree>/,
        `<p:spTree><p:sp>${title}<p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:t>Bilancio</a:t></a:r></a:p></p:txBody></p:sp>` +
        `<p:graphicFrame><p:xfrm>${box(60, 66, 340, 80)}</p:xfrm><a:graphic><a:graphicData><a:tbl>` +
        '<a:tblGrid><a:gridCol w="2159000"/><a:gridCol w="2159000"/></a:tblGrid>' + row(['Voce', 'Ore']) + row(['Analisi', '20']) +
        '</a:tbl></a:graphicData></a:graphic></p:graphicFrame>' +
        `<p:grpSp><p:grpSpPr><a:xfrm>${box(100, 180, 120, 60)}<a:chOff x="254000" y="254000"/>` +
        '<a:chExt cx="762000" cy="381000"/></a:xfrm></p:grpSpPr>' +
        `<p:sp><p:spPr><a:xfrm>${box(20, 20, 60, 30)}</a:xfrm><a:prstGeom prst="ellipse"/>` +
        '<a:solidFill><a:srgbClr val="11BA55"/></a:solidFill></p:spPr></p:sp></p:grpSp>' +
        `<p:graphicFrame><p:xfrm>${box(250, 160, 80, 80)}</p:xfrm><a:graphic><a:graphicData><a:chart/></a:graphicData></a:graphic></p:graphicFrame>` +
        `<p:pic><p:blipFill><a:blip r:link="web"/></p:blipFill><p:spPr><a:xfrm>${box(350, 160, 80, 80)}</a:xfrm></p:spPr></p:pic>` +
        '</p:spTree>');
      await replace('ppt/slides/slide3.xml', '</p:sld>', '<p:timing/></p:sld>');
      await replace('ppt/slides/_rels/slide3.xml.rels', '</Relationships>',
        '<Relationship Id="web" Type="test/image" TargetMode="External" Target="https://outside.invalid/secret.png"/>' +
        '<Relationship Id="notes" Type="test/notesSlide" Target="../notesSlides/notesSlide3.xml"/></Relationships>');
      zip.file('ppt/notesSlides/notesSlide3.xml', '<note>Note del relatore</note>');
      blob = await zip.generateAsync({ type: 'blob' });
    }
    const input = new File([blob], 'Sintesi.pptx');
    const { file, warnings } = await convertOffice(input, { orientation: 'auto' });
    const data = new Uint8Array(await file.arrayBuffer());
    const task = window.pdfjsLib.getDocument({ data, owner: 'workspace' });
    const slides = [];
    try {
      const pdf = await task.promise;
      for (let i = 1; i <= pdf.numPages; i++) {
        const sheet = await pdf.getPage(i);
        const viewport = sheet.getViewport({ scale: 1 });
        // Use the same clean per-page drawing surface as the Office preview.
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        await sheet.render({ canvasContext: ctx, viewport }).promise;
        // Compare all probes against one consistent read of the rendered sheet.
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const pixel = (x, y) => {
          const index = 4 * (y * frame.width + x);
          return Array.from(frame.data.subarray(index, index + 3));
        };
        const filledCells = [[67, 74], [237, 74], [67, 114], [237, 114]].map(([x, y]) => {
          for (let row = y; row < y + 22; row++) {
            for (let col = x; col < x + 64; col++) {
              if (pixel(col, row).every(c => c < 120)) return true;
            }
          }
          return false;
        });
        if (mixed && i === 1 && (!filledCells.every(Boolean) || pixel(160, 210)[1] !== 186 || pixel(174, 4)[1] !== 247)) {
          const list = await sheet.getOperatorList();
          const transforms = list.argsArray.filter((_, n) => list.fnArray[n] === window.pdfjsLib.OPS.transform);
          return { mismatch: canvas.toDataURL(), pdf: await new Promise(resolve => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(file);
          }), transforms };
        }
        const items = (await sheet.getTextContent()).items.filter(item => item.str.trim());
        const text = items.map(item => item.str).join(' ');
        const angle = items.find(item => item.str.includes('Ruotato'))?.transform;
        const title = items.find(item => item.str.includes('Bilancio'))?.transform;
        const header = ctx.getImageData(45, 10, 410, 46).data;
        slides.push({ text, angle, title, size: [viewport.width, viewport.height], corner: pixel(8, 8),
          inside: pixel(160, 210), outside: pixel(102, 182), strip: pixel(174, 4), background: pixel(445, 247),
          titleColor: header.some((channel, index) => index % 4 === 2 && channel > 210 && header[index - 2] < 100),
          annotations: (await sheet.getAnnotations()).length });
      }
    } finally { await task.destroy(); }
    return { slides, name: file.name, warnings };
  }, variant);
  expect(requests).toEqual([]);
  if (result.mismatch) {
    for (const [name, data, contentType] of [['slide.png', result.mismatch, 'image/png'], ['slide.pdf', result.pdf, 'application/pdf']]) {
      await test.info().attach(name, { contentType, body: Buffer.from(data.split(',')[1], 'base64') });
    }
    throw Error('Posizione tabella o ellisse non valida. Trasformazioni ' + JSON.stringify(result.transforms));
  }
  expect(result.name).toBe('Sintesi.pdf');
  expect(result.slides).toHaveLength(2);
  for (const slide of result.slides) {
    expect(slide.size).toEqual([480, 270]);
    expect(slide.annotations).toBe(0);
  }
  return result;
}

test('editable PdfDelta slide text and 90 degree rotation survive a round trip', async ({ page }) => {
  const { slides } = await convert(page, 'editable');
  expect(slides[0].text).toContain('Caffè e tè');
  expect(slides[0].text).toContain('Ruotato');
  expect(slides[0].angle[0]).toBeCloseTo(0);
  expect(slides[0].angle[1]).toBeCloseTo(-24);
  expect(slides[1].text).toContain('Seconda');
  expect(slides[0].corner).toEqual([207, 19, 4]);
  expect(slides[1].corner).toEqual([255, 255, 255]);
  expect(slides[1].strip).toEqual([207, 19, 4]);
});

test('visual PdfDelta slides retain the positioned image without inventing text', async ({ page }) => {
  const { slides } = await convert(page, 'visual');
  expect(slides.map(s => s.text)).toEqual(['', '']);
  expect(slides[0].corner).toEqual([207, 19, 4]);
  expect(slides[1].strip).toEqual([207, 19, 4]);
});

test('slide order, theme, master, layout, nested shapes, tables, hidden slides and external media', async ({ page }) => {
  const { slides, warnings } = await convert(page, 'layers');
  const [first, second] = slides;
  expect(first.text).toBe('Bilancio Voce Ore Analisi 20');
  expect(first.title[3]).toBeCloseTo(24);
  expect(first.title[4]).toBeCloseTo(52.2);
  expect(first.titleColor).toBe(true);
  expect(second.text).toContain('Caffè e tè');
  expect(first.corner).toEqual([222, 46, 50]);
  expect(first.background).toEqual([240, 247, 253]);
  expect(first.inside).toEqual([17, 186, 85]);
  expect(first.outside).toEqual(first.background);
  expect(first.strip).toEqual(first.background);
  expect(warnings.join(' ')).toMatch(/nascoste/i);
  expect(warnings.join(' ')).toMatch(/esterne/i);
  expect(warnings.join(' ')).toMatch(/animazioni/i);
  expect(warnings.join(' ')).toMatch(/grafici/i);
});
