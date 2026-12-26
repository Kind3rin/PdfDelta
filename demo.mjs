// A real, selectable three-page proposal built entirely on this device.
export async function createDemo() {
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Studio Delta | Proposta di progetto');
  doc.setAuthor('PdfDelta');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.12, .12, .16), gray = rgb(.34, .35, .39), line = rgb(.83, .83, .84);
  const red = rgb(.93, .2, .19), pink = rgb(1, .9, .88), white = rgb(1, 1, 1);
  let page;
  const text = (value, x, top, size = 14, font = normal, color = ink) =>
    page.drawText(value, { x, y: 842 - top, size, font, color });
  const box = (x, y, width, height, color) =>
    page.drawRectangle({ x, y: 842 - y - height, width, height, color });
  const rule = y => box(44, y, 507, 1, line);
  const sheet = number => {
    page = doc.addPage([595, 842]);
    text('STUDIO  /  DELTA', 44, 56, 16, bold, red);
    text('IDENTITÀ VISIVA    /    2026', 413, 56, 11, bold);
    rule(78); rule(772);
    text('PROGETTO   /   FORMA', 44, 801, 11, bold);
    text('0' + number + '    /    03', 502, 801, 11, bold);
  };
  sheet(1);
  text('Proposta di progetto', 42, 170, 48, bold);
  text('Forma', 44, 217, 25, bold, red);
  text('Un sistema visivo per il festival del design.', 44, 247, 17, normal, gray);
  // Overlapping architectural arches. All shapes stay sharp at print resolution.
  box(44, 293, 507, 366, pink);
  for (let i = 0; i < 7; i++) {
    const radius = 145 - i * 18, x = 278 + i * 15, top = 462 + i * 16;
    const color = [red, pink, red, pink, red, pink, ink][i];
    page.drawCircle({ x, y: 842 - top, size: radius, color });
    box(x - radius, top, radius * 2, 659 - top, color);
  }
  text('Edizione pilota', 44, 711, 17, bold);
  text('Direzione artistica e applicazioni', 44, 734, 14, normal, gray);
  text('01.06.2026', 474, 711, 14, bold);
  sheet(2);
  text('Obiettivi e attività', 42, 163, 46, bold);
  text('Tre fasi per dare una voce al festival.', 44, 207, 18, normal, gray);
  const steps = [
    ['Ricerca', 'Raccogliamo riferimenti, materiali e obiettivi.', 'Definiamo il pubblico e il tono della comunicazione.'],
    ['Identità', 'Disegniamo il marchio e scegliamo colori e caratteri.', 'Proviamo il sistema su manifesti e schermi.'],
    ['Applicazioni', 'Prepariamo segnaletica, programma e formati social.', 'Consegniamo i file e una guida per il team.'],
  ];
  steps.forEach(([heading, a, b], i) => {
    const y = 257 + i * 157;
    rule(y);
    text('0' + (i + 1), 44, y + 53, 32, bold, red);
    text(heading, 142, y + 51, 24, bold);
    text(a, 142, y + 85, 15, normal, gray);
    text(b, 142, y + 109, 15, normal, gray);
  });
  sheet(3);
  text('Tempi e consegne', 42, 163, 46, bold);
  text('Sei settimane dal primo incontro alla pubblicazione.', 44, 207, 18, normal, gray);
  for (let i = 0; i < 6; i++) {
    text('S' + (i + 1), 221 + i * 56, 274, 12, bold, gray);
    box(204 + i * 56, 290, 1, 198, line);
  }
  steps.forEach(([heading], i) => {
    const y = 290 + i * 66;
    rule(y);
    text(heading, 44, y + 39, 16, bold);
    box(210 + i * 112, y + 16, 100, 34, i === 1 ? ink : red);
  });
  rule(488);
  box(44, 535, 507, 95, pink);
  text('Consegna finale', 64, 572, 19, bold);
  text('Marchio vettoriale, modelli per la stampa e guida in PDF.', 64, 602, 15);
  text('Firma per approvazione', 44, 679, 13, bold, gray);
  text('Data', 420, 679, 13, bold, gray);
  box(44, 741, 315, 1, gray);
  box(420, 741, 131, 1, gray);
  return new File([await doc.save()], 'Proposta-studio.pdf', { type: 'application/pdf' });
}

// The same source exercises text, graphics and columns in every Office export.
export async function createOfficeDemo(revised = false) {
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Studio Delta | Preventivo Forma');
  doc.setAuthor('PdfDelta');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  const ink = rgb(.12, .12, .16), muted = rgb(.35, .36, .41);
  const red = rgb(.88, .18, .16), pink = rgb(1, .9, .88);
  const text = (value, x, top, size = 14, font = normal, color = ink) =>
    page.drawText(value, { x, y: 842 - top, size, font, color });
  const box = (x, y, width, height, color) =>
    page.drawRectangle({ x, y: 842 - y - height, width, height, color });
  text('STUDIO  /  DELTA', 44, 58, 16, bold, red);
  text('FORMA    /    2026', 453, 58, 11, bold);
  box(44, 82, 507, 1, muted);
  text('Preventivo', 42, 159, 49, bold);
  text('Identità visiva per il festival Forma', 44, 199, 19, normal, muted);
  const rows = [
    ['Attività', 'Ore', 'Tariffa (€)', 'Importo (€)'],
    ['Ricerca e strategia', '12', '65,00', '780,00'],
    ['Identità visiva', '24', '80,00', '1.920,00'],
    ['Segnaletica', '16', '70,00', '1.120,00'],
    ['Stampa e affissioni', revised ? '12' : '10', '65,00', revised ? '780,00' : '650,00'],
    ['Formati digitali', '8', '65,00', '520,00'],
  ];
  rows.forEach((row, i) => {
    const top = 255 + i * 44;
    if (!i || i % 2 === 0) box(44, top, 507, 44, i ? rgb(.96, .96, .97) : pink);
    row.forEach((cell, j) => text(cell, [58, 263, 350, 454][j], top + 27, 14, i ? normal : bold));
  });
  text('Totale', 56, 561, 19, bold);
  text(revised ? '5.120,00 €' : '4.990,00 €', 424, 561, 22, bold, red);
  box(44, 614, 507, 120, ink);
  for (let i = 0; i < 5; i++) box(394 + i * 27, 694 - i * 13, 19, 40 + i * 13, i % 2 ? pink : red);
  text(revised ? 'Sette settimane' : 'Sei settimane', 64, 661, 23, bold, rgb(1, 1, 1));
  text('Dal primo incontro alla consegna.', 64, 692, 15, normal, pink);
  text('Documento di esempio', 44, 800, 12, normal, muted);
  return new File([await doc.save()], 'Preventivo-Forma.pdf', { type: 'application/pdf' });
}

// The batch example starts from the same three sheets as the workspace.
// Each standalone source has distinct, removable document properties.
export async function createDemoBatch() {
  const { PDFDocument } = window.PDFLib;
  const source = await PDFDocument.load(await (await createDemo()).arrayBuffer());
  const examples = [];
  for (const [index, title] of ['Proposta', 'Obiettivi', 'Consegne'].entries()) {
    const pdf = await PDFDocument.create();
    const [page] = await pdf.copyPages(source, [index]);
    pdf.addPage(page);
    pdf.setTitle(title);
    pdf.setAuthor('Studio Delta');
    examples.push(new File([await pdf.save()], title + '.pdf', { type: 'application/pdf' }));
  }
  return examples;
}
