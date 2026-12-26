# PdfDelta

**Apri il PDF, scrivi sulla pagina e scarica la copia.** PdfDelta funziona nel browser, gratis e senza registrazione. Documenti e firme rimangono sul dispositivo.

[Apri PdfDelta](https://pdfdelta.vercel.app/) · [GitHub Pages](https://kind3rin.github.io/PdfDelta/) · [Caso di studio](docs/CASE-STUDY.md) · [Verifiche automatiche](https://github.com/Kind3rin/PdfDelta/actions/workflows/verify.yml)

[![Studio di PdfDelta con la pagina aperta, le miniature e i comandi di modifica](docs/studio-desktop-v3.jpg)](https://pdfdelta.vercel.app/?demo=proposta)

## Dal file al risultato con Studio 3.1

- **Vuoi compilare o firmare?** Apri un PDF o trascinalo nella pagina. Nello Studio puoi inserire un testo, evidenziare un passaggio, disegnare o firmare direttamente sul foglio.
- **Devi riordinare il documento?** Scegli **Pagine** e seleziona le miniature da spostare o estrarre. **Modifica pagina** riporta allo Studio senza riaprire il file.
- **Hai un limite per l’allegato?** Premi `/`, scrivi **200 KB** e premi Invio. Scegli il PDF e controlla il risultato. La ricerca funziona anche con frasi come “PDF troppo pesante” o “da Word a PDF”.
- **Vuoi esplorare?** Apri gli strumenti o cerca dal catalogo. Le stelle raccolgono i preferiti nella scheda corrente. Ricaricando la pagina si azzerano preferiti, tema e scelta tra griglia ed elenco.

Questa guida descrive i sorgenti della 3.1. I link pubblici aprono la versione disponibile sul sito.

<p>
  <a href="https://pdfdelta.vercel.app/"><img src="docs/studio-mobile.jpg" width="32%" alt="Ricerca, scanner e strumenti su schermo stretto"></a>
  <a href="https://pdfdelta.vercel.app/?demo=proposta"><img src="docs/studio-mobile-v3.jpg" width="32%" alt="Modifica della proposta nello Studio su schermo stretto"></a>
  <a href="https://pdfdelta.vercel.app/?demo=compressione"><img src="docs/compression-mobile.jpg" width="32%" alt="Confronto fra guida originale e copia compressa"></a>
</p>

## Provalo in un minuto

**[Crea un modulo compilabile](https://pdfdelta.vercel.app/?demo=modulo)**. La [demo locale](http://127.0.0.1:4173/?demo=modulo) prepara una scheda di iscrizione con quattro campi.

1. Scegli **Compila**, inserisci un nome e un’email di fantasia, scegli una sessione e spunta la casella del programma. **Applica valori** aggiorna il foglio. **Annulla** ripristina le risposte precedenti in un solo passaggio.
2. Per aggiungere una domanda scegli **Campi**, oppure tocca il punto sul foglio e scegli **Campo**. Puoi creare una riga di testo, una casella o un elenco. Trascina il campo per posizionarlo. Sullo schermo tattile puoi ingrandire la zona con due dita o un doppio tocco.
3. Scarica la scheda, anche vuota, e aprila in un lettore PDF compatibile con i moduli AcroForm. Chi la riceve può cambiare le risposte. La scheda non invia dati.

**Compila** gestisce i campi aggiunti nello Studio durante la sessione, inclusi quelli della demo. Per modificare i valori di un modulo già presente nel PDF di partenza usa un lettore compatibile. Le risposte salvate rimangono nel file che condividi.

**[Firma una proposta di progetto](https://pdfdelta.vercel.app/?demo=proposta)**. Per provare lo Studio dai sorgenti usa [lo stesso esempio sul server locale](http://127.0.0.1:4173/?demo=proposta) dopo [l’avvio](#sviluppo-locale). La proposta di tre pagine viene creata nel browser.

1. Aggiungi un testo sulla prima pagina. Selezionalo per spostarlo e prova ad annullare la modifica.
2. Scegli **Firma**. Disegna il tratto oppure digita un nome di fantasia e scegli il nero o il blu.
3. Per questa proposta puoi scegliere la riga della firma sulla terza pagina. Su un documento tuo indica la posizione sul foglio.
4. Controlla la posizione e scarica il PDF. Riapri la copia per verificare il risultato.

La firma è grafica. Evidenziare o coprire un testo lascia leggibile il contenuto originale. Per rimuovere informazioni riservate usa **Oscura dati** e verifica la copia.

**[Porta la guida illustrata sotto 500 KB](https://pdfdelta.vercel.app/?demo=compressione)**. Trascina il divisore su una montagna e ingrandisci l’immagine. Poi scegli **200 KB** per vedere quanto cambia il dettaglio. Puoi scaricare la copia o applicarla e tornare all’originale con **Annulla**. La [prova su due documenti](docs/COMPRESSION.md) mostra anche cosa succede se il limite è troppo basso.

[![Confronto fra l’originale e la copia compressa dell’Atlante alpino](docs/compression.jpg)](https://pdfdelta.vercel.app/?demo=compressione)

**[Prepara il dossier del festival Forma](https://pdfdelta.vercel.app/?demo=office)**. Controlla il totale di 4.990,00 € nel preventivo Word e nel foglio Excel. Nella presentazione lascia solo la seconda diapositiva con il grafico delle ore. Spostala all’inizio con le frecce e premi **Unisci in PDF**. Il dossier avrà tre pagine. **Scarica ZIP** salva i tre documenti separati con le stesse scelte.

<p>
  <img src="docs/office-import-word.png" width="30%" alt="Preventivo con il totale di 4.990 euro">
  <img src="docs/office-import-excel.png" width="30%" alt="Area di stampa del preventivo Excel">
  <img src="docs/office-import-slides.png" width="30%" alt="Grafico delle ore di lavoro su sei settimane">
</p>

Puoi provare anche i singoli esempi [DOCX](https://pdfdelta.vercel.app/?demo=docx), [XLSX](https://pdfdelta.vercel.app/?demo=xlsx) e [PPTX](https://pdfdelta.vercel.app/?demo=pptx). Con i tuoi file controlla **Cosa può cambiare**. Caratteri, grafici e impaginazione possono differire. Il [convertitore locale](docs/OFFICE.md) accetta fino a dieci file, 25 MiB ciascuno e 100 MiB in tutto.

**[Scansiona un ordine e la sua ricevuta](https://pdfdelta.vercel.app/?demo=scanner)**. Guarda i quattro angoli del foglio inclinato e premi **Risultato**. Apri la seconda miniatura e confronta i totali. Scarica le due pagine insieme o scegli **Riconosci testo** per cercare le voci nel PDF.

<p>
  <img src="docs/scanner-crop.png" width="30%" alt="Rilevamento dei bordi del foglio fotografato su un tavolo">
  <img src="docs/scanner-result.png" width="30%" alt="Ordine raddrizzato con il totale di 4.990 euro">
  <img src="docs/scanner-receipt.png" width="30%" alt="Ricevuta ritagliata, seconda pagina della stessa scansione">
</p>

Su telefono scegli **Scansiona** per scattare una foto. Puoi importare fino a 20 immagini anche da computer. Tutti i passaggi avvengono sul dispositivo, inclusa la correzione della prospettiva. [Guida e limiti](docs/SCANNER.md) · [Confronto OCR](docs/SCANNER-DEMO.md) · [Prova su 20 foto](docs/SCANNER-STRESS.md).

**[Proteggi una proposta di progetto](https://pdfdelta.vercel.app/?demo=proteggi)**. Imposta o genera una password, conservala e scarica la copia. Riaprila dal pulsante **Apri un documento**, ruota una pagina e prova a salvare il risultato. Il browser chiede se vuoi proteggere anche la nuova copia.

<p>
  <img src="docs/protect-create.png" width="30%" alt="Creazione della password sul dispositivo">
  <img src="docs/protect-open.png" width="30%" alt="Apertura della copia protetta in tema scuro">
  <img src="docs/protect-save.png" width="30%" alt="Scelta della protezione al salvataggio">
</p>

Con **Proteggi PDF** puoi scaricare fino a dieci PDF separati, entro 100 MiB, con la stessa password. I nomi restano leggibili nello ZIP. Per ottenere un solo PDF protetto scegli **PDF con password** nel menu accanto a **Unisci e scarica**. Serve un lettore compatibile con AES-256. [Guida e limiti dei lettori](docs/PROTECTION.md).

**[Dividi il dossier dello Studio Laguna](https://pdfdelta.vercel.app/?demo=dividi)**. Scegli **Segnalibri** per ottenere proposta, preventivo e nota spese. Tocca le forbici per cambiare un taglio. Con **Dimensione** puoi invece indicare il peso massimo di ogni allegato. Il browser misura le parti prima di scaricarle. Su telefono apri **Nomi e file** per rinominarle o scaricarne una sola.

[![Tre capitoli del dossier separati grazie ai segnalibri, con i nomi dei file modificabili](docs/split-desktop.png)](https://pdfdelta.vercel.app/?demo=dividi)

Per **unire** più PDF, aprili insieme, mettili in ordine con le frecce e premi **Unisci e scarica**. Puoi anche spostare singole pagine e annullare una modifica prima di esportare.

**[Cosa è cambiato nel preventivo?](https://pdfdelta.vercel.app/?demo=confronto)** Trascina il cursore sulle due copie. Tocca **Testo** per scoprire perché il totale passa da 4.990 a 5.120 €. Chiudi il confronto e apri **Cronologia** per scaricare la prima versione o ripristinarla.

<p>
  <img src="docs/comparison-slider.png" width="30%" alt="Il cursore sul preventivo di esempio">
  <img src="docs/comparison-text.png" width="30%" alt="Ore di stampa, importi e consegna prima e dopo">
  <img src="docs/history.png" width="30%" alt="Anteprima del documento originale in Cronologia">
</p>

Con due documenti tuoi scegli **Confronta PDF**. Puoi aprirli insieme o aggiungere il secondo in seguito. Il [confronto](docs/COMPARISON.md) segue la posizione delle pagine. I report HTML si possono stampare e consultare offline.

Altri esempi disponibili sono [firma](https://pdfdelta.vercel.app/?demo=firma), [riconoscimento del testo](https://pdfdelta.vercel.app/?demo=ocr), [oscuramento](https://pdfdelta.vercel.app/?demo=oscuramento) e [automazioni su tre PDF](https://pdfdelta.vercel.app/?demo=automazioni).

Il catalogo include 82 strumenti, due con supporto parziale. Premi `/` nella pagina iniziale per cercarli. Puoi anche trascinare più documenti sulla pagina, organizzarli insieme e scaricare solo una selezione.

## Dal preventivo ai file Office

Apri lo stesso esempio in [Word](https://pdfdelta.vercel.app/?demo=word),
[Excel](https://pdfdelta.vercel.app/?demo=excel) o
[PowerPoint](https://pdfdelta.vercel.app/?demo=powerpoint).
Scarica un foglio di calcolo e prova a sommare gli importi in D2–D6.
Il totale corrisponde a D7, pari a **4.990 €**.

Per usare un tuo documento, premi la freccia accanto a **Scarica PDF**.
Word può conservare il layout, ricostruire paragrafi e tabelle o esportare
le pagine come immagini. In PowerPoint puoi scegliere tra caselle di testo
e pagina intera. Per le scansioni esegui prima l’OCR. Controlla gli
importi e il contenuto prima di condividere il risultato. L’estrazione
di testo può recuperare anche scritte nascoste nel PDF.

## Due ricevute dentro una nota spese

Apri la [nota spese di esempio](https://pdfdelta.vercel.app/?demo=misto). Il titolo si può già selezionare. Le due ricevute sono immagini. Premi **Riconosci testo**, poi **Controlla**. Verifica la prima ricevuta, numero **3817**, confrontando il testo con il ritaglio. Puoi correggere le cifre, saltare una parola e annullare una correzione.

<p>
  <img src="docs/ocr-setup.png" width="30%" alt="La nota spese con riconoscimento delle immagini attivo">
  <img src="docs/ocr-words.png" width="30%" alt="Il titolo già presente e i nuovi numeri evidenziati">
  <img src="docs/ocr-review.png" width="30%" alt="Ritaglio con il numero 3817 e lettura errata 3317 da correggere">
</p>

Dopo **Applica al PDF**, cerca “Rialto” con la lente. Se inizi da una ricerca senza risultati su un documento con testo, **Cerca nelle immagini** propone lo stesso flusso e ripete la ricerca dopo l’applicazione. Le correzioni cambiano il testo ricercabile e il TXT. L’immagine resta quella originale.

## Dalle scansioni alle automazioni

- **Riconosci testo** → **Prova con un esempio**. Avvia il riconoscimento, tocca un numero evidenziato e confrontalo con il ritaglio originale. Puoi correggerlo, esportare un TXT o applicare il testo al PDF. La lente cerca anche nelle pagine appena riconosciute.
- **Oscura dati**. Disegna le aree da eliminare e controlla la copia prima di applicarla. Ogni pagina viene ricostruita come immagine. Si perdono anche testo selezionabile, campi, link, allegati e firme digitali. L'originale resta nella sessione.
- **Automazioni**. Aggiungi fino a 50 PDF e scegli *Invio via email* per togliere i metadati e comprimere le immagini compatibili. Modifica e riordina i passaggi. **Tieni in memoria** conserva il modello fino alla chiusura o alla ricarica. Con **Esporta JSON** puoi riusarlo in seguito. Il file include il testo delle filigrane. Se un PDF fallisce puoi riprovare senza perdere le copie riuscite. Scarica i singoli file o lo ZIP.

Il riconoscimento in italiano e inglese richiede WebAssembly SIMD. Le pagine con testo selezionabile vengono saltate salvo attivazione di **Leggi anche le immagini su pagine con testo**. Controlla sempre nomi, date e importi. Il livello di testo usa i caratteri latini supportati da Helvetica. Per usare l’OCR offline, lascia completare l’installazione del sito con la rete attiva e avvia una lettura nella lingua scelta. Se hai avviato l’OCR appena aperto il sito per la prima volta, ripeti la prova dopo l’installazione. Il browser potrebbe non aver ancora salvato il modello della lingua.

## Cosa succede ai file

- PDF.js disegna le anteprime delle pagine visibili. Il modello conserva ordine, selezioni e rotazioni in memoria. pdf-lib produce la copia finale.
- La compressione automatica interviene sulle immagini compatibili. Se non c'è risparmio, resta disponibile l'originale. La modalità per scansioni rasterizza le pagine e perde il testo selezionabile.
- Il service worker conserva le risorse dell'app per l'uso offline. Attendi il completamento della prima installazione online e riapri la pagina per ricevere gli aggiornamenti. **Scarica il documento prima di ricaricare o chiudere la scheda.**
- Non ci sono profili, identificativi utente né sincronizzazione tra dispositivi. Le eventuali impostazioni salvate dalle versioni precedenti non vengono lette. [Dati e privacy](privacy.html)

La sessione PDF accetta fino a 100 MiB per file, 200 MiB complessivi e 1.000 pagine. La memoria disponibile può ridurre questi limiti. Una firma disegnata o digitata è un segno grafico. Ricomporre le pagine può invalidare firme digitali e perdere moduli o allegati. Conserva gli originali. Per i PDF protetti inserisci la [password di apertura](docs/OPEN-PDF.md). Se il documento limita le autorizzazioni, richiedi una copia modificabile a chi l’ha creato. I layout Office complessi possono cambiare.

## Dal codice alle misure

Nelle prove della serie 2.x su due PDF sintetici leggeri da 48 pagine, la mediana per vedere le prime due miniature con il download disponibile è scesa da **2.374 a 648 ms** sul PC di prova. Il [caso di studio](docs/CASE-STUDY.md) descrive condizioni, codice e controlli sul contenuto di ogni pagina esportata. Il tempo di apertura della pagina singola nello Studio richiede una misura dedicata.

| Risorsa | Contenuto |
| --- | --- |
| [Primo avvio su rete simulata](docs/STARTUP.md) | Ricerca e filtri, apertura di un esempio ed esportazione su schermo da 393 pixel |
| [Installazione offline](docs/CASE-STUDY.md#installare-lapp-con-meno-richieste) | Da 327 a 169 richieste in una prova locale con cache vuota |
| [Percorsi prima e dopo](docs/JOURNEYS.md) | Cinque operazioni e due scorciatoie fino al download, su due schermi |
| [Divisione per dimensione](docs/SPLIT-ENGINE.md) | Verifica del peso a un byte dalla soglia e prova con 1.000 pagine |
| [Risorse condivise](docs/COMPOSITION.md) | Dimensioni e contenuto di 17 pagine alternate con immagini ripetute |
| [Scansioni in scala di grigio](docs/COMPRESSION-GRAY.md) | Dimensione del risultato, errore sui pixel e preservazione del testo |
| [Elaborazione in serie](MARKET_ANALYSIS.md) | Confronto con i piani gratuiti e prova su 30 e 50 documenti |
| [Importazione ed esportazione Office](docs/OFFICE.md) | Confronto visivo e prove in Word, Excel e PowerPoint sul PC |
| [Qualità OCR](docs/OCR-QUALITY.md) | 60 prove abbinate su una lettera sintetica con diversi angoli e livelli di compressione |
| [Testi in italiano e inglese](docs/OCR-CORPUS.md) | 144 letture su 72 pagine sintetiche, con controllo separato di importi, codici e date |
| [Hosting](docs/HOSTING-HEADERS.md) | Risposte HTTP osservate su Vercel e GitHub Pages |
| [Architettura](docs/CODEBASE-MAP.md) | Moduli, responsabilità e percorso dei documenti |
| [Memoria e cronologia](docs/HISTORY-BENCHMARK.md) | Uso di risorse su 120 pagine, rimozione delle versioni e chiusura |
| [Design](docs/DESIGN.md) | Identità visiva e interazioni |
| [Verifica degli output](docs/OUTPUT-VERIFICATION.md) | Un caso sintetico per ciascuno degli 82 strumenti |
| [Verifica browser](docs/BROWSER-VERIFICATION.md) | Percorsi coperti e limiti delle prove |
| [Cronologia](CHANGELOG.md) | Versione, distribuzione e ripristino |
| [Librerie locali](vendor/THIRD_PARTY.md) | Provenienza e licenze |

## Sviluppo locale

Usa Node.js 22 e npm. Il server di sviluppo ascolta su [127.0.0.1:4173](http://127.0.0.1:4173/).

```sh
npm ci
npm start
```

Per le verifiche di integrazione serve Chrome o Chromium. Imposta `CHROME_PATH` se l'eseguibile è in un percorso personalizzato. Playwright installa i tre motori di test separatamente.

```sh
npm run verify
npm run test:browsers:install
npm run test:browsers
npm run test:accessibility
npm run benchmark
npm run build
npm run benchmark:startup -- dist/site
npm run benchmark:compression
npm run benchmark:history
npm run benchmark:free
npm run benchmark:ocr
npm run benchmark:ocr:corpus
npm run test:upgrade
```

Per verificare una versione già pubblicata, esegui `npm run test:published` dal commit corrispondente. Chromium visita Vercel e GitHub Pages con profili temporanei, confronta la versione con quella locale e verifica OCR, ricerca e download senza rete. Usa soltanto esempi sintetici, inclusi la guida illustrata, il dossier Office e le ricevute. Le schermate di controllo vengono salvate in `dist/published`. Per un solo sito aggiungi `-- vercel` o `-- pages`.

`npm run build` controlla le dipendenze del sito e prepara **dist/site** con i soli file di distribuzione. Vercel e GitHub Pages servono lo stesso pacchetto statico. Per usare gli strumenti PDF non servono chiavi API, un server di elaborazione o un account. Per i test in Linux vedi le [istruzioni Playwright](tests/browser/README.md).
