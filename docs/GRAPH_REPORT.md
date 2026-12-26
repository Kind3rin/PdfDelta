# PdfDelta 2.9.0 · Dipendenze del browser

[Flussi e responsabilità](CODEBASE-MAP.md) · [Diagramma interattivo](diagrams/pdfdelta.html)

## Moduli dell’app

Verifica locale del 26 dicembre 2026 sui sorgenti della 2.9.0.
Dai **66 moduli applicativi** elencati in [sw.js](../sw.js) risultano
**121 coppie di moduli collegate**. Il conteggio per tipo comprende 94
dipendenze statiche, 27 chiamate a `import()` e due avvii di worker qpdf.
Tutti i moduli sono raggiungibili da [bootstrap.mjs](../bootstrap.mjs)
senza cicli. La raggiungibilità comprende percorsi opzionali come l’account
e gli strumenti interattivi.

| File sorgente | Import statici | Import dinamici o worker |
| --- | --- | --- |
| `bootstrap` | — | `app.js`, `workspace`, `workspace-flow`, `account` |
| `app.js` | `icons`, `tool-catalog`, `editor-renderer`, `editor-geometry`, `editor-history`, `pdf-compress`, `tool-progress` | `office-export`, `comparison-report` |
| `office-export` | `pdf-engine`, `office-page` | `office-docx`, `office-xlsx`, `office-pptx` |
| `office-dialog` | `icons`, `pdf-engine`, `office-import`, `office-results`, `tool-progress`, `workspace-model` | `office-examples` |
| `office-examples` | `demo`, `office-export` | — |
| `office-results` | `pdf-engine` | — |
| `office-import` | `office-package`, `workspace-model` | `import-docx`, `import-xlsx`, `import-pptx` |
| `import-docx` | `import-docx-headers` | — |
| `import-xlsx` | `import-xlsx-print` | — |
| `import-pptx` | `import-pptx-chart` | — |
| `office-page` | `pdf-engine` | — |
| `office-docx` | `tool-progress`, `office-tables` | — |
| `office-xlsx` | `office-tables`, `tool-progress` | — |
| `office-pptx` | `tool-progress` | — |
| `workspace` | `workspace-model`, `pdf-engine`, `workspace-reader`, `demo`, `workspace-history` | `password-dialog`, `ocr-document` |
| `workspace-reader` | `pdf-engine`, `icons`, `workspace-comparison` | — |
| `workspace-history` | `pdf-engine`, `icons` | — |
| `workspace-comparison` | `comparison-pixels`, `pdf-engine`, `icons`, `comparison-text` | — |
| `comparison-report` | `pdf-engine`, `comparison-pixels`, `comparison-text` | — |
| `workspace-flow` | `home`, `workspace-merge`, `icons`, `tool-catalog` | `protect-export` in due punti, `scanner`, `office-dialog`, `workflow`, `split`, `redaction`, `ocr` |
| `workspace-merge` | `icons` | — |
| `scanner` | `icons`, `scanner-crop`, `scanner-engine`, `scanner-files` | `scanner-demo` |
| `scanner-crop` | `scanner-engine` | — |
| `scanner-files` | `scanner-engine` | — |
| `split` | `pdf-engine`, `icons`, `workspace-model`, `split-engine`, `split-preview`, `tool-progress` | — |
| `split-engine` | `pdf-engine` | — |
| `split-preview` | `pdf-engine`, `icons` | — |
| `home` | `tool-catalog`, `icons` | — |
| `pdf-engine` | — | `pdf-unlock` |
| `pdf-unlock` | — | `pdf-unlock-worker` tramite `new Worker` |
| `password-dialog` | `icons` | — |
| `protect-export` | `tool-progress`, `protect-dialog`, `pdf-protect`, `icons` | — |
| `protect-dialog` | `icons`, `pdf-protect` | — |
| `pdf-protect` | `pdf-protect-worker` per `assertUnsigned` | `pdf-protect-worker` tramite `new Worker` |
| `ocr` | `icons`, `ocr-document`, `pdf-engine`, `ocr-review` | — |
| `ocr-document` | `pdf-engine`, `ocr-engine`, `scan-geometry`, `ocr-mixed` | — |
| `ocr-mixed` | `scan-geometry` | — |
| `ocr-review` | `scan-geometry` | — |
| `redaction` | `icons` | — |
| `workflow` | `icons`, `workflow-model` | — |
| `workflow-model` | `workspace-model` | `pdf-engine`, `pdf-compress` |
| `account` | `icons`, `account-config`, `account-preferences`, `tool-catalog` | — |

I nomi senza estensione indicano file `.mjs`. La tabella mostra solo le
sorgenti con collegamenti interni. Node legge gli import statici con
`vm.SourceTextModule`. Il controllo aggiunge gli `import()` con percorso
letterale e gli avvii dei worker, verifica le destinazioni nella cache e
percorre il grafo a partire da `bootstrap.mjs`. Le 123 occorrenze includono
due coppie ripetute. Il coordinatore carica `protect-export` in due flussi
e `pdf-protect` usa lo stesso modulo per il controllo delle firme e il worker.

Alcuni collegamenti passano per eventi, parametri o funzioni condivise.

- **Esempi locali.** `workspace-flow.mjs` riconosce i valori `proposta`, `confronto`,
  `firma`, `oscuramento`, `ocr`, `misto`, `automazioni`, `proteggi`, `dividi`, `word`, `excel` e `powerpoint`
  del parametro `?demo`.
  Il link `?demo=automazioni` attiva lo stesso pulsante **Prova con 3 PDF
  di esempio** disponibile a coda vuota. Il coordinatore passa la funzione
  `workspace.createDemoBatch` a `openWorkflow` tramite `onExample`.
  [demo.mjs](../demo.mjs) genera i tre PDF sul dispositivo. L’utente
  decide quando avviare l’elaborazione. Per le tre conversioni Office,
  `createOfficeDemo()` prepara lo stesso preventivo con testo, grafica e tabella.
- **Scanner PDF.** `scanPhotos()` apre `openScanner()` e fornisce `add`
  e `download`. Con `?demo=scanner`, `scannerExample()` genera due JPEG
  locali. Sia il controllo degli angoli sia la creazione delle pagine
  usano [scanner-engine.mjs](../scanner-engine.mjs). `createScan()` usa
  `window.PDFLib` per comporre il PDF. Il coordinatore può aprire il file
  tramite `workspace.open()` e, dopo la chiusura dello scanner, richiamare
  l’OCR con `#quickOcr`. [Misure e limiti](SCANNER-ENGINE.md).
- **Importazione Office.** I valori `docx`, `xlsx` e `pptx` di `?demo`
  attivano `openOffice()` con un esempio prodotto sul dispositivo.
  La finestra chiama `convertOffice()` di `office-import.mjs` per ogni
  documento. I tre moduli `import-*.mjs` ricevono il contesto condiviso
  e aggiungono le pagine con pdf-lib. I moduli dedicati gestiscono
  [intestazioni e piè di pagina](../import-docx-headers.mjs),
  [aree di stampa](../import-xlsx-print.mjs) e
  [grafici vettoriali](../import-pptx-chart.mjs). I grafici usano solo i
  dati presenti nel proprio XML, senza passare per il convertitore Excel.
- **Selezione dei risultati Office.** `convertOffice()` restituisce anche
  il numero di pagine. La finestra mantiene le esclusioni per documento.
  [office-results.mjs](../office-results.mjs) usa i limiti di `pdf-engine`
  e `window.PDFLib` per ricomporre la selezione. `officeResult()` serve
  il download dei singoli file, lo ZIP, l’unione e il passaggio al
  workspace. Il coordinatore fornisce i callback `download` e `add`.
  Quest’ultimo chiama `workspace.open()`.
- **Password.** Il workspace passa `requestPassword` a `readEditableSource()`.
  La finestra riceve la funzione di apertura dal motore PDF. In uscita
  `protectCopies()` verifica le firme delle sorgenti e passa al worker un
  file alla volta. `privateSession` indica al coordinatore quando chiedere
  una scelta esplicita sul download. [Dettagli e limiti](PROTECTION.md).
- **Unione e divisione.** `createMergePanel(workspace)` delega il riordino
  dei blocchi a `workspace.moveBlock()`. Con `?demo=dividi` il workspace
  crea un dossier con tre segnalibri tramite `createSplitDemo()`. Il
  coordinatore passa la funzione di download a `openSplit()`. I singoli
  PDF o lo ZIP vengono scaricati senza sostituire il documento aperto.
- **Versioni e confronto.** Con `?demo=confronto` il workspace apre due
  versioni del preventivo. La finestra di cronologia riceve `compare`
  tramite callback. Per le differenze a video e i report HTML dei due PDF
  si usano gli stessi moduli [pixel](../comparison-pixels.mjs) e
  [testo](../comparison-text.mjs). Solo il download richiede
  [comparison-report.mjs](../comparison-report.mjs).
- **Importi riconosciuti con OCR.** In [workspace-reader.mjs](../workspace-reader.mjs)
  `indexText()` distingue gli spazi interni dai cambi di riga e dalle
  colonne distanti. `occurrences()` ignora gli spazi accanto a punti e
  virgole tra una cifra e un gruppo di due o tre cifre. Cercando
  `4.990,00` si trova così anche `4.990, 00`. Il lettore riconduce gli
  intervalli alle posizioni originali per evidenziare l’importo.
  [Test di ricerca ed evidenziazione](../tests/browser/reader-search.spec.mjs).
- **Ricerca e scansioni.** Se la ricerca non trova risultati in un documento
  con testo, **Cerca nelle immagini** invia `pdfdelta-search-images` con
  il termine cercato. `workspace-flow.mjs` attiva `#quickOcr` e riceve
  `pdfdelta-interactive`. Passa `mixed: true` a `openOcr` e ripete la
  ricerca dopo l’applicazione della copia. Se il PDF è privo di testo
  il lettore propone invece l’OCR standard. Con `?demo=misto` la funzione
  `createMixedDemo()` in [demo.mjs](../demo.mjs) genera una nota spese
  di due pagine con ricevute nelle immagini.
- **Oscuramento.** `redaction.mjs` usa `window.pdfjsLib` e `window.PdfEngine`
  configurati da `pdf-engine.mjs` e `window.PDFLib` caricato dalla pagina.
  Il solo import statico delle icone non descrive l’elaborazione del PDF.
- **Applicazione delle copie.** OCR, oscuramento e automazioni ricevono
  `onApply(file, summary)`. Il coordinatore riapre il PDF con la stessa
  funzione `applyDocument` usata per gli eventi `pdfdelta-output` con `apply`.

Gli import verso le librerie in `vendor` restano fuori dal conteggio.
[office-page.mjs](../office-page.mjs) e [ocr-mixed.mjs](../ocr-mixed.mjs)
usano `OPS` e `Util`
della stessa distribuzione locale di PDF.js caricata da `pdf-engine.mjs`.
I tre generatori Office usano `window.JSZip` tramite la libreria inclusa
nella pagina e delegano a `writeArchive` la compressione annullabile.

## Confine della cache

Il controllo Node ha eseguito [sw.js](../sw.js) in un contesto locale con
`self.registration.scope` di prova, caricato il [manifesto PDF.js](../vendor/pdfjs-assets.js)
e verificato l’esistenza dei percorsi nel progetto.

| Insieme | URL | Contenuto |
| --- | ---: | --- |
| `PAGES` | 3 | Radice, `index.html` e `privacy.html` |
| `STATIC` | 3 | Manifesto e due icone di installazione |
| `BUNDLE` | 294 | 203 risorse PDF.js e 91 voci esplicite, inclusi i 66 moduli, 14 CSS, qpdf e il client account |
| `ASSETS` | **300** | URL distinti dell’app, installati singolarmente in sviluppo |
| `INSTALL_ASSETS` nella build | **133** | 132 URL comuni e un file contenente le 168 CMap di PDF.js |
| `ASSET_URLS` | **305** | I 300 URL dell’app più cinque risorse OCR recuperabili su richiesta |

L’installazione comprende i quattro nuovi moduli Office. Lo scanner
usa cinque moduli, `scanner.css` e `scanner-crop.css`.
Tutte e sette le risorse sono incluse nell’installazione. Il rilevamento
e la rettifica delle foto funzionano senza scaricare il motore OCR.

Nella build locale, `vendor/pdfjs/cmaps.bin` occupa 1.165.667 byte.
Il controllo ha confrontato tutti i 168 segmenti con i rispettivi file
`.bcmap`, nell’ordine del manifesto. I contenuti coincidono. Il worker
risponde agli URL individuali estraendo dal pacchetto i byte necessari.
I file singoli restano disponibili per la prima apertura e in assenza del
worker. La riduzione riguarda il numero di richieste di installazione.

Il worker OCR, il codice JavaScript e WASM del motore e i due modelli
linguistici sono in [vendor/ocr](../vendor/ocr/README.md).
La [build](../scripts/build-site.mjs) copia anche questi file nella cartella
della versione. Il browser li carica quando serve il riconoscimento.
Il primo uso di una lingua richiede rete se mancano le risorse in cache.
Una nuova build cambia il nome della cache, quindi si può rendere necessario
un nuovo download. I conteggi descrivono gli URL del sorgente e non misurano
le richieste di una specifica sessione.

## Graphify

Estrazione locale con `graphifyy==0.9.18` in modalità `--code-only` e
raggruppamento `--no-label`. Il corpus include i 66 moduli della tabella,
comprese le destinazioni, e `sw.js`. Restano esclusi librerie distribuite,
test, script di build, CSS, pagine HTML e documentazione.

| Misura | Valore |
| --- | ---: |
| File di codice | 67 |
| Nodi | 786 |
| Relazioni | 2.306 |
| Relazioni estratte | 2.069 |
| Relazioni inferite | 237 |
| Comunità nell’ultima esecuzione | 30 |

I simboli con più collegamenti sono `downloadBlob()` (72), `getPdfFiles()`
(68), `sanitizeFileName()` (57), `savePdfBytes()` (56) e `zipOutputs()` (52).
Per valutare una modifica ai download conviene verificare sia i gestori
storici di `app.js` sia i salvataggi diretti in `workflow.mjs` e `ocr.mjs`.

Le inferenze hanno confidenza media 0,66. Alcune associano identificatori
generici come `key` o `label` a funzioni omonime in altri moduli. Per una
dipendenza tra file fa fede la tabella degli import. Per eventi e callback
serve la lettura del sorgente. Il vecchio grafo del commit `c6911c9a`
comprendeva anche strumenti di sviluppo e configurazione, quindi i conteggi
dei due corpus non sono confrontabili.

La [procedura di rigenerazione](CODEBASE-MAP.md#graphify) produce il grafo
integrale in una cartella temporanea, fuori dai file distribuiti.
