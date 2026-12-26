// One original illustration, printed full size and as a detail on the verso.
// Both impressions share the same JPEG. The type stays in the PDF text layer.
function alpinePrint() {
  const canvas = document.createElement('canvas');
  canvas.width = 2200;
  canvas.height = 2000;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(2, 2);
  let seed = 1692;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function wash(top, bottom, from, to) {
    const fill = ctx.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    return fill;
  }
  function shape(fill, points, rough = 0) {
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) {
      const x = points[i - 2], y = points[i - 1];
      const dx = points[i] - x, dy = points[i + 1] - y;
      if (rough) {
        const n = Math.ceil(Math.hypot(dx, dy) / 4);
        for (let j = 1; j < n; j++) {
          ctx.lineTo(x + dx * j / n + (random() - .5) * rough, y + dy * j / n + (random() - .5) * rough);
        }
      }
      ctx.lineTo(x + dx, y + dy);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function ridge(fill, points) {
    shape(fill, [-10, 1020, ...points, 1110, 1020], 8);
  }

  ctx.fillStyle = wash(0, 520, '#fc827b', '#ffedbe');
  ctx.fillRect(0, 0, 1100, 1000);
  ctx.fillStyle = '#fff4bd';
  ctx.beginPath();
  ctx.arc(790, 231, 153, 0, Math.PI * 2);
  ctx.fill();
  for (const [x, y, w] of [[-60, 202, 346], [13, 224, 120], [826, 122, 351], [541, 246, 232], [890, 286, 308]]) {
    shape('#fff2cebb', [x, y, x + w * .48, y - 9, x + w * .7, y - 18, x + w, y, x + w * .36, y + 3]);
  }
  for (const [x, y, w] of [[128, 132, 20], [168, 106, 16], [197, 149, 12]]) {
    shape('#572842', [x - w, y - w * .4, x - 5, y - 4, x, y, x + 5, y - 5, x + w, y - w * .55, x, y + 4]);
  }
  ridge('#fc9967', [-10, 357, 60, 317, 273, 487, 629, 438, 698, 389, 727, 411, 811, 337,
    837, 351, 877, 302, 914, 359, 1022, 264, 1110, 293]);
  ridge('#ea534d', [-10, 503, 608, 523, 799, 432, 828, 442, 907, 379, 952, 425, 1110, 324]);

  // The illuminated ridges and scree are clipped to the same craggy skyline.
  ctx.save();
  ridge(wash(120, 600, '#ad1b45', '#642151'), [-10, 457, 96, 358, 125, 382, 164, 318, 185, 322,
    227, 233, 255, 249, 278, 341, 314, 387, 353, 266, 378, 250, 427, 113, 453, 129,
    480, 226, 504, 209, 526, 290, 557, 330, 582, 269, 608, 286, 647, 389, 740, 464, 1110, 607]);
  ctx.clip();
  const hot = wash(146, 520, '#ff7827', '#f53526');
  shape(hot, [427, 90, 425, 190, 403, 235, 410, 299, 358, 392, 342, 464, 445, 392,
    426, 447, 534, 505, 564, 455, 716, 524, 893, 539, 657, 112], 11);
  shape('#ffd589', [428, 104, 427, 182, 414, 234, 437, 192, 458, 260, 451, 197, 491, 256, 463, 100], 6);
  shape('#ff9f4b', [491, 200, 465, 311, 504, 262, 499, 324, 559, 421, 533, 309, 582, 327, 514, 201], 10);
  shape('#b42245', [583, 258, 578, 344, 531, 396, 496, 484, 598, 392, 584, 417, 615, 367], 9);
  shape('#ffae52', [582, 252, 606, 366, 609, 331, 686, 434, 670, 279], 7);
  shape(hot, [227, 200, 209, 327, 177, 386, 125, 432, 219, 397, 238, 364, 243, 398, 348, 466, 260, 210], 10);
  shape('#ffc678', [226, 212, 217, 306, 237, 276, 282, 365, 270, 234], 6);
  shape('#f24a33', [94, 346, 91, 396, 28, 471, 211, 361, 122, 309], 8);
  for (const [x, y, dx, dy] of [[422, 129, -50, 124], [353, 274, -24, 97], [386, 271, -26, 65],
    [437, 221, -23, 106], [257, 341, 23, 63], [205, 288, -50, 77], [617, 391, 58, 64]]) {
    for (let j = 0; j < 5; j++) {
      const u = x - j * 7, v = y + random() * 32;
      shape('#ffa46099', [u, v, u + dx, v + dy * random(), u + 4, v + 14], 4);
    }
  }
  ctx.restore();

  ridge('#b82a4a', [-10, 464, 172, 540, 353, 468, 626, 563, 821, 509, 991, 431, 1110, 461]);
  ridge('#7a2450', [-10, 501, 198, 572, 279, 547, 706, 655, 1110, 623]);
  ridge('#50214c', [-10, 618, 603, 641, 846, 564, 958, 557, 1110, 467]);
  ridge('#392042', [-10, 531, 195, 602, 482, 648, 605, 677, 916, 651, 1110, 569]);

  // Still water catches the warm sky in narrow horizontal strokes.
  ctx.fillStyle = wash(683, 1000, '#ffac80', '#df3961');
  ctx.fillRect(0, 683, 1100, 317);
  shape('#85305e', [1100, 683, 1100, 821, 823, 746, 948, 741, 759, 706, 925, 708, 623, 686]);
  for (let i = 0; i < 185; i++) {
    const x = random() * 1100, y = 684 + random() * 316;
    ctx.fillStyle = ['#ffcc9480', '#8f255445', '#ff8b7670'][i % 3];
    ctx.fillRect(x, y, random() * 122, 1 + random() * 2);
    if (i % 2) {
      ctx.fillStyle = '#ffe798a0';
      ctx.fillRect(735 + random() * 68, y, 4 + random() * 81, .7 + random() * 3);
    }
  }
  shape('#fff3bf', [700, 719, 700, 797, 654, 797]);
  shape('#e32b20', [706, 738, 706, 797, 736, 797]);
  shape('#301943', [645, 801, 743, 801, 728, 811, 659, 811]);
  shape('#ffe290aa', [661, 820, 701, 820, 692, 845, 704, 849, 698, 879], 6);

  const pine = '#211936';
  function tree(x, y, h) {
    ctx.fillStyle = pine;
    ctx.fillRect(x - h * .012, y - h * .8, h * .024, h * .81);
    for (let i = 0; i < 11; i++) {
      const v = y - h + h * i * .07, w = h * (.032 + i * .014);
      shape(pine, [x, v, x + w, v + .19 * h, x, v + .15 * h, x - w, v + .19 * h], w * .19);
    }
  }
  shape(wash(690, 1010, pine, '#43204c'), [-15, 642, 1110, 1019, -15, 1020], 5);
  for (let i = 0; i < 83; i++) {
    const x = random() * 846;
    tree(x, 654 + x / 3, 12 + random() * (855 - x) * .17);
  }
  tree(81, 710, 286);
  tree(168, 735, 196);
  tree(346, 813, 157);
  for (let i = 0; i < 32; i++) {
    const x = random() * 480;
    tree(x, 1010, 28 + random() * (510 - x) * .44);
  }

  // Seeded monochrome grain gives the print texture at high zoom.
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    seed = Math.imul(seed, 1664525) + 1013904223;
    const grain = (((seed >>> 24) * 23) >> 8) - 11;
    data[i] += grain;
    data[i + 1] += grain;
    data[i + 2] += grain;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

export async function createCompressionDemo() {
  const { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = window.PDFLib;
  const doc = await PDFDocument.create({ updateMetadata: false });
  doc.setTitle('Atlante alpino');
  doc.setCreator('PdfDelta');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const canvas = alpinePrint();
  const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .92));
  canvas.width = canvas.height = 0;
  if (!jpeg) throw new Error('Impossibile creare l’illustrazione della guida.');
  const print = await doc.embedJpg(await jpeg.arrayBuffer());
  const ink = rgb(.13, .09, .18), red = rgb(.79, .19, .09), paper = rgb(1, .982, .94);
  let page;
  const box = (x, y, width, height, color) => page.drawRectangle({ x, y: 842 - y - height, width, height, color });
  const text = (value, x, y, size, font = normal, color = ink) =>
    page.drawText(value, { x, y: 842 - y, size, font, color });
  function sheet(n) {
    page = doc.addPage([595, 842]);
    box(0, 0, 595, 842, paper);
    page.drawCircle({ x: 41, y: 798, size: 6, color: red });
    text('QUADERNI DI VIAGGIO', 57, 48, 11, bold);
    text('DOLOMITI', 504, 48, 11, bold);
    box(35, 65, 525, 1, ink);
    box(35, 775, 525, 1, ink);
    text('FORMA     /     EDIZIONI ILLUSTRATE', 35, 803, 10, bold);
    text('0' + n + '    /    02', 513, 803, 10, bold);
  }

  sheet(1);
  text('Atlante alpino', 31, 155, 91, serif);
  text('Una guida al colore delle montagne', 35, 201, 17);
  page.drawImage(print, { x: 35, y: 137, width: 525, height: 5250 / 11 });
  text('TAV. 01', 35, 742, 11, bold, red);
  text('Le prime luci sul lago', 100, 742, 14);
  const palette = [ink, rgb(.48, .14, .31), rgb(.93, .2, .15), rgb(1, .48, .16), rgb(1, .71, .53)];
  palette.forEach((color, i) => box(420 + 28 * i, 728, 28, 16, color));

  sheet(2);
  text('La luce sulle rocce', 33, 146, 63, serif);
  text('Tre scelte per disegnare un paesaggio', 35, 184, 17);
  page.pushOperators(pushGraphicsState(), rectangle(35, 405, 525, 215), clip(), endPath());
  page.drawImage(print, { x: -40, y: 842 - 161 - 800, width: 880, height: 800 });
  page.pushOperators(popGraphicsState());
  const notes = [
    ['Il profilo', 'Una punta alta, due creste più basse. Per riconoscere una cima',
      'bastano i cambi di direzione del suo contorno.'],
    ['La distanza', 'Le montagne lontane si confondono con il cielo. In primo piano',
      'il viola scuro dei pini ritaglia la sponda del lago.'],
    ['Il riflesso', 'Il sole diventa una scia di brevi tratti gialli. Una vela bianca',
      'spezza il ritmo delle onde e dà la misura delle pareti.'],
  ];
  notes.forEach(([title, first, second], i) => {
    const y = 488 + i * 105;
    text('0' + (i + 1), 35, y, 18, bold, red);
    text(title, 100, y, 25, serif);
    text(first, 100, y + 27, 14);
    text(second, 100, y + 47, 14);
    if (i < 2) box(35, y + 70, 525, .65, ink);
  });
  return new File([await doc.save()], 'Atlante alpino.pdf', { type: 'application/pdf' });
}
