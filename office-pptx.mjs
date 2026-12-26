import { writeArchive } from './tool-progress.mjs';

// Standalone PresentationML package. All dimensions below are in EMUs unless noted.
const EMU = 12700; // one PDF point
const MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const ROOT = 'http://schemas.openxmlformats.org';
const REL = `${ROOT}/officeDocument/2006/relationships`;
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const NS = `xmlns:p="${ROOT}/presentationml/2006/main" xmlns:a="${ROOT}/drawingml/2006/main" xmlns:r="${REL}"`;
const GROUP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
  '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const MAP = '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>';
const RECT = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const escape = value => String(value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function relationships(entries) {
  return `<Relationships xmlns="${ROOT}/package/2006/relationships">` +
    entries.map(([type, target], i) =>
      `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join('') +
    '</Relationships>';
}

function theme() {
  const palette = {
    dk1:'1D1D24', lt1:'FFFFFF', dk2:'363644', lt2:'F3F4F7',
    accent1:'DE2E32', accent2:'397BEA', accent3:'0C9CA3', accent4:'8957E7', accent5:'F08427', accent6:'157452',
    hlink:'205FC2', folHlink:'783F92',
  };
  const colors = Object.entries(palette).map(([name, value]) =>
    `<a:${name}><a:srgbClr val="${value}"/></a:${name}>`).join('');
  const font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>';
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const lines = [6350, 12700, 19050].map(w => `<a:ln w="${w}">${fill}<a:prstDash val="solid"/></a:ln>`).join('');
  return `<a:theme xmlns:a="${ROOT}/drawingml/2006/main" name="PDFDelta"><a:themeElements>` +
    `<a:clrScheme name="PDFDelta">${colors}</a:clrScheme>` +
    `<a:fontScheme name="Arial"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme>` +
    `<a:fmtScheme name="PDFDelta"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${lines}</a:lnStyleLst>` +
    `<a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst>` +
    `<a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements>` +
    '<a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';
}

function structure(xml, count, cx, cy) {
  const ids = Array.from({ length: count }, (_, i) => i + 1);
  const override = (path, type) =>
    `<Override PartName="/ppt/${path}.xml" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`;
  xml('[Content_Types].xml', `<Types xmlns="${ROOT}/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
    override('presentation', 'presentationml.presentation.main') +
    override('slideMasters/slideMaster1', 'presentationml.slideMaster') +
    override('slideLayouts/slideLayout1', 'presentationml.slideLayout') +
    override('theme/theme1', 'theme') +
    ids.map(i => override(`slides/slide${i}`, 'presentationml.slide')).join('') + '</Types>');
  xml('_rels/.rels', relationships([['officeDocument', 'ppt/presentation.xml']]));
  xml('ppt/presentation.xml', `<p:presentation ${NS}>` +
    '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' +
    ids.map(i => `<p:sldId id="${i + 255}" r:id="rId${i + 1}"/>`).join('') + '</p:sldIdLst>' +
    `<p:sldSz cx="${cx}" cy="${cy}" type="custom"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  xml('ppt/_rels/presentation.xml.rels', relationships([
    ['slideMaster', 'slideMasters/slideMaster1.xml'], ...ids.map(i => ['slide', `slides/slide${i}.xml`]),
  ]));
  xml('ppt/slideMasters/slideMaster1.xml', `<p:sldMaster ${NS}><p:cSld name="PDFDelta">` +
    '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>' +
    `<p:spTree>${GROUP}</p:spTree></p:cSld>` +
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" ' +
    'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
    '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
    '<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>');
  xml('ppt/slideMasters/_rels/slideMaster1.xml.rels', relationships([
    ['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml'],
  ]));
  xml('ppt/slideLayouts/slideLayout1.xml', `<p:sldLayout ${NS} type="blank" preserve="1">` +
    `<p:cSld name="Vuota"><p:spTree>${GROUP}</p:spTree></p:cSld>${MAP}</p:sldLayout>`);
  xml('ppt/slideLayouts/_rels/slideLayout1.xml.rels', relationships([['slideMaster', '../slideMasters/slideMaster1.xml']]));
  xml('ppt/theme/theme1.xml', theme());
}

function slideSize({ width, height }) {
  // One size per presentation. PowerPoint accepts sides between 1 and 56 inches.
  const scale = Math.min(4032 / Math.max(width, height), Math.max(1, 72 / Math.min(width, height)));
  const side = n => Math.round(clamp(n * scale, 72, 4032) * EMU);
  return { cx: side(width), cy: side(height) };
}

function transform(x, y, w, h, angle = 0) {
  // PDF runs rotate around their top-left point. DrawingML rotates around the centre.
  const theta = angle * Math.PI / 180;
  const dx = ((Math.cos(theta) - 1) * w - Math.sin(theta) * h) / 2;
  const dy = (Math.sin(theta) * w + (Math.cos(theta) - 1) * h) / 2;
  return `<a:xfrm rot="${Math.round(angle * 60000)}"><a:off x="${Math.round(x + dx)}" y="${Math.round(y + dy)}"/>` +
    `<a:ext cx="${Math.max(1, Math.round(w))}" cy="${Math.max(1, Math.round(h))}"/></a:xfrm>`;
}

function picture(x, y, w, h) {
  return '<p:pic><p:nvPicPr><p:cNvPr id="2" name="Grafica"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>' +
    '<p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
    `<p:spPr>${transform(x, y, w, h)}${RECT}</p:spPr></p:pic>`;
}

// Reconcile the original PDF advance with the available system font, in 1/100 pt.
// Keep unusual spacing bounded if a fallback font has very different metrics.
function tracking(ctx, run, font, width, size) {
  if (!ctx || !width || run.text.length < 2 || /[\r\n\t]/.test(run.text)) return 0;
  ctx.font = `${run.italic ? 'italic' : 'normal'} ${run.bold ? 'bold' : 'normal'} 100px "${font}"`;
  const measured = ctx.measureText(run.text).width * size / 100;
  const delta = (width / EMU * 100 - measured) / Math.max(1, Array.from(run.text).length - 1);
  return Math.round(clamp(delta, -size * .15, size * .5));
}

function textBox(ctx, run, id, left, top, scale) {
  if (!run.text || ![run.x, run.y, run.size].every(Number.isFinite) || run.size <= 0) return '';
  const w = (run.width > 0 ? run.width : run.size) * scale;
  const h = (run.height > 0 ? run.height : run.size) * scale;
  const size = clamp(Math.round(run.size * scale * 100 / EMU), 100, 400000);
  const angle = Number.isFinite(run.angle) ? (run.angle % 360 + 360) % 360 : 0;
  const font = String(run.font || 'Arial').replace(/["\\\r\n]/g, '').slice(0, 128) || 'Arial';
  const face = escape(font);
  const color = /^[a-f\d]{6}$/i.test(run.color) ? run.color.toUpperCase() : '000000';
  const spacing = tracking(ctx, run, font, run.width > 0 ? w : 0, size);
  const style = `<a:rPr lang="it-IT" sz="${size}" b="${run.bold ? 1 : 0}" i="${run.italic ? 1 : 0}" spc="${spacing}" kern="0">` +
    `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` +
    `<a:latin typeface="${face}"/><a:ea typeface="${face}"/><a:cs typeface="${face}"/></a:rPr>`;
  const lines = run.text.split(/\r\n?|\n/).map(line => `<a:r>${style}<a:t>${escape(line)}</a:t></a:r>`).join('<a:br/>');
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Testo ${id - 2}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr>${transform(left + run.x * scale, top + run.y * scale, w, h, angle)}${RECT}<a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>` +
    '<p:txBody><a:bodyPr vertOverflow="overflow" horzOverflow="overflow" wrap="none" anchor="t" ' +
    'lIns="0" tIns="0" rIns="0" bIns="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>' +
    `<a:p><a:pPr marL="0" indent="0" algn="l"><a:lnSpc><a:spcPts val="${size}"/></a:lnSpc>` +
    '<a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft>' +
    `<a:buNone/></a:pPr>${lines}</a:p></p:txBody></p:sp>`;
}

export async function makePptx(pages, { signal = new AbortController().signal, mode = 'editable', progress = () => {} } = {}) {
  signal.throwIfAborted();
  if (!pages.length) throw new Error('Scegli almeno una pagina per creare la presentazione.');
  if (pages.some(p => ![p.width, p.height].every(n => Number.isFinite(n) && n > 0))) {
    throw new Error('Dimensioni di pagina non valide.');
  }
  if (!['visual', 'editable'].includes(mode)) throw new Error('Formato PowerPoint non valido.');
  const zip = new globalThis.JSZip();
  const xml = (path, content) => zip.file(path, XML + content, { createFolders: false });
  const { cx, cy } = slideSize(pages[0]);
  structure(xml, pages.length, cx, cy);
  const ctx = mode === 'editable' && globalThis.document?.createElement('canvas').getContext('2d');
  let shapeChars = 0;
  for (const [index, page] of pages.entries()) {
    signal.throwIfAborted();
    const i = index + 1;
    const { image, width, height } = page;
    if (!image?.bytes?.byteLength || !['png', 'jpeg'].includes(image.type)) {
      throw new Error(`Immagine mancante per la diapositiva ${i}.`);
    }
    const scale = Math.min(cx / width, cy / height);
    const x = (cx - width * scale) / 2;
    const y = (cy - height * scale) / 2;
    const shapes = [picture(x, y, width * scale, height * scale)];
    const runs = mode === 'editable' ? page.runs || [] : [];
    for (let j = 0; j < runs.length; j++) {
      if (j && j % 500 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
        signal.throwIfAborted();
      }
      const shape = textBox(ctx, runs[j], j + 3, x, y, scale);
      // JSZip holds the slide XML in memory until the archive is generated.
      shapeChars += shape.length;
      if (shapeChars > 64000000) throw new Error('Troppi elementi nella presentazione. Esporta meno pagine alla volta.');
      shapes.push(shape);
    }
    const media = `media/image${i}.${image.type}`;
    zip.file(`ppt/${media}`, image.bytes, { createFolders: false, compression: 'STORE' });
    xml(`ppt/slides/_rels/slide${i}.xml.rels`, relationships([
      ['slideLayout', '../slideLayouts/slideLayout1.xml'], ['image', `../${media}`],
    ]));
    xml(`ppt/slides/slide${i}.xml`, `<p:sld ${NS}><p:cSld name="Pagina ${escape(page.number ?? i)}">` +
      `<p:spTree>${GROUP}${shapes.join('')}</p:spTree></p:cSld>${MAP}</p:sld>`);
    progress(i / pages.length * .7, `Diapositiva ${i} di ${pages.length}`);
    if (i % 5 === 0) await new Promise(resolve => setTimeout(resolve, 0));
  }
  signal.throwIfAborted();
  const blob = await writeArchive(zip, { signal, update(message, done, total) {
    progress(.7 + .29 * done / total, message);
    if (!done) signal.throwIfAborted();
  } });
  signal.throwIfAborted();
  progress(1, 'Presentazione pronta.');
  return blob.slice(0, blob.size, MIME);
}
