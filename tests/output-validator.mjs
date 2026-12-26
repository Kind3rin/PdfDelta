// Test-only validation: reopen generated files with independent browser readers.
async function validateOffice(zip, format, require) {
  const parser = new DOMParser();
  const xml = new Map(), links = new Map();
  const all = (node, tag) => Array.from(node?.getElementsByTagNameNS('*', tag) || []);
  const officeRel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  for (const entry of zip.file(/\.(xml|rels)$/)) {
    const doc = parser.parseFromString(await entry.async('string'), 'application/xml');
    require(!doc.querySelector('parsererror'), `XML non valido in ${entry.name}`);
    xml.set(entry.name, doc);
    if (!entry.name.endsWith('.rels')) continue;
    const source = entry.name.replace('_rels/', '').slice(0, -5);
    const targets = new Map();
    for (const rel of all(doc, 'Relationship')) {
      const target = new URL(rel.getAttribute('Target'), 'https://package.invalid/' + source);
      const path = target.pathname.slice(1);
      require(rel.getAttribute('TargetMode') !== 'External' && target.origin === 'https://package.invalid' && zip.file(path),
        `relazione assente o esterna in ${entry.name}`);
      const id = rel.getAttribute('Id');
      require(id && !targets.has(id), `identificativo non valido in ${entry.name}`);
      targets.set(id, path);
    }
    links.set(source, targets);
  }
  const main = { docx: 'word/document.xml', xlsx: 'xl/workbook.xml', pptx: 'ppt/presentation.xml' }[format];
  const root = all(xml.get('_rels/.rels'), 'Relationship').find(rel => rel.getAttribute('Type') === officeRel + '/officeDocument');
  require(root && links.get('').get(root.getAttribute('Id')) === main && xml.has(main), 'parte principale mancante');
  require(all(xml.get('[Content_Types].xml'), 'Override').some(node => node.getAttribute('PartName') === '/' + main),
    'tipo della parte principale mancante');
  const result = { format, textChecked: true, xmlParts: xml.size };
  let part = main;
  if (format !== 'docx') {
    const children = all(xml.get(main), format === 'pptx' ? 'sldId' : 'sheet');
    require(children.length === 1, 'attesa una sola diapositiva o un solo foglio');
    part = links.get(main)?.get(children[0].getAttributeNS(officeRel, 'id'));
    require(xml.has(part), 'contenuto mancante');
  }
  const doc = xml.get(part);
  if (format === 'xlsx') {
    const cells = all(doc, 'c');
    require(cells.some(cell => cell.getAttribute('r') === 'A1' && cell.textContent === 'PdfDelta verify'),
      'testo errato nella prima cella');
    require(!all(doc, 'f').length, 'formula inattesa');
    result.cells = cells.length;
  } else {
    require(all(doc, 't').map(node => node.textContent).join('').includes('PdfDelta verify'), 'testo modificabile mancante');
    if (format === 'pptx') require(all(doc, 'sp').some(shape => all(shape, 'txBody').length), 'casella di testo mancante');
    const imageId = all(doc, 'blip')[0]?.getAttributeNS(officeRel, 'embed');
    const path = links.get(part)?.get(imageId);
    require(path, 'immagine di sfondo non collegata');
    const bitmap = await createImageBitmap(await zip.file(path).async('blob'));
    try {
      require(bitmap.width > 0 && bitmap.height > 0, 'sfondo senza dimensioni');
      result.background = [bitmap.width, bitmap.height];
    } finally { bitmap.close(); }
  }
  return result;
}

export async function validateOutput(tool, output) {
  const { blob, filename } = output;
  const require = (condition, message) => { if (!condition) throw new Error(`${tool}: ${message}`); };
  require(blob?.size > 0, 'file vuoto');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const extension = filename.split('.').pop().toLowerCase();
  if (extension === 'pdf') {
    const sealed = tool === 'protect';
    let doc;
    if (sealed) {
      const locked = window.pdfjsLib.getDocument({ data: bytes.slice(), owner: 'workspace' });
      try {
        const refused = await locked.promise.then(() => false, error => error.name === 'PasswordException' && error.code === 1);
        require(refused, 'la copia deve richiedere la password');
      } finally { await locked.destroy(); }
    } else {
      doc = await window.PDFLib.PDFDocument.load(bytes);
      require(doc.getPageCount() > 0, 'PDF senza pagine');
    }
    const task = window.pdfjsLib.getDocument({ data: bytes.slice(), owner: 'workspace', password: output.password });
    let reader;
    const texts = [];
    try {
      reader = await task.promise;
      if (doc) require(reader.numPages === doc.getPageCount(), 'lettori discordanti sul numero di pagine');
      for (let index = 1; index <= reader.numPages; index++) {
        const page = await reader.getPage(index);
        texts.push((await page.getTextContent()).items.map(item => item.str).join(' '));
        const viewport = page.getViewport({ scale: 96 / page.getViewport({ scale: 1 }).width });
        const canvas = document.createElement('canvas'); canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        if (tool === 'scan-to-pdf') {
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          let red = 0, ink = 0, paper = 0;
          for (let p = 0; p < pixels.length; p += 4) {
            if (pixels[p] > 170 && pixels[p + 1] < 145 && pixels[p + 2] < 145) red++;
            if (pixels[p] < 160) ink++;
            if (pixels[p] > 230 && pixels[p + 1] > 230 && pixels[p + 2] > 230) paper++;
          }
          require(paper > canvas.width * canvas.height * .6 && ink > 45, 'foglio ritagliato vuoto o poco leggibile');
          require(index === 1 ? red > 45 && canvas.height < 155 : canvas.height > 155, 'ordine o proporzioni delle foto errati');
        }
        canvas.width = canvas.height = 0;
      }
      const counts = { 'scan-to-pdf': 2, protect: 3, merge: 2, 'merge-mixed': 3, interleave: 2, 'cover-page': 2, 'poster-tiles': 4, 'duplicate-pages': 2, 'contact-sheet': 1, 'extract-by-text': 1, 'remove-by-text': 1, 'remove-duplicates': 1, 'edit-pdf': 1 };
      if (counts[tool]) require(reader.numPages === counts[tool], `attese ${counts[tool]} pagine, trovate ${reader.numPages}`);
      const joined = texts.join('\n');
      if (tool === 'workflow') require(texts.length === 3 && texts.every(text => text.includes('BOZZA')), 'filigrana incompleta');
      if (tool === 'redact') require(texts.length === 3 && !joined.trim(), 'dati testuali residui o pagine mancanti');
      if (tool === 'office-to-pdf') require(joined.includes('Preventivo') && joined.includes('Forma'), 'testo Office assente');
      if (tool === 'ocr') require(texts.length === 1 && joined.includes('3718') && joined.includes('Venezia'), 'livello OCR mancante');
      const expectedText = { 'edit-pdf': ['Campo compilato', 'Firma PdfDelta'], 'extract-by-text': ['FindMe target'], 'remove-by-text': ['Keep this page'], 'cover-page': ['Archivio PdfDelta'], 'merge': ['PdfDelta verify', 'Second side'], 'merge-mixed': ['PdfDelta verify', 'Second side'] };
      for (const text of expectedText[tool] || []) require(joined.includes(text), `contenuto mancante: ${text}`);
      if (tool === 'extract-by-text') require(!joined.includes('Keep this page'), 'pagina non richiesta presente');
      if (tool === 'remove-by-text') require(!joined.includes('FindMe target'), 'pagina rimossa ancora presente');
      if (tool === 'set-metadata') require(doc.getTitle() === 'Archivio PdfDelta' && doc.getAuthor() === 'PdfDelta', 'metadati non applicati');
      if (tool === 'clean-metadata') require(!doc.getTitle() && !doc.getAuthor(), 'metadati residui');
      if (tool === 'remove-annotations') for (let i = 1; i <= reader.numPages; i++) require((await (await reader.getPage(i)).getAnnotations()).length === 0, 'annotazioni residue');
      if (tool === 'clean-actions') require(!doc.catalog.has(window.PDFLib.PDFName.of('OpenAction')), 'azione di apertura residua');
      if (tool === 'remove-attachments') require(((await reader.getAttachments())?.size || 0) === 0, 'allegati residui');
      if (tool === 'attach-files') {
        const attachments = await reader.getAttachments(); require(attachments?.size === 2, 'allegati mancanti');
        require(attachments.has('attach-logo.png') && attachments.has('note.txt'), 'nomi allegati errati');
        require(new TextDecoder().decode(await reader.getAttachmentContent('note.txt')) === 'nota allegata', 'contenuto allegato alterato');
      }
      const orderedText = { protect: ['Pagina 1', 'Pagina 2', 'Pagina 3'], 'extract-pages': ['Pagina 2', 'Pagina 3'], 'remove-pages': ['Pagina 1', 'Pagina 3'], 'reorder-pages': ['Pagina 3', 'Pagina 1', 'Pagina 2'], 'reverse-pages': ['Pagina 3', 'Pagina 2', 'Pagina 1'] };
      if (orderedText[tool]) require(texts.length === orderedText[tool].length && texts.every((text, i) => text.includes(orderedText[tool][i])), 'ordine o selezione pagine errati');
      if (tool === 'rotate') require(doc.getPages().every(page => page.getRotation().angle === 90), 'rotazione non applicata');
      if (tool === 'nup') require(doc.getPageCount() === 2 && joined.includes('Pagina 3'), 'impaginazione N-up errata');
      if (tool === 'remove-blank-pages') require(doc.getPageCount() === 3 && joined.includes('Terzo blocco'), 'rimozione pagine bianche errata');
      const extraText = { watermark: 'Copia di prova', 'sign-text': 'Firma di prova', 'text-to-pdf': 'Testo di prova', 'flatten-forms': 'Nome di prova' };
      if (extraText[tool]) require(joined.includes(extraText[tool]), 'testo applicato mancante');
      if (tool === 'flatten-forms') require(doc.getForm().getFields().length === 0, 'campi ancora modificabili');
      return { format: 'pdf', pages: reader.numPages, rendered: true, textChecked: !!(expectedText[tool] || orderedText[tool]) };
    } finally { await task.destroy(); }
  }
  if (['zip', 'docx', 'xlsx', 'pptx'].includes(extension)) {
    const zip = await window.JSZip.loadAsync(bytes, { checkCRC32: true });
    if (extension !== 'zip') return validateOffice(zip, extension, require);
    const entries = Object.values(zip.files).filter(entry => !entry.dir);
    require(entries.length > 0, 'archivio vuoto');
    const results = [];
    for (const entry of entries) results.push(await validateOutput('archive-entry', { filename: entry.name, blob: new Blob([await entry.async('uint8array')]) }));
    const splitPages = { split: [1, 1, 1], 'split-ranges': [2, 1], 'split-odd-even': [2, 1], 'split-by-text': [2, 2], 'split-blank-pages': [1, 1, 1], 'split-orientation': [1, 1], 'split-by-size': [1, 1] };
    if (splitPages[tool]) require(JSON.stringify(results.map(item => item.pages).sort()) === JSON.stringify([...splitPages[tool]].sort()), 'suddivisione pagine errata');
    return { format: 'zip', entries: results };
  }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(extension)) {
    const bitmap = await createImageBitmap(blob);
    try { require(bitmap.width > 0 && bitmap.height > 0, 'immagine senza dimensioni'); return { format: extension, width: bitmap.width, height: bitmap.height }; }
    finally { bitmap.close(); }
  }
  require(['txt', 'md', 'csv', 'html'].includes(extension), `formato inatteso: ${extension}`);
  const text = await blob.text(); require(text.trim().length > 0, 'contenuto testuale vuoto');
  if (['extract-text', 'pdf-to-markdown'].includes(tool)) require(text.includes('PdfDelta verify'), 'testo estratto mancante');
  return { format: extension, nonempty: true };
}
