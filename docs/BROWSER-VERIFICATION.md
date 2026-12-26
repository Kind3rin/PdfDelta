# Verifica dei flussi nel browser

## Percorso di verifica dello Studio 3.1

Per ripetere la prova usare una proposta sintetica con `?demo=proposta`.
Controllare separatamente il risultato visibile, i byte del download e la
riapertura del PDF. I passaggi seguenti definiscono la verifica da eseguire.

| Passaggio | Risultato da controllare |
| --- | --- |
| Apertura | La prima pagina diventa modificabile. Il comando **Pagine** permette di raggiungere la griglia anche da tastiera. |
| Testo, evidenziatore e disegno | Gli elementi seguono la pagina quando cambia lo zoom. Dopo una rotazione restano sul contenuto interessato. |
| Firma | Sulla proposta si può scegliere la riga della firma. Provare sia il tratto libero sia il nome digitato e controllare la posizione dopo il download. |
| Griglia e cronologia | Duplicare la pagina, modificare la sola copia e annullare. Tornare con **Modifica pagina** e verificare che originale e copia restino distinguibili. |
| Strumenti | Aprire il catalogo dallo Studio. Applicare uno strumento e verificare che riutilizzi le pagine modificate. |
| Esportazione | Riaprire il file, confrontare numero, ordine e rotazione delle pagine, testo estraibile, segni grafici e riferimenti visivi. |

Con `?demo=modulo` provare **Compila** senza nome e verificare che il
focus torni al campo obbligatorio. Compilare i quattro campi, applicare i
valori e annullare in un solo passaggio. Duplicare la pagina, cambiare una
sola risposta e controllare in un lettore AcroForm che le due copie si
possano compilare separatamente. La demo crea i campi nella scheda corrente.
Un PDF riaperto dal disco può contenere campi preesistenti, esclusi da
**Compila**. La [prova automatica](../tests/browser/studio-fields.spec.mjs)
modifica la copia con pdf-lib e ricontrolla i valori con PDF.js.

Le [prove di zoom](../tests/browser/studio-touch.spec.mjs) controllano
il punto di riferimento dopo l’ingrandimento e il ritorno alla pagina
intera. Il gesto a due dita usa eventi inviati tramite il protocollo di
debug di Chromium nel profilo mobile. Sui telefoni fisici restano da
verificare la precisione del tocco e i conflitti con i gesti del browser.

Per separare le cause di un problema, i [controlli del modello](../verify-model.test.mjs)
esaminano trasformazioni e cronologia. Le [prove dello Studio](../tests/browser/studio-sheet.spec.mjs)
coprono l’inserimento della firma sulla proposta, l’esportazione di un PDF
modificato e il ritorno dal catalogo alla pagina selezionata.
Il [controllo del workspace](../verify-workspace.cjs) attraversa anche la griglia.
Le [prove di accessibilità](../scripts/check-accessibility.mjs)
distinguono la pagina nello Studio dalla selezione nella griglia.

## Configurazioni

Per la **3.0.0** la CI ha superato 191 casi in ciascuno dei sei profili, **1.146 esecuzioni**. Sono riuscite anche le prove di separazione tra schede e aggiornamento dalla cache 2.12.1. Il controllo dei siti pubblicati ha verificato 82 risultati per ciascun host, Vercel e GitHub Pages.

La 3.1 contiene 200 prove per profilo. Nelle prime due esecuzioni su GitHub, WebKit desktop ha raggiunto il limite di dieci minuti dopo 181 e 179 prove superate. La matrice suddivide questo profilo in due gruppi paralleli. La pubblicazione richiede il successo di entrambi e degli altri cinque profili, oltre alla verifica Windows.

Nel controllo Windows il passaggio da tablet a telefono sposta i comandi di esportazione nella barra inferiore. La conferma delle dimensioni da Chrome può arrivare prima di questo spostamento. Su 30 passaggi in locale, il controllo immediato ha riscontrato 7 misure transitorie di 380 pixel su 375 disponibili. La verifica ora aspetta il caricamento dei caratteri e due fotogrammi, poi misura una volta sola. Dopo la correzione sono riusciti 30 cicli di quattro misure da 390 a 1920 pixel, senza tolleranza sullo scorrimento orizzontale.

Per elencare i casi presenti nel checkout corrente usare `npm run test:browsers -- --list`. Le [istruzioni di esecuzione](../tests/browser/README.md) includono anche la matrice Linux di GitHub Actions.

| Motore Playwright | Desktop 1440 × 1050 | Schermo stretto 390 × 844 |
| --- | ---: | ---: |
| Chromium | 184 casi | 184 casi |
| Firefox | 184 casi | 184 casi |
| WebKit | 184 casi | 184 casi |

## Cosa viene controllato

- [Catalogo e barra mobile](../tests/browser/studio.spec.mjs). Due PDF selezionati prima dell’avvio del motore e riaperti dopo l’unione, ricerca di “200 KB” fino al download, conversioni nelle due direzioni, scelta dell’elenco, cambio di larghezza e visibilità dei comandi contestuali.
- [Preferenze nella scheda](../tests/browser/catalog.spec.mjs). Tema, preferiti ed elenco devono azzerarsi alla ricarica. I [controlli sui modelli](../tests/browser/workflows.spec.mjs) verificano la riapertura di Automazioni nella stessa pagina, la scomparsa del modello alla ricarica e la possibilità di reimportare il JSON esportato. Il [controllo delle preferenze](../verify-preferences.test.mjs) verifica anche l’assenza di accessi allo spazio di archiviazione del browser nei moduli dell’app.

- [Scanner](../tests/browser/scanner.spec.mjs) con [ritaglio a mano e da tastiera](../tests/browser/scanner-crop.spec.mjs), [rilevamento e rettifica](../tests/browser/scanner-engine.spec.mjs), [due foto sintetiche](../tests/browser/scanner-demo.spec.mjs), orientamento EXIF, annullamento, recupero, rotazione, salvataggio, OCR e cronologia. Un [controllo separato](../scripts/check-offline-scanner.mjs) riapre il PDF salvato offline.
- [Apertura con password](../tests/browser/password-open.spec.mjs), [protezione di dieci PDF](../tests/browser/protect-export.spec.mjs), annullamento, riprotezione di una selezione ruotata e riapertura. Il controllo di [aggiornamento offline](../scripts/check-offline-protection.mjs) comprende l’intero ciclo di protezione e il confronto delle 168 mappe di caratteri con i file di origine.
- [Importazione Office](../tests/browser/office-import.spec.mjs) con file guasti, annullamento, ripresa, zoom, ordine dei file, selezione pagine e confronto fra PDF singoli, ZIP, unione diretta ed editor. Una prova impedisce di scaricare la copia estesa dopo il fallimento della selezione di un’area di stampa. [Word](IMPORT-DOCX.md), [Excel](IMPORT-XLSX.md) e [PowerPoint](IMPORT-PPTX.md) hanno anche prove dedicate. Il controllo separato di aggiornamento verifica la [conversione senza rete](../scripts/check-offline-office.mjs).

- [Recupero da un 404 temporaneo](../tests/browser/cache-recovery.spec.mjs) con la cache HTTP reale e le intestazioni Vercel applicate dal server locale. [Misura prima e dopo](HOSTING-HEADERS.md).
- [Avvio con risorse ritardate e risposte 503](../tests/browser/startup.spec.mjs) con recupero sullo stesso indirizzo. I controlli bloccano il motore per usare ricerca, tema, preferiti, guida e selettore di file prima del caricamento. Verificano l’annullamento di un esempio e l’apertura successiva fino al download, anche con il lettore delle pagine rallentato. [Misura su rete simulata](STARTUP.md).
- [Ordine dei documenti](../tests/browser/merge-order.spec.mjs), [immagini condivise](../tests/browser/composition.spec.mjs), [divisione visiva](../tests/browser/split-visual.spec.mjs), [peso di ogni parte](../tests/browser/split-engine.spec.mjs), [anteprime](../tests/browser/split-preview.spec.mjs) e [compressione delle scansioni grigie](../tests/browser/gray-compression.spec.mjs).
- [Compressione a un peso massimo](../tests/browser/compression-target.spec.mjs). Confronto delle due pagine, recupero degli stili dopo due errori HTTP 503, conferma prima di un download in chiaro, rifiuto di firme digitali, interruzione, rotazione e annullamento. La prova [senza rete](../scripts/check-offline-compression.mjs) riapre il PDF scaricato e misura i byte.
- Esempi aperti con link condivisi e archivio di tre documenti, senza caricamento di file personali.
- [Cronologia](../tests/browser/history.spec.mjs), confronto di versioni e di [due PDF](../tests/browser/comparison-files.spec.mjs), download di una copia precedente, gestione di pagine assenti e controllo di un importo cambiato di una cifra nei due report.
- [Navigazione da tastiera](../tests/browser/accessibility.spec.mjs), preferiti e ritorno dall’editor. Il comando separato `npm run test:accessibility` usa axe-core a 320, 390 e 1.440 pixel. Segnala anche i controlli manuali richiesti. Non certifica la conformità WCAG.
- Esportazione dal menu accanto a **Scarica PDF** con mouse e tastiera. I test riaprono documenti Word, Excel e PowerPoint, controllano testo coperto, dati, caratteri caricati in ritardo, rotazioni e interruzioni. [Prova con applicazioni native](OFFICE.md).
- OCR locale e offline, annullamento, correzione di una parola nel TXT e nel PDF e confronto dei pixel. Il caso inclinato verifica geometria, rotazione e ritaglio.
- [Pagine miste](../tests/browser/ocr-mixed.spec.mjs) e [revisione guidata](../tests/browser/ocr-review.spec.mjs). Due correzioni su pagine diverse, salto, annullamento, ripresa della ricerca e controllo del testo del PDF riaperto.
- [Rilascio delle miniature](../tests/browser/retention.spec.mjs) durante lo scorrimento e l’interruzione del disegno. La miniatura di uno scontrino lungo ha dimensioni limitate. Il PDF conserva il formato originale.
- [Ricerca](../tests/browser/reader-search.spec.mjs) di parole, frasi con accenti e importi con spazi residui dell'OCR, anche dopo aver riordinato le pagine. Il percorso completo dalla scansione al PDF riaperto e ricercabile viene controllato in Chromium desktop.
- Oscuramento e controllo della copia, dati nascosti, pixel e ripristino in caso di errore.
- Modelli JSON e automazioni su più sorgenti, errori parziali, interruzione, ripresa, separazione delle modifiche e verifica degli ZIP. Un controllo interrompe il lettore delle immagini prima del caricamento e verifica che al riavvio basti un solo worker per tre documenti.
- Ricerca, preferiti, tema, esempio e creazione senza file iniziale.
- Importazione, errori recuperabili, tutela della sessione e riapertura di un download reale.
- Selezione, ordine, rotazioni, duplicazione, anteprima, confronto e riciclo delle miniature.
- Testo e firme dopo il trascinamento. La prova con due sorgenti verifica che firmare il secondo foglio conservi anche il primo.
- Compressione, risparmio effettivo, conservazione del testo nel caso automatico, alternativa raster, interruzione e nomi duplicati negli archivi.

I test esaminano anche i byte esportati. La [verifica degli output](OUTPUT-VERIFICATION.md) copre separatamente gli 82 strumenti. Le [misure delle prestazioni](CASE-STUDY.md) usano documenti sintetici, con tempi riferiti alla macchina indicata.

## Ripetere i controlli sulla versione pubblicata

Dopo `npm ci` e `npm run build`, apri Chrome o Chromium tramite lo script di verifica. Esegui i tre comandi in sequenza dalla cartella del progetto.

```sh
node verify-local.js build
node verify-local.js vercel
node verify-local.js pages
```

Il primo comando serve la build locale. I due successivi aprono i siti pubblici in profili temporanei, identificano la versione dal percorso del worker e usano i file sintetici degli stessi controlli. I rapporti separati in `dist/verification/` elencano gli output validati. Una richiesta HTTP osservata fuori dal sito o con metodo diverso da GET fa fallire la prova. Per provare aggiornamento e riapertura senza rete sono disponibili `npm run test:upgrade` e `npm run test:published`.

## Scelta dei file al primo tocco

Su Firefox per Linux le prove precedenti attendevano una seconda finestra di scelta mentre era già aperta la prima. Le prove di esportazione Office ora selezionano il PDF al tocco sullo strumento. Per unione e confronto si usa il primo selettore per il documento iniziale e si attende un secondo evento solo dopo **Aggiungi file** o **Aggiungi secondo PDF**. I controlli sul contenuto dei risultati rimangono invariati.

## Nome del PDF su WebKit per Linux

Nel [controllo mobile su Linux](https://github.com/Kind3rin/PdfDelta/actions/runs/51926622758/job/160545962791), WebKitGTK ha suggerito `Atlante_alpino-compresso.pdf` al posto di `Atlante alpino-compresso.pdf`. La prova di compressione ora legge il nome originale dall’evento `pdfdelta-output`, controlla il nome suggerito dal browser e riapre il file. Solo nel controllo del nome suggerito da WebKit su Linux si sostituiscono gli spazi con trattini bassi, come nella prova di divisione.

## Orientamento delle foto

Una prova usa un JPEG con orientamento EXIF 6 e un commento identificabile. Il file scaricato deve contenere una sola immagine da 1.000 × 750 pixel con il segno rosso alle coordinate previste e la carta bianca sull'altro lato. Il test estrae il JPEG incorporato con pdf-lib, lo decodifica a grandezza naturale e controlla i pixel. Con PDF.js controlla che la pagina lo disegni una volta, a pieno formato, senza ulteriore rotazione. Il nome della foto e il commento devono essere assenti.

Nella [prima esecuzione Linux](https://github.com/Kind3rin/PdfDelta/actions/runs/51912359691) un campionamento sul canvas di PDF.js in WebKit mobile aveva segnalato un colore errato. Nel PDF di 19.410 byte recuperato dalla traccia, il JPEG originale incorporato, PDFium e Poppler hanno restituito tutti RGB (224, 48, 68) nel punto atteso. Il vecchio controllo registrava solo un valore booleano. La causa della lettura discordante resta indeterminata.

## Contrasto delle miniature dello scanner

axe-core rimanda a un controllo manuale il numero di pagina sopra la fotografia. Il numero bianco ha un fondo scuro semitrasparente `#181920dc`. Sul caso più chiaro possibile, un'immagine interamente bianca, il rapporto di contrasto calcolato è 11,58 a 1. Sulla miniatura selezionata il rosso opaco `#de2e32` dà 4,62 a 1. Questo controllo riguarda solo le etichette delle miniature in entrambi i temi.

## Limiti

Il profilo stretto simula tocchi. Firefox usa una finestra ridotta senza emulazione mobile completa. Restano da verificare Safari su iPhone, Android su hardware reale e lettori di schermo. Una prova con utenti alle prime armi servirà a misurare gli errori e il tempo necessario per completare il lavoro.
