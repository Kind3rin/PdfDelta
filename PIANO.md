# PdfDelta — piano di prodotto

## 3.1.0 · Moduli compilabili, zoom e tabelle Office

Lo Studio crea campi di testo, caselle di spunta ed elenchi. La [scheda di iscrizione](README.md#provalo-in-un-minuto) usa lo stesso percorso di un documento aperto localmente. **Compila** raccoglie i nuovi campi della sessione e applica le risposte in un passaggio annullabile. Il PDF esportato contiene campi AcroForm modificabili dai lettori compatibili. Rimane fuori da questo flusso la modifica generica dei campi già presenti nel PDF sorgente.

- [x] Verificare [tabelle Word e interruzioni Excel](docs/OFFICE.md#tabelle-su-più-pagine) sui PDF riaperti. Superati 19 casi in Chromium desktop e i quattro nuovi scenari nei sei profili Playwright, con documenti sintetici.
- [x] Verificare il modello di pagina, comprese le rotazioni. Superati 82 test Node, di cui 27 sul [modello](verify-model.test.mjs).
- [x] Verificare creazione, compilazione, duplicazione e annullamento dei campi. I [test dell’interfaccia](tests/browser/studio-fields.spec.mjs) hanno superato i sei profili Playwright e controllato i valori dei campi nel PDF scaricato.
- [x] Controllare lo [zoom dello Studio](tests/browser/studio-touch.spec.mjs). Superate 18 esecuzioni su 18 in sei profili simulati. Il gesto a due dita è stato simulato solo in Chromium mobile.
- [ ] Ripetere zoom, posizionamento e compilazione su telefoni fisici e con persone alla prima esperienza.
- [x] Verificare su Vercel il passaggio dalla 3.0, l’apertura con `fbclid`, la compilazione offline e un risultato sintetico per ciascuna delle 82 voci. I 132 controlli automatici di schermata con axe non hanno trovato violazioni. Restano le verifiche manuali.
- [x] Riaprire con PDFium la scheda vuota e quella già compilata, modificare tutti i campi e leggere i quattro valori salvati con PDF.js.
- [ ] Confermare l’esito complessivo della matrice Linux e Windows e verificare la stessa versione su GitHub Pages.

## 3.0.0 · Modificare un PDF direttamente sulla pagina

L’apertura di un PDF e l’esempio della [proposta di progetto](README.md#provalo-in-un-minuto) portano allo Studio. La pagina è il punto di partenza per aggiungere testo, evidenziare, disegnare e firmare. La griglia rimane disponibile per organizzare il documento e lavorare su una selezione. Dallo stesso documento si può aprire il catalogo degli 82 strumenti.

Su richiesta dell’utente, il prodotto non prevede più la registrazione o la sincronizzazione delle preferenze. La versione 3.0 mantiene tema, preferiti, vista del catalogo e modelli di automazione nella singola scheda fino alla ricarica. Per riusare i modelli in una sessione successiva si esporta un JSON. La rimozione dell’integrazione dal codice non implica la cancellazione di dati o servizi esterni.

### Verifiche per il rilascio

- [x] Aprire un PDF e l’esempio, inserire e spostare testo e firma, ruotare e duplicare la pagina. Confrontare anteprima, cronologia e file scaricato, anche su pagine ruotate o ritagliate.
- [x] Passare più volte tra Studio, griglia e strumenti. Verificare che selezione, ordine e modifiche rimangano coerenti dopo annullamento, ripristino ed esportazione.
- [x] Controllare i flussi senza rete, la separazione fra schede e il ripristino dei valori iniziali alla ricarica. Riaprire un modello da JSON e verificare che non contenga dati del PDF.
- [x] Eseguire i controlli automatici su tastiera e focus, schermi stretti e accessibilità. Verificare integrazione continua, aggiornamento della cache e versione effettivamente servita da entrambi gli host.

La [verifica del rilascio 3.0.0](docs/BROWSER-VERIFICATION.md#configurazioni) ha superato 191 casi per ciascuno dei sei profili browser e il passaggio dalla cache 2.12.1 alla 3.0.0. La prova in due schede ha confermato la separazione delle preferenze. I controlli pubblici hanno verificato 82 risultati su Vercel e 82 su GitHub Pages.

Prove locali della 3.0.0 con documenti sintetici. `npm run verify` ha superato i 77 test Node e le verifiche di esportazione e funzionamento offline. Le prove in [studio-sheet](tests/browser/studio-sheet.spec.mjs) e [studio-preservation](tests/browser/studio-preservation.spec.mjs) coprono testo, firma grafica, catalogo, passaggio alla filigrana, nomi, allegati, campi, segnalibri e ripristino. La conservazione del catalogo del PDF riguarda un documento singolo e completo, con le pagine nell’ordine originale. Il controllo automatico con axe ha esaminato 126 schermate in Chromium, con zero violazioni rilevate e alcune verifiche manuali da svolgere.

Le prove con persone al primo utilizzo e dispositivi fisici restano aperte nella [fase 2](#fase-2--semplicità-e-identità-visiva). Le misure della serie 2.x si riferiscono ai flussi e alle interfacce di quelle versioni.

## 2.12.1 · Recupero durante la pubblicazione

Durante il rilascio su Vercel una richiesta al nuovo modulo iniziale ha ricevuto un 404 temporaneo con la stessa regola di cache annuale dei file validi. Nella [prova locale](docs/HOSTING-HEADERS.md) Chromium conservava l’errore anche dopo **Riprova**. La nuova regola chiede di ricontrollare la risorsa. Il test usa la cache HTTP del browser e lo stesso link con parametro di tracciamento. Rimane da verificare il caso su telefono fisico.

Le prove di unione, confronto e conversione Office ora usano il selettore aperto direttamente al primo tocco sullo strumento. Sul runner Linux, WebKit modifica gli spazi nel nome del download della guida illustrata. Il [controllo dei nomi](docs/BROWSER-VERIFICATION.md#nome-del-pdf-su-webkit-per-linux) distingue il titolo nell’app dalla proposta del browser.

## 2.12.0 · Il documento su schermo stretto

Il [nuovo catalogo](docs/DESIGN.md) distingue i quattro strumenti più comuni, offre una vista compatta e accetta ricerche in italiano. Puoi indicare il peso massimo dell’allegato direttamente nella ricerca. La scelta dei file è disponibile anche mentre si prepara il motore.

Nella [prova a parità di schermo](docs/CASE-STUDY.md#dove-inizia-la-prima-pagina) la prima pagina della proposta inizia a 204 pixel dal bordo superiore. Prima ne servivano 555 su uno schermo da 390 × 844. La barra inferiore cambia azione quando si configura uno strumento. I [controlli](tests/browser/studio.spec.mjs) verificano visibilità, ordine dei file e peso del download. Rimangono da misurare gli errori di scelta e i tempi di riuscita con persone alla prima esperienza, su telefoni fisici e con tecnologie assistive. Restano aperti i confronti della fase 2.

## 2.11.0 · Compressione con un limite per gli allegati

La [guida illustrata](https://pdfdelta.vercel.app/?demo=compressione) apre direttamente il confronto con un limite di 500 KB. Si possono ingrandire le pagine e spostare il divisore, cambiare il limite o interrompere il calcolo. Ogni tentativo usa l’originale. Le prove controllano i byte scaricati e verificano che il testo resti ricercabile, anche nel caso in cui nessun profilo raggiunga il peso richiesto.

La [misura ripetibile](docs/COMPRESSION.md) aggiunge un rendiconto sintetico con dieci grafici. La prova offline parte da una cache precedente e da un link con parametro di tracciamento. Restano aperte le misure di memoria su telefono fisico, l’uso con tecnologie assistive e il confronto con utenti non tecnici della fase 2.

## 2.10.1 · Compressione in serie

Il lotto con 50 PDF illustrati usa un unico worker PDF.js, avviato soltanto quando serve leggere la prima immagine. L’annullamento interrompe l’attesa del worker. Alla ripresa, i risultati già pronti restano nella coda e il nuovo lettore viene chiuso al termine. La [verifica delle automazioni](tests/browser/workflows.spec.mjs) ritarda il download del lettore, interrompe il lotto e riapre lo ZIP dopo il secondo tentativo. Restano da estendere i casi complessi e le misure di memoria su telefono fisico.

## 2.10.0 · Primo accesso da telefono

Il [catalogo](https://pdfdelta.vercel.app/) si apre prima delle librerie che leggono e modificano i PDF. Durante il caricamento si può già cercare uno strumento, salvare un preferito o scegliere un file. Un esempio aperto subito riutilizza lo stesso lettore fino al download. L’utente può anche annullare prima che arrivi il lettore e tornare alla ricerca.

Le [misure su Chromium](docs/STARTUP.md) distinguono il tempo dalla navigazione e quello dal tocco sul pulsante di esempio. Le [prove nei browser](docs/BROWSER-VERIFICATION.md) includono risposte HTTP temporanee, file scelti con il motore ancora fermo, finestre di attesa e ripresa. La verifica su dispositivi fisici e il confronto con utenti alla prima esperienza restano aperti.

## 2.9.0 · Controllo dei documenti Office prima di condividerli

La [demo](https://pdfdelta.vercel.app/?demo=office) riunisce un preventivo, un foglio di calcolo e una presentazione. Ordine dei documenti e pagine scelte si applicano allo ZIP, al PDF unico e all’editor. Il [confronto con la versione precedente](docs/CASE-STUDY.md) documenta tre correzioni sui medesimi ingressi. I controlli comprendono le varianti di pagina di Word, la gestione delle aree di stampa di Excel e i grafici con dati salvati di PowerPoint.

Nella prova locale con dieci documenti, le tredici pagine conservano testo, dimensioni e ordine nelle tre uscite. I test includono il recupero dopo il fallimento di una conversione con area di stampa non valida. Le verifiche automatiche di accessibilità coprono 93 schermate. Restano da estendere i casi di impaginazione complessa e la verifica su dispositivi fisici e con utenti non tecnici descritta nella fase 2.

## 2.8.0 · Dalla fotocamera al documento

[Scanner PDF](docs/SCANNER.md) riconosce i bordi di un foglio e corregge la prospettiva. Si possono regolare gli angoli con la lente o da tastiera, riordinare gli scatti e passare al riconoscimento del testo. Le pagine possono essere aggiunte a un documento esistente, conservando la cronologia.

La prova completa della demo ha rivelato uno spazio inserito tra la virgola e i centesimi di un totale. La ricerca di **4.990,00** trova ora entrambe le pagine anche con quella variante. La suite del lettore verifica anche due righe distinte e due colonne distanti.

Le prove coprono [ritaglio e filtri](docs/SCANNER-ENGINE.md), [due foto sintetiche sottoposte a OCR](docs/SCANNER-DEMO.md), [venti JPEG da 12 megapixel](docs/SCANNER-STRESS.md), orientamento EXIF, interruzione, ripresa e apertura offline. Verifica automatica di accessibilità estesa a 87 schermate. Da provare su telefoni fisici con fotocamera, luci difficili e documenti reali, insieme ai cinque percorsi di usabilità della fase 2.

## 2.7.0 · Copie protette e riapertura offline

La [demo](https://pdfdelta.vercel.app/?demo=proteggi) permette di preparare
una copia con password. [L’apertura](docs/OPEN-PDF.md) richiede la password
dell’utente e verifica i permessi. Nei [test di esportazione](tests/browser/protect-export.spec.mjs)
dieci PDF distinti conservano testo e rotazioni sia nello ZIP sia nella copia
unita. Verificato anche il caso di file diversi con nome, peso e data identici.

Dopo l’installazione il [controllo offline](scripts/check-offline-protection.mjs)
riapre la proposta di tre pagine appena protetta e confronta le 168 mappe dei
caratteri con gli originali. La verifica automatica copre 75 schermate. Restano
aperte le prove su telefoni reali, i lettori PDF esterni più diffusi, la gestione
di archivi complessi e il confronto con utenti alle prime armi.

## 2.6.0 · Da Office al PDF sul dispositivo

[Office in PDF](https://pdfdelta.vercel.app/?demo=office) porta a 80 gli strumenti visibili, due con supporto parziale. Il [test ripetibile](scripts/benchmark-office.mjs) trasforma quattro DOCX, tre XLSX e tre PPTX in dieci PDF. Verifica lo ZIP e confronta testo e dimensioni delle tredici pagine nell’unione. Un secondo lotto con file nativi ha prodotto sedici pagine. Il [confronto dei lotti gratuiti](MARKET_ANALYSIS.md) si riferisce al numero di documenti per operazione.

I [riscontri nei programmi di origine](docs/OFFICE.md) riguardano campioni sintetici. Restano aperti caratteri non latini, tabelle complesse, grafici Excel, SmartArt e fedeltà della paginazione. La verifica automatica copre 63 schermate. Prove con utenti alla prima esperienza, telefoni fisici e tecnologie assistive restano da svolgere.

## 2.5.0 · Unione, divisione e scansioni grigie

Le [misure prima e dopo](docs/JOURNEYS.md) mostrano un’azione in meno
per l’unione guidata e per la divisione di sei pagine a coppie. La nuova
anteprima della divisione ha richiesto più tempo nella prova automatica.
I PDF scaricati nelle 42 prove per versione sono stati riaperti.

La [demo del dossier](https://pdfdelta.vercel.app/?demo=dividi) include
tre capitoli. La [prova del limite in byte](docs/SPLIT-ENGINE.md) copre
anche il caso di una pagina troppo grande. Il controllo su mille pagine
verifica le anteprime e il download della sola pagina finale.
Le [immagini condivise](docs/COMPOSITION.md) riducono la duplicazione
durante l’unione. I [campioni grigi](docs/COMPRESSION-GRAY.md) misurano
anche gli effetti della ricodifica JPEG. L’esito dipende dal browser.

Il controllo automatico di accessibilità copre 51 schermate. Restano aperti
dispositivi fisici, tecnologie assistive, documenti eterogenei e la prova
comparativa con utenti che non conoscono i prodotti. Le misure automatiche
della 2.5.0 confrontano due versioni di PdfDelta.

## 2.4.1 · Recupero degli stili e avvio della revisione

Un controllo WebKit mobile su GitHub Pages ha ricevuto una risposta HTTP
503 su `reader-search.css` e 18 risposte 200. La [prova di avvio](tests/browser/startup.spec.mjs)
simula il primo errore su quello stile e sulla libreria degli archivi,
controlla un solo nuovo tentativo per risorsa e cerca una parola nel PDF.
Un secondo caso mantiene il guasto e verifica il recupero manuale.

Su WebKit desktop la prima freccia premuta dopo l’OCR è arrivata quando
il testo era ancora inattivo. La [revisione](tests/browser/ocr-review.spec.mjs)
ora verifica la disponibilità immediata della tastiera insieme al pulsante
di applicazione. La prova pubblica impiega link con parametri su entrambi i siti.

## 2.4.0 · Cercare dentro un’immagine e controllare le cifre

La [nota spese](https://pdfdelta.vercel.app/?demo=misto) contiene immagini
di due ricevute e testo già selezionabile. La [revisione guidata](docs/OCR-QUALITY.md)
segnala cifre e parole incerte, consente correzioni e ripete la ricerca
dopo l’applicazione. Nel [campione bilingue](docs/OCR-CORPUS.md) restano
12 importi errati su 144 anche dopo il raddrizzamento automatico.

Il [benchmark della memoria](docs/HISTORY-BENCHMARK.md) estende la prova a
120 aperture. L’aumento osservato nelle prime dieci chiusure rientra a
intervalli. Con 60 pagine in uso, il rilascio delle miniature fuori vista
ha ridotto da 63,20 a 13,01 MiB i pixel conservati a fine scorrimento.
Il dato riguarda lo specifico test su PC. Restano aperti i controlli su
telefoni fisici e le prove comparative con persone alle prime armi.
Il controllo automatico di accessibilità ora copre 42 viste a tre larghezze.

## 2.3.0 · Ritrovare una modifica e verificarne l'effetto

La [demo del preventivo](https://pdfdelta.vercel.app/?demo=confronto) mostra
due ore di stampa in più, il nuovo totale e lo slittamento della consegna.
La [cronologia](docs/COMPARISON.md) conserva fino a 51 versioni nella scheda.
Il [test dei report](tests/browser/comparison-files.spec.mjs) cambia una sola
cifra, controlla il contenuto dei due HTML e distingue una pagina senza testo
da una mancante. Il [benchmark](docs/HISTORY-BENCHMARK.md) misura quante
risorse restano dopo aver rimosso le versioni e svuotato la sessione.
In cinque cicli con 120 pagine, il censimento di fine sessione ha rilevato
zero PDF, file e worker PDF.js. Fra la prima e la decima chiusura di una
serie separata, la memoria privata del processo di rendering è cresciuta
di 99,82 MiB. Anche il controllo con sola apertura da disco è cresciuto
di 48,68 MiB. Restano da verificare la causa e il comportamento su sessioni
più lunghe.

Il controllo automatico a tre larghezze copre 33 viste. Servono ancora prove
con lettori di schermo, dispositivi fisici e persone che non conoscono
il prodotto. Il confronto segue la posizione delle pagine, quindi un inserimento
può spostare tutte le corrispondenze successive. La verifica di documenti
complessi, OCR e conversione da Office a PDF resta aperta.

## 2.2.2 · Stili del testo nelle esportazioni

La prova PowerPoint su WebKit mobile in CI ha rilevato una scritta in
tondo al posto del grassetto corsivo. Il [test dedicato](tests/browser/office-page.spec.mjs)
ritarda la disponibilità delle informazioni sul carattere e verifica sia
il layout modificabile sia l’estrazione senza disegno della pagina.

## 2.2.1 · Affidabilità del primo accesso

Su Vercel una prova con WebKit mobile ha mostrato il messaggio di errore
anche con risposte HTTP 200. La traccia non identifica con certezza quale
risorsa fosse in ritardo. Su GitHub Pages la riapertura dello stesso URL
con parametri poteva restituire la versione precedente dalla cache HTTP.

La [prova di regressione](tests/browser/startup.spec.mjs) copre risorse
ancora in arrivo e fogli di stile mancanti. Prima della correzione entrambi
i casi fallivano su WebKit. Il service worker richiede l’HTML alla rete
senza riusare la cache HTTP e conserva il recupero offline.

## 2.2.0 · Dal PDF ai documenti modificabili

L’esportazione [Word, Excel e PowerPoint](docs/OFFICE.md) funziona nel browser.
Gli otto file di prova superano la validazione Open XML e si aprono nelle
rispettive applicazioni desktop. Per riprodurli eseguire `npm run samples:office`.
Il menu accanto a **Scarica PDF** conserva il documento aperto e la cronologia.

I casi verificati riguardano il preventivo di esempio e la proposta con una
pagina ruotata. Servono ancora prove su impaginazioni multicolonna, tabelle
con celle unite e caratteri non latini. La conversione inversa da Office a PDF
rimane da sviluppare. Restano aperte le misure di memoria, i test di accessibilità
e la prova con persone alle prime armi su telefoni reali.

## 2.1.1 · Esempi per il portfolio

Cinque collegamenti aprono esempi locali. Il [test dei link](tests/browser/demo-links.spec.mjs)
verifica l'avvio con `fbclid`, la gestione di valori sconosciuti e l'archivio
di tre PDF generati separatamente. La schermata dei risultati OCR su mobile
mostra l’intero foglio anche subito dopo il riconoscimento.

## 2.1.0 · Lavorare su più documenti e sulle scansioni

Le [prove sui lotti](MARKET_ANALYSIS.md) verificano unione di 30 file e
compressione di 50 PDF con pulizia dei metadati. I risultati restano separati
anche partendo dal documento aperto. Le anteprime condividono un worker
PDF.js che viene chiuso al termine della sessione.

- [OCR e correzioni](docs/OCR-QUALITY.md) con italiano e inglese, ricerca
  nel lettore, orientamento automatico fino a 8° sul solo input del motore.
- Oscuramento manuale con anteprima della copia rasterizzata. Test sui pixel,
  sul testo nascosto, su annotazioni, campi, allegati e metadati.
- [Output di 77 strumenti](docs/OUTPUT-VERIFICATION.md) e
  [percorsi nei browser](docs/BROWSER-VERIFICATION.md).

Le priorità successive sono documenti con immagini e testo misto, misure di
memoria su scansioni lunghe, layout Office complessi e accessibilità.
Restano aperte le prove su telefoni fisici e il confronto con utenti alle
prime armi descritto nella fase 2. Le sezioni datate descrivono le versioni
precedenti.

## 2.0.1 · Avvio dai link condivisi

Riprodotto il blocco all'avvio con una cache della versione `f49519c` e la
pagina di `553e385` su un URL con `fbclid`. Il browser riusava script e CSS
obsoleti. Risolto assegnando un percorso distinto alle risorse di ogni build.
Verificato localmente il primo accesso con la cache precedente e aggiunta
una [regressione automatica](scripts/check-upgrade.mjs) sul pacchetto di
distribuzione. Resta aperto il riscontro sul telefono fisico che ha mostrato
il problema.

## Versione 2.0.0 · 26 dicembre 2026

Gli strumenti restano gratuiti e i documenti vengono elaborati sul dispositivo.
La demo modificabile, i download, la cronologia, il lettore e l'editor condividono
un'unica sessione. Il [caso di studio](docs/CASE-STUDY.md) misura il lavoro su
96 pagine e descrive la correzione della perdita della seconda sorgente.

| Area | Evidenza | Lavoro ancora aperto |
| --- | --- | --- |
| Affidabilità | [74 casi sugli output](docs/OUTPUT-VERIFICATION.md), test del modello e del recupero | File complessi, memoria sotto pressione, separazione degli handler rimasti in app.js |
| Interfaccia | [150 verifiche nei browser](docs/BROWSER-VERIFICATION.md), temi, touch simulato, selezione, editor e confronto | Hardware mobile, lettori di schermo e prove di usabilità con persone |
| Elaborazione | Compressione delle immagini con controllo del risparmio, ZIP, avanzamento e annullamento su operazioni supportate | Preset, esiti per singolo file, OCR, censura verificata e cancellazione degli altri strumenti |
| Portfolio | [Demo](https://pdfdelta.vercel.app/), [architettura](docs/CODEBASE-MAP.md), benchmark e [rilascio](CHANGELOG.md) | Misure su scansioni pesanti, feedback degli utenti e valutazione delle funzioni aziendali |

Il piano di lungo periodo resta aperto. Le sezioni storiche riportano le
condizioni e i numeri osservati nei cicli precedenti.

## Contesto delle iterazioni precedenti

Le regole persistenti dell'obiettivo sono in AGENTS.md e valgono anche per nuove sessioni.
Priorità da feedback reale: firma digitata con più stili e firma a mano riutilizzabile.

### Posizionamento firma

- Firma a mano in tre dimensioni, mantenuta entro i bordi della pagina senza taglio dei tratti.
- Annulla inserimento rimuove l'ultimo testo, firma o tratto libero e ritorna alla pagina relativa; la firma riutilizzabile resta in sessione.
- Test sul PDF renderizzato: firma rimossa assente, reinserimento grande presso il bordo visibile e senza tratti tagliati.

### Feedback firma e hosting Vercel

- Tre stili della firma digitata incorporati nel PDF; area per disegno con mouse/touch/penna e riutilizzo in più punti/pagine nella stessa sessione.
- Disegno libero distinto dalla firma a mano. Test browser verifica tre font nel PDF e tratti vettoriali su due pagine; screenshot mobile della creazione firma.
- Progetto Vercel `pdfdelta` collegato a `Kind3rin/PdfDelta`: push GitHub automatici, hosting statico Hobby. GitHub Pages resta subordinato alla CI; l'integrazione nativa Vercel avvia il proprio deploy su push e non attende automaticamente il workflow GitHub.
- Verificare il nuovo URL e i deploy effettivi prima di dichiarare concluso il ciclo.

## Direzione

Obiettivo: progetto portfolio credibile e alternativa competitiva per i PDF
quotidiani. Manteniamo costo zero, hosting statico e documenti sul dispositivo,
come previsto dalle policy del repository.

Il vantaggio da costruire: apri documenti, organizza le pagine, applica operazioni
successive, verifica il risultato, esporta. Nessun caricamento ripetuto a ogni
strumento. Il numero di card non misura la qualità.

## Confronto storico prima della 2.0

Fonti ufficiali consultate il 2026-09-05:
- https://www.ilovepdf.com/features
- https://www.ilovepdf.com/business

| Area | PdfDelta al primo confronto | Traguardo |
| --- | --- | --- |
| Organizzazione, immagini, timbri | Numerosi strumenti locali | Anteprima condivisa e verifica output |
| Semplicità | Carica, scegli, scarica; 74 strumenti attivi | Concatenazione operazioni, undo/redo, opzioni progressive |
| Compressione | Ottimizzazione leggera o raster scansioni | Confronto dimensioni/qualità e preservazione testo |
| Office e OCR | DOCX di solo testo; OCR assente | Valutare OCR locale; risolvere fedeltà Office |
| Password e censura | Assenti | Motore e licenze compatibili, verifica indipendente output |
| Business | Nessuna gestione organizzazioni | Eventuale offerta distinta con ruoli, audit e supporto |

iLovePDF offre già Office, OCR, protezione, censura, batch, applicazioni desktop
e mobile e funzioni team. Non dichiariamo superiorità senza misurarla.
La firma disegnata attuale non equivale a un servizio di firma digitale.

## Fase 1 — affidabilità e sicurezza

- [x] Ispezione repository e baseline dei flussi in Chrome.
- [x] Mitigazione CVE-2024-4367 nei 19 caricamenti PDF.js: `isEvalSupported: false`.
- [x] Cache limitata agli asset dichiarati; pulizia limitata al namespace PdfDelta.
- [x] Shell coerente per versione; nessuna cache di errori, redirect o documenti.
- [x] Test su isolamento cache, offline, errori, quota e configurazione PDF.js.
- [x] Aggiornare PDF.js e worker insieme, verificando advisory e compatibilità: 6.3.289 con risorse locali e checksum.
- [ ] Separare catalogo, motore PDF, stato e UI dall'attuale `app.js` monolitico.
  Catalogo, avvio, preferenze, motore e modello del workspace sono separati. Gli strumenti storici e l’editor dipendono ancora da app.js.
- [x] Riaprire gli output PDF/ZIP/DOCX nei test e verificarne contenuto e struttura.
  Tutti gli 82 strumenti visibili hanno un caso sintetico. La validazione copre PDF, ZIP, DOCX, XLSX, PPTX e immagini. Varianti e corpus complesso restano da ampliare.
- [x] CI riproducibile, timeout dei test e verifiche Chromium, Firefox e WebKit con viewport desktop e mobile.
  Windows e Linux con Node 22. Prove fisiche su smartphone ancora aperte.
- [ ] Limiti risorse, rilascio canvas/documenti, file malformati/cifrati e concorrenza.
- [x] [Verifica degli header in hosting](docs/HOSTING-HEADERS.md) sui due siti. GitHub Pages ignora `_headers` e ha una propria durata della cache.

Uscita: regressioni verdi, dipendenze aggiornate e nessun problema critico noto
aperto nelle aree verificate. I test riaprono i risultati degli 82 strumenti visibili e
non certificano ogni opzione, documento complesso o proprietà semantica dei report.

## Fase 2 — semplicità e identità visiva

- [x] Workspace centrato sul documento: miniature, selezione e riordino pagine.
- [x] Azioni principali evidenti; impostazioni avanzate solo quando necessarie.
- [x] Anteprima risultato, confronto prima/dopo, undo/redo e azioni concatenate.
  I risultati PDF applicati si possono ripristinare, confrontare ed esportare.
  I download diretti di altri formati restano fuori dalla cronologia.
- [ ] Avanzamento reale, annullamento e messaggi di recupero utilizzabili.
  La sessione consente di interrompere anche l’attesa del lettore durante l’importazione e l’esempio. Restano da estendere agli strumenti storici.
- [ ] Tastiera, focus, contrasto, touch e layout mobile verificati.
- [ ] Preview desktop/mobile a fine feature e regressione dei flussi collegati.

Uscita: merge, split, riordino, compressione e firma completabili senza aiuto.
Benchmark proposto: almeno 5 utenti, stessi file sintetici su entrambi i prodotti,
ordine alternato, tempo mediano, errori e completamento. Obiettivi da misurare:
almeno 90% completamento e 20% tempo in meno sui flussi scelti.

## Fase 3 — funzioni differenzianti

- [x] Operazioni in sequenza e modelli riutilizzabili nella scheda, esportabili in JSON senza documenti.
- [x] Batch con esito per file e recupero dagli errori.
- [x] Prova OCR locale su PC con [accuratezza italiano e inglese, memoria, dimensione](docs/OCR-CORPUS.md) e uso offline.
- [x] Censura reale verificata su testo, immagini e contenuti nascosti.
- [x] Password e compressione. [qpdf](vendor/qpdf/README.md) con licenza Apache 2.0 per le copie protette, [pdf-lib](vendor/) e API del browser per la [compressione](pdf-compress.mjs).
- [ ] Corpus sintetico di PDF complessi e benchmark qualità/tempo/memoria.

Il campione di 72 pagine è sintetico e usa modelli ripetuti. Occorre
ampliarlo con scansioni reali e misurare il picco su più dispositivi.
La fedeltà dei layout Office rimane un problema tecnico aperto.

## Fase 4 — portfolio e distribuzione

- [x] Demo con file sintetici, caso di studio architetturale e benchmark riproducibili.
- [x] Versioni, changelog, procedura di ripristino, inventario e licenze delle librerie distribuite.
- [x] Dati trattati, limiti, motori browser verificati e aggiornamenti offline documentati.
- [ ] Valutare separatamente SSO, ruoli, audit centralizzato, SLA e assistenza:
  richiedono una decisione prodotto e operativa.

## Evidenze iniziali

- Baseline `node verify-local.js`: superata in Chrome; nessuna richiesta esterna
  e nessun overflow desktop rilevato.
- Suite `node verify-local.js` ripetuta dopo le modifiche: superata.
- `node --test verify-security.test.js`: 7 test superati.
- `node audit-zero-cost.js`: superato.
- Mitigazione ufficiale:
  https://github.com/mozilla/pdf.js/security/advisories/GHSA-wgrm-67xf-hhpq
- La mitigazione non sostituisce l'aggiornamento dipendenze né un audit completo.
- Il primo ciclo è pubblicato su GitHub Pages: workspace, export e offline verificati anche sul sito pubblico.
- Dispositivi reali e superiorità rispetto al concorrente non verificati.

## Ciclo pubblicato — 2026-09-05

- Motore PDF.js 6.3.289, workspace visuale e documentazione Graphify/Archify.
- 12 test unitari/sicurezza superati; suite strumenti e verifica workspace superate.
- CI: https://github.com/Kind3rin/PdfDelta/actions/runs/33953802439
- Deploy: https://github.com/Kind3rin/PdfDelta/actions/runs/33953801244
- Verifica pubblica su https://kind3rin.github.io/PdfDelta/: 3 pagine esportate,
  ordine e rotazione verificati, testo conservato, import fallito/annullato non
  altera la sessione, avvio e rendering offline riusciti, zero errori JavaScript
  e zero richieste a origini esterne.
- Le restanti caselle del piano rimangono aperte; nessuna dichiarazione enterprise-ready.

## Chiusura dei cicli

### Cronologia e risorse

- Import iniziale come base; tutti i 50 passi rimangono annullabili dopo l'espulsione
  degli stati più vecchi. Test con 60 modifiche e nuova modifica dopo undo.
- Rilascio dei lettori non più raggiungibili dalla cronologia, verificato anche nel browser.
- Undo di un'operazione conserva l'intero PDF: prova byte per byte con modulo e allegato.
- 15 test unitari/sicurezza, suite workspace e regressione dei 74 strumenti passano localmente.

### Integrità dei risultati

- 74/74 strumenti attivi con almeno un caso sintetico: output riaperti e verificati,
  incluse struttura DOCX, immagini, archivi ZIP e controlli semantici mirati.
- Attese dei test legate al risultato e al completamento delle operazioni.
- Download senza modifiche alle pagine: byte originali conservati. Test con metadati,
  campo compilabile e allegato dopo un'operazione nel workspace.
- Firma testuale distinta dalla firma digitale anche nei valori predefiniti.
- Dettagli e limiti: docs/OUTPUT-VERIFICATION.md. Varianti, altri browser e prova
  di ogni strumento su telefono restano aperti.

### Redesign del workspace

- Tipografia Manrope locale, nuova gerarchia documento/azioni, icone con etichette,
  miniature più grandi e nitide, un solo scorrimento su mobile.
- Desktop 1440/1920 px e tablet 768 px: colonne e dimensioni delle anteprime verificate.
- Mobile 390 px: apertura, modifica, aggiunta file, editor e download verificati.
- Tema scuro ed editor provati anche tramite interazione diretta nel browser.
- Corretta la cache offline per URL con frammento (`index.html#visualWorkspace`);
  installazione con risorse aggiornate, per evitare CSS vecchio accanto a script nuovi.
- 13 test unitari/sicurezza e suite strumenti superati localmente; verifica pubblica e CI richieste per chiudere il ciclo.

### Correzione UX — flusso unico

- Rimossi dalla vista il secondo caricamento, il cockpit duplicato e i passaggi manuali tra strumenti e pagine.
- Azioni contestuali accanto al documento, catalogo in dialogo e download finale esplicito.
- Desktop e viewport mobile verificati visivamente; suite strumenti e workspace superate localmente.
- Test del passaggio riordino/rotazione → numerazione → risultato applicato, oltre a export e offline.
- Pubblicato su GitHub Pages: verifica pubblica workspace, editor mobile, export e offline superata.
- Aggiungere un file conserva le modifiche alle pagine esistenti, verificato nell'output PDF.
- Attesa di avvio Chrome estesa a 30 secondi per i runner CI; suite locale completa superata.
- CI obbligatoria prima di dichiarare chiuso il ciclo: https://github.com/Kind3rin/PdfDelta/actions/workflows/verify.yml

### Coerenza cronologia e strumenti

- Annulla/Ripeti sincronizzano i file di input e il relativo elenco con le sorgenti ripristinate, senza reimportare e perdere le modifiche alle pagine.
- La scorciatoia da tastiera usa lo stesso percorso; il ripristino viene ignorato durante un'elaborazione attiva.
- Regressione browser: risultato con metadati → annulla → ripeti → annulla da tastiera → download integro → nuovo strumento.
- Confronti tra documenti modificati: preparazione separata delle sorgenti, con ordine e rotazioni correnti. Verificato report visuale tra due PDF dopo rotazione, conservando byte e nome del PDF non modificato.
- Restano aperte le verifiche estese di rimozioni/riordini tra sorgenti e delle operazioni concorrenti.

### Operazioni concorrenti — protezione dell'elaborazione

- Durante l'esecuzione di uno strumento, comandi delle pagine, selezione strumenti e gestione file non sono interattivi; il workspace espone lo stato occupato alle tecnologie assistive.
- Guardie sui gestori impediscono anche cancellazioni, aggiunte e cambi strumento durante l'elaborazione.
- Test browser con elaborazione sospesa: tentativi di svuotare/rimuovere/aggiungere file, ruotare e cambiare strumento non alterano gli input. Verificato ripristino dei comandi dopo successo ed errore.
- Importazione ed esportazione condividono la protezione dei comandi: i nuovi strumenti non partono mentre il workspace prepara il documento; Annulla operazione rimane disponibile.
- Test nella viewport mobile: tentativi concorrenti di cancellazione, aggiunta, rotazione ed esecuzione durante entrambe le transizioni; verificati ripristino dei comandi e contenuto PDF esportato.
- Resta aperto l'annullamento generalizzato degli strumenti e lo stress test con grandi documenti.

### Esportazione annullabile e documenti lunghi

- Corretto l'annullamento prima del download anche quando l'esportazione restituisce il PDF originale senza ricostruirlo.
- Fixture sintetica di 120 pagine: anteprime iniziali limitate a 60, caricamento delle successive, annullamento prima dell'export e durante la ricostruzione, nuovo tentativo con conteggio pagine/rotazione e testo delle pagine 1/60/120 verificati.
- Importazione di 1001 pagine rifiutata senza sostituire il documento corrente. Non equivale a uno stress test di scansioni pesanti o telefoni reali.

### Memoria delle operazioni raster

- Il renderer condiviso degli strumenti applica gli stessi limiti delle anteprime: 16 milioni di pixel e 8192 pixel per lato, includendo gli arrotondamenti del canvas. Le dimensioni fisiche del PDF restano invariate.
- Compressione: il canvas della pagina viene liberato dopo l'incorporamento dell'immagine.
- Test browser con scansione sintetica 2480×3508 su pagina 14400×14400 punti: verificati cap, output non vuoto, dimensioni PDF; controllate anche risoluzione normale invariata e proporzioni estreme.
- Nessun telefono collegato rilevato tramite ADB. La verifica su hardware mobile resta aperta, come i carichi con molte scansioni pesanti.

### JPG lungo — limite cumulativo e memoria

- Verifica preventiva di dimensioni e area dell'immagine completa prima di renderizzare le pagine; stessi limiti del motore raster.
- Eliminato l'accumulo di tutte le pagine in canvas: composizione sequenziale con rilascio dopo ogni pagina.
- Test: risultato eccessivo rifiutato senza allocazioni raster né download; due pagine di dimensioni e colori diversi verificano ordine, centratura e dimensioni del JPG.
- Il messaggio suggerisce JPG separati o meno pagine: abbassare la compressione JPEG non risolve un limite sulle dimensioni.

### Pubblicazione subordinata alla CI

- Deploy Pages nello stesso workflow dei test, con `needs: verify` e solo per main fuori dalle pull request.
- L'artefatto proviene da `git archive HEAD`: stesso commit verificato, senza file locali o risultati temporanei dei test.
- Ambiente github-pages e serializzazione dei deploy. Pages passa dalla pubblicazione automatica del branch a GitHub Actions.

Ogni ciclo consolidato chiude con test, aggiornamento docs/Graphify/Archify e
deploy GitHub Pages, come autorizzato. Verificare build e sito dopo ogni push.

### Home orientata agli strumenti

- Catalogo iniziale con 12 operazioni frequenti, ricerca su tutti gli strumenti e categorie; caricamento contestuale alla scelta e ripresa del documento aperto.
- Nuova gerarchia visiva, icone per categoria, illustrazione dei fogli con prospettiva reattiva al puntatore. Movimento leggero in CSS, rispettando movimento ridotto e touch.
- Verifica browser di ricerca, scelta, esempio, output e assenza di overflow mobile; schermate desktop/mobile in dist/verification. Validazione con utenti e telefoni reali ancora aperta.

### Preferenze delle versioni precedenti

La vecchia integrazione di accesso e sincronizzazione è stata ritirata. Dalla 3.0 i controlli riguardano il comportamento temporaneo delle preferenze nella pagina e l’esportazione esplicita dei modelli. Vedi [File e privacy](privacy.html).

### Salvataggio editor coerente

- Il salvataggio blocca temporaneamente le operazioni del workspace e mostra lo stato di preparazione.
- Nome file, testo, firme e tratti sono acquisiti prima delle attese: modifiche successive non cambiano l'output in corso.
- Un errore sblocca l'editor e lascia gli inserimenti disponibili per riprovare.
- Prova browser: errore di caricamento simulato, retry, attesa controllata, modifica sintetica durante il salvataggio e verifica delle firme nel PDF prodotto. Suite desktop/mobile e offline superata; dispositivi fisici restano da verificare.

### Anteprima editor senza sovrapposizioni

- Rendering isolato in editor-renderer.mjs: solo l'ultima richiesta aggiorna il canvas visibile. I render superati vengono cancellati e le superfici temporanee liberate.
- Dimensionamento con viewportFor del motore: adattamento alla larghezza disponibile e limiti comuni su pixel/lato, anche per pagine molto grandi.
- Durante il caricamento si sospende l'inserimento sul foglio; una pagina fallita non riceve annotazioni con coordinate dell'anteprima precedente. Cambio pagina o resize permettono retry.
- Test: letture fuori ordine, render cancellato, rilascio canvas, errore e retry; browser con cambio pagina rapido e dodici resize consecutivi, firme esportate e offline. Le prove su telefoni fisici restano aperte.

### Coordinate editor su pagine ruotate e ritagliate

- editor-geometry.mjs converte le coordinate visuali nella geometria PDF usando la matrice del viewport, inclusi rotazione, CropBox e scala UserUnit.
- Testo e firme digitate mantengono orientamento e dimensione; firme disegnate e tratti liberi trasformano ogni punto e lo spessore.
- Test geometrico delle quattro rotazioni, offset e scala; browser con inserimento su quattro pagine ritagliate e verifica posizione/orientamento del testo nell'output riaperto. Restano le regressioni delle firme vettoriali su due pagine.
- Nessun invio dei documenti; test desktop e viewport mobile non equivalgono a telefoni fisici.

### Affidabilità da uso reale: PDF con restrizioni e recupero

- L'import distingue i PDF cifrati apribili senza password dai PDF che richiedono una password di apertura. I primi vengono preparati localmente con qpdf WASM, senza rasterizzare il contenuto; per i secondi è disponibile un dialogo di apertura con controllo dei permessi.
- Il File originale resta intatto. Workspace e strumenti usano la stessa copia modificabile; una nuova importazione fallita conserva il documento precedente e le modifiche.
- Errori visibili vicino al documento, focus sull'avviso e scelta di un altro file; il ritorno automatico alla home non nasconde più l'errore.
- Worker dedicato, annullamento/timeout, 100 MB per file e 200 MB dopo preparazione. Heap WASM limitato a 512 MiB: non equivale a un limite dell'intero processo. Port qpdf 12.3.2 con licenze e checksum; aggiornamento build alle protezioni native più recenti resta aperto.
- Corpus sintetico con PDF ordinario, AES-256 apribile senza password, AES-256 con password di prova, testo, moduli e allegati. Nessun PDF dell'utente è incluso nel repository.

### Editor: annullamento completo delle aggiunte

- Annulla/Ripeti fino a 50 operazioni per testo, firme e tratti; rimuovere le aggiunte dalla pagina è annullabile. Una modifica nuova interrompe il ramo Ripeti.
- Il ripristino torna alla pagina corretta; gesto di disegno finalizzato prima di navigazione, resize e salvataggio.
- Mostra originale confronta l'anteprima senza cancellare modifiche o cambiare l'output. Scorciatoie separate dalla cronologia pagine e dalla digitazione nei campi.
- Stato limitato alla sessione editor corrente; non implica cronologia universale di tutti gli strumenti.

### Verifica su più motori browser

- Playwright fissato nel progetto: Chromium, Firefox e WebKit, desktop e viewport mobile/touch. Fixture di caricamento, esempio, rotazione, annulla/ripeti, download e riapertura, errore e recupero, PDF con restrizioni.
- Job CI Linux per ciascun motore; Pages attende anche questi test. Report, screenshot e tempi misurati allegati alla CI.
- WebKit di Playwright non è Safari distribuito da Apple; viewport/touch non sono telefoni fisici. Restano aperti Safari reale, dispositivi fisici, corpus documentale più ampio e prove con utenti non tecnici.
