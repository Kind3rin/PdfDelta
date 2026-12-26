import { createOfficeDemo } from './demo.mjs';
import { convertOffice } from './office-export.mjs';

export async function officeExample(ext, signal) {
  const format = {
    docx: ['Proposta', 'wordprocessingml.document', 'editable'],
    xlsx: ['Calcolo', 'spreadsheetml.sheet', 'tables'],
    pptx: ['Presentazione', 'presentationml.presentation', 'editable'],
  }[ext];
  if (!format) throw new Error('Formato di esempio non disponibile.');
  const source = ext === 'pptx' ? await presentation() : await createOfficeDemo();
  const job = { signal, update() {}, step: async () => signal.throwIfAborted() };
  let { blob } = await convertOffice(source, ext, { mode: format[2] }, null, job);
  if (ext === 'xlsx') {
    const workbook = await window.JSZip.loadAsync(blob);
    const path = 'xl/workbook.xml';
    const xml = await workbook.file(path).async('string');
    workbook.file(path, xml.replace('name="Pagina 1"', 'name="Preventivo Forma"'));
    blob = await workbook.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }
  return new File([blob], format[0] + '-Forma.' + ext, {
    type: 'application/vnd.openxmlformats-officedocument.' + format[1],
  });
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
    } else {
      for (let j = 0; j < 6; j++) box(394 + j * 49, 0, 40, 100 + j * 48, [red, rose, paper][j % 3]);
    }
  });
  return new File([await doc.save()], 'Festival-Forma.pdf', { type: 'application/pdf' });
}
