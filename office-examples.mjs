import { createOfficeDemo } from './demo.mjs';
import { convertOffice } from './office-export.mjs';

export async function officeExample(ext, signal) {
  const format = {
    docx: ['Proposta', 'wordprocessingml.document', 'editable'],
    xlsx: ['Calcolo', 'spreadsheetml.sheet', 'tables'],
    pptx: ['Presentazione', 'presentationml.presentation', 'editable'],
  }[ext];
  if (!format) throw new Error('Formato di esempio non disponibile.');
  const source = ext === 'pptx' ? await presentation() : await createOfficeDemo(false, { reserveFooter: ext === 'docx' });
  const job = { signal, update() {}, step: async () => signal.throwIfAborted() };
  const { blob } = await convertOffice(source, ext, { mode: format[2] }, null, job);
  const zip = await window.JSZip.loadAsync(blob);
  // Use native Office elements so each demo exercises its real import path.
  await ({ docx: footer, xlsx: printArea, pptx: chart })[ext](zip);
  const output = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return new File([output], format[0] + '-Forma.' + ext, {
    type: 'application/vnd.openxmlformats-officedocument.' + format[1],
  });
}

async function update(zip, path, transform) {
  zip.file(path, transform(await zip.file(path).async('string')));
}

async function link(zip, path, part, type, target, contentType) {
  await update(zip, '[Content_Types].xml', xml => xml.replace('</Types>',
    `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.${contentType}+xml"/></Types>`));
  await update(zip, path, xml => xml.replace('</Relationships>',
    `<Relationship Id="rDemo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`));
}

async function footer(zip) {
  await link(zip, 'word/_rels/document.xml.rels', 'word/footer1.xml', 'footer', 'footer1.xml', 'wordprocessingml.footer');
  await update(zip, 'word/document.xml', xml => xml
    // Restore the sheet height after exporting the 758 pt body. In Word
    // a full-page picture would be painted over the native footer.
    .replace('w:h="15160"', 'w:h="16840"')
    .replace('<w:sectPr>', '<w:sectPr><w:footerReference w:type="default" r:id="rDemo"/>')
    .replace('w:right="0" w:bottom="0"', 'w:right="880" w:bottom="1250"')
    .replace('w:footer="0"', 'w:footer="720"'));
  const run = text => `<w:r><w:rPr><w:b/><w:color w:val="353748"/><w:sz w:val="18"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const field = name => `<w:fldSimple w:instr="${name}">${run('1')}</w:fldSimple>`;
  zip.file('word/footer1.xml', `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="right"/></w:pPr>
    ${run('FORMA   /   Pagina ')}${field('PAGE')}${run(' di ')}${field('NUMPAGES')}</w:p></w:ftr>`);
}

async function printArea(zip) {
  await update(zip, 'xl/styles.xml', xml => xml.replaceAll('<sz val="11"/>', '<sz val="15"/>'));
  await update(zip, 'xl/workbook.xml', xml => xml
    .replace('name="Pagina 1"', 'name="Preventivo Forma"')
    .replace('</sheets>', `</sheets><definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'Preventivo Forma'!$A$1:$D$7</definedName></definedNames>`));
  await update(zip, 'xl/worksheets/sheet1.xml', xml => xml
    .replace('<dimension ref="A1:D7"', '<dimension ref="A1:D9"')
    .replace(/width="(\d+)" customWidth/g, (_, n) => 'width="' + Math.round(n * 1.35) + '" customWidth')
    .replace(/ht="\d+" customHeight/g, 'ht="34" customHeight')
    .replace('</sheetData>', '<row r="9"><c r="A9" t="inlineStr"><is><t>Nota interna</t></is></c>' +
      '<c r="B9" t="inlineStr"><is><t>Bozza</t></is></c></row></sheetData>'));
}

async function chart(zip) {
  const ns = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
  await link(zip, 'ppt/slides/_rels/slide2.xml.rels', 'ppt/charts/chart1.xml', 'chart', '../charts/chart1.xml', 'drawingml.chart');
  await update(zip, 'ppt/slides/slide2.xml', xml => xml.replace('</p:spTree>',
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="80" name="Ore"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
      <p:xfrm><a:off x="${360 * 12700}" y="${71 * 12700}"/><a:ext cx="${320 * 12700}" cy="${263 * 12700}"/></p:xfrm>
      <a:graphic><a:graphicData uri="${ns}"><c:chart xmlns:c="${ns}" r:id="rDemo"/></a:graphicData></a:graphic>
    </p:graphicFrame></p:spTree>`));
  const points = values => '<c:ptCount val="6"/>' + values.map((value, i) =>
    `<c:pt idx="${i}"><c:v>${value}</c:v></c:pt>`).join('');
  zip.file('ppt/charts/chart1.xml', `<c:chartSpace xmlns:c="${ns}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
    <c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Ore per settimana</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
    <c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>Ore</c:v></c:tx>
    <c:spPr><a:solidFill><a:srgbClr val="E32B2E"/></a:solidFill></c:spPr>
    <c:cat><c:strLit>${points(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'])}</c:strLit></c:cat>
    <c:val><c:numLit>${points([8, 14, 18, 14, 10, 6])}</c:numLit></c:val></c:ser>
    <c:dLbls><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/>
    <c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls><c:axId val="1"/><c:axId val="2"/></c:barChart>
    <c:catAx><c:axId val="1"/><c:scaling/><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:crossAx val="2"/></c:catAx>
    <c:valAx><c:axId val="2"/><c:scaling/><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:crossAx val="1"/></c:valAx>
    </c:plotArea></c:chart>
    <c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>`);
}

// A widescreen deck with a layered background and editable captions exercises
// the same writer and reader as a presentation brought in from disk.
async function presentation() {
  const { PDFDocument, rgb, StandardFonts } = window.PDFLib;
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const ink = rgb(.1, .1, .15), paper = rgb(1, .97, .94), red = rgb(.89, .17, .18), rose = rgb(1, .74, .69);
  const slides = [
    ['Festival Forma', 'Identità visiva', 'Tre giornate di grafica e cultura', paper, ink],
    ['Il programma', 'Sei settimane', 'Dalla prima bozza alla stampa', ink, paper],
  ];
  slides.forEach(([title, subtitle, line, background, color], i) => {
    const page = doc.addPage([720, 405]);
    function box(x, y, width, height, fill) { page.drawRectangle({ x, y, width, height, color: fill }); }
    function text(value, y, size, font = bold, fill = color) { page.drawText(value, { x: 40, y, font, size, color: fill }); }
    box(0, 0, 720, 405, background);
    text('STUDIO   /   DELTA', 356, 12, bold, i ? rose : red);
    text(title, 222, 42);
    text(subtitle, 173, 25);
    text(line, 135, 16, normal);
    text('2026       /       0' + (i + 1), 38, 12);
    if (!i) {
      for (const [j, fill] of [red, paper, rose, paper, ink].entries()) {
        const radius = 158 - j * 25;
        page.drawCircle({ x: 552, y: 205, size: radius, color: fill });
        box(552 - radius, 0, 2 * radius, 205, fill);
      }
    }
  });
  return new File([await doc.save()], 'Festival-Forma.pdf', { type: 'application/pdf' });
}
