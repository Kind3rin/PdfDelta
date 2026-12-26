import { icon } from './icons.mjs';
import { validatePassword } from './pdf-protect.mjs';

const glyph = d => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const lock = glyph('M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2zm1 0V7a5 5 0 0 1 10 0v3m-5 5v2');
const eye = glyph('M2 12c5-9 15-9 20 0-5 9-15 9-20 0Zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0');
const hide = glyph('M3 3l18 18M9 5.7Q17 4 22 12l-2.7 3.5M5 8.5 2 12q5.5 9 13.5 5.9M10 10a3 3 0 0 0 4 4');
const generate = glyph('M3 18l12-12 3 3L6 21H3Zm9-9 3 3M5 3v5M2.5 5.5h5M19 14v5m-2.5-2.5h5M20 2v3m-1.5-1.5h3');

// Exactly 64 characters. Each group uses six independent, unbiased draws.
function randomPassword() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@';
  const bytes = new Uint8Array(24);
  try {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (n, i) => (i && i % 6 === 0 ? '-' : '') + alphabet[n & 63]).join('');
  } finally { bytes.fill(0); }
}

function build(count) {
  const modal = document.createElement('dialog');
  modal.id = 'protectDialog';
  modal.setAttribute('aria-labelledby', 'protectTitle');
  modal.setAttribute('aria-describedby', 'protectSummary protectNotice');
  const summary = count === 1 ? 'Scegli una password per aprire il PDF.'
    : `La stessa password aprirà tutti e ${count} i PDF. I nomi dei file resteranno visibili nello ZIP.`;
  const settings = 'type="password" autocomplete="new-password" spellcheck="false" autocapitalize="off" autocorrect="off" required';
  // No field names or HTTP action. The password stays in the input properties.
  modal.innerHTML = `
    <form method="dialog" novalidate autocomplete="off">
      <header>
        <span class="protect-badge">${lock}</span>
        <h2 id="protectTitle">Proteggi PDF</h2>
        <button id="protectClose" class="icon-button" type="button" aria-label="Chiudi">${icon('close')}</button>
      </header>
      <div class="protect-body">
        <p id="protectSummary">${summary}</p>
        <div class="protect-field">
          <label for="protectPassword">Password</label>
          <div class="protect-entry">
            <input id="protectPassword" ${settings} aria-describedby="protectHint" autofocus>
            <button type="button" id="protectShow" aria-controls="protectPassword protectConfirm"
              aria-label="Mostra password" aria-pressed="false">${eye}Mostra</button>
          </div>
          <p id="protectHint">Almeno 10 caratteri. Usa più parole.</p>
        </div>
        <div class="protect-field">
          <label for="protectConfirm">Conferma password</label>
          <input id="protectConfirm" ${settings}>
        </div>
        <div class="protect-actions">
          <button type="button" id="protectGenerate">${generate}Genera password</button>
          <button type="button" id="protectCopy" aria-label="Copia password" disabled>${icon('copy')}Copia</button>
        </div>
        <p id="protectError" role="alert"></p>
        <p id="protectStatus" role="status"></p>
        <div class="protect-note">${icon('shield')}<p id="protectNotice"><strong>Conserva la password.</strong>
          PdfDelta non la salva e non può recuperarla.</p></div>
      </div>
      <footer>
        <button type="button" id="protectCancel" class="button">Annulla</button>
        <button type="submit" id="protectSubmit" class="button primary">
          ${icon('download')}Proteggi e scarica${count > 1 ? ' ZIP' : ''}
        </button>
      </footer>
    </form>`;
  return modal;
}

export async function requestProtection({ count = 1, signal } = {}) {
  if (signal?.aborted || document.getElementById('protectDialog')) return null;
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new RangeError('Scegli da 1 a 10 PDF.');
  const modal = build(count);
  const el = key => modal.querySelector('#protect' + key);
  const password = el('Password'), confirm = el('Confirm'), show = el('Show'), copy = el('Copy');
  const error = el('Error'), status = el('Status');
  const form = modal.querySelector('form');
  let done = false, revision = 0, unseen = false;

  function clearFeedback() {
    status.textContent = error.textContent = '';
    for (const field of [password, confirm]) {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-errormessage');
    }
  }
  function report(message, control, invalid = false) {
    status.textContent = '';
    error.textContent = message;
    if (invalid) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-errormessage', error.id);
    }
    control.focus();
    error.scrollIntoView({ block: 'nearest' });
  }
  function visibility(visible) {
    password.type = confirm.type = visible ? 'text' : 'password';
    show.setAttribute('aria-pressed', String(visible));
    show.setAttribute('aria-label', visible ? 'Nascondi password' : 'Mostra password');
    show.innerHTML = visible ? hide + 'Nascondi' : eye + 'Mostra';
    if (visible && unseen) {
      unseen = false;
      clearFeedback();
      status.textContent = 'Salva la password in un posto sicuro prima di continuare.';
    }
  }
  function edited() {
    revision++;
    clearFeedback();
    copy.disabled = !password.value;
  }
  show.onclick = () => visibility(password.type === 'password');
  password.oninput = () => { unseen = false; edited(); };
  confirm.oninput = clearFeedback;
  el('Generate').onclick = () => {
    try {
      const value = randomPassword();
      password.value = confirm.value = value;
      edited();
      visibility(false);
      unseen = true;
      status.textContent = 'Password generata e confermata. Mostrala o copiala prima di continuare.';
    } catch {
      report('Generazione non disponibile. Inserisci una password a tua scelta.', password);
    }
  };
  copy.onclick = async () => {
    if (!password.value || done) return;
    const current = revision;
    copy.disabled = true;
    clearFeedback();
    try {
      await navigator.clipboard.writeText(password.value);
      if (done || current !== revision) return;
      unseen = false;
      status.textContent = 'Password copiata negli appunti. Salvala in un posto sicuro.';
    } catch {
      if (done || current !== revision) return;
      if (password.type === 'password') report('Copia non disponibile. Mostra la password e copiala manualmente.', show);
      else {
        report('Copia non disponibile. Copia manualmente il testo selezionato.', password);
        password.select();
      }
    } finally {
      if (!done && current === revision) copy.disabled = !password.value;
    }
  };

  return new Promise(resolve => {
    function finish(value) {
      if (done) return;
      done = true;
      signal?.removeEventListener('abort', cancel);
      password.value = confirm.value = '';
      if (modal.open) modal.close();
      modal.remove();
      resolve(value);
    }
    const cancel = () => finish(null);
    form.onsubmit = event => {
      event.preventDefault();
      clearFeedback();
      const reason = validatePassword(password.value);
      if (reason) return report(reason, password, true);
      if (password.value !== confirm.value) return report('Le password non coincidono. Controlla la conferma.', confirm, true);
      if (unseen) return report('Prima di continuare, mostra o copia la password generata.', show);
      finish(password.value);
    };
    modal.oncancel = event => { event.preventDefault(); cancel(); };
    modal.onclose = cancel;
    el('Close').onclick = el('Cancel').onclick = cancel;
    signal?.addEventListener('abort', cancel, { once: true });
    document.body.append(modal);
    modal.showModal();
  });
}
