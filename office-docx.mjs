import { writeArchive } from './tool-progress.mjs';
import { detectTables, upright } from './office-tables.mjs';

const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const base = 'http://schemas.openxmlformats.org/';
const rel = base + 'officeDocument/2006/relationships';
const w = base + 'wordprocessingml/2006/main';
const drawing = base + 'drawingml/2006/';
const shape = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
const escape = text => String(text).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const emu = pt => Math.round(pt * 12700);
const twip = pt => Math.round(pt * 20);
const clamp = (n, min, max) => Math.min(max, Math.max(min, Math.round(n)));
const geometry = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
const relationship = (id, type, target) => `<Relationship Id="${id}" Type="${rel}/${type}" Target="${target}"/>`;
const relationships = items => `${header}<Relationships xmlns="${base}package/2006/relationships">${items}</Relationships>`;
const styles = `${header}<w:styles xmlns:w="${w}">
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>
<w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr>
<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="22"/></w:rPr></w:style>
${[38, 29].map((size, i) => `<w:style w:type="paragraph" w:styleId="Heading${i + 1}">
<w:name w:val="heading ${i + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
<w:pPr><w:keepNext/><w:spacing w:before="180"/><w:outlineLvl w:val="${i}"/></w:pPr>
<w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`).join('')}</w:styles>`;

function run(text, properties = '') {
  return `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${escape(text)}</w:t></w:r>`;
}

function anchor({ id, x, y, width, height, image, angle = 0, content }) {
  const size = `cx="${emu(width)}" cy="${emu(height)}"`;
  const name = (image ? 'Pagina ' : 'Testo ') + id;
  const transform = `<a:xfrm rot="${Math.round(angle * 60000)}"><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm>`;
  const graphic = image
    ? `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="${image}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr>${transform}${geometry}</pic:spPr></pic:pic>`
    : `<wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr>${transform}${geometry}<a:noFill/><a:ln><a:noFill/></a:ln></wps:spPr>
<wps:txbx><w:txbxContent>${content}</w:txbxContent></wps:txbx>
<wps:bodyPr vertOverflow="overflow" horzOverflow="overflow" wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"><a:noAutofit/></wps:bodyPr></wps:wsp>`;
  return `<w:r><w:drawing>
<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${image ? 0 : id}" behindDoc="${image ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1">
<wp:simplePos x="0" y="0"/>
<wp:positionH relativeFrom="page"><wp:posOffset>${emu(x)}</wp:posOffset></wp:positionH>
<wp:positionV relativeFrom="page"><wp:posOffset>${emu(y)}</wp:posOffset></wp:positionV>
<wp:extent ${size}/><wp:wrapNone/><wp:docPr id="${id}" name="${name}"/><wp:cNvGraphicFramePr/>
<a:graphic><a:graphicData uri="${image ? drawing + 'picture' : shape}">${graphic}</a:graphicData></a:graphic>
</wp:anchor></w:drawing></w:r>`;
}

function textBox(item, scale, id, context) {
  const { text, bold, italic, angle, font, color } = item;
  const halfPt = clamp(item.size * scale * 2, 2, 1638);
  const size = halfPt / 2;
  context.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}100px "${font}"`;
  const measured = context.measureText(text).width * size / 100;
  const ratio = clamp(item.width * scale / (measured || 1) * 100, 1, 600);
  const props = `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/>
${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}<w:color w:val="${color}"/><w:w w:val="${ratio}"/><w:sz w:val="${halfPt}"/>`;
  const content = `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${twip(size * 1.15)}" w:lineRule="exact"/></w:pPr>
${run(text, props)}</w:p>`;
  const width = Math.min(1584, item.width * scale + size * .25);
  const height = size * 1.32;
  // DrawingML rotates around the centre, PDF text around its baseline origin.
  const radians = angle * Math.PI / 180;
  const sin = Math.sin(radians), cos = Math.cos(radians);
  const offset = height / 2 - size * .18;
  const x = item.x * scale + (cos - 1) * width / 2 - sin * offset;
  const y = item.y * scale + sin * width / 2 + cos * offset - height / 2;
  return anchor({ id, x, y, width, height, angle, content });
}

function section(width, height, margin) {
  return `<w:sectPr><w:type w:val="nextPage"/>
<w:pgSz w:w="${twip(width)}" w:h="${twip(height)}"${width > height ? ' w:orient="landscape"' : ''}/>
<w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>`;
}

// Use native cells in reading mode. Allow wrapping and leave space for
// numbers even if the longest cell in a column is a short heading.
function tableXml(rows) {
  const weights = rows[0].map((_, i) => rows.reduce((weight, row) =>
    Math.min(42, Math.max(weight, row[i]?.length || 0)), 8));
  const sum = weights.reduce((n, value) => n + value, 0);
  const widths = weights.map(weight => Math.floor(9720 * weight / sum));
  const tt = rows.map((row, i) => {
    const cells = row.map((value, j) => {
      const right = /^[\d.,%€+()\s-]+$/.test(value);
      const shading = i === 0 ? 'E4EAF1' : i % 2 ? 'FFFFFF' : 'F4F6F8';
      const text = run(value, (i ? '' : '<w:b/>') + '<w:sz w:val="20"/>');
      return `<w:tc><w:tcPr><w:tcW w:w="${widths[j]}" w:type="dxa"/><w:shd w:val="clear" w:fill="${shading}"/></w:tcPr>
<w:p><w:pPr><w:spacing w:before="70" w:after="70"/><w:jc w:val="${right ? 'right' : 'left'}"/></w:pPr>${text}</w:p></w:tc>`;
    }).join('');
    return `<w:tr>${i ? '' : '<w:trPr><w:tblHeader/></w:trPr>'}${cells}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="9720" w:type="dxa"/></w:tblPr><w:tblGrid>${widths.map(width =>
    `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${tt}</w:tbl>`;
}

function readingOrder(page) {
  const tables = detectTables(page);
  const items = page.runs.filter(r => !tables.some(t => {
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    return x >= t.left && x <= t.right && y >= t.top && y <= t.bottom && !r.angle;
  })).sort((a, b) => a.y + a.size * .8 - b.y - b.size * .8 || a.x - b.x);
  const lines = [];
  for (const item of items) {
    const line = lines.at(-1), base = item.y + item.size * .8;
    if (line && Math.abs(line.base - base) < .35 * Math.min(line.size, item.size)) {
      line.items.push(item);
    } else lines.push({ top: item.y, base, size: item.size, items: [item] });
  }
  const paragraphs = [];
  for (const line of [...lines, ...tables].sort((a, b) => a.top - b.top)) {
    if (line.rows) {
      paragraphs.push(line);
      continue;
    }
    line.items.sort((a, b) => a.x - b.x);
    const first = line.items[0];
    const level = first.size >= 24 ? 1 : first.size >= 17 || (first.bold && first.size >= 14) ? 2 : 0;
    const prev = paragraphs.at(-1);
    const join = !level && prev?.level === 0 && Math.abs(prev.x - first.x) < first.size &&
      line.base - prev.base < 1.55 * line.size && Math.abs(prev.size - line.size) < 1;
    const para = join ? prev : { level, x: first.x, size: first.size, content: '' };
    if (!join) paragraphs.push(para);
    para.base = line.base;
    let last;
    for (const item of line.items) {
      const space = last ? item.x - last.x - last.width > item.size * .09 ||
        /\s$/.test(last.text) || /^\s/.test(item.text) : join;
      const style = (item.bold ? '<w:b/>' : '') + (item.italic ? '<w:i/>' : '');
      para.content += run((space ? ' ' : '') + item.text.trim(), style);
      last = item;
    }
  }
  return paragraphs.map(para => para.rows ? tableXml(para.rows) :
    `<w:p><w:pPr>${para.level ? '<w:pStyle w:val="Heading' + para.level + '"/>' : ''}</w:pPr>${para.content}</w:p>`).join('');
}

export async function makeDocx(pages, { signal, mode = 'editable', progress }) {
  const zip = new window.JSZip();
  const context = document.createElement('canvas').getContext('2d');
  const body = [];
  let id = 0;
  let links = relationship('styles', 'styles', 'styles.xml');
  for (const [i, page] of pages.entries()) {
    signal.throwIfAborted();
    const last = i === pages.length - 1;
    if (mode === 'flow') {
      body.push(readingOrder(upright(page)));
      if (last) body.push(section(595, 842, 1080));
      else body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    } else {
      const { bytes, type } = page.image;
      const file = 'media/page' + (i + 1) + '.' + type;
      zip.file('word/' + file, bytes, { compression: 'STORE' });
      const image = 'page' + (i + 1);
      links += relationship(image, 'image', file);
      // Word limits paper dimensions to 22 inches. Scale the entire drawing,
      // including type, using the same factor for both axes.
      const scale = Math.min(1, 1584 / Math.max(page.width, page.height));
      const width = page.width * scale, height = page.height * scale;
      const sect = section(width, height, 0);
      body.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>',
        last ? '' : sect, '</w:pPr>', anchor({ id: ++id, x: 0, y: 0, width, height, image }));
      for (const item of page.runs) body.push(textBox(item, scale, ++id, context));
      body.push('</w:p>', last ? sect : '');
    }
    progress(.4 * (i + 1) / pages.length, 'Creazione documento Word…');
    if (i % 5 === 4) await new Promise(resolve => setTimeout(resolve, 0));
  }
  signal.throwIfAborted();
  zip.file('_rels/.rels', relationships(relationship('office', 'officeDocument', 'word/document.xml')));
  zip.file('word/_rels/document.xml.rels', relationships(links));
  zip.file('word/styles.xml', styles);
  zip.file('word/document.xml', `${header}<w:document xmlns:w="${w}" xmlns:r="${rel}" xmlns:wp="${drawing}wordprocessingDrawing"
 xmlns:a="${drawing}main" xmlns:pic="${drawing}picture" xmlns:wps="${shape}"><w:body>${body.join('')}</w:body></w:document>`);
  zip.file('[Content_Types].xml', `${header}<Types xmlns="${base}package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>
<Override PartName="/word/document.xml" ContentType="${mime}.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`);
  const result = await writeArchive(zip, { signal, update(message, done, total) {
    progress(.4 + .6 * done / total, message);
  } });
  return new Blob([result], { type: mime });
}
