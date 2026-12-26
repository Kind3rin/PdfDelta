# Intestazioni HTTP di PdfDelta

## Connessioni previste dalla 3.0

La direttiva `connect-src 'self' blob:` in [index.html](../index.html)
e in [`_headers`](../_headers) permette richieste alla stessa origine e
agli URL locali `blob:`. L’app non carica un client di autenticazione e
non contatta un servizio per salvare le preferenze. Tema, preferiti,
vista del catalogo e modelli rimangono nella pagina aperta. La cache del
service worker riguarda le risorse dell’app, compresi i caratteri locali.

La [pagina sulla privacy](../privacy.html) ha una CSP dedicata. Per gli
host che ignorano `_headers` rimangono le direttive nei tag `meta`.
I [controlli locali](../verify-preferences.test.mjs) leggono i sorgenti.
La verifica della versione pubblicata richiede di confrontare separatamente
le intestazioni HTTP e i tag delle due pagine su ciascun host.

## Recuperare un errore temporaneo al primo accesso

Il 26 dicembre 2026, durante la pubblicazione della 2.12.0, l’HTML e il service worker di Vercel indicavano già la cartella `assets-0cb73e3b56209e73`. Una richiesta per `bootstrap.mjs` ha ricevuto un 404 con `Cache-Control: public, max-age=31536000, immutable`. Una richiesta successiva allo stesso URL ha ottenuto il modulo con stato 200. Questa osservazione riguarda la finestra di rilascio e non identifica la causa di ogni segnalazione su telefono.

Per isolare l’effetto dell’intestazione, un server HTTP locale ha risposto 404 alla prima richiesta di un modulo e 200 alle successive. In ogni browser abbiamo aperto il link con un parametro di tracciamento, usato **Riprova** e poi riaperto lo stesso link senza svuotare la cache.

| Browser su Windows | Cache annuale, dopo Riprova e riapertura | Con `no-cache` |
|---|---|---|
| Chromium | Ancora fermo, una sola richiesta in totale | Avvio riuscito in entrambi i casi |
| Firefox | Avvio riuscito | Avvio riuscito in entrambi i casi |
| WebKit | Avvio riuscito | Avvio riuscito in entrambi i casi |

La [prova automatica](../tests/browser/cache-recovery.spec.mjs) usa il vero modulo iniziale con le intestazioni di `vercel.json`. Il server simula il 404. Il test verifica i due stati 404 e 200, la ricerca e il collegamento al motore sullo stesso URL. Non intercetta la rete tramite Playwright perché quell’operazione disattiverebbe la cache HTTP. Per ripeterla usa `npm run test:browsers -- cache-recovery.spec.mjs`.

## Cache di avvio dalla versione 2.12.1

[La build](../scripts/build-site.mjs) assegna a ogni versione una cartella `assets-<16 cifre esadecimali>/`. Il nome cambia quando cambiano i sorgenti distribuiti. Le seguenti regole descrivono la configurazione nel repository. Per verificare gli header realmente distribuiti serve ripetere la misura dopo la pubblicazione.

| Percorso | `Cache-Control` configurato | Uso nel service worker |
| --- | --- | --- |
| `/`, `index.html`, `privacy.html` | `no-cache` | Installazione con `reload`. In navigazione prima la rete con `no-store`, poi la pagina installata in caso di disconnessione, 429 o 5xx. |
| `sw.js`, manifest e icone PNG | `no-cache` | Il browser verifica il worker. Il worker aggiorna il manifest e le icone con `reload` durante l’installazione. |
| Risorse nella cartella della versione | `no-cache` | La cache HTTP può richiedere una nuova verifica. Il worker attivo può ancora servire una copia valida da Cache Storage senza contattare il sito. |

[vercel.json](../vercel.json) applica la regola anche ai percorsi con l’hash di 16 caratteri usando le [regole per le intestazioni di Vercel](https://vercel.com/docs/project-configuration/vercel-json#headers). Per gli host che interpretano [_headers](../_headers), il [segnaposto di Cloudflare Pages](https://developers.cloudflare.com/pages/configuration/headers/#match-a-path) in `/assets-:version/*` accetta una versione di lunghezza variabile. Riservare questo prefisso alle cartelle generate dalla build. GitHub Pages gestisce le intestazioni separatamente.

Il [service worker](../sw.js) usa la cache HTTP predefinita solo per i percorsi previsti nella cartella della versione corrente. In sviluppo e per i nomi stabili richiede un aggiornamento. I parametri dei link, come `?demo=proposta`, restano fuori da Cache Storage. Il font TTF rimane disponibile nella build per le prove, mentre l’installazione scarica il WOFF2 con la [licenza di Manrope](../vendor/fonts/OFL-Manrope.txt). Le risorse OCR opzionali si scaricano al primo utilizzo.

Una nuova versione prepara una cache separata con al massimo otto richieste contemporanee. Accetta risposte locali 200 senza reindirizzamenti, rifiuta l’HTML al posto di una risorsa e controlla che le pagine puntino al foglio di stile della stessa versione. Per un errore di rete, HTTP 408, 429, 5xx o un 404 limitato alle risorse della cartella della versione corrente riprova solo l’URL interessato, una volta, con un massimo di due tentativi aggiuntivi per installazione. Attende almeno 300 ms e rinuncia se `Retry-After` richiede più di due secondi. Se l’installazione fallisce, scarta la cache incompleta e lascia attiva la versione precedente. Se esiste già una cache con lo stesso nome, come negli aggiornamenti di sviluppo, usa l’operazione atomica `Cache.addAll` con reindirizzamenti vietati.

Per ripetere i controlli locali eseguire `node --test verify-security.test.js` e, dopo `npm run build`, `node scripts/check-upgrade.mjs`. Il secondo controllo usa un server locale con `no-store` e verifica il passaggio da un vecchio worker alla nuova versione e l’uso offline. I tempi e il riuso della cache HTTP dipendono anche dal browser e dalle risposte dell’host.

### Prova locale con la politica di cache della 2.10.0

Il 26 dicembre 2026 abbiamo servito la build di prova `assets-e2310b2f9975674e` da un server HTTP locale con le regole della tabella. A ogni apertura in un profilo pulito la prima richiesta di `vendor/qpdf/qpdf.wasm` ha ricevuto un 503 con `Retry-After: 0`. La seconda ha ricevuto il file. Dopo l’installazione abbiamo riaperto `?demo=proposta&fbclid=offline` senza accesso alle risorse del server.

| Browser Playwright su Windows | Richieste al server per ciascuno tra WOFF2, `startup.mjs`, `styles.css`, `pdf-lib.min.js` | Prova di recupero | Pagine visualizzate |
| --- | --- | --- | --- |
| Chromium | 1 | Contesto offline | 3 |
| Firefox | 1 | Contesto offline | 3 |
| WebKit | 2 | Connessioni chiuse dal server, poi prova distinta con 503 su ogni richiesta | 3 in entrambe |

Tutti e tre i browser hanno installato 136 risorse senza parametri nell’URL, licenza inclusa, e nessuno ha richiesto il TTF. In due ulteriori prove Chromium, un reindirizzamento 302 e un errore 503 persistente sullo stesso file hanno impedito l’attivazione e lasciato vuota Cache Storage. Questi risultati riguardano il server di prova e i browser di Playwright. Il comportamento di un telefono reale e le intestazioni di produzione richiedono verifiche separate.

## Misura pubblica precedente alla versione 2.10.0

Il 26 dicembre 2026 alle 03:35 UTC abbiamo eseguito sette richieste GET per ciascun sito, [Vercel](https://pdfdelta.vercel.app/?fbclid=test) e [GitHub Pages](https://kind3rin.github.io/PdfDelta/?fbclid=test). Le 14 risposte hanno restituito **200 senza reindirizzamenti**. Su entrambi i siti gli indirizzi delle risorse nell’HTML usavano la stessa cartella dichiarata da `sw.js`, `assets-c0495614e888d4ec/`.

### Risposte osservate

I percorsi partono dalla radice di ciascuna app, quindi includono `/PdfDelta/` su Pages. Per leggibilità la tabella omette il prefisso della cartella versionata e il parametro `charset=utf-8` dei tipi testuali.

| Percorso | Cartella versionata | Tipo su Vercel | Tipo su Pages |
| --- | --- | --- | --- |
| `?fbclid=test` | No | `text/html` | `text/html` |
| `privacy.html` | No | `text/html` | `text/html` |
| `sw.js` | No | `application/javascript` | `application/javascript` |
| `bootstrap.mjs` | Sì | `application/javascript` | `text/javascript` |
| `app.js` | Sì | `application/javascript` | `application/javascript` |
| `styles.css` | Sì | `text/css` | `text/css` |
| `vendor/fonts/manrope-variable.ttf` | Sì | `font/ttf` | `font/ttf` |

| Intestazione | Vercel | GitHub Pages |
| --- | --- | --- |
| `Cache-Control` per `sw.js` | `no-cache` | `max-age=600` |
| `Cache-Control` per le altre sei risorse | `public, max-age=0, must-revalidate` | `max-age=600` |
| `X-Content-Type-Options` | `nosniff` | Assente |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Assente |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | Assente |
| `Content-Security-Policy` | Assente | Assente |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` | `max-age=31556952` |

Su Vercel le tre regole generali e la regola di cache per il service worker corrispondevano al `vercel.json` dell’epoca. Le risposte di Pages avevano regole diverse, anche per il service worker. **Nessuno dei due siti ha restituito una CSP come intestazione HTTP.** La direttiva nel file [_headers](../_headers) non compare nelle risposte misurate.

Abbiamo confrontato il valore dell’attributo `content` dei tag `meta` CSP con i sorgenti dell’epoca. La corrispondenza era esatta per tutte e quattro le risposte HTML. La versione misurata consentiva anche una connessione al servizio di autenticazione, rimosso nella 3.0. Il controllo riguardava il testo delle direttive. Per valutare la loro applicazione nel browser occorre osservare anche le richieste effettive.

## Riproduzione

Dalla radice del progetto, con PowerShell e Node.js, il comando legge le risorse pubbliche della versione attuale. I percorsi delle risorse versionate vengono ricavati dalla home.

```powershell
@'
import { readFileSync } from 'node:fs';
const csp = html => html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1];
for (const base of ['https://pdfdelta.vercel.app/', 'https://kind3rin.github.io/PdfDelta/']) {
  const paths = ['?fbclid=test', 'index.html', 'privacy.html', 'sw.js', 'manifest.webmanifest', 'app-192.png', 'app-512.png'];
  for (const path of paths) {
    const url = new URL(path, base);
    if (!url.href.startsWith(base)) throw Error('Percorso inatteso');
    const r = await fetch(url, { redirect: 'manual' });
    console.log(r.status, url.href, Object.fromEntries(r.headers));
    if (path === 'sw.js') console.log((await r.text()).match(/const BUILD = [^;]+/)?.[0]);
    else if (path === paths[0] || path === 'privacy.html') {
      const html = await r.text(), file = path === paths[0] ? 'index.html' : path;
      console.log('CSP meta uguale', !!csp(html) && csp(html) === csp(readFileSync(file, 'utf8')));
      if (path === paths[0]) for (const m of html.matchAll(/(?:src|href)="(assets-[a-f0-9]{16}\/(?:(?:bootstrap|startup|preferences)\.mjs|app\.js|styles\.css|vendor\/fonts\/manrope-variable\.(?:woff2|ttf)))"/g)) {
        if (!paths.includes(m[1])) paths.push(m[1]);
      }
    } else await r.arrayBuffer();
  }
}
'@ | node --input-type=module
```

La misura riguarda una singola postazione e una versione precisa. Il parametro `fbclid` è sintetico. Le richieste non hanno usato account, PDF o service worker del browser. Non verificano cache già presenti su un dispositivo, aggiornamenti offline, altre reti o versioni successive.
