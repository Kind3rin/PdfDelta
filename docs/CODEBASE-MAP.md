# PdfDelta 3.1.0 · Mappa del codice

[Diagramma interattivo](diagrams/pdfdelta.html) · [Sorgente Archify](diagrams/pdfdelta.architecture.json) · [Case study e benchmark](CASE-STUDY.md) · [Design](DESIGN.md) · [Dipendenze e Graphify](GRAPH_REPORT.md)

## Percorso di un documento

[index.html](../index.html) carica `bootstrap.mjs` come modulo nel
`<head>` e precarica il font Manrope WOFF2 e [l’immagine di apertura](../studio-paper.svg).
Il modulo importa `startup.mjs` in parallelo alla verifica di `styles.css`.
`startCatalog()` mostra la home. Si possono già cercare gli strumenti,
cambiare tema, scegliere preferiti e aprire il selettore di file mentre
si carica il motore PDF.

Il catalogo conserva in memoria una sola azione in attesa. A documento
chiuso, scegliere **Unisci PDF** può aprire subito il selettore di file,
anche prima che sia pronto il motore. `startup.mjs` usa il gesto della
persona ancora attivo nel browser. Se il selettore viene annullato,
resta disponibile la schermata dello strumento. I file eventualmente
scelti restano associati all’azione in attesa. Se dopo 200 ms gli strumenti
sono ancora in preparazione, una finestra permette di annullare.
Avviando esplicitamente l’esempio si può preparare in anticipo il worker
di lettura. Il workspace riceve lo stesso worker, oppure l’annullamento lo
chiude. Quando `initFlow()` restituisce i gestori, `catalog.connect()`
rimuove gli ascoltatori provvisori e passa l’azione al workspace senza
ricreare la home. Dopo questo passaggio il browser può registrare il
service worker.

La home propone **82 strumenti**. Il catalogo ne indica 80 come attivi e due
con supporto parziale, Office in PDF e Accessibilità di base. Le altre cinque
voci hanno stato `bloccato` e rimangono escluse dalla home. Tema, preferiti
e scelta tra griglia ed elenco restano nella memoria della singola pagina.
Ricaricando il sito si riparte dai valori iniziali.

Digitando un termine, la home estende la ricerca all’intero catalogo
disponibile. `findTools()` dà priorità ai titoli e riconosce richieste
come «togli una pagina» e «mettere la firma». Distingue la direzione
delle conversioni e, se non trova risultati, prova a correggere un refuso
nei comandi conosciuti. La ricerca avviene sul dispositivo.

**Invio** attiva il primo risultato, **Freccia giù** sposta il focus sulla
prima scheda ed **Esc** cancella la ricerca. Se c’è un solo risultato,
`needsFile()` determina se proporre la selezione di un file o l’apertura
dello strumento. Con «riduci a 200 KB» la home aggiunge quantità e unità
all’azione. Quando il documento è pronto, `applyTool()` apre il confronto
di compressione con il limite già impostato. Una richiesta come «dividi
in 2 MB» porta invece allo strumento di divisione.

| Punto di ingresso | Responsabilità |
| --- | --- |
| [bootstrap.mjs](../bootstrap.mjs) | Avvio in due fasi, controllo dei fogli di stile e delle librerie, tentativi di recupero |
| [startup.mjs](../startup.mjs) | Apertura del catalogo, esempi da link, selezione o trascinamento dei file e attesa annullabile |
| [preferences.mjs](../preferences.mjs) | Tema e preferiti condivisi in memoria tra catalogo e strumenti |
| [home.mjs](../home.mjs) | Ricerca, categorie, preferiti, scelta dello strumento e ripresa del lavoro |
| [tool-search.mjs](../tool-search.mjs) | Ordinamento dei risultati, frasi italiane, formati di partenza e arrivo e correzione di refusi |
| [stationery.mjs](../stationery.mjs) | Illustrazioni SVG dei quattro strumenti in evidenza, riutilizzate nella schermata di apertura |
| [tool-catalog.mjs](../tool-catalog.mjs) | Formati accettati, numero di file, opzioni e disponibilità di ogni operazione |
| [icons.mjs](../icons.mjs) | Icone SVG condivise da home, catalogo, comandi e lettore |
| [demo.mjs](../demo.mjs) | Proposta, lotto di tre PDF, preventivi per Office e confronto, nota spese e dossier con segnalibri |
| [workspace-flow.mjs](../workspace-flow.mjs) | Coordina lo strumento scelto, gli input, l'editor, la cronologia e il risultato tramite `workspaceBridge` |
| [studio.mjs](../studio.mjs) | Apertura della pagina singola, navigazione, comandi condivisi e passaggio alla griglia |
| [studio-sheet.mjs](../studio-sheet.mjs) | Rendering della pagina attiva, zoom, selezione, testo, disegno, evidenziatore e inserimento firme |
| [studio-touch.mjs](../studio-touch.mjs) | Zoom con pulsanti, doppio tocco o due dita e mantenimento del punto di riferimento |
| [studio-fields.mjs](../studio-fields.mjs) | Impostazioni dei campi nuovi e compilazione delle risposte della sessione |
| [studio-form-writer.mjs](../studio-form-writer.mjs) | Validazione, anteprima e creazione dei campi AcroForm durante il salvataggio |
| [studio-demo.mjs](../studio-demo.mjs) | Pagina di iscrizione e quattro campi di esempio per `?demo=modulo` |
| [studio-signature.mjs](../studio-signature.mjs) | Firma disegnata o digitata, colore, ritaglio PNG e destinazione |
| [studio-marks.mjs](../studio-marks.mjs) | Validazione, coordinate, anteprima, testo per la ricerca e scrittura delle aggiunte nel PDF |
| [studio-icons.mjs](../studio-icons.mjs) | Simboli locali dello Studio e accesso alle icone comuni |
| [workspace.mjs](../workspace.mjs) | Sorgenti e lettori in memoria, selezione, miniature, nome del download ed esportazione completa o parziale |
| [workspace-model.mjs](../workspace-model.mjs) | Ordine, rotazioni, duplicazione e cronologia dei descrittori di pagina |
| [workspace-merge.mjs](../workspace-merge.mjs) | Riordino di blocchi di pagine e accesso al confronto tra due PDF |
| [split.mjs](../split.mjs) | Tagli manuali, gruppi, segnalibri, limiti in MB, nomi delle parti e download |
| [split-preview.mjs](../split-preview.mjs) | Miniature e anteprima ingrandita delle pagine da dividere |
| [split-engine.mjs](../split-engine.mjs) | Copia delle pagine, misurazione e verifica delle parti prima del download |
| [workspace-reader.mjs](../workspace-reader.mjs) | Lettore con ricerca, zoom, tastiera e accesso alla vista di confronto |
| [workspace-history.mjs](../workspace-history.mjs) | Selezione, anteprima, confronto, ripristino e download di una versione |
| [password-dialog.mjs](../password-dialog.mjs) | Richiesta della password di apertura per un PDF protetto |
| [protect-export.mjs](../protect-export.mjs) | Verifica delle sorgenti, elaborazione delle copie e download di PDF o ZIP |
| [pdf-protect.mjs](../pdf-protect.mjs) | Validazione della nuova password e gestione del worker di cifratura |
| [workspace-comparison.mjs](../workspace-comparison.mjs) | Cursore, pagine affiancate, differenze nei pixel e confronto del testo |
| [comparison-pixels.mjs](../comparison-pixels.mjs) | Differenze di colore e trasparenza tra due pagine renderizzate |
| [comparison-text.mjs](../comparison-text.mjs) | Confronto delle righe estratte e delle parole cambiate |
| [comparison-report.mjs](../comparison-report.mjs) | Report HTML locale delle pagine diverse e di quelle da verificare |
| [app.js](../app.js) | Stato dei file e degli strumenti, opzioni, gestori delle operazioni, editor ed emissione dei risultati |
| [compression-dialog.mjs](../compression-dialog.mjs) | Limite in KB o MB, calcolo, annullamento, confronto, download e applicazione |
| [compression-target.mjs](../compression-target.mjs) | Scelta del profilo in base ai byte ottenuti a ogni tentativo |
| [compression-preview.mjs](../compression-preview.mjs) | Confronto della stessa pagina con cursore, zoom e spostamento |
| [compression-demo.mjs](../compression-demo.mjs) | Creazione locale della guida illustrata Atlante alpino |
| [office-dialog.mjs](../office-dialog.mjs) | Coda Office, anteprime PDF, avvisi per documento, download e apertura dei risultati |
| [office-results.mjs](../office-results.mjs) | Conteggio e copia delle pagine incluse, anche in un PDF unico |
| [office-import.mjs](../office-import.mjs) | Caricamento del convertitore DOCX, XLSX o PPTX e generazione di un PDF per sorgente |
| [office-package.mjs](../office-package.mjs) | Lettura controllata dei componenti ZIP, dei file XML e delle relazioni interne |
| [office-export.mjs](../office-export.mjs) | Analisi delle pagine selezionate e scelta del generatore Word, Excel o PowerPoint |
| [scanner.mjs](../scanner.mjs) | Acquisizione, coda delle foto, filtri, anteprima e scelta della destinazione |
| [scanner-crop.mjs](../scanner-crop.mjs) | Regolazione degli angoli con lente, griglia prospettica e controlli da tastiera |
| [scanner-engine.mjs](../scanner-engine.mjs) | Rilevamento dei bordi, omografia, interpolazione e correzione locale della luce |
| [scanner-files.mjs](../scanner-files.mjs) | Controllo delle dimensioni, decodifica, preparazione delle miniature e composizione del PDF |
| [scanner-demo.mjs](../scanner-demo.mjs) | Due JPEG sintetici con prospettiva e ombre per la prova guidata |
| [ocr.mjs](../ocr.mjs) | Scelta di lingua e pagine, gestione del riconoscimento e applicazione del risultato |
| [ocr-mixed.mjs](../ocr-mixed.mjs) | Isolamento delle immagini nelle pagine con testo, filtro delle parole e ordine di lettura |
| [ocr-review.mjs](../ocr-review.mjs) | Ritagli di verifica, correzioni, passaggio tra le pagine e annullamento |
| [redaction.mjs](../redaction.mjs) | Disegno delle aree, rasterizzazione, riapertura e verifica della copia oscurata |
| [workflow.mjs](../workflow.mjs) | Ricette di automazione, coda dei PDF, stato per file e download singoli o ZIP |

### Importazione e memoria

[Il motore](../pdf-engine.mjs) legge i byte, controlla il formato e apre il
documento con pdf-lib. Configura PDF.js 6.3.289 con worker e risorse locali,
senza valutazione dinamica né XFA. Lo [script di aggiornamento](../scripts/vendor-pdfjs.mjs)
verifica l'integrità del pacchetto e genera il manifesto delle risorse.

Se il PDF è cifrato, [pdf-unlock.mjs](../pdf-unlock.mjs) avvia un
[worker dedicato](../pdf-unlock-worker.mjs) con qpdf WASM. Per i PDF apribili
senza password il motore verifica la copia modificabile in RAM e la utilizza
anche per gli strumenti. La copia può differire dai byte cifrati originali.
Se serve una password, il workspace carica [la finestra di apertura](../password-dialog.mjs).
`openWithPassword()` verifica con PDF.js l’accesso e i permessi prima
di preparare la copia modificabile. Per i file aperti con la password
dell’utente il motore contrassegna la copia in un `WeakSet`. Riaprire
l’originale richiede di nuovo la password.
Il worker ha un timeout di 60 secondi e un limite di 512 MiB per lo heap WASM.
[Versione, licenze e limiti di qpdf](../vendor/qpdf/README.md).

L'importazione prepara le sorgenti prima di aggiornare la cronologia. I limiti
sono 100 MiB per file, 200 MiB complessivi e 1.000 pagine nel workspace. Anche le
sorgenti conservate per annullare una modifica incidono sul limite dei PDF.
Queste soglie riguardano i file. Il browser usa altra memoria per lettori,
immagini decodificate, copie temporanee e canvas.

I lettori delle sorgenti condividono un solo `PDFWorker` di PDF.js per
sessione del workspace. `releaseWorker()` lo distrugge quando si azzera
il workspace o fallisce un’importazione senza sorgenti attive.
`waitForReader()` in [pdf-engine.mjs](../pdf-engine.mjs) gestisce
l’attesa annullabile del lettore nel workspace e nelle automazioni.
I worker dedicati a qpdf e OCR hanno un ciclo di vita separato.

### Copie con password

Lo strumento **Proteggi PDF** conserva la separazione fra le sorgenti.
La voce **PDF con password** del menu di esportazione usa invece il PDF
composto nell’ordine corrente. [protect-export.mjs](../protect-export.mjs)
controlla le firme, richiama [la finestra di protezione](../protect-dialog.mjs)
e invia le copie in sequenza a `protectPdf()`. Con più documenti lo ZIP
contiene i singoli PDF protetti e lascia visibili i nomi dei file.

[Il worker di cifratura](../pdf-protect-worker.mjs) verifica anche il PDF
da elaborare. Crea una copia AES-256 con qpdf WASM e ne controlla la
cifratura con pdf-lib. Un errore interrompe il download. Il coordinatore
mantiene il flag `privateSession` dopo l’apertura con password o la creazione
di una copia protetta, finché la coda non viene svuotata. Quando si scarica
dal workspace propone una nuova protezione o il download senza password.

[Funzionamento e limiti](PROTECTION.md) ·
[Apertura](../tests/browser/password-open.spec.mjs) ·
[Finestra](../tests/browser/protect-dialog.spec.mjs) ·
[Motore](../tests/browser/protect-engine.spec.mjs) ·
[Esportazione](../tests/browser/protect-export.spec.mjs).

### Studio e griglia delle pagine

Il primo PDF aperto direttamente e l’esempio `?demo=proposta` entrano nello
Studio. Se invece è già stato scelto uno strumento, `workspace-flow.mjs`
prosegue con l’azione richiesta. `initStudio()` riceve il workspace e
riutilizza gli stessi controlli per miniature, ricerca, cronologia, importazione
ed esportazione. `borrow()` lascia un riferimento alla posizione iniziale
di ogni controllo e `leave()` lo rimette al suo posto.

| Comando | Passaggio |
| --- | --- |
| **Pagine** · `#studioPages` | Termina la modifica corrente e porta il focus alla miniatura della pagina nella griglia. |
| **Modifica pagina** · `#studioOpen` | Torna alla pagina singola. Se la griglia contiene una selezione viene usata la prima pagina selezionata. |
| **Strumenti** · `#studioTools` | Richiama il selettore già collegato a `#flowAllTools`. |
| **Campi** · `#studioFields` | Apre `configureField()`. `freeRow()` cerca spazio tra gli altri campi. Con **Campo** nel menu sulla pagina si sceglie direttamente il punto di inserimento. |
| **Compila** · `#studioFill` | Apre `fillFields()` se ci sono nuovi campi della sessione. `studioValues()` registra tutte le risposte modificate in un unico stato della cronologia. |

`createSheet()` disegna la pagina e le aggiunte su livelli separati.
`studioMark()` convalida gli elementi prima di passarli a `PageHistory.mark()`.
Ogni versione può condividere con le altre gli elementi immutabili delle
pagine rimaste uguali. Modificare una pagina duplicata sostituisce l’elenco
delle aggiunte sulla sola copia. Le miniature controllano anche questo
elenco per decidere quando aggiornare il disegno.

Il modulo di esempio separa il PDF di base dalle definizioni dei campi.
Lo Studio può modificare i campi creati nella sessione. I campi già
presenti nella sorgente restano fuori da **Compila**. Al salvataggio
`createFormWriter()` evita nomi in conflitto con le sorgenti e assegna
un campo indipendente a ogni copia. Il testo su una riga ammette fino a
500 caratteri latini compatibili. Gli elenchi prevedono da 2 a 100 voci.
Il generatore rifiuta l’aggiunta di campi a un modulo XFA.

Con due dita `initStudioTouch()` interrompe il tratto in corso e conserva
il punto del PDF sotto il centro del gesto. Il ridimensionamento durante
il movimento usa il CSS. Il rilascio richiede un nuovo rendering, senza
creare uno stato nella cronologia.

### Miniature e cronologia

- Con un documento aperto, `placeActions()` in `workspace-flow.mjs`
  sposta la barra degli strumenti rapidi in basso fino a 767 pixel di
  larghezza. Quando si configura uno strumento, in basso compaiono
  i comandi per eseguirlo o chiuderlo. Il download nell’intestazione
  salva il PDF nello stato già applicato. La selezione delle miniature
  rende disponibili le azioni sulle pagine, compresa l’estrazione.
- La griglia mostra gruppi di 60 pagine. `IntersectionObserver` avvia il disegno
  delle miniature vicine all'area visibile. I canvas riutilizzabili seguono
  la pagina quando cambia posizione. Nei documenti oltre 60 pagine, i canvas
  lontani dall'area visibile vengono svuotati.
- `viewportAtScale()` limita il rendering a 16 milioni di pixel e 8.192 pixel
  per lato, contando gli arrotondamenti. Anche il JPG lungo verifica l'area
  cumulativa prima della composizione. Il lettore annulla il disegno superato
  e rilascia il canvas alla chiusura.
- `PageHistory` registra da quale posizione le pagine differiscono e conserva
  fino a 51 stati nella scheda. Ritornare a uno stato precedente mantiene
  le versioni successive finché non viene registrata un’altra modifica.
  `pdfdelta-history` riallinea l’elenco file senza riaprire i PDF.
- La cronologia consente di consultare e scaricare una versione senza
  ripristinarla. Dopo la conferma di rimozione, `discardOthers()` conserva
  solo lo stato attivo. I lettori delle sorgenti uscite dalla cronologia
  vengono rilasciati. I file sul dispositivo rimangono intatti.

### Unione e divisione

Il pannello **Ordine dei PDF** usa `workspace.blocks()` per mostrare
i segmenti contigui di ogni sorgente nell’ordine corrente. Le frecce
chiamano `moveBlock()` e riposizionano il focus sul blocco spostato.
Con due file è disponibile anche il confronto.
[Test del riordino](../tests/browser/merge-order.spec.mjs).

Con `?demo=dividi` si può provare **Dividi PDF** su un dossier con tre
segnalibri. Il coordinatore carica `split.mjs` su richiesta e gli passa
il PDF corrente. L’utente sceglie un intervallo fisso, tagli fra pagine,
segnalibri locali di primo livello o un limite di dimensione. L’anteprima
gestisce zoom, annullamento del rendering e rilascio dei canvas.

`splitDocument()` verifica la presenza di firme digitali e la copertura
ordinata dei gruppi. Per il limite in byte misura intervalli sempre più
grandi e affina il taglio con una ricerca binaria. Se una pagina da sola
supera la soglia, il messaggio indica la pagina e i byte richiesti.
La dimensione di ogni parte viene ricontrollata dopo il salvataggio.
Il limite cumulativo dei PDF in uscita è 200 MiB. Per i gruppi definiti
prima della misurazione, il parametro `only` consente di creare solo la
parte da scaricare. Il download singolo o ZIP lascia intatto il documento aperto.
[Test del motore](../tests/browser/split-engine.spec.mjs),
[dell’anteprima](../tests/browser/split-preview.spec.mjs) e
[dell’interfaccia](../tests/browser/split-visual.spec.mjs).

### Confronto fra versioni o file

`?demo=confronto` genera due preventivi, li registra nella cronologia
e apre **Prima / dopo**. Questo comando confronta lo stato precedente
con quello corrente a partire dalla prima pagina selezionata o dalla
prima posizione cambiata. Dalla cronologia si può scegliere un altro
stato da confrontare con quello attivo. Per due PDF aperti, `compareFiles()`
raggruppa le pagine correnti per sorgente, mantenendo le modifiche.

Le pagine sono abbinate per posizione. Il cursore e le due anteprime
affiancate consentono un controllo visivo. Le pagine presenti in un
solo documento sono segnalate a parte. Due moduli servono sia la vista
interattiva sia il report.

- `comparePixels()` confronta strisce dell’immagine alla stessa scala.
  L’anteprima campiona circa 2 milioni di pixel al massimo, con lato
  fino a 2.048 pixel. Un cambio di trasparenza o una variazione di almeno
  12 unità su un canale RGB colora il pixel di rosso. Il report permette
  di scegliere la sensibilità. Piccole differenze di resa possono incidere
  sul conteggio.
- `compareText()` confronta le righe in ordine di estrazione PDF.js e usa
  una sottosequenza comune massima per allinearle. I limiti per pagina
  sono 40.000 caratteri, 16.000 frammenti e 800 righe. La finestra mostra
  le prime 100 variazioni. Testo assente o estrazione incompleta richiedono
  una verifica visiva. Il livello di testo può includere dati nascosti.

Per due file, **Scarica report HTML** carica `comparison-report.mjs` su
richiesta e valuta una pagina alla volta. Il report elenca le pagine diverse
o da controllare e può contenere nomi e testo riservati. Le sezioni hanno
un limite complessivo di 12 milioni di unità UTF-16. Il confronto non
verifica metadati, allegati o firme.

[Test della cronologia](../tests/browser/history.spec.mjs) ·
[Viste di confronto](../tests/browser/comparison.spec.mjs) ·
[Due file e report](../tests/browser/comparison-files.spec.mjs).

### Ricerca nel PDF

In [workspace-reader.mjs](../workspace-reader.mjs), `createReaderSearch`
legge il testo con PDF.js nell’ordine delle pagine correnti, inclusi i
duplicati. La ricerca si apre con la lente, `Ctrl/Cmd+F` o `/` nel lettore.
`Invio` e `Maiusc+Invio` passano al risultato successivo o precedente.

La ricerca normalizza maiuscole, accenti, apostrofi e spazi. Conserva i
conteggi per posizione e fino a 12 pagine di testo in totale, indicizzate
per sorgente e numero di pagina. Cambiare query invalida le letture precedenti.
Chiudere la ricerca svuota la cache. Lo strato SVG evidenzia sul canvas le
prime 400 occorrenze della pagina e quella selezionata. I segmenti parziali
usano una stima delle larghezze dei caratteri. Il PDF rimane invariato.

Se la ricerca non restituisce risultati e almeno una pagina contiene testo,
**Cerca nelle immagini** passa il termine al coordinatore tramite
`pdfdelta-search-images`. La finestra OCR si apre con la lettura delle
immagini attiva. Dopo l’applicazione della copia, il coordinatore riapre
il lettore e rilancia la ricerca. Se tutte le pagine sono prive di testo
viene proposto l’OCR standard. Una lettura incompleta segnala quante pagine
hanno dato errore.
[Test della ricerca](../tests/browser/reader-search.spec.mjs).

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

- **Automatica**. Ricodifica in JPEG le immagini RGB e in scala di grigio
  compatibili a 8 bit. Per i grigi gestisce anche i predittori PNG da 10 a 15
  e verifica se il flusso serve da maschera ad altre immagini. Conserva il
  testo nel documento. La ricodifica delle immagini è con perdita.
  [Misure, casi esclusi e test](COMPRESSION-GRAY.md).
- **Struttura**. Riscrive gli oggetti PDF senza ricodificare le immagini.
- **Raster**. Ricrea ogni pagina come immagine. Si perdono testo selezionabile
  e campi interattivi.

Un risultato di compressione viene accettato solo se più piccolo.
`assertUnsigned()` di [pdf-protect-worker.mjs](../pdf-protect-worker.mjs)
blocca la riscrittura di un possibile documento firmato. Per più file,
l’eventuale ZIP comprende anche le sorgenti invariate.

### Compressione con limite di peso

Il comando **Imposta limite in KB o MB** apre `openTarget()`. Se sono
presenti più PDF, **Limite sul PDF unito** prepara un unico documento
nell’ordine corrente. Il coordinatore controlla le firme delle sorgenti
prima della composizione. Con `?demo=compressione` il workspace genera
**Atlante alpino** e avvia il primo calcolo a 500 KB.

`limitInBytes()` interpreta unità decimali, con 1 KB pari a 1.000 byte.
`chooseTarget()` restituisce subito l’originale se è già entro il limite.
Altrimenti prova fino a cinque profili automatici, partendo ogni volta
dagli stessi byte. Il primo profilo entro il limite mantiene il maggior
dettaglio fra quelli proposti. Senza immagini compatibili basta una
riscrittura strutturale. Se il limite resta irraggiungibile, la finestra
segnala lo scarto della copia più piccola o l’assenza di riduzioni.

`mountComparison()` usa un solo worker per la coppia di anteprime.
Mostra la pagina selezionata e consente di confrontare lo stesso
dettaglio prima e dopo la compressione. Il download conserva il documento
aperto. **Applica al documento** passa la copia scelta al workspace
e abilita l’annullamento dalla cronologia.

[Profili e limiti](COMPRESSION.md) ·
[Test della scelta](../verify-compression-target.test.mjs) ·
[Prove del dialogo](../tests/browser/compression-target.spec.mjs).

`pdfdelta-output` con `apply` attiva l'importazione del nuovo PDF. L'utente
scarica il documento quando ha finito. Altri formati come immagini e ZIP si
scaricano direttamente. Se le pagine coincidono con una singola sorgente
corrente, `compose()` ne riusa i byte. Unione, riordino e modifiche alle
pagine possono richiedere la ricostruzione e perdere campi, allegati o firme.

### Dal segno sul foglio alla copia PDF

Il riferimento per le coordinate è la pagina PDF.js a scala 1, con la
rotazione presente al momento dell’inserimento. `markBox()` calcola la
posizione dopo una rotazione. `paintMarks()` compone i segni sull’anteprima.
Il lettore e il confronto possono includere il testo aggiunto con
`markTextItems()`.

La firma grafica nasce da un tratto libero o da un nome digitato con il
carattere locale Caveat. `askStudioSignature()` restituisce un PNG
trasparente ritagliato. La destinazione automatica della proposta è nota
all’app. `demoLine()` cerca il terzo foglio dell’esempio fra le pagine
presenti, anche dopo un riordino. Per gli altri PDF la posizione è manuale.

`createMarkWriter()` incorpora il testo in Helvetica, le evidenziazioni
come rettangoli semitrasparenti e i disegni e le firme come PNG. Il testo
deve stare su una riga e usare caratteri supportati. Prima di scrivere
sulla copia, `isolatePage()` separa i contenitori PDF che potrebbero essere
condivisi con altre pagine della stessa sorgente. Il testo sottostante
rimane nel documento. Per eliminarlo serve [Oscura dati](#oscuramento-permanente-nella-copia).

### Strumento Compila e firma

[editor-renderer.mjs](../editor-renderer.mjs) pubblica solo l'ultima richiesta
di disegno. [editor-geometry.mjs](../editor-geometry.mjs) gestisce posizione,
selezione di testi e firme e coordinate PDF con rotazione, ritaglio e scala.
[editor-history.mjs](../editor-history.mjs) conserva fino a 50 modifiche alle
aggiunte, separatamente dalla cronologia delle pagine. Il salvataggio copia le
annotazioni prima delle attese asincrone. La firma digitata o disegnata è grafica.

## Da Office a PDF

Il coordinatore `importOffice()` in [workspace-flow.mjs](../workspace-flow.mjs)
apre [la finestra Office](../office-dialog.mjs) per file scelti o trascinati,
per lo strumento `office-to-pdf` e per gli esempi `?demo=docx`, `?demo=xlsx`
e `?demo=pptx`. [office-examples.mjs](../office-examples.mjs) usa il preventivo
per gli esempi Word ed Excel e due diapositive panoramiche per PowerPoint.
I tre file contengono rispettivamente un piè di pagina, un’area di stampa
nel foglio **Preventivo Forma** e un grafico a colonne con sei settimane.

La coda accoglie fino a dieci file, 25 MiB per file e 100 MiB complessivi.
La conversione procede in sequenza. Un errore in un documento lascia
disponibili le altre copie. Il totale dei PDF preparati è limitato a 100 MiB.
La finestra usa PDF.js per l’anteprima e conserva le pagine escluse per
ciascun documento. [office-results.mjs](../office-results.mjs) riusa la copia
integrale se il risultato è un solo PDF senza esclusioni. Negli altri casi
copia le pagine selezionate in un documento nuovo con pdf-lib. La selezione
vale per il download singolo, lo ZIP, l’unione in un PDF e l’apertura nel
workspace tramite `add(inputs)`. Il PDF unico ammette 1.000 pagine e 100 MiB.

[office-package.mjs](../office-package.mjs) controlla la directory ZIP,
esclude macro e controlli attivi riconosciuti, limita i dati espansi a
64 MiB e scarta le relazioni esterne. I controlli XML limitano la profondità
a 128 livelli e rifiutano dichiarazioni di entità e DTD.
[office-import.mjs](../office-import.mjs) sceglie il modulo
per formato. Il contesto condiviso offre lettura, caratteri standard PDF,
immagini locali, annullamento, avvisi e un limite di 500 pagine per PDF.

| Sorgente | Come viene ricostruita la pagina |
| --- | --- |
| [DOCX](../import-docx.mjs) | Paragrafi, elenchi e immagini. Le tabelle mantengono le altezze minime e ripetono le righe iniziali marcate come intestazione. [Intestazioni e piè di pagina](../import-docx-headers.mjs) seguono le sezioni e la paginazione. [Prove e limiti](IMPORT-DOCX.md). |
| [XLSX](../import-xlsx.mjs) | Fogli visibili nel formato di carta supportato, A4 in assenza di indicazioni. Il lettore applica le interruzioni manuali alle [aree di stampa](../import-xlsx-print.mjs) o a tutte le celle visibili. Le formule usano solo i risultati memorizzati. [Prove e limiti](OFFICE.md#tabelle-su-più-pagine). |
| [PPTX](../import-pptx.mjs) | Diapositive visibili con testo, forme, immagini e tabelle. [Grafici vettoriali](../import-pptx-chart.mjs) a colonne, barre, linee o torta dai dati salvati nel grafico. Restano esclusi animazioni, SmartArt e grafici complessi. [Prove e limiti](IMPORT-PPTX.md). |

[Interfaccia di importazione](../tests/browser/office-import.spec.mjs) ·
[Test Word](../tests/browser/import-docx.spec.mjs) ·
[Test delle sezioni](../tests/browser/import-docx-headers.spec.mjs) ·
[Test Excel](../tests/browser/import-xlsx.spec.mjs) ·
[Test PowerPoint](../tests/browser/import-pptx.spec.mjs) ·
[Test dei grafici](../tests/browser/import-pptx-chart.spec.mjs).

## Da PDF a Office

`exportOffice` in [app.js](../app.js) prepara un file per sorgente. Se il
workspace ha modifiche, `materializeFiles()` mantiene separate le sorgenti
e applica a ciascuna l’ordine e le rotazioni correnti. Per più PDF, lo
stesso intervallo vale per ogni sorgente e il download è uno ZIP.

[office-export.mjs](../office-export.mjs) carica il generatore richiesto.
Con PDF.js analizza una pagina per volta e la rilascia dopo la lettura.
Per ogni conversione i limiti sono 1.000 pagine, 160.000 frammenti di
testo e 100 MiB di immagini codificate. Anche il file prodotto ha un
limite di 100 MiB. Le copie di più documenti possono totalizzare 200 MiB.

[office-page.mjs](../office-page.mjs) misura il testo in punti rispetto
all’angolo superiore sinistro della pagina visibile. Per separare testo
e grafica confronta i caratteri di PDF.js con le operazioni di disegno,
controlla la presenza di contenuto sovrapposto e confronta i pixel della
pagina completa con quelli dello sfondo senza testo. Se non riesce a
separarli in modo affidabile, conserva la pagina come immagine. Nelle
modalità basate sull’estrazione del testo, inclusi Excel e il testo continuo
di Word, possono emergere parole nascoste nel PDF di partenza.

| Formato | Scelta e risultato |
| --- | --- |
| [Word](../office-docx.mjs) | Testo posizionato sopra la grafica, pagina come immagine oppure paragrafi e tabelle nel flusso di lettura |
| [Excel](../office-xlsx.mjs) | Un foglio per tabella riconosciuta oppure un foglio per pagina con testo, anche fuori dalle tabelle |
| [PowerPoint](../office-pptx.mjs) | Una diapositiva per pagina, con caselle modificabili dove possibile oppure come immagine |

La modalità modificabile legge gli stili dopo il primo rendering, quando
PDF.js ha risolto le dipendenze dei font. L’estrazione senza immagini
attende i caratteri richiesti dal documento per un massimo di 1,2 secondi
per pagina. L’utente può interrompere l’attesa.

### Tabelle e fogli di calcolo

In [office-tables.mjs](../office-tables.mjs), Word in modalità testo ed
Excel usano `upright()` per riallineare le coordinate quando tutti i frammenti
sono ruotati di 90°, 180° o 270°. Le modalità visive conservano l’orientamento
originale. `detectTables()` raggruppa i frammenti sulla riga, poi cerca
allineamenti ripetuti e spazi verticali fra colonne. Restituisce
una matrice di stringhe e i limiti della tabella, utilizzati anche da Word.
Una cella vuota conserva la posizione delle celle successive. L’analisi
è geometrica. Celle unite, testo su più righe e colonne molto vicine
possono richiedere correzioni. In assenza di testo usare prima l’OCR.

Il generatore XLSX scrive celle numeriche per date valide, importi e
percentuali riconosciuti. Conserva come stringhe i codici identificati,
i valori con zeri iniziali e i testi simili a formule. L’esportazione
imposta larghezze e stampa A4 su una pagina in larghezza. Quando il
generatore individua un’intestazione nella modalità tabelle, la blocca
e applica un filtro. Il limite complessivo è di 500.000 celle e 1.000 fogli.

[Prove di estrazione](../verify-tables.test.mjs) ·
[Menu di esportazione](../tests/browser/export-menu.spec.mjs) ·
[Analisi del PDF](../tests/browser/office-page.spec.mjs) ·
[Download Word](../tests/browser/office-docx.spec.mjs) ·
[Download Excel](../tests/browser/office-xlsx.spec.mjs) ·
[Download PowerPoint](../tests/browser/office-pptx.spec.mjs).

## Strumenti interattivi

[workspace-flow.mjs](../workspace-flow.mjs) ascolta `pdfdelta-interactive` e
carica lo strumento richiesto. Per OCR e oscuramento `workspace.prepareDocument()`
compone un PDF nell’ordine corrente. Le automazioni richiedono invece
`prepareDocument({ separate: true })`. La funzione `composeSources()`
raggruppa le pagine per sorgente, seguendo la prima apparizione di ciascuna.
Conserva ordine, duplicazioni e rotazioni delle pagine rimaste in ogni PDF.
Gli strumenti passano a `onApply(file, summary)` la
copia scelta dall’utente. `applyDocument` la apre con il confronto abilitato
e aggiorna la coda solo a importazione riuscita. Il risultato si può ancora
modificare prima del download.

### Scanner PDF

Lo strumento `scan-to-pdf` apre `openScanner()` da `workspace-flow.mjs`.
La finestra accetta file JPG, PNG e WebP, anche tramite la fotocamera
quando il dispositivo supporta `capture`. Il link `?demo=scanner` genera
in memoria le foto di un ordine e di una ricevuta con `scannerExample()`.

1. `checkPhotos()` limita la coda a 20 foto e 100 MiB. `decodePhoto()`
   controlla l’intestazione prima di decodificare la foto. Per file sono
   ammessi 25 MiB, 50 milioni di pixel e 16.384 pixel per lato. La funzione
   prova `createImageBitmap()`, chiude la bitmap dopo il disegno su canvas
   e può usare `Image.decode()` quando il primo percorso non è disponibile.
2. `preparePhoto()` usa una copia orientata dal browser, con lato lungo
   fino a 1.152 pixel. `detectPaper()` restituisce quattro angoli frazionari.
   Se mancano evidenze sufficienti, la selezione iniziale include tutta la foto.
   `createCrop()` consente di regolarla con mouse, tocco o tasti freccia.
3. La coda conserva file, impostazioni e miniature. Al salvataggio
   `createScan()` rilegge una foto alla volta fino a 2.400 pixel sul lato
   lungo. `rectify()` applica la prospettiva, la rotazione e il filtro.
   Ogni pagina contiene una nuova immagine JPEG in formato ritagliato
   oppure adattata a un foglio A4. Il PDF è limitato a 100 MiB.
4. Si può scaricare la scansione o aprirla nel workspace. Se sono già
   presenti PDF, la scansione viene aggiunta. A workspace vuoto
   **Riconosci testo** apre prima il PDF e poi l’OCR. È l’OCR ad aggiungere
   lo strato di testo ricercabile.

[Misure e limiti](SCANNER-ENGINE.md) · [Test del motore](../tests/browser/scanner-engine.spec.mjs) ·
[Controlli del ritaglio](../tests/browser/scanner-crop.spec.mjs) ·
[Esempi](../tests/browser/scanner-demo.spec.mjs) · [Flusso e download](../tests/browser/scanner.spec.mjs) ·
[Verifica offline](../scripts/check-offline-scanner.mjs) · [Benchmark](../scripts/benchmark-scanner.mjs).

### OCR e revisione del testo

1. [ocr-document.mjs](../ocr-document.mjs) convalida gli intervalli e
   legge le pagine una alla volta. In modalità standard riusa il testo
   disponibile. Per una scansione prepara un canvas fino a circa 6,2
   megapixel e 3.300 pixel per lato.
2. Con `mixed: true`, [ocr-mixed.mjs](../ocr-mixed.mjs) cerca le immagini
   anche sulle pagine con testo. Con `recordOperations` di PDF.js individua
   le aree interessate nel rendering della pagina. Su una copia di lavoro
   copre il testo preesistente e nasconde quello che cade fuori dalle
   aree delle immagini. I file delle immagini originali restano nel PDF.
3. [scan-geometry.mjs](../scan-geometry.mjs) stima l’inclinazione e può
   raddrizzare la copia di lavoro fino a 8°. Conserva la trasformazione
   inversa per ricollocare le parole sulla pagina originale.
4. [ocr-engine.mjs](../ocr-engine.mjs) avvia un worker Tesseract.js 7 alla
   prima pagina che richiede riconoscimento. Il worker riceve il PNG
   in memoria e restituisce testo, coordinate e confidenza. Richiede
   WebAssembly SIMD e supporta italiano, inglese e le due lingue insieme.
   La fase di avvio ha un limite di 120 secondi. Annullamento e fine lettura
   rilasciano il worker.
5. Sulle pagine miste, `combineText()` verifica il centro di ogni parola
   su una mappa a un quarto della risoluzione per lato. Conserva le parole
   nelle aree ammesse che contengono almeno una lettera o una cifra.
   La visualizzazione e il TXT combinano testo preesistente e nuove parole
   per riga. L’ordine è una stima geometrica, da verificare sulle colonne.
6. [ocr-review.mjs](../ocr-review.mjs) propone le parole ancora da verificare
   che contengono cifre oppure hanno una confidenza inferiore a 80 su 100.
   [ocr.mjs](../ocr.mjs) attende il disegno dell’anteprima prima di mostrare
   il risultato. I comandi di revisione si attivano quando la pagina può
   fornire il ritaglio della parola. Si può confermare,
   saltare o correggere la lettura e annullare una correzione anche dopo
   aver cambiato pagina. Restano modificabili anche le altre parole OCR.
7. `addTextLayer` aggiunge alla copia PDF solo le parole OCR, in modalità
   invisibile e nelle coordinate originali. Le correzioni aggiornano il
   testo ricercabile, lasciando intatta l’immagine. I caratteri che
   Helvetica non può rappresentare sono esclusi da questo livello.
   Un dizionario con `ByteRange` blocca la modifica del PDF. Resta
   disponibile il testo separato.

La modalità mista può lasciare solo il testo preesistente quando mancano
coordinate utilizzabili, il testo è verticale o ci sono più di 20.000
elementi di testo. Oltre 150.000 operazioni su una pagina con immagini
o 4.096 aree immagine valide, il controllo interrompe la lettura.
Le sovrapposizioni e la qualità della scansione possono causare omissioni.
Controllare soprattutto numeri, importi e riferimenti.

Con `?demo=misto`, `createMixedDemo()` in [demo.mjs](../demo.mjs) prepara
due pagine con ricevute e testo preesistente. Il [benchmark del corpus](OCR-CORPUS.md)
misura accuratezza, tempi e memoria su 72 pagine di scansioni sintetiche
in italiano e inglese. I [test di pagine miste](../tests/browser/ocr-mixed.spec.mjs)
e di [revisione e ricerca](../tests/browser/ocr-review.spec.mjs) verificano
separatamente i flussi con testo preesistente.

[Misure e limiti del raddrizzamento](OCR-QUALITY.md) ·
[Prove del motore](../tests/browser/ocr-engine.spec.mjs) ·
[Prove della copia](../tests/browser/ocr-document.spec.mjs) ·
[Prove con pagine inclinate](../tests/browser/ocr-skew.spec.mjs).

### Oscuramento permanente nella copia

[redaction.mjs](../redaction.mjs) memorizza ogni rettangolo come frazione
della pagina visibile dopo rotazione e ritaglio. `rasterize` ridisegna **tutte
le pagine**, anche quelle senza aree, con una risoluzione massima selezionata
di 108, 144 o 216 dpi e un limite di circa 4 megapixel per pagina.

`maskedRgb` legge strisce di 48 righe, arrotonda le aree verso l’esterno e
azzera i pixel RGB interessati prima di comprimerli con `CompressionStream`.
Il nuovo PDF contiene una sola immagine opaca per pagina. Perde il testo
selezionabile, i campi, i link, le firme digitali, gli allegati e i metadati
della sorgente. La verifica riapre la copia generata con PDF.js. Occorre
controllare i dati ancora visibili fuori dalle aree. L’originale può restare
nella cronologia della scheda e sul dispositivo.

[Il test di download](../tests/browser/redaction.spec.mjs) riapre il file,
verifica il contenuto renderizzato e decomprime anche i campioni RGB
dell’immagine incorporata per controllare i pixel oscurati.

### Automazioni e ricette

[workflow.mjs](../workflow.mjs) presenta le ricette come **modelli**.
Si può partire dalle sorgenti correnti o aprire una coda separata. Il
[modello di esecuzione](../workflow-model.mjs) convalida il formato
versionato in lettura, all’importazione e prima dell’avvio. Una ricetta
contiene da una a sei operazioni distinte eseguite nell’ordine scelto.

| Operazione | Comportamento |
| --- | --- |
| Rimuovi metadati | Rimuove proprietà e metadati XMP. Testo, immagini e allegati possono conservare dati personali |
| Comprimi | Riusa `pdf-compress.mjs` con compressione automatica o strutturale e conserva il PDF corrente se il risultato è più grande |
| Adatta al foglio A4 | Ricrea le pagine in orientamento automatico, verticale o orizzontale. Richiede di appiattire prima gli eventuali campi |
| Numera pagine | Posiziona i numeri a sinistra, al centro o a destra sul margine inferiore |
| Filigrana | Applica testo in diagonale, fino a 60 caratteri compatibili con il font |
| Ruota pagine | Aggiunge 90°, 180° o 270° alla rotazione corrente |

La coda ammette 50 file, fino a 100 MiB ciascuno e 200 MiB complessivi.
Le copie pronte hanno un proprio limite cumulativo di 200 MiB. Il motore
lavora su un PDF alla volta e scarta i file con un dizionario `ByteRange`.
Durante il lavoro `displayItem()` aggiorna solo la riga del PDF interessato.
Un errore riguarda il singolo PDF. Si può riprovare quel file, aprire una
copia nel workspace o scaricare le copie riuscite separatamente o in ZIP.

Per ogni esecuzione `workflow.mjs` prepara un lettore con
`createBatchReader()`. La compressione automatica avvia un worker PDF.js
alla prima immagine compatibile e lo riusa per gli altri file della
coda. La sola compressione strutturale non lo avvia. `compressPdf()`
chiude la lettura del singolo documento prima di passare al successivo.
Alla fine del lotto o dopo un annullamento, `reader.dispose()` libera il
worker della coda e lascia attivo quello del workspace.

**Tieni in memoria** conserva fino a 20 modelli in `workflow.mjs`. Chiudere
la finestra di Automazioni libera la coda e lascia disponibili i modelli
nella stessa scheda. Una ricarica li azzera. Per riutilizzarli in seguito
si può esportare un JSON con nome, sequenza e parametri, compreso il
testo di eventuali filigrane. Prima di condividerlo controllare questi
valori. L’importazione ammette file fino a 16 KiB ed esclude campi estranei.

[Test del formato](../verify-workflow.test.mjs) ·
[Prove della coda, dei download e del riavvio del lettore dopo un annullamento](../tests/browser/workflows.spec.mjs).

## Persistenza e distribuzione

[sw.js](../sw.js) mette in cache solo le risorse dichiarate. I file,
le firme, le preferenze e i modelli restano in memoria nella scheda.
Il browser gestisce i download richiesti dalla persona. L’app non crea
identificativi utente e non legge dati di accesso delle versioni precedenti.
[File e privacy](../privacy.html) · [Controlli delle preferenze](../verify-preferences.test.mjs).

`npm run build` esegue l’audit dei costi, verifica l’integrità delle
[risorse OCR](../scripts/vendor-ocr.mjs) e [prepara il sito](../scripts/build-site.mjs)
in `dist/site`. Pagine, manifest, icone di installazione e `sw.js` restano
alla radice. Il percorso `assets-<hash>/` raccoglie stili, moduli, immagini
e librerie della stessa build. I vecchi service worker non conoscono quei
percorsi e li lasciano caricare dalla rete. Il worker cerca in rete il documento HTML aggiornato a ogni navigazione
interna al sito, anche se il browser ha già aperto lo stesso link con parametri.
Se la rete manca o l’hosting risponde con un errore 429 o 5xx, recupera la pagina
senza parametri dalla cache dell’app. L’indirizzo originale resta nella barra.

Dopo la comparsa del catalogo, `prepare()` avvia in parallelo il caricamento
del workspace, del coordinatore e delle risorse di `#engineResources`.
Il modello HTML elenca 17 CSS e tre librerie locali, pdf-lib, JSZip e
qrcode. Il workspace importa PDF.js tramite `pdf-engine.mjs`. L’importazione
di `app.js` attende la disponibilità delle tre librerie perché il modulo
usa subito i costruttori di pdf-lib. L’avvio evita `modulepreload` perché
WebKit può riutilizzare il risultato di un precaricamento fallito anche
dopo la riconnessione e la ricarica della pagina.

I due fogli di stile aggiuntivi di `#compressionResources` si caricano
all’apertura del dialogo per il limite di peso. `bootstrap.mjs` passa
al coordinatore la funzione di caricamento, che riusa `ensure()`.

Per CSS e librerie `ensure()` verifica le regole o la variabile globale.
Ogni richiesta ha un limite di 20 secondi. Dopo il caricamento, se serve,
la verifica prosegue fino a 900 ms. Dopo una pausa di 350 ms si richiedono
di nuovo solo le risorse mancanti. In caso di errore persistente nelle
risorse del workspace, **Riprova** mantiene il catalogo e l’azione in
attesa. Per un import di modulo fallito occorre ricaricare la pagina e,
se necessario, scegliere di nuovo i file. Il link conserva i parametri.

Il manifesto del service worker prevede **156 URL** per l’installazione della build. Per i file sotto
`assets-<hash>/`, [Vercel](../vercel.json) e [Cloudflare Pages](../_headers)
specificano `Cache-Control: no-cache`. Il browser deve convalidare la
risposta prima di riutilizzarla dalla cache HTTP. Così, se il primo
caricamento di `bootstrap.mjs` restituisce 404, **Riprova** può richiedere
di nuovo lo stesso URL. Il service worker mantiene separatamente le copie
offline delle risorse installate.

Durante l’installazione di una nuova versione, un 404 può essere temporaneo
solo per gli URL nella cartella della build corrente. Come per gli altri
errori temporanei, il worker concede al massimo un tentativo aggiuntivo per
URL e due in tutto. Un errore definitivo scarta la nuova cache e conserva
la precedente. [Regole e prove](HOSTING-HEADERS.md).

Il file `cmaps.bin`
raggruppa 168 mappe dei caratteri di PDF.js. Il worker risponde alle richieste
dei singoli file `.bcmap` estraendo gli intervalli indicati dal manifesto
delle dimensioni. I file individuali rimangono disponibili nella build
e vengono installati separatamente in sviluppo, per un totale di 323 URL.
Il worker Tesseract,
il motore JS e WASM e le due lingue sono cinque risorse aggiuntive scaricate
su richiesta dalla stessa origine. Per il riconoscimento offline servono
ancora in cache il motore e le lingue già usate nella versione attiva.
L’attivazione elimina le vecchie cache del progetto. I documenti e le
trascrizioni non entrano nella cache del service worker.
[Elenco delle dipendenze](GRAPH_REPORT.md#confine-della-cache) ·
[Versioni e licenze OCR](../vendor/ocr/README.md).

Il [workflow](../.github/workflows/verify.yml) richiede i job `verify` e
`browsers` prima del deploy Pages da `main`. Vercel usa lo stesso comando
di build con una [configurazione separata](../vercel.json). `_headers` riguarda Cloudflare Pages.
`index.html` include una CSP tramite meta. I controlli delle intestazioni
sul sito pubblicato restano distinti dai test locali.

## Verifiche

- [Output degli strumenti](OUTPUT-VERIFICATION.md) e [validatore](../tests/output-validator.mjs).
- [Test di avvio](../tests/browser/startup.spec.mjs) con blocco del lettore,
  annullamento, selezione anticipata, errori 503, recupero dei CSS e nuova
  richiesta dei moduli interrotti mantenendo il link originale.
  Il [test della cache HTTP](../tests/browser/cache-recovery.spec.mjs)
  simula il primo accesso senza service worker su un server locale con le
  intestazioni di Vercel. Verifica che **Riprova** recuperi lo stesso
  `bootstrap.mjs` dopo un 404, preservi i parametri del link e permetta
  di usare la ricerca.
  [Test delle preferenze](../verify-preferences.test.mjs) e
  [verifica del passaggio da una vecchia cache](../scripts/check-upgrade.mjs).
- [Benchmark di avvio](../scripts/benchmark-startup.mjs) con
  `npm run benchmark:startup -- dist/site` dopo la build. Esegue tre
  prove per scenario con Chromium a freddo, rete e CPU limitate e
  service worker disabilitato. Misura separatamente catalogo ed esempio PDF.
- [Benchmark di compressione](../scripts/benchmark-compression-target.mjs)
  con `node scripts/benchmark-compression-target.mjs`. Tre ripetizioni per
  browser con limiti di 500 e 200 KB. Controlla il peso effettivo, la ricerca
  nel lettore e la presenza di testo e illustrazioni su ogni pagina scaricata.
- I [test della ricerca](../verify-search.test.mjs) controllano nomi,
  frasi, direzioni delle conversioni, refusi e rispetto della categoria.
  Le [prove dello Studio](../tests/browser/studio-sheet.spec.mjs) seguono
  il documento dalla modifica sulla pagina al PDF scaricato.
  I [casi sui moduli](../tests/browser/studio-fields.spec.mjs) riaprono
  i campi con pdf-lib e PDF.js. Le [prove dei gesti](../tests/browser/studio-touch.spec.mjs)
  distinguono il doppio tocco dal gesto a due dita simulato in Chromium.
  I [test di catalogo e workspace](../tests/browser/studio.spec.mjs)
  verificano anche l’ordine dei PDF uniti dopo la scelta anticipata
  dei file e il peso della copia scaricata cercando «riduci a 200 KB».
- La [suite Node](../package.json) include i [controlli del modello di pagina](../verify-model.test.mjs).
  La [suite Playwright](../tests/browser/) ha sei configurazioni e
  copre caricamento, download, riapertura, editor, strumenti multifile,
  compressione e anteprime. Le viewport mobili
  simulano le dimensioni dello schermo. Restano da verificare i dispositivi
  reali, i documenti complessi e l'usabilità con persone non tecniche.
- [Audit axe-core](../scripts/check-accessibility.mjs) con `npm run test:accessibility`
  in Chromium a 1.440, 390 e 320 pixel. Le schermate includono il catalogo
  in elenco, la ricerca con un limite di peso, lo Studio e la selezione di una pagina.
  Distingue violazioni automatiche e
  verifiche manuali. [I test da tastiera](../tests/browser/accessibility.spec.mjs)
  controllano ricerca, preferiti, scelta degli strumenti e focus nell’editor.
  Restano da verificare le interazioni con lettori di schermo reali.
- [Benchmark riproducibile](../scripts/benchmark-workspace.mjs) con controllo
  del testo e delle rotazioni dopo il download.

## Graphify

Per riprodurre il [report](GRAPH_REPORT.md#graphify) copiare in una cartella
temporanea solo i moduli applicativi dichiarati in `BUNDLE` e `sw.js`.
L’estrazione usa il codice locale senza analisi semantica esterna. Eseguire
questi comandi PowerShell dalla radice del progetto.

```powershell
$out = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N')))
$sw = Get-Content -Raw -Encoding utf8 sw.js
$bundle = [regex]::Match($sw, '(?s)const BUNDLE = \[(.*?)\];').Groups[1].Value
$entries = [regex]::Matches($bundle, '"\./([\w.-]+\.m?js)"') | ForEach-Object { $_.Groups[1].Value }
foreach ($file in ($entries + 'sw.js')) { Copy-Item -LiteralPath $file -Destination $out.FullName }
Push-Location $out.FullName
try {
  uv tool run --from graphifyy==0.9.18 graphify extract . --code-only --force
  uv tool run --from graphifyy==0.9.18 graphify cluster-only . --no-label --no-viz
  Get-Content -Encoding utf8 graphify-out/GRAPH_REPORT.md
} finally {
  Pop-Location
}
```

Il grafo completo rimane in `graphify-out` nella cartella temporanea.
Ripetere il conteggio degli import dopo ogni modifica al perimetro di
`BUNDLE`. Le relazioni inferite richiedono un riscontro nel codice.

## Archify

Il [diagramma interattivo](diagrams/pdfdelta.html) mostra i percorsi
logici della 3.1 con **36 componenti, 38 collegamenti, 5 viste guidate
e 3 schede**. Il [JSON](diagrams/pdfdelta.architecture.json) contiene
etichette, spiegazioni, coordinate e percorsi. Per verificare sorgente
e diagramma dalla radice del progetto usare la CLI di Archify.

```powershell
npx --yes --package=@webfuse/archify@3.3.6 archify validate architecture docs/diagrams/pdfdelta.architecture.json --quality standard
npx --yes --package=@webfuse/archify@3.3.6 archify check docs/diagrams/pdfdelta.html
```

La distribuzione indicata contiene il renderer Archify 3.3.4. Accetta il
campo `meta.views` ma lo ignora durante la generazione. Per conservare le
viste guidate il progetto mantiene il visualizzatore HTML esistente con i
contenuti aggiornati dal JSON e font di sistema. Generare eventuali prove
di rendering in un file separato. La CLI segnala che l’interfaccia del
visualizzatore ha una traduzione italiana parziale.

La vista guidata **Moduli e firma** segue il percorso dalla compilazione
alla copia scaricata. Il visualizzatore usa i caratteri del sistema e
mantiene la scelta del tema e del movimento nella pagina corrente.
La validazione della struttura del diagramma è separata dai controlli
dell’interfaccia dell’app.
