import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(site.origin + '/privacy.html');
  await page.addScriptTag({ url: site.origin + '/vendor/pdf-lib.min.js' });
  await page.evaluate(async () => {
    const { analyzePage } = await import('./office-page.mjs');
    const { loadTask } = await import('./pdf-engine.mjs');
    window.analyzePage = analyzePage;
    window.withPdf = async (pdf, run) => {
      const task = loadTask({ data: await pdf.save() });
      try { return await run(await task.promise); }
      finally { await task.destroy(); }
    };
    window.pixels = async ({ bytes, type }) => {
      if (!(bytes instanceof Uint8Array)) throw Error('Missing image bytes');
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/' + type }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return ctx.getImageData(0, 0, canvas.width, canvas.height);
    };
  });
});

test('editable pages preserve graphics, extract coloured type and follow CropBox, Rotate and UserUnit', async ({ page }) => {
  const cases = await page.evaluate(async () => {
    const { PDFDocument, PDFName, PDFNumber, StandardFonts, degrees, rgb } = PDFLib;
    const pdf = await PDFDocument.create();
    const title = await pdf.embedFont(StandardFonts.TimesRomanBoldItalic);
    const body = await pdf.embedFont(StandardFonts.Helvetica);
    const mono = await pdf.embedFont(StandardFonts.CourierBold);
    for (const rotation of [0, 90, 180, 270]) {
      const sheet = pdf.addPage([400, 300]);
      sheet.setCropBox(36, 24, 320, 240);
      sheet.setRotation(degrees(rotation));
      // The same whole-page clipping convention used by browser print output.
      sheet.pushOperators(PDFLib.pushGraphicsState(), PDFLib.rectangle(0, 0, 400, 300), PDFLib.clip(), PDFLib.endPath());
      if (rotation === 270) sheet.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
      sheet.drawRectangle({ x: 46, y: 34, width: 40, height: 25, color: rgb(0, 1, 0) });
      sheet.drawText('SALDO', { x: 56, y: 200, font: title, size: 24, color: rgb(1, 0, 0) });
      sheet.drawText('Conto', { x: 70, y: 130, font: body, size: 20, color: rgb(0, 0, 1) });
      sheet.drawText('TOTALE', { x: 85, y: 80, font: mono, size: 14, color: rgb(0, 0, 0) });
      sheet.pushOperators(PDFLib.popGraphicsState());
    }
    async function inspect({ image, ...page }) {
      const { width, height, data } = await pixels(image);
      let red = 0, green = 0, blue = 0, black = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r > 200 && g < 70 && b < 70) red++;
        if (r < 70 && g > 200 && b < 70) green++;
        if (r < 70 && g < 70 && b > 200) blue++;
        if (r < 70 && g < 70 && b < 70) black++;
      }
      return { ...page, bitmap: { width, height, red, green, blue, black } };
    }
    return withPdf(pdf, async reader => {
      const results = [];
      for (let n = 1; n <= 4; n++) {
        const proxy = await reader.getPage(n);
        const editable = await inspect(await analyzePage(proxy, { number: n + 4 }));
        const visual = await inspect(await analyzePage(proxy, { mode: 'visual', scale: 1 }));
        results.push({ editable, visual });
      }
      return results;
    });
  });
  // PDF origin is bottom left. SALDO starts 20 pt from the left and 64 pt
  // below the crop top. Times Bold Italic has an ascent of 683/1000 em.
  const top = 64 - 24 * 0.683;
  const origins = [[20, top], [240 - top, 20], [300, 240 - top], [top, 300]];
  for (const [index, { editable, visual }] of cases.entries()) {
    const unit = index === 3 ? 2 : 1;
    const width = (index % 2 ? 240 : 320) * unit, height = (index % 2 ? 320 : 240) * unit;
    expect(editable, editable.warning).toMatchObject({
      number: index + 5, width, height,
      bitmap: { width: width * 2, height: height * 2, red: 0, blue: 0, black: 0 },
    });
    expect(editable.bitmap.green).toBeGreaterThan(3000);
    expect(editable.runs).toHaveLength(3);
    const [title, body, mono] = editable.runs;
    expect(title).toMatchObject({
      text: 'SALDO', size: 24 * unit, height: 24 * unit, angle: index * 90,
      font: 'Times New Roman', bold: true, italic: true, color: 'FF0000',
    });
    expect(title.x).toBeCloseTo(origins[index][0] * unit, 2);
    expect(title.y).toBeCloseTo(origins[index][1] * unit, 2);
    expect(title.width).toBeCloseTo(cases[0].editable.runs[0].width * unit, 2);
    expect(body).toMatchObject({ text: 'Conto', font: 'Arial', bold: false, italic: false, color: '0000FF' });
    expect(mono).toMatchObject({ text: 'TOTALE', font: 'Courier New', bold: true, italic: false, color: '000000' });
    expect(visual).toMatchObject({ width, height, runs: [], bitmap: { width, height } });
    for (const channel of ['green', 'red', 'blue', 'black']) expect(visual.bitmap[channel]).toBeGreaterThan(15);
  }
});

test('hidden OCR and overpainted text stay flat in editable mode, text mode reads OCR without rendering', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const lib = PDFLib;
    const pdf = await lib.PDFDocument.create();
    const font = await pdf.embedFont(lib.StandardFonts.Helvetica);
    const kinds = ['ocr', 'overpaint', 'white', 'transparent', 'clip', 'overlap'];
    for (const kind of kinds) {
      const sheet = pdf.addPage([340, 220]);
      sheet.drawText('Documento', { x: 40, y: 170, size: 24, font });
      if (kind === 'ocr') {
        const id = sheet.node.newFontDictionary(font.name, font.ref);
        sheet.pushOperators(lib.beginText(), lib.setFontAndSize(id, 20),
          lib.setTextRenderingMode(lib.TextRenderingMode.Invisible), lib.moveText(40, 100),
          lib.showText(font.encodeText('SCANSIONE')), lib.endText());
      } else {
        if (kind === 'clip') sheet.pushOperators(lib.pushGraphicsState(),
          lib.rectangle(0, 0, 75, 220), lib.clip(), lib.endPath());
        sheet.drawText('RISERVATO', {
          x: 40, y: 100, size: 20, font, opacity: kind === 'transparent' ? 0 : 1,
          color: ['white', 'overlap'].includes(kind) ? lib.rgb(1, 1, 1) : lib.rgb(0, 0, 0),
        });
        if (kind === 'clip') sheet.pushOperators(lib.popGraphicsState());
        if (kind === 'overlap') sheet.drawText('Pubblico', { x: 40, y: 100, size: 20, font });
        if (kind === 'overpaint') {
          // A partial cover still leaves ink at the start of the same word.
          sheet.drawRectangle({ x: 80, y: 90, width: 150, height: 40, color: lib.rgb(0, 0, 0) });
        }
      }
    }
    return withPdf(pdf, async reader => {
      const results = [];
      for (let n = 1; n <= kinds.length; n++) {
        const page = await reader.getPage(n);
        const visual = await analyzePage(page, { mode: 'visual' });
        const editable = await analyzePage(page, { mode: 'editable' });
        const expected = await pixels(visual.image), actual = await pixels(editable.image);
        page.render = () => { throw Error('Unexpected image render'); };
        const text = await analyzePage(page, { mode: 'text' });
        results.push({
          flat: editable.runs.length === 0 && !!editable.warning,
          same: actual.data.every((byte, i) => byte === expected.data[i]),
          extracted: text.runs.map(run => run.text), image: text.image,
        });
      }
      return results;
    });
  });
  for (const result of results) expect(result).toMatchObject({ flat: true, same: true, image: null });
  expect(results[0].extracted).toEqual(['Documento', 'SCANSIONE']);
});

test('font metadata arriving after text extraction keeps bold and italic in layout and reading modes', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const pdf = await PDFLib.PDFDocument.create();
    const font = await pdf.embedFont(PDFLib.StandardFonts.HelveticaBoldOblique);
    pdf.addPage([600, 400]).drawText('Caffè & tè', { x: 30, y: 300, size: 24, font });
    return withPdf(pdf, async reader => {
      const sheet = await reader.getPage(1);
      const results = [];
      for (const mode of ['text', 'editable']) {
        // Hide the real object from synchronous lookups until the callback
        // fires or the first render starts. Use the actual PDF.js font data.
        let available = false;
        const delayed = {
          userUnit: sheet.userUnit,
          getViewport: options => sheet.getViewport(options),
          getOperatorList: () => sheet.getOperatorList(),
          getTextContent: () => sheet.getTextContent(),
          get recordedBBoxes() { return sheet.recordedBBoxes; },
          render(options) {
            if (mode === 'text') throw Error('Unexpected render');
            available = true;
            return sheet.render(options);
          },
          commonObjs: {
            has: name => available && sheet.commonObjs.has(name),
            get(name, resolve) {
              if (!resolve) return sheet.commonObjs.get(name);
              sheet.commonObjs.get(name, value => setTimeout(() => {
                available = true;
                resolve(value);
              }, 50));
            },
          },
        };
        const result = await analyzePage(delayed, { number: 1, mode });
        results.push(result.runs[0]);
      }
      return results;
    });
  });
  for (const result of results) expect(result).toMatchObject({ text: 'Caffè & tè', bold: true, italic: true });
});

test('Office export can stop a pending PDF.js render', async ({ page }) => {
  const error = await page.evaluate(async () => {
    const pdf = await PDFLib.PDFDocument.create();
    pdf.addPage([300, 300]);
    return withPdf(pdf, async reader => {
      const sheet = await reader.getPage(1);
      const controller = new AbortController();
      const pending = analyzePage(sheet, { mode: 'visual', signal: controller.signal });
      controller.abort();
      return pending.then(() => 'completed', error => error.name);
    });
  });
  expect(error).toBe('AbortError');
});
