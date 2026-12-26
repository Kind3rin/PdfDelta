# PdfDelta 2.1 · Dipendenze del browser

[Flussi e responsabilità](CODEBASE-MAP.md) · [Diagramma interattivo](diagrams/pdfdelta.html)

## Moduli dell’app

Verifica locale del 26 dicembre 2026 sui sorgenti della 2.1.
Dai **28 moduli applicativi** elencati in [sw.js](../sw.js) risultano **44
collegamenti interni**. Sono 32 import statici, 11 import dinamici e il worker
qpdf. Tutti i moduli sono raggiungibili da [bootstrap.mjs](../bootstrap.mjs)
senza cicli. La raggiungibilità comprende percorsi opzionali come l’account
e gli strumenti interattivi.

| File sorgente | Import statici | Import dinamici o worker |
| --- | --- | --- |
| `bootstrap` | — | `app.js`, `workspace`, `workspace-flow`, `account` |
| `app.js` | `icons`, `tool-catalog`, `editor-renderer`, `editor-geometry`, `editor-history`, `pdf-compress`, `tool-progress` | — |
| `workspace` | `workspace-model`, `pdf-engine`, `workspace-reader`, `demo` | `ocr-document` per la scansione di prova |
| `workspace-reader` | `pdf-engine`, `icons` | — |
| `workspace-flow` | `home`, `icons` | `workflow`, `redaction`, `ocr` |
| `home` | `tool-catalog`, `icons` | — |
| `pdf-engine` | — | `pdf-unlock` |
| `pdf-unlock` | — | `pdf-unlock-worker` tramite `new Worker` |
| `ocr` | `icons`, `ocr-document`, `pdf-engine`, `scan-geometry` | — |
| `ocr-document` | `pdf-engine`, `ocr-engine`, `scan-geometry` | — |
| `redaction` | `icons` | — |
| `workflow` | `icons`, `workflow-model` | — |
| `workflow-model` | `workspace-model` | `pdf-engine`, `pdf-compress` |
| `account` | `icons`, `account-config`, `account-preferences`, `tool-catalog` | — |

I nomi senza estensione indicano file `.mjs`. La tabella mostra solo le
sorgenti con collegamenti interni. Node legge gli import statici con
`vm.SourceTextModule`. Il controllo aggiunge gli `import()` con percorso
letterale e il worker applicativo, verifica le destinazioni nella cache e
percorre il grafo a partire da `bootstrap.mjs`.

Alcuni collegamenti passano per eventi, parametri o funzioni condivise.

- **Esempi locali.** `workspace-flow.mjs` riconosce i valori `proposta`,
  `firma`, `oscuramento`, `ocr` e `automazioni` del parametro `?demo`.
  Il link `?demo=automazioni` attiva lo stesso pulsante **Prova con 3 PDF
  di esempio** disponibile a coda vuota. Il coordinatore passa la funzione
  `workspace.createDemoBatch` a `openWorkflow` tramite `onExample`.
  [demo.mjs](../demo.mjs) genera i tre PDF sul dispositivo. L’utente
  decide quando avviare l’elaborazione.
- **Ricerca e scansioni.** Se il lettore non trova testo, il pulsante OCR
  chiude l’anteprima e attiva `#quickOcr`. Il coordinatore risponde a
  `pdfdelta-interactive`. Non serve un import diretto dal lettore a `ocr.mjs`.
- **Oscuramento.** `redaction.mjs` usa `window.pdfjsLib` e `window.PdfEngine`
  configurati da `pdf-engine.mjs` e `window.PDFLib` caricato dalla pagina.
  Il solo import statico delle icone non descrive l’elaborazione del PDF.
- **Applicazione delle copie.** OCR, oscuramento e automazioni ricevono
  `onApply(file, summary)`. Il coordinatore riapre il PDF con la stessa
  funzione `applyDocument` usata per gli eventi `pdfdelta-output` con `apply`.

## Confine della cache

Il controllo Node ha eseguito [sw.js](../sw.js) in un contesto locale con
`self.registration.scope` di prova, caricato il [manifesto PDF.js](../vendor/pdfjs-assets.js)
e verificato l’esistenza dei percorsi nel progetto.

| Insieme | URL | Contenuto |
| --- | ---: | --- |
| `PAGES` | 3 | Radice, `index.html` e `privacy.html` |
| `STATIC` | 3 | Manifesto e due icone di installazione |
| `BUNDLE` | 248 | 203 risorse PDF.js e 45 voci esplicite, inclusi i 28 moduli, sei CSS, qpdf e il client account |
| `ASSETS` | **254** | URL distinti richiesti in fase di installazione |
| `ASSET_URLS` | **259** | I precedenti più cinque risorse OCR recuperabili su richiesta |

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
raggruppamento `--no-label`. Il corpus include i 28 moduli della tabella,
comprese le destinazioni, e `sw.js`. Restano esclusi librerie distribuite,
test, script di build, CSS, pagine HTML e documentazione.

| Misura | Valore |
| --- | ---: |
| File di codice | 29 |
| Nodi | 381 |
| Relazioni | 1.145 |
| Relazioni estratte | 983 |
| Relazioni inferite | 162 |
| Comunità nell’ultima esecuzione | 23 |

I simboli con più collegamenti sono `downloadBlob()` (73), `getPdfFiles()`
(69), `sanitizeFileName()` (57), `savePdfBytes()` (56) e `zipOutputs()` (52).
Per valutare una modifica ai download conviene verificare sia i gestori
storici di `app.js` sia i salvataggi diretti in `workflow.mjs` e `ocr.mjs`.

Le inferenze hanno confidenza media 0,63. Alcune associano identificatori
generici come `key` o `label` a funzioni omonime in altri moduli. Per una
dipendenza tra file fa fede la tabella degli import. Per eventi e callback
serve la lettura del sorgente. Il vecchio grafo del commit `c6911c9a`
comprendeva anche strumenti di sviluppo e configurazione, quindi i conteggi
dei due corpus non sono confrontabili.

La [procedura di rigenerazione](CODEBASE-MAP.md#graphify) produce il grafo
integrale in una cartella temporanea, fuori dai file distribuiti.
