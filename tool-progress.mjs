// One operation at a time. Never put this dialog inside the inert workspace.
export class ToolProgress {
  #controller = new AbortController();
  #dialog = document.createElement('dialog');
  #timer;
  #lastYield = performance.now();
  #file = '';

  constructor(name) {
    const dialog = this.#dialog;
    dialog.className = 'tool-progress';
    dialog.setAttribute('aria-labelledby', 'toolProgressTitle');
    dialog.innerHTML = `
      <h2 id="toolProgressTitle"></h2>
      <p role="status" id="toolProgressLabel"></p>
      <progress aria-labelledby="toolProgressLabel"></progress>
      <button id="toolCancel" type="button">Annulla operazione</button>`;
    dialog.querySelector('h2').textContent = name;
    const cancel = dialog.querySelector('button');
    cancel.onclick = () => {
      cancel.disabled = true;
      this.update('Annullamento in corso…');
      this.#controller.abort(new DOMException('Operazione annullata. I file sono invariati.', 'AbortError'));
    };
    dialog.oncancel = event => {
      event.preventDefault();
      cancel.click();
    };
    this.update('Preparazione dei file…');
    document.body.append(dialog);
    this.#timer = setTimeout(() => dialog.showModal(), 300);
  }

  get signal() { return this.#controller.signal; }

  update(message, done, total) {
    this.signal.throwIfAborted();
    const bar = this.#dialog.querySelector('progress');
    if (total) {
      bar.max = total;
      bar.value = done;
    } else {
      bar.removeAttribute('value');
    }
    this.#dialog.querySelector('p').textContent = message;
  }

  file(index, total) {
    this.#file = total > 1 ? `File ${index} di ${total} · ` : '';
    this.update(`File ${index} di ${total}`, index - 1, total);
  }

  async step(index, total, unit = 'Pagina') {
    this.update(`${this.#file}${unit} ${index} di ${total}`, index - 1, total);
    // pdf-lib may complete many small pages in the microtask queue.
    // Give the browser a chance to paint and dispatch touch/keyboard events.
    if (performance.now() - this.#lastYield > 40) {
      await new Promise(resolve => setTimeout(resolve, 0));
      this.#lastYield = performance.now();
      this.signal.throwIfAborted();
    }
  }

  async render(task) {
    const cancel = () => task.cancel();
    this.signal.addEventListener('abort', cancel, { once: true });
    try { await task.promise; }
    finally { this.signal.removeEventListener('abort', cancel); }
    this.signal.throwIfAborted();
  }

  close() {
    clearTimeout(this.#timer);
    this.#dialog.close();
    this.#dialog.remove();
  }
}

// JSZip's generateAsync() has no stop API. Pause its stream and discard partial
// output on cancellation, including when a single source has many pages.
export function writeArchive(zip, progress) {
  progress.update('Preparazione archivio…', 0, 100);
  const stream = zip.generateInternalStream({
    type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 },
  });
  const { signal } = progress;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let last = 0;
    const cancel = () => {
      stream.pause();
      chunks.length = 0;
      reject(signal.reason);
    };
    signal.addEventListener('abort', cancel, { once: true });
    stream.on('data', (data, metadata) => {
      if (signal.aborted) return;
      chunks.push(data);
      const percent = Math.floor(metadata.percent);
      if (percent > last) {
        progress.update(`Preparazione archivio · ${percent}%`, percent, 100);
        last = percent;
      }
    });
    stream.on('error', error => {
      signal.removeEventListener('abort', cancel);
      reject(error);
    });
    stream.on('end', () => {
      signal.removeEventListener('abort', cancel);
      if (!signal.aborted) resolve(new Blob(chunks, { type: 'application/zip' }));
    });
    stream.resume();
  });
}
