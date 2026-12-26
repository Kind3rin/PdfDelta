# Intestazioni HTTP di PdfDelta

Il 26 dicembre 2026 alle 03:35 UTC abbiamo eseguito sette richieste GET per ciascun sito, [Vercel](https://pdfdelta.vercel.app/?fbclid=test) e [GitHub Pages](https://kind3rin.github.io/PdfDelta/?fbclid=test). Le 14 risposte hanno restituito **200 senza reindirizzamenti**. Su entrambi i siti gli indirizzi delle risorse nell’HTML usavano la stessa cartella dichiarata da `sw.js`, `assets-c0495614e888d4ec/`.

## Risposte osservate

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

Su Vercel le tre regole generali e la regola di cache per il service worker corrispondevano a [vercel.json](../vercel.json). Le risposte di Pages avevano regole diverse, anche per il service worker. **Nessuno dei due siti ha restituito una CSP come intestazione HTTP.** La direttiva nel file [_headers](../_headers) non compare nelle risposte misurate.

Abbiamo confrontato il valore dell’attributo `content` dei tag `meta` CSP con i sorgenti locali. La corrispondenza era esatta per tutte e quattro le pagine HTML. [index.html](../index.html) ammette il WebAssembly nel contesto degli script, i worker locali e gli URL blob, e include il dominio Supabase in `connect-src`. [privacy.html](../privacy.html) ha una politica distinta e più breve. Il controllo riguarda il testo delle direttive e non misura la loro applicazione nel browser.

## Riproduzione

Dalla radice del progetto, con PowerShell e Node.js, il comando legge le risorse pubbliche della versione attuale. I percorsi delle risorse versionate vengono ricavati dalla home.

```powershell
@'
import { readFileSync } from 'node:fs';
const csp = html => html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1];
for (const base of ['https://pdfdelta.vercel.app/', 'https://kind3rin.github.io/PdfDelta/']) {
  const paths = ['?fbclid=test', 'privacy.html', 'sw.js'];
  for (const path of paths) {
    const url = new URL(path, base);
    if (!url.href.startsWith(base)) throw Error('Percorso inatteso');
    const r = await fetch(url, { redirect: 'manual' });
    console.log(r.status, url.href, Object.fromEntries(r.headers));
    if (path === 'sw.js') console.log((await r.text()).match(/const BUILD = [^;]+/)?.[0]);
    else if (path === paths[0] || path === 'privacy.html') {
      const html = await r.text(), file = path === paths[0] ? 'index.html' : path;
      console.log('CSP meta uguale', !!csp(html) && csp(html) === csp(readFileSync(file, 'utf8')));
      if (path === paths[0]) for (const m of html.matchAll(/(?:src|href)="(assets-[a-f0-9]+\/(?:bootstrap\.mjs|app\.js|styles\.css|vendor\/fonts\/manrope-variable\.ttf))"/g)) paths.push(m[1]);
    } else await r.arrayBuffer();
  }
}
'@ | node --input-type=module
```

La misura riguarda una singola postazione e una versione precisa. Il parametro `fbclid` è sintetico. Le richieste non hanno usato account, PDF o service worker del browser. Non verificano cache già presenti su un dispositivo, aggiornamenti offline, altre reti o versioni successive.
