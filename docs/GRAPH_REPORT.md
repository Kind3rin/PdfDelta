# PdfDelta 3.1.0 · Dipendenze del browser

[Flussi e responsabilità](CODEBASE-MAP.md) · [Diagramma interattivo](diagrams/pdfdelta.html)

## Moduli dell’app

Analisi del 26 dicembre 2026 sui sorgenti della 3.1.0.
Dai **80 moduli applicativi** elencati in [sw.js](../sw.js) risultano
**161 coppie di moduli collegate**. Il conteggio per tipo comprende 127
dipendenze statiche, 34 chiamate a `import()` e due avvii di worker qpdf.
Tutti i moduli sono raggiungibili da [bootstrap.mjs](../bootstrap.mjs)
senza cicli. La raggiungibilità comprende anche gli strumenti caricati
su richiesta.

| File sorgente | Import statici | Import dinamici o worker |
| --- | --- | --- |
| `bootstrap` | — | `startup`, `workspace`, `workspace-flow`, `app.js` |
| `startup` | `home`, `preferences`, `icons` | `pdf-engine` |
| `preferences` | `tool-catalog` | — |
| `app.js` | `icons`, `tool-catalog`, `preferences`, `editor-renderer`, `editor-geometry`, `editor-history`, `pdf-compress`, `tool-progress` | `office-export`, `comparison-report` |
| `pdf-compress` | `pdf-engine` | `pdf-protect-worker` |
| `compression-dialog` | `icons`, `workspace-model`, `pdf-engine`, `pdf-compress`, `compression-target`, `compression-preview` | — |
| `compression-preview` | `pdf-engine`, `icons` | — |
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
| `studio` | `studio-icons`, `studio-sheet` | — |
| `studio-sheet` | `pdf-engine`, `studio-marks`, `studio-signature`, `studio-icons`, `studio-fields`, `studio-touch` | — |
| `studio-fields` | `studio-icons`, `studio-marks` | — |
| `studio-marks` | `studio-form-writer` | — |
| `studio-icons` | `icons` | — |
| `studio-signature` | `icons` | — |
| `workspace` | `workspace-model`, `pdf-engine`, `workspace-reader`, `demo`, `workspace-history`, `studio-marks` | `password-dialog`, `pdf-protect-worker`, `studio-demo`, `compression-demo`, `ocr-document` |
| `workspace-reader` | `pdf-engine`, `icons`, `studio-marks`, `workspace-comparison` | — |
| `workspace-history` | `pdf-engine`, `icons`, `studio-marks` | — |
| `workspace-comparison` | `comparison-pixels`, `pdf-engine`, `icons`, `comparison-text`, `studio-marks` | — |
| `comparison-report` | `pdf-engine`, `comparison-pixels`, `comparison-text` | — |
| `workspace-flow` | `studio-demo`, `studio`, `stationery`, `home`, `workspace-merge`, `icons`, `tool-catalog` | `pdf-protect-worker`, `compression-dialog`, `protect-export` in due punti, `scanner`, `office-dialog`, `workflow`, `split`, `redaction`, `ocr` |
| `workspace-merge` | `icons` | — |
| `scanner` | `icons`, `scanner-crop`, `scanner-engine`, `scanner-files` | `scanner-demo` |
| `scanner-crop` | `scanner-engine` | — |
| `scanner-files` | `scanner-engine` | — |
| `split` | `pdf-engine`, `icons`, `workspace-model`, `split-engine`, `split-preview`, `tool-progress` | — |
| `split-engine` | `pdf-engine` | — |
| `split-preview` | `pdf-engine`, `icons` | — |
| `home` | `tool-search`, `stationery`, `tool-catalog`, `icons` | — |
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
| `workflow` | `pdf-engine`, `icons`, `workflow-model` | — |
| `workflow-model` | `workspace-model` | `pdf-engine`, `pdf-compress` |

I nomi senza estensione indicano file `.mjs`. La tabella mostra solo le
sorgenti con collegamenti interni. Node legge gli import statici con
`vm.SourceTextModule`. Il controllo aggiunge gli `import()` con percorso
letterale e gli avvii dei worker, verifica le destinazioni nella cache e
percorre il grafo a partire da `bootstrap.mjs`. Le 163 occorrenze includono
due coppie ripetute. Il coordinatore carica `protect-export` in due flussi
e `pdf-protect` usa lo stesso modulo per il controllo delle firme e il worker.

Alcuni collegamenti passano per eventi, parametri o funzioni condivise.

- **Catalogo.** [startup.mjs](../startup.mjs) chiama `createHome()` prima
  di caricare il motore PDF. I sei moduli statici raggiungibili da `startup`
  sono `home`, `preferences`, `icons`, `tool-catalog`, `tool-search` e
  `stationery`. Quest’ultimo fornisce le illustrazioni sia alla home sia
  alla schermata di apertura dello strumento.
- **Ricerca degli strumenti.** [home.mjs](../home.mjs) passa a
  [findTools()](../tool-search.mjs) gli strumenti disponibili, la ricerca e
  le etichette visibili. Il modulo distingue «da Word a PDF» da «PDF in Word».
  Per «riduci a 200 KB» è la home a leggere quantità e unità con
  `requestedSize()`. Il coordinatore le riceve in `tool.target` e le passa
  da `applyTool()` a `openTarget()`.
- **Apertura anticipata.** Se la persona sceglie i file mentre il motore
  si carica, `startup` può conservarli in `pending.files` insieme allo
  strumento richiesto. `catalog.connect()` chiama prima il gestore dello
  strumento e poi `receiveFiles()`. Per un esempio può invece passare il
  worker di lettura già preparato da `pdf-engine`. Annullare la richiesta
  elimina i riferimenti in attesa e chiude l’eventuale worker.
- **Preferenze.** [preferences.mjs](../preferences.mjs) condivide tema e
  preferiti tra il catalogo e `app.js`. `setTheme()` aggiorna sia il tema
  della pagina sia il metadato `theme-color` per il browser.
  `toggleFavorite()` aggiorna le viste con `pdfdelta-favorites`.
  Le impostazioni durano fino alla ricarica o alla chiusura della pagina.
- **Studio.** [workspace-flow.mjs](../workspace-flow.mjs) passa il
  workspace a [initStudio()](../studio.mjs). La pagina singola e la
  griglia condividono miniature, selezione, cronologia e comandi di
  download. Il selettore degli strumenti viene richiamato tramite
  `#flowAllTools`. Questo passaggio avviene nel DOM.
- **Aggiunte alle pagine.** [studio-sheet.mjs](../studio-sheet.mjs)
  passa i nuovi elementi a `workspace.studioMark()`. Il modello salva
  lo stato della singola pagina con `PageHistory.mark()`.
  [studio-marks.mjs](../studio-marks.mjs) mette a disposizione le
  trasformazioni geometriche, la composizione visiva e le istruzioni
  per la copia finale. Lettore, confronto e cronologia importano lo stesso modulo.
  La firma di [studio-signature.mjs](../studio-signature.mjs) è un PNG
  generato sul dispositivo.
- **Moduli.** [studio-demo.mjs](../studio-demo.mjs) fornisce il PDF e le
  definizioni iniziali dell’esempio. [studio-fields.mjs](../studio-fields.mjs)
  prepara i valori dei campi della sessione. `workspace.studioValues()`
  applica tutte le risposte in una singola voce della cronologia.
  [studio-form-writer.mjs](../studio-form-writer.mjs) condivide validazione,
  disegno in anteprima e creazione dei campi AcroForm con `studio-marks`.
- **Zoom.** [studio-touch.mjs](../studio-touch.mjs) riceve da `studio-sheet`
  le funzioni per interrompere il tratto e ridisegnare la pagina. La variazione
  di scala non modifica le coordinate delle aggiunte.
- **Documento intero.** Se tutte le pagine di una sola sorgente sono
  ancora nell’ordine iniziale, `compose()` può riutilizzare il file
  invariato. In presenza di modifiche importa `assertUnsigned()` da
  `pdf-protect-worker.mjs` per controllare le firme digitali prima di
  riaprire una copia della sorgente. In questo percorso il controllo
  avviene senza avviare un worker aggiuntivo.
- **Limite di peso.** `openTarget()` verifica le firme delle sorgenti e
  chiama `workspace.prepareDocument()`. Il coordinatore riceve dal modulo
  di avvio la funzione per caricare i due CSS di `#compressionResources`.
  [La finestra](../compression-dialog.mjs) passa a [chooseTarget()](../compression-target.mjs)
  una funzione che richiama `compressPdf()` sullo stesso file di partenza.
  [L’anteprima](../compression-preview.mjs) usa un worker PDF.js per la
  coppia di documenti. Il download lascia aperto il confronto. Solo
  **Applica al documento** passa la nuova copia ad `applyDocument()`.
  Gli import di `pdf-protect-worker` per `assertUnsigned()` non avviano qpdf.
- **Compressione in serie.** [workflow.mjs](../workflow.mjs) importa
  `createBatchReader()` da [pdf-engine.mjs](../pdf-engine.mjs) e passa il
  lettore di ogni esecuzione a `processPdf()` di [workflow-model.mjs](../workflow-model.mjs).
  [pdf-compress.mjs](../pdf-compress.mjs) richiede il worker PDF.js solo
  per elaborare le immagini compatibili. Il singolo documento viene
  chiuso dopo l’uso. Il worker rimane disponibile per il successivo PDF
  del lotto e viene distrutto nel blocco `finally` del coordinatore.
- **Esempi locali.** `startup.mjs` accetta 18 valori di `?demo` e
  `workspace-flow.mjs` avvia il percorso richiesto con `launchDemo()`.
  Tra questi ci sono `proposta`, `confronto`,
  `firma`, `oscuramento`, `ocr`, `misto`, `automazioni`, `proteggi`, `dividi`, `word`, `excel` e `powerpoint`
  oltre a `scanner`, `office`, `docx`, `xlsx`, `pptx` e `compressione`.
  Con `?demo=compressione` il workspace genera [Atlante alpino](../compression-demo.mjs)
  e il coordinatore apre la finestra con il primo calcolo a 500 KB.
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
  `?demo=office` prepara i tre esempi nella stessa coda.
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

I conteggi derivano da [sw.js](../sw.js) e dal [manifesto PDF.js](../vendor/pdfjs-assets.js).
Per la build si applica la regola di accorpamento delle 168 CMap prevista
da [build-site.mjs](../scripts/build-site.mjs). Sono valori attesi dal
codice, da confrontare con l’installazione effettiva di ogni rilascio.

| Insieme | URL | Contenuto |
| --- | ---: | --- |
| `PAGES` | 3 | Radice, `index.html` e `privacy.html` |
| `STATIC` | 3 | Manifesto e due icone di installazione |
| `BUNDLE` | 317 | 203 risorse PDF.js e 114 voci esplicite, inclusi gli 80 moduli, 20 CSS e qpdf |
| `ASSETS` | **323** | URL distinti dell’app, installati singolarmente in sviluppo |
| `INSTALL_ASSETS` nella build | **156** | 155 URL comuni e un file contenente le 168 CMap di PDF.js |
| `ASSET_URLS` | **328** | I 323 URL dell’app più cinque risorse OCR recuperabili su richiesta |

Il manifesto comprende i nove moduli dello Studio, i quattro fogli
di stile, il carattere Caveat per le firme digitate e le licenze di
[Caveat](../vendor/fonts/OFL-Caveat.txt) e [Phosphor](../vendor/PHOSPHOR-LICENSE.txt).
Comprende anche i moduli e i fogli di stile della compressione,
il catalogo e Manrope WOFF2. Il TTF resta nella distribuzione per le prove OCR.

Durante l’installazione, `cacheMode()` sceglie `default` per gli URL con
l’hash della versione corrente e `reload` per gli altri. I file versionati
richiedono la convalida della cache HTTP tramite `Cache-Control: no-cache`
in [vercel.json](../vercel.json) e [`_headers`](../_headers). Il
[test del primo accesso](../tests/browser/cache-recovery.spec.mjs)
esercita il recupero del modulo di avvio con la cache HTTP attiva.

Per una nuova cache offline, `installShell()` può ripetere una richiesta
che riceve 404 solo sotto `VERSIONED_ROOT`. Il secondo tentativo usa
`reload` e conta nel limite complessivo di due tentativi aggiuntivi.
Il worker attende almeno 300 ms e rinuncia se `Retry-After` richiede più
di due secondi. Una risposta 404 non entra nella cache offline.
[Intestazioni, tentativi e prove locali](HOSTING-HEADERS.md).

Lo scanner usa cinque moduli, `scanner.css` e `scanner-crop.css`.
Tutte e sette le risorse sono incluse nell’installazione. Il rilevamento
e la rettifica delle foto funzionano senza scaricare il motore OCR.

Nella build della 2.12.1, `vendor/pdfjs/cmaps.bin` occupava 1.165.667 byte.
Il controllo su quella versione aveva confrontato tutti i 168 segmenti con
i rispettivi file `.bcmap` nell’ordine del manifesto. Il worker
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
raggruppamento `--no-label`. Il corpus include gli 80 moduli della tabella,
comprese le destinazioni, e `sw.js`. Restano esclusi librerie distribuite,
test, script di build, CSS, pagine HTML e documentazione.

| Misura | Valore |
| --- | ---: |
| File di codice | 81 |
| Nodi | 895 |
| Relazioni | 2.578 |
| Relazioni estratte | 2.314 |
| Relazioni inferite | 264 |
| Comunità nell’ultima esecuzione | 38 |

I simboli con più collegamenti sono `downloadBlob()` (72), `getPdfFiles()`
(68), `sanitizeFileName()` (57), `savePdfBytes()` (56), `zipOutputs()` e `icon()` (52 ciascuno).
Per valutare una modifica ai download conviene verificare sia i gestori
storici di `app.js` sia i salvataggi diretti in `workflow.mjs` e `ocr.mjs`.

Le inferenze hanno confidenza media 0,67. Per esempio Graphify associa
`createFormDemo()` a `color()` del lettore Word. Nella demo `color` è un
parametro locale e il lettore Word rimane escluso dal percorso. Per una
dipendenza tra file fa fede la tabella degli import. Per eventi e callback
serve la lettura del sorgente.
Il vecchio grafo del commit `c6911c9a`
comprendeva anche strumenti di sviluppo e configurazione, quindi i conteggi
dei due corpus non sono confrontabili.

La [procedura di rigenerazione](CODEBASE-MAP.md#graphify) produce il grafo
integrale in una cartella temporanea, fuori dai file distribuiti.
