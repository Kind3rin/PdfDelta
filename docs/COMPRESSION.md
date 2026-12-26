# Un PDF entro il limite di un allegato

[Prova con Atlante alpino](https://pdfdelta.vercel.app/?demo=compressione) · [Secondo sito](https://kind3rin.github.io/PdfDelta/?demo=compressione)

Per partire dal tuo documento scegli **Comprimi PDF**, seleziona il file e premi **Imposta limite in KB o MB**. Con più PDF, **Limite sul PDF unito** usa le pagine nell’ordine attuale e produce un solo documento. Per copie separate usa la compressione rapida con i file di origine oppure **Automazioni**.

<img src="compression-mobile.jpg" width="300" alt="Confronto fra i dettagli dell’illustrazione al 200 per cento in una finestra stretta">

## Cosa controllare prima di scaricare

1. Inserisci il massimo e premi **Calcola**, oppure tocca una delle quattro scorciatoie. Il limite è inclusivo e usa le unità decimali. Sia `0,5 MB` sia `500 KB` corrispondono a 500.000 byte.
2. Guarda il peso della copia e l’esito. Se è ancora troppo grande, il messaggio indica di quanto supera il limite. Quando il documento è già sotto la soglia la copia di lavoro rimane invariata.
3. Ingrandisci il foglio e sposta il divisore su una zona con testo minuto o dettagli importanti. Tocca **Prima** o **Dopo** per vedere una versione intera. Il secondo tocco riporta il confronto al centro. Con il divisore a fuoco usa le frecce. Con lo zoom attivo sposta il foglio usando Maiusc e le frecce.
4. **Scarica PDF** lascia intatte le pagine aperte. **Applica al documento** aggiunge una versione che puoi annullare. Se hai aperto un file con password, per mantenerne la protezione applica il risultato e scegli una nuova password al salvataggio. La cifratura aggiunge dati, quindi ricontrolla la dimensione finale.

## Scelte di progetto

Il [motore](../compression-target.mjs) prova al massimo cinque profili in ordine di dettaglio decrescente. Ogni volta [ricodifica le immagini compatibili](../pdf-compress.mjs) partendo dagli stessi byte. Si ferma al primo risultato entro il limite. In assenza di immagini idonee basta una riscrittura della struttura. Il programma misura ogni copia prodotta perché due profili non garantiscono un calo proporzionale del peso.

Se la soglia resta fuori portata, la copia più leggera viene proposta solo se più piccola dell’originale. La modalità a limite conserva il testo nativo. Una scansione priva di testo continua a richiedere l’OCR. Le immagini JPEG sono ricodificate con perdita. Maschere, trasparenze e spazi colore particolari possono impedire una riduzione. Ricomporre le pagine prima della compressione può perdere dati di documento come allegati e moduli. Il controllo delle firme digitali avviene anche sulle sorgenti, prima di questa operazione.

Il [confronto](../compression-preview.mjs) usa PDF.js e disegna una sola coppia di pagine alla volta. Il limite per ciascun disegno è di circa 2,35 milioni di pixel, con una versione ridotta per la visualizzazione in piccolo. Per valutare stampa e colori critici apri anche la copia scaricata. La [finestra](../compression-dialog.mjs) e i suoi stili vengono richiesti all’uso. Se lo stile non arriva puoi riprovare senza ricaricare il documento.

## Prova ripetibile della versione 2.11.0

Dopo `npm ci` e `npm run test:browsers:install`, esegui `npm run benchmark:compression`. Per un solo motore usa ad esempio `npm run benchmark:compression -- 3 chromium`. Lo [script](../scripts/benchmark-compression-target.mjs) genera i documenti sul dispositivo, scarica le copie e le riapre. Il tempo è la mediana di tre calcoli, dall’avvio della ricerca al risultato. Esclude importazione, disegno finale, download e controlli. Altre prove giravano sullo stesso computer.

| Documento e motore | Originale in byte | Limite 500 KB · byte e tempo | Limite 200 KB · byte e tempo |
| --- | ---: | ---: | ---: |
| Atlante · Chromium | 1.470.799 | 289.304 · 802 ms | 149.367 · 1.016 ms |
| Atlante · Firefox | 1.695.157 | 325.020 · 472 ms | 171.283 · 479 ms |
| Atlante · WebKit | 1.471.352 | 320.175 · 2.391 ms | 165.483 · 2.786 ms |
| Rendiconto · Chromium | 5.188.721 | 472.889 · 2.891 ms | **273.456 oltre il limite** · 3.477 ms |
| Rendiconto · Firefox | 5.188.721 | 338.851 · 1.489 ms | **338.851 oltre il limite** · 1.305 ms |
| Rendiconto · WebKit | 5.188.721 | 472.889 · 5.535 ms | **285.450 oltre il limite** · 7.319 ms |

L’[Atlante](../compression-demo.mjs) contiene una tavola JPEG generata dal browser, riutilizzata nelle due pagine. La codifica iniziale cambia a seconda del motore. Il rendiconto usa lo stesso PDF con dieci grafici RGB distinti, codici e importi selezionabili. Tutti i 36 download hanno prodotto l’esito atteso in base ai byte effettivi. Le 216 pagine riaperte hanno conservato dimensioni, riferimenti testuali e aree colorate. La ricerca nell’interfaccia ha trovato il riferimento finale dopo l’applicazione della seconda copia in tutte le 18 sessioni. Nessun invio o richiesta a origini esterne è stato rilevato.

Prove locali con Node 26.14, Windows ARM64, Chromium 153, Firefox 155 e WebKit 26.6. Finestra 390 × 844, densità 2 e touch simulato. Firefox usa la finestra stretta senza emulazione mobile. Service worker disattivato nel benchmark. Il [percorso offline](../scripts/check-offline-compression.mjs) viene provato separatamente nella build installata. La copertura riguarda questi campioni sintetici e lascia aperta la verifica su dispositivi fisici e con documenti reali.


## Rilascio delle anteprime

Dopo la build, `node scripts/benchmark-compression-memory.cjs 6` apre e chiude il confronto sei volte nello stesso documento. A ogni apertura applica il limite di 200 KB, ingrandisce al 200%, sposta il cursore con eventi touch e passa alla seconda pagina. Il [controllo](../scripts/benchmark-compression-memory.cjs) include i canvas HTML ancora vivi anche quando sono staccati dalla pagina.

Nei sei cicli su Chromium con densità 3, alla chiusura i lettori PDF.js sono tornati da due a uno e i canvas con pixel allocati da cinque a tre. Il totale dei pixel è tornato da 5.370.512 a 668.240. Dopo la raccolta forzata dei rifiuti, la memoria JavaScript del documento principale è passata da 5,28 MiB prima dei cicli a 6,18 MiB alla fine. Questa misura esclude la memoria grafica e altri processi. Non quantifica il picco di RAM su uno smartphone.
