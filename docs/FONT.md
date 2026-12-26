# Manrope locale · PdfDelta 2.10

La home e gli strumenti usano [Manrope 4.504 in WOFF2](../vendor/fonts/manrope-variable.woff2). Il [TTF originale](../vendor/fonts/manrope-variable.ttf) resta disponibile per riprodurre le prove e per i test OCR che lo caricano direttamente. L’applicazione richiede dal proprio dominio solo il WOFF2, disponibile anche nella cache offline.

| Risorsa | Byte su disco | SHA-256 |
| --- | ---: | --- |
| TTF | 165.420 | `d0639be45d0af36e798172419d7bd173c4bd4f29e2b76cbb69db1d11bf8b0a40` |
| WOFF2 | 53.244 | `c34149a924eabae8f46418c2090f78f1490a92dc8cce66ebff6065ec357594f5` |

La differenza è di **112.176 byte (67,8%)** per il file del font. I byte effettivamente trasferiti dipendono anche dalla compressione HTTP e dalla cache del browser.

## Licenza

Entrambi i formati mantengono la [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/). La licenza permette la distribuzione con il software mantenendo le condizioni e gli avvisi del font. Il [file di licenza locale](../vendor/fonts/OFL-Manrope.txt) non dichiara nomi riservati. La [FAQ SIL, sezioni 2.2–2.2.2](https://openfontlicense.org/ofl-faq/), descrive le condizioni per la compressione WOFF e WOFF2.

Conservare insieme al font la licenza e l’avviso di The Manrope Project Authors. L’avviso nel file di licenza riporta 2018, quello nella tabella `name` del TTF riporta 2019. Entrambi sono conservati. La conversione mantiene integralmente `name`, compresi autore, nome e licenza. Non aggiunge metadati WOFF specifici. Vedi anche [l’elenco delle dipendenze distribuite](../vendor/THIRD_PARTY.md).

## Rigenerazione e verifica

Dalla radice del progetto, con PowerShell 7 e Python 3.12. Il primo comando installa gli strumenti solo nella cartella di lavoro ignorata da Git. Nessuna dipendenza aggiuntiva viene caricata dal sito.

```powershell
python -m pip install --no-cache-dir --disable-pip-version-check --no-user --only-binary=:all: --target dist/font210 fonttools==4.69.1 brotli==1.2.1
$env:PYTHONPATH = (Resolve-Path 'dist/font210').Path
@'
from pathlib import Path
from fontTools.ttLib import TTFont, woff2
import hashlib
src = Path('vendor/fonts/manrope-variable.ttf')
dst = src.with_suffix('.woff2')
woff2.compress(src, dst, transform_tables=['glyf', 'loca', 'hmtx'])
a,b = TTFont(src), TTFont(dst)
assert a.getGlyphOrder() == b.getGlyphOrder()
assert a.getBestCmap() == b.getBestCmap()
assert a['hmtx'].metrics == b['hmtx'].metrics
assert set(a.reader.keys()) - {'DSIG'} == set(b.reader.keys())
assert a.reader['DSIG'] == bytes.fromhex('0000000100000000')
for tag in b.reader.keys():
    if tag != 'head': assert a.reader[tag] == b.reader[tag], tag
assert a['head'].flags ^ b['head'].flags == 2048
assert all(x == y or i in {8,9,10,11,16} for i,(x,y) in enumerate(zip(a.reader['head'],b.reader['head'])))
for path in (src,dst):
    print(path, path.stat().st_size, hashlib.sha256(path.read_bytes()).hexdigest())
'@ | python -X utf8 -
```

Il confronto usa le tabelle decompresse. I 742 glifi, l’ordine, i 678 caratteri mappati, gli spaziamenti e le variazioni coincidono. L’asse `wght` conserva l’intervallo 200–800 e le sette istanze nominali. Il valore `unitsPerEm` è 2000.

Le differenze strutturali sono circoscritte alla rimozione della tabella `DSIG` con zero firme e al checksum e flag di compressione della tabella `head`. Lo script controlla esplicitamente queste eccezioni e confronta le altre tabelle byte per byte.

## Risultati sul sito locale

Playwright su Windows, pagina a 1366 × 840 e 390 × 844 pixel, scala 1. Il confronto è tra formati dello stesso font all’interno di ciascun motore. I caratteri di prova includono le vocali accentate maiuscole e minuscole, simbolo dell’euro, cifre e punteggiatura. Tre frasi, due corpi (15,5 e 36 px) e undici pesi producono 66 campioni per motore. Gli undici pesi si distinguono nel rendering del campione da 36 px.

| Motore | Campioni con metriche o pixel diversi | Pixel diversi nella home alle due larghezze | JPEG scanner diversi | Immagini rettificate diverse |
| --- | ---: | ---: | ---: | ---: |
| Chromium 153.0.8010.12 | 0/66 | 0 / 0 | 0/2 | 0/2 |
| Firefox 155.0 | 0/66 | 0 / 0 | 0/2 | 0/2 |
| WebKit 26.6 | 0/66 | 0 / 0 | 0/2 | 0/2 |

Le [due fotografie sintetiche dello scanner](SCANNER-DEMO.md) misurano 1350 × 1800 pixel. Il confronto comprende i JPEG generati e i pixel dopo rilevamento dei bordi e correzione prospettica a colori. In una seconda prova sul sito locale con WOFF2 ogni motore ha richiesto il font una volta, con risposta HTTP 200 e tipo `font/woff2`. Dopo il ritaglio basato sull’anteprima, l’OCR italiano ha letto **4.990,00 e cinque voci su cinque** su entrambe le immagini in tutti e tre i motori. Sono prove su dati sintetici e schermi simulati. Non misurano telefoni fisici, velocità percepita o leggibilità per utenti reali.

## Ripetere il confronto nel browser

Con le dipendenze del progetto e i browser Playwright installati, il comando seguente serve il sito in locale e modifica in memoria soltanto il riferimento al font per la variante TTF. Verifica le metriche DOM e Canvas, le impronte dei pixel, le schermate della home e i campioni dello scanner. Non cambia HTML o CSS sul disco.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path 'dist/playwright-browsers').Path
@'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, firefox, webkit } from '@playwright/test';
import local from './verify-local.js';

const site = await local.startStaticServer();
const html = await readFile('index.html', 'utf8');
const css = await readFile('styles.css', 'utf8');
async function collect(browser, format) {
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce', colorScheme: 'light' });
  const errors = [], fonts = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (r.url().includes('manrope-variable.')) fonts.push([r.status(), r.headers()['content-type']]);
  });
  await page.route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== site.origin) return route.abort();
    if (format === 'ttf' && pathname === '/') {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html.replaceAll('woff2', 'ttf') });
    }
    if (format === 'ttf' && pathname === '/styles.css') {
      const body = css.replace('manrope-variable.woff2', 'manrope-variable.ttf').replace('format("woff2")', 'format("truetype")');
      return route.fulfill({ contentType: 'text/css; charset=utf-8', body });
    }
    return route.continue();
  });
  await page.goto(site.origin);
  await page.locator('#visualWorkspace[data-flow=ready]').waitFor({ state: 'attached' });
  const result = await page.evaluate(async () => {
    const hash = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join('.');
    const samples = [], scanner = [];
    const phrases = ['Perché è già lì? ÀÈÉÌÒÙ àèéìòù · «Città» 4.990,00 €',
      'Identità visiva · Caffè, attività, più, così, qualità, po’', 'PdfDelta 2026 0123456789 100 % – ß ñ œ ç'];
    const span = document.createElement('span');
    span.style.cssText = 'position:fixed;white-space:nowrap';
    document.body.append(span);
    const canvas = document.createElement('canvas');
    canvas.width = 1350;
    canvas.height = 64;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    for (const w of [200,300,400,450,500,550,600,650,700,750,800]) for (const px of [15.5,36]) {
      const desc = w + ' ' + px + 'px Manrope';
      if (!(await document.fonts.load(desc, phrases.join(''))).length) throw Error('Manrope assente');
      span.style.font = g.font = desc;
      for (const text of phrases) {
        span.textContent = text;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.fillStyle = '#111';
        g.fillText(text, 6, 47);
        const box = span.getBoundingClientRect(), m = g.measureText(text);
        samples.push([box.width, box.height, m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight,
          m.actualBoundingBoxAscent, m.actualBoundingBoxDescent, await hash(g.getImageData(0,0,1350,64).data)]);
      }
    }
    span.remove();
    const { scannerExample } = await import('/scanner-demo.mjs');
    const { decodePhoto, release } = await import('/scanner-files.mjs');
    const { detectPaper, rectify } = await import('/scanner-engine.mjs');
    const signal = new AbortController().signal;
    for (const file of await scannerExample({ signal })) {
      const src = await decodePhoto(file, signal);
      const { detected, corners } = await detectPaper(src, { signal });
      if (!detected) throw Error('Foglio non rilevato');
      const crop = await rectify(src, corners, { signal, filter: 'color' });
      const rgba = crop.getContext('2d').getImageData(0,0,crop.width,crop.height).data;
      scanner.push([await hash(await file.arrayBuffer()), crop.width, crop.height, await hash(rgba)]);
      release(src);
      release(crop);
    }
    return { samples, scanner };
  });
  assert.equal(new Set(result.samples.filter((_,i) => i % 6 === 3).map(s => s.at(-1))).size, 11);
  const screens = [];
  for (const [width, height] of [[1366,840], [390,844]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
    const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    screens.push(await page.evaluate(async url => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const c = document.createElement('canvas');
      c.width = image.naturalWidth;
      c.height = image.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
    }, 'data:image/png;base64,' + png.toString('base64')));
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(fonts, [[200, 'font/' + format]]);
  await page.close();
  return { ...result, screens };
}
try {
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch();
    try {
      const ttf = await collect(browser, 'ttf');
      const woff2 = await collect(browser, 'woff2');
      assert.deepEqual(woff2, ttf);
      console.log(engine.name(), browser.version(), 'OK');
    } finally { await browser.close(); }
  }
} finally {
  site.server.close();
  site.server.closeAllConnections();
}
'@ | node --input-type=module -
```

Per ripetere anche i controlli OCR con soglia minima di quattro voci su cinque e la prova di annullamento, usare la [suite scanner](../tests/browser/scanner-demo.spec.mjs).

```sh
npm run test:browsers -- tests/browser/scanner-demo.spec.mjs --reporter=list --output=dist/font-scanner-tests
```
