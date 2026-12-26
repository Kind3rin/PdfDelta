// The same signature check is available before workspace page composition
// and on the actual PDF passed to the disposable encryption worker.
export { assertUnsigned } from './pdf-protect-worker.mjs';

const MAX_BYTES = 100 * 1024 * 1024;
const messages = {
  INVALID_PASSWORD: 'Controlla la password e riprova.',
  INVALID_PDF: 'Il documento non è un PDF valido. Scegli un altro file.',
  FILE_TOO_LARGE: 'Il PDF iniziale o la copia protetta supera 100 MiB. Usa un documento più piccolo.',
  TOO_MANY_PAGES: 'Il limite è di 1.000 pagine per documento.',
  SIGNED_PDF: 'Firma digitale rilevata. Per evitare di invalidarla usa una copia non firmata.',
  ALREADY_ENCRYPTED: 'Il PDF è già protetto. Scegli un documento senza cifratura.',
  ENGINE_UNAVAILABLE: 'Impossibile avviare la protezione PDF. Ricarica la pagina e riprova.',
  RANDOM_UNAVAILABLE: 'Il browser non offre un generatore casuale sicuro. Impossibile proteggere il PDF.',
  ENCRYPTION_FAILED: 'Non è stato possibile proteggere il PDF. Il file originale è intatto.',
  TIMEOUT: 'La protezione richiede troppo tempo. Prova con un PDF più piccolo.',
};

function error(code) {
  if (!Object.hasOwn(messages, code)) code = 'ENCRYPTION_FAILED';
  return Object.assign(new Error(messages[code]), { code });
}

export function validatePassword(password) {
  if (typeof password !== 'string' || !password) return 'Inserisci una password.';
  const tooLong = 'La password può occupare al massimo 127 byte UTF-8. Accorciala.';
  if (password.length > 127) return tooLong;
  if (/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(password)) return 'La password non può contenere caratteri di controllo o interruzioni di riga.';
  if (/^[\s\p{Cf}]+$/u.test(password)) return 'La password non può contenere solo spazi.';
  if (Array.from(password).length < 10) return 'Usa almeno 10 caratteri.';
  const encoded = new TextEncoder().encode(password);
  const bytes = encoded.length;
  encoded.fill(0);
  return bytes > 127 ? tooLong : '';
}

export async function protectPdf(file, { password, signal, timeoutMs = 60000 } = {}) {
  const cancelled = () => new DOMException('Protezione annullata.', 'AbortError');
  if (signal?.aborted) throw cancelled();
  const invalid = validatePassword(password);
  if (invalid) throw Object.assign(new Error(invalid), { code: 'INVALID_PASSWORD' });
  if (!(file instanceof File) || !file.size) throw error('INVALID_PDF');
  if (file.size > MAX_BYTES) throw error('FILE_TOO_LARGE');
  if (typeof globalThis.crypto?.getRandomValues !== 'function') throw error('RANDOM_UNAVAILABLE');
  if (typeof Worker !== 'function') throw error('ENGINE_UNAVAILABLE');
  const duration = Number.isFinite(timeoutMs) && timeoutMs > 0 ? Math.min(timeoutMs, 120000) : 60000;
  return new Promise((resolve, reject) => {
    let worker, timer, settled = false;
    function finish(reason, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker?.terminate();
      if (reason) reject(reason);
      else resolve(result);
    }
    const abort = () => finish(cancelled());
    const secret = new TextEncoder().encode(password);
    password = '';
    try {
      worker = new Worker(new URL('./pdf-protect-worker.mjs', import.meta.url), { type: 'module' });
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) return abort();
      timer = setTimeout(() => finish(error('TIMEOUT')), duration);
      worker.onerror = event => {
        event.preventDefault();
        finish(error('ENGINE_UNAVAILABLE'));
      };
      worker.onmessageerror = () => finish(error('ENCRYPTION_FAILED'));
      worker.onmessage = ({ data }) => {
        if (!data?.ok) return finish(error(data?.code));
        if (!(data.bytes instanceof ArrayBuffer) || !data.bytes.byteLength || data.bytes.byteLength > MAX_BYTES) {
          return finish(error('ENCRYPTION_FAILED'));
        }
        try {
          finish(null, new File([data.bytes], file.name, { type: 'application/pdf' }));
        } catch { finish(error('ENCRYPTION_FAILED')); }
      };
      worker.postMessage({ file, secret }, [secret.buffer]);
    } catch { finish(error('ENGINE_UNAVAILABLE')); }
    finally { if (secret.byteLength) secret.fill(0); }
  });
}
