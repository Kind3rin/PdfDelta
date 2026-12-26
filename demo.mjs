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
export async function createOfficeDemo(revised = false, { reserveFooter = false } = {}) {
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
  if (reserveFooter) page.setCropBox(0, 84, 595, 758);
  else text('Documento di esempio', 44, 800, 12, normal, muted);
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

// The cover text is native, while each receipt is a separate raster image.
// The example can only be searched in full after adding the OCR layer.
export async function createMixedDemo() {
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Nota spese | Studio Laguna');
  doc.setAuthor('PdfDelta');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.12, .14, .2), teal = rgb(.04, .42, .37);
  const canvas = document.createElement('canvas');
  canvas.width = 942;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  const receipts = [
    ['Cartoleria Rialto', 'Venezia', '12 aprile', '3817', [['Carta naturale', '36,00'], ['Quaderni', '18,50'], ['Matite', '8,00']], '62,50'],
    ['Tipografia Aurora', 'Treviso', '14 aprile', '4502', [['Cataloghi', '150,00'], ['Manifesti', '90,00'], ['Cartoline', '48,00']], '288,00'],
  ];
  try {
    for (const [i, [shop, city, date, code, rows, total]] of receipts.entries()) {
      const page = doc.addPage([595, 842]);
      const text = (value, x, top, size, font = normal, color = ink) =>
        page.drawText(value, { x, y: 842 - top, size, font, color });
      text('STUDIO LAGUNA', 45, 54, 15, bold, teal);
      text('AMMINISTRAZIONE', 442, 54, 11, bold);
      page.drawRectangle({ x: 45, y: 760, width: 505, height: 2, color: teal });
      text('Nota spese', 43, 149, 49, bold);
      text('Progetto Forma    /    Giustificativo ' + (i + 1), 45, 185, 17);
      text('Documento di esempio', 45, 800, 12);
      text('Pagina ' + (i + 1) + ' di 2', 473, 800, 12);
      ctx.fillStyle = '#f6f5f0';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      function print(value, x, y, font = '40px Arial', align = 'left') {
        ctx.fillStyle = '#212326';
        ctx.font = font;
        ctx.textAlign = align;
        ctx.fillText(value, x, y);
      }
      print(shop, 471, 124, 'bold 61px Arial', 'center');
      print(city + ', ' + date + ' 2026', 471, 207, '38px Arial', 'center');
      print('Ricevuta ' + code, 471, 276, '38px Arial', 'center');
      ctx.fillRect(70, 342, 802, 3);
      for (const [r, [product, price]] of rows.entries()) {
        print(product, 74, 438 + r * 92);
        print(price, 868, 438 + r * 92, '40px Arial', 'right');
      }
      ctx.fillRect(70, 690, 802, 3);
      print('Totale EUR', 74, 801, 'bold 48px Arial');
      print(total, 868, 801, 'bold 48px Arial', 'right');
      print('Pagamento con carta', 471, 916, '36px Arial', 'center');
      const jpg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .88));
      const image = await doc.embedJpg(await jpg.arrayBuffer());
      page.drawImage(image, { x: 62, y: 104, width: 471, height: 500 });
    }
  } finally { canvas.width = canvas.height = 0; }
  return new File([await doc.save()], 'Nota-spese.pdf', { type: 'application/pdf' });
}

// A real outline lets the example follow the exact path of an imported dossier.
export async function createSplitDemo() {
  const { PDFDocument, PDFName, PDFHexString } = window.PDFLib;
  const doc = await PDFDocument.create();
  const chapters = [];
  for (const [title, create] of [['Proposta', createDemo], ['Preventivo', createOfficeDemo], ['Nota spese', createMixedDemo]]) {
    const source = await PDFDocument.load(await (await create()).arrayBuffer());
    const pages = await doc.copyPages(source, source.getPageIndices());
    pages.forEach(page => doc.addPage(page));
    chapters.push({ title, page: pages[0].ref, ref: doc.context.nextRef() });
  }
  const outlines = doc.context.register(doc.context.obj({
    Type: 'Outlines', Count: chapters.length, First: chapters[0].ref, Last: chapters.at(-1).ref,
  }));
  chapters.forEach(({ title, page, ref }, index) => {
    doc.context.assign(ref, doc.context.obj({
      Title: PDFHexString.fromText(title), Parent: outlines, Dest: [page, 'Fit'],
      Prev: chapters[index - 1]?.ref, Next: chapters[index + 1]?.ref,
    }));
  });
  doc.catalog.set(PDFName.of('Outlines'), outlines);
  return new File([await doc.save()], 'Dossier-Forma.pdf', { type: 'application/pdf' });
}
