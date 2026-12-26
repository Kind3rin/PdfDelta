# PdfDelta · Mappa del codice

[Diagramma interattivo](diagrams/pdfdelta.html) · [Sorgente Archify](diagrams/pdfdelta.architecture.json) · [Case study e benchmark](CASE-STUDY.md) · [Design](DESIGN.md)

## Percorso di un documento

`index.html` carica le librerie locali. `bootstrap.mjs` carica in parallelo
applicazione, workspace con motore PDF e coordinatore, poi registra il service
worker dopo l'avvio riuscito. L'account viene inizializzato separatamente
per lasciare disponibili gli strumenti anche senza connessione al servizio.

| Punto di ingresso | Responsabilità |
| --- | --- |
| [home.mjs](../home.mjs) | Ricerca, categorie, preferiti, scelta dello strumento e ripresa del lavoro |
| [tool-catalog.mjs](../tool-catalog.mjs) | Formati accettati, numero di file, opzioni e disponibilità di ogni operazione |
| [icons.mjs](../icons.mjs) | Icone SVG condivise da home, catalogo, comandi, lettore e account |
| [demo.mjs](../demo.mjs) | Generazione con pdf-lib di una proposta di tre pagine con testo selezionabile, aperta come un normale PDF |
| [workspace-flow.mjs](../workspace-flow.mjs) | Coordina lo strumento scelto, gli input, l'editor, la cronologia e il risultato tramite `workspaceBridge` |
| [workspace.mjs](../workspace.mjs) | Sorgenti e lettori in memoria, selezione, miniature, nome del download ed esportazione completa o parziale |
| [workspace-model.mjs](../workspace-model.mjs) | Ordine, rotazioni, duplicazione e cronologia dei descrittori di pagina |
| [workspace-reader.mjs](../workspace-reader.mjs) | Lettura a pagina intera, zoom, navigazione da tastiera e confronto prima/dopo |
| [app.js](../app.js) | Stato dei file e degli strumenti, opzioni, gestori delle operazioni, editor ed emissione dei risultati |

### Importazione e memoria

[Il motore](../pdf-engine.mjs) legge i byte, controlla il formato e apre il
documento con pdf-lib. Configura PDF.js 6.3.289 con worker e risorse locali,
senza valutazione dinamica né XFA. Lo [script di aggiornamento](../scripts/vendor-pdfjs.mjs)
verifica l'integrità del pacchetto e genera il manifesto delle risorse.

Se il PDF è cifrato, [pdf-unlock.mjs](../pdf-unlock.mjs) avvia un
[worker dedicato](../pdf-unlock-worker.mjs) con qpdf WASM. Per i PDF apribili
senza password il motore verifica la copia modificabile in RAM e la utilizza
anche per gli strumenti. La copia può differire dai byte cifrati originali.
Se serve una password di apertura, l'importazione segnala il problema.
Il worker ha un timeout di 60 secondi e un limite di 512 MiB per lo heap WASM.
[Versione, licenze e limiti di qpdf](../vendor/qpdf/README.md).

L'importazione prepara le sorgenti prima di aggiornare la cronologia. I limiti
sono 100 MiB per file, 200 MiB complessivi e 1.000 pagine nel workspace. Anche le
sorgenti conservate per annullare una modifica incidono sul limite dei PDF.
Queste soglie riguardano i file. Il browser usa altra memoria per lettori,
immagini decodificate, copie temporanee e canvas.

### Miniature e cronologia

- La griglia mostra gruppi di 60 pagine. `IntersectionObserver` avvia il disegno
  delle miniature vicine all'area visibile. I canvas riutilizzabili seguono
  la pagina quando cambia posizione. Nei documenti oltre 60 pagine, i canvas
  lontani dall'area visibile vengono svuotati.
- `viewportAtScale()` limita il rendering a 16 milioni di pixel e 8.192 pixel
  per lato, contando gli arrotondamenti. Anche il JPG lungo verifica l'area
  cumulativa prima della composizione. Il lettore annulla il disegno superato
  e rilascia il canvas alla chiusura.
- La prima importazione è lo stato iniziale. La cronologia conserva fino
  a 50 modifiche. I lettori delle sorgenti uscite dalla cronologia vengono
  rilasciati. `pdfdelta-history` riallinea l'elenco file senza riaprire i PDF.
- Il confronto mostra la rotazione originaria o la pagina nella stessa posizione
  prima dell'ultima trasformazione, quando il numero di pagine coincide e la
  sorgente precedente è ancora disponibile. È un confronto visivo per indice.

### Strumenti e salvataggio

`pdfdelta-files` segnala i cambiamenti alla coda. Il coordinatore mantiene
la posizione di foto e TXT quando sostituisce le sorgenti PDF. Prima di
eseguire uno strumento, `workspaceBridge.beforeRun` attende gli import in corso.
Editor, riordino per intervalli, stampa N-up e libretto ricevono un solo PDF
anche se l'utente ha appena aperto più documenti. Gli strumenti che richiedono
sorgenti distinte e l'unione PDF più immagini possono preparare un PDF per
sorgente mediante `materializeFiles()`.

`pdfdelta-busy` e `pdfdelta-workspace-busy` coordinano il blocco dei comandi e
`aria-busy`. [tool-progress.mjs](../tool-progress.mjs) gestisce l'avanzamento
per file, pagina, immagine o archivio dove il gestore fornisce i relativi dati.
L'annullamento è cooperativo. Può interrompere un rendering PDF.js o fermare
il flusso di JSZip. Il codice sincrono deve raggiungere il controllo successivo.

[La compressione](../pdf-compress.mjs) offre tre percorsi.

- **Automatica**. Ricodifica in JPEG le immagini RGB a 8 bit compatibili,
  evitando maschere, parametri di decodifica speciali e riduzioni trascurabili.
  Conserva il testo nel documento. La ricodifica delle immagini è con perdita.
- **Struttura**. Riscrive gli oggetti PDF senza ricodificare le immagini.
- **Raster**. Ricrea ogni pagina come immagine. Si perdono testo selezionabile
  e campi interattivi.

Un risultato di compressione viene accettato solo se più piccolo. Il riscontro
di un dizionario con `ByteRange` interrompe la compressione per evitare di
riscrivere un possibile documento firmato. Per più file, l'eventuale ZIP
comprende anche le sorgenti invariate.

`pdfdelta-output` con `apply` attiva l'importazione del nuovo PDF. L'utente
scarica il documento quando ha finito. Altri formati come immagini e ZIP si
scaricano direttamente. Se le pagine coincidono con una singola sorgente
corrente, `compose()` ne riusa i byte. Unione, riordino e modifiche alle
pagine possono richiedere la ricostruzione e perdere campi, allegati o firme.

### Editor

[editor-renderer.mjs](../editor-renderer.mjs) pubblica solo l'ultima richiesta
di disegno. [editor-geometry.mjs](../editor-geometry.mjs) gestisce posizione,
selezione di testi e firme e coordinate PDF con rotazione, ritaglio e scala.
[editor-history.mjs](../editor-history.mjs) conserva fino a 50 modifiche alle
aggiunte, separatamente dalla cronologia delle pagine. Il salvataggio copia le
annotazioni prima delle attese asincrone. La firma digitata o disegnata è grafica.

## Persistenza e distribuzione

[sw.js](../sw.js) mette in cache solo le risorse dichiarate. I file e le firme
rimangono in memoria nella scheda. [account.mjs](../account.mjs) gestisce
l'accesso facoltativo. [account-preferences.mjs](../account-preferences.mjs)
filtra tema e preferiti, serializza le scritture e riprende quelle in sospeso
dal registro locale per utente, quando lo storage è disponibile.
[Dettagli sugli account](ACCOUNTS.md).

`npm run build` esegue l'audit dei costi e [prepara il sito](../scripts/build-site.mjs)
in `dist/site`. Pagine, manifest, icone di installazione e `sw.js` restano
alla radice. Il percorso `assets-<hash>/` raccoglie stili, moduli, immagini
e librerie della stessa build. I vecchi service worker non conoscono quei
percorsi e li lasciano caricare dalla rete. Per i link con parametri il
nuovo worker usa la rete, ripiegando sulla pagina senza parametri in cache
se manca la connessione. La barra degli indirizzi conserva il link originale.

Il [workflow](../.github/workflows/verify.yml) richiede i job `verify` e
`browsers` prima del deploy Pages da `main`. Vercel usa lo stesso comando
di build con una [configurazione separata](../vercel.json). `_headers` riguarda Cloudflare Pages.
`index.html` include una CSP tramite meta. I controlli delle intestazioni
sul sito pubblicato restano distinti dai test locali.

## Verifiche

- [Output degli strumenti](OUTPUT-VERIFICATION.md) e [validatore](../tests/output-validator.mjs).
- [Suite Playwright](../tests/browser/) con caricamento, download, riapertura,
  editor, strumenti multifile, compressione e anteprime. Le viewport mobili
  simulano le dimensioni dello schermo. Restano da verificare i dispositivi
  reali, i documenti complessi e l'usabilità con persone non tecniche.
- [Benchmark riproducibile](../scripts/benchmark-workspace.mjs) con controllo
  del testo e delle rotazioni dopo il download.

## Graphify

Il [report](GRAPH_REPORT.md) distingue le dipendenze verificate con Node
dall'estrazione storica di Graphify. Per rigenerare il grafo del codice con
la versione di riferimento, dalla radice del progetto eseguire

```powershell
uv tool run --from graphifyy==0.9.18 graphify extract . --code-only --force
uv tool run --from graphifyy==0.9.18 graphify cluster-only . --no-label
```

`.graphifyignore` esclude dipendenze vendorizzate, `dist`, diagrammi e
`graphify-out`. Il grafo completo resta fuori da Git. Verificare commit,
perimetro ed eventuali relazioni inferite prima di aggiornare il report.

## Archify

Il [diagramma](diagrams/pdfdelta.html) rappresenta i flussi logici. Il modello
HTML di Archify 2.11.0 è stato aggiornato manualmente insieme al [JSON](diagrams/pdfdelta.architecture.json).
Il controllo locale in Chromium ha confrontato 18 componenti, 17 connessioni,
4 viste guidate e 3 schede con il sorgente, senza richieste a origini esterne.
La CLI Archify non era disponibile per la validazione del profilo standard.
Con Archify installato, impostare `ARCHIFY_BIN` sul suo file `bin/archify.mjs`.

```powershell
node $env:ARCHIFY_BIN validate architecture docs/diagrams/pdfdelta.architecture.json --quality standard
node $env:ARCHIFY_BIN render architecture docs/diagrams/pdfdelta.architecture.json docs/diagrams/pdfdelta.html
node $env:ARCHIFY_BIN check docs/diagrams/pdfdelta.html
```

Dopo una rigenerazione controllare le viste e mantenere i font di sistema.
Il modello originale include riferimenti a Google Fonts da rimuovere.
