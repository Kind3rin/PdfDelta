import { ToolProgress, writeArchive } from './tool-progress.mjs';
import { requestProtection } from './protect-dialog.mjs';
import { assertUnsigned, protectPdf } from './pdf-protect.mjs';
import { icon } from './icons.mjs';

// The password is only needed to write each PDF. It is never attached to a
// download, a workspace event, the undo stack or the archive.
function distinctName(filename, names) {
  const clean = filename.replace(/\.pdf$/i, '').normalize('NFC')
    .replace(/[\x00-\x1f\x7f\\/<>:"|?*\u202a-\u202e\u2066-\u2069]/g, '-').replace(/^[. ]+|[. ]+$/g, '');
  const stem = [...clean].slice(0, 55).join('') || 'Documento';
  let name = stem + '-protetto.pdf';
  for (let i = 2; names.has(name.toLowerCase()); i++) name = stem + '-protetto-' + i + '.pdf';
  names.add(name.toLowerCase());
  return name;
}

export function checkBatch(files) {
  if (!files.length || files.length > 10) throw new Error('Scegli da 1 a 10 PDF da proteggere insieme. Per unire le pagine usa il menu accanto a “Unisci e scarica”.');
  if (files.reduce((sum, file) => sum + file.size, 0) > 100 * 1024 * 1024) {
    throw new Error('Per proteggere i PDF scegli al massimo 100 MB in totale. Prova con meno file.');
  }
}

export async function protectCopies(files, { signal, documents, download, filename }) {
  checkBatch(files);
  documents.forEach(assertUnsigned);
  let password = await requestProtection({ count: files.length, signal });
  if (!password) return false;
  const job = new ToolProgress('Proteggi PDF');
  const stop = AbortSignal.any([signal, job.signal]);
  try {
    const names = new Set();
    const zip = files.length > 1 ? new window.JSZip() : null;
    let blob, name, size = 0;
    for (const [index, file] of files.entries()) {
      stop.throwIfAborted();
      job.file(index + 1, files.length);
      try {
        blob = await protectPdf(file, { password, signal: stop });
      } catch (error) {
        if (!zip || stop.aborted) throw error;
        throw new Error('File ' + (index + 1) + ' di ' + files.length + '. ' + error.message + ' Nessun archivio scaricato.');
      }
      size += blob.size;
      if (size > 100 * 1024 * 1024) throw new Error('Le copie protette superano 100 MB. Prova con meno documenti.');
      name = distinctName(filename || file.name, names);
      if (zip) zip.file(name, blob, { compression: 'STORE' });
    }
    password = '';
    if (zip) {
      stop.throwIfAborted();
      blob = await writeArchive(zip, { signal: stop, update: (...args) => job.update(...args) });
      name = 'PdfDelta-protetti.zip';
    }
    stop.throwIfAborted();
    download(blob, name, { protectedCopy: true });
    return true;
  } finally {
    password = '';
    job.close();
  }
}

export function chooseProtection(signal) {
  signal.throwIfAborted();
  const dialog = document.createElement('dialog');
  dialog.id = 'saveChoice';
  dialog.setAttribute('aria-labelledby', 'saveTitle');
  dialog.setAttribute('aria-describedby', 'saveHelp');
  dialog.innerHTML = `
    <h2 id="saveTitle">Come vuoi salvare la copia?</h2>
    <p id="saveHelp">La password vale solo per il file già protetto. Scegli se impostarne una anche per questa copia.</p>
    <button id="saveProtected" class="button primary">${icon('shield')}Imposta una password</button>
    <button id="savePlain" class="button">${icon('download')}Scarica senza password</button>
    <button id="saveCancel" class="dialog-close" aria-label="Annulla">×</button>`;
  document.body.append(dialog);
  return new Promise(resolve => {
    const cancel = () => dialog.close();
    signal.addEventListener('abort', cancel, { once: true });
    dialog.querySelector('#saveProtected').onclick = () => dialog.close('protected');
    dialog.querySelector('#savePlain').onclick = () => dialog.close('plain');
    dialog.querySelector('#saveCancel').onclick = cancel;
    dialog.onclose = () => {
      signal.removeEventListener('abort', cancel);
      dialog.remove();
      resolve(signal.aborted ? '' : dialog.returnValue);
    };
    dialog.showModal();
  });
}
