import { icon } from './icons.mjs';

function createDialog() {
  const dialog = document.createElement('dialog');
  dialog.id = 'passwordDialog';
  dialog.setAttribute('aria-labelledby', 'passwordTitle');
  dialog.setAttribute('aria-describedby', 'passwordFile passwordNotice');
  // Keep the secret out of form submissions, input attributes and page URLs.
  dialog.innerHTML = [
    '<header><span>' + icon('shield') + '</span><div>',
    '<h2 id="passwordTitle">Apri PDF protetto</h2>',
    '<p id="passwordFile" dir="auto"></p></div></header>',
    '<label for="passwordInput">Password di apertura</label>',
    '<div class="password-entry">',
    '<input type="password" id="passwordInput" autocomplete="off" spellcheck="false" autocapitalize="off" autocorrect="off"',
    ' aria-describedby="passwordHelp passwordError" enterkeyhint="go" autofocus required>',
    '<button type="button" id="passwordReveal" aria-controls="passwordInput">Mostra</button></div>',
    '<p id="passwordError" role="alert" hidden></p>',
    '<p id="passwordHelp">PdfDelta verifica la password sul dispositivo e non la salva.</p>',
    '<p id="passwordNotice">Le copie esportate saranno <strong>senza password</strong>. Per proteggerle, scegli <strong>Proteggi PDF</strong> al salvataggio.</p>',
    '<footer><button type="button" class="button" id="passwordCancel">Annulla</button>',
    '<button type="button" class="button primary" id="passwordConfirm" aria-live="polite">Apri PDF</button></footer>',
  ].join('');
  return dialog;
}

export async function askForPassword({ name, signal, open }) {
  signal?.throwIfAborted();
  const dialog = createDialog();
  const $ = id => dialog.querySelector('#password' + id);
  const input = $('Input'), confirm = $('Confirm'), reveal = $('Reveal'), error = $('Error');
  $('File').textContent = name;
  const controller = new AbortController();
  const attempt = controller.signal;
  const cancel = () => controller.abort(new DOMException('Apertura annullata. I documenti e le modifiche sono invariati.', 'AbortError'));
  const visibility = shown => {
    input.type = shown ? 'text' : 'password';
    reveal.textContent = shown ? 'Nascondi' : 'Mostra';
    reveal.setAttribute('aria-label', reveal.textContent + ' password');
  };
  const clear = () => {
    input.value = '';
    visibility(false);
  };
  const problem = message => {
    error.textContent = message;
    error.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  };
  const resetError = () => {
    error.hidden = true;
    error.textContent = '';
    input.removeAttribute('aria-invalid');
  };
  const busy = value => {
    input.readOnly = confirm.disabled = reveal.disabled = value;
    confirm.textContent = value ? 'Verifica…' : 'Apri PDF';
  };
  input.oninput = resetError;
  reveal.onclick = () => visibility(input.type === 'password');
  $('Cancel').onclick = cancel;
  dialog.oncancel = event => { event.preventDefault(); cancel(); };
  dialog.onclose = cancel;
  signal?.addEventListener('abort', cancel, { once: true });
  document.body.append(dialog);
  try {
    return await new Promise((resolve, reject) => {
      attempt.addEventListener('abort', () => reject(attempt.reason), { once: true });
      async function submit() {
        if (confirm.disabled || attempt.aborted) return;
        if (!input.value) return problem('Inserisci la password di apertura.');
        resetError();
        busy(true);
        try {
          const pending = open(input.value, attempt);
          clear();
          resolve(await pending);
        } catch (failure) {
          if (attempt.aborted) return;
          if (failure.code !== 'PASSWORD_REQUIRED') return reject(failure);
          busy(false);
          problem('Password non corretta. Controlla maiuscole e minuscole e riprova.');
        }
      }
      confirm.onclick = submit;
      input.onkeydown = event => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        void submit();
      };
      visibility(false);
      dialog.showModal();
    });
  } finally {
    clear();
    signal?.removeEventListener('abort', cancel);
    dialog.onclose = null;
    dialog.close();
    dialog.remove();
  }
}
