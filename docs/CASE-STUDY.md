# Quanto tempo serve per iniziare a modificare 96 pagine?

Due rendiconti da unire, una pagina nel verso sbagliato e un ordine da correggere.
Con due PDF sintetici da 48 pagine, i primi due fogli e i comandi erano pronti
in **648 ms** contro i **2.374 ms** della versione iniziale, in mediana su questo PC.

| Pagine in ingresso | Versione | Apertura | Esportazione | Riapertura |
|---|---|---:|---:|---:|
| 48 + 48 | `f49519c` | 2.374 ms | 643 ms | 2.106 ms |
| 48 + 48 | Nuovo workspace | 648 ms | 336 ms | 481 ms |
| 3 | `f49519c` | 487 ms | 223 ms | 523 ms |
| 3 | Nuovo workspace | 379 ms | 152 ms | 398 ms |

## Dove inizia la prima pagina

Aprendo la [proposta di progetto](https://pdfdelta.vercel.app/?demo=proposta) su uno schermo stretto, i comandi occupavano quasi tutta la prima schermata. I comandi principali ora restano in basso, accanto a una barra scorrevole per gli strumenti. Al primo tocco su una miniatura diventano disponibili le operazioni sulla selezione.

| Viewport in pixel CSS | 2.10.1 | 2.12.0 | Spazio recuperato |
|---|---:|---:|---:|
| 320 × 640 | 615 px | 204 px | 411 px |
| 390 × 844 | 555 px | 204 px | 351 px |
| 393 × 751 | 555 px | 204 px | 351 px |

<p>
  <img src="workspace-2.10.1.png" width="36%" alt="2.10.1 a 390 pixel con nove strumenti sopra le pagine">
  <img src="workspace-mobile.jpg" width="36%" alt="2.12.0 alla stessa larghezza con la barra dei comandi in basso">
</p>

Per ripetere la prova, confronta il commit `e258b09` con la 2.12.0. In Chrome con emulazione touch, apri la home in una scheda nuova e scegli **Prova con un esempio**. Attendi che le miniature siano pronte e **Scarica PDF** sia attivo. Senza scorrere, misura la coordinata superiore del primo `[data-page] canvas` con `getBoundingClientRect().top`. I valori sono arrotondati al pixel CSS. Questa misura descrive lo spazio visibile. Per capire se le persone trovano prima i comandi serve ancora una prova d’uso.

## Come preparare un allegato da 500 KB

Un modulo accetta un solo PDF e rifiuta i file oltre 500 KB. Il primo problema è scoprire se la copia rientra nel limite. Il secondo è capire se si leggono ancora i dettagli importanti. Il [confronto interattivo](https://pdfdelta.vercel.app/?demo=compressione) mostra la stessa zona delle due pagine. Si può ingrandire una didascalia o un grafico e spostare il divisore per confrontare le copie.

Con la guida illustrata il secondo profilo di compressione è sufficiente per scendere sotto 500 KB. Un rendiconto di dieci pagine richiede più tentativi. Con il limite di 200 KB la guida rientra e il rendiconto resta sopra la soglia. Il programma segnala di quanti byte e lascia scegliere se scaricare comunque la copia più leggera. [Misure e limiti della prova](COMPRESSION.md).

## Quanto si aspetta al primo accesso

Su uno schermo stretto, con la connessione rallentata, la schermata di avvio poteva restare in primo piano finché tutte le librerie PDF non erano disponibili. Chi voleva solo cercare uno strumento doveva aspettare anche il lettore delle pagine.

Ho separato la ricerca e le preferenze dal motore PDF. Ora il selettore dei file si apre al tocco. Se una persona cambia idea prima che arrivi il lettore, può annullare e tornare al punto della ricerca in cui era rimasta. Nel passaggio tra le due fasi il catalogo mantiene la selezione. Il [nuovo font locale](FONT.md) pesa circa un terzo del precedente.

| Mediana in Chromium con rete a 2 Mbit/s | 2.9.0 | 2.10.0 |
|---|---:|---:|
| Dall’apertura alla disponibilità del catalogo | 4,46 s | 1,52 s |
| Dall’apertura al risultato della ricerca | 4,93 s | 2,07 s |
| Dall’apertura al PDF di esempio scaricato | 9,26 s | 7,91 s |
| Dal tocco su **Prova con un esempio** al PDF scaricato | 4,71 s | 6,21 s |

Il tempo totale per ottenere il PDF scende di 1,35 secondi. Il tocco è possibile quasi tre secondi prima e da quel momento l’attesa aumenta di 1,51 secondi. È il punto ancora da migliorare. La [prova ripetibile](STARTUP.md) usa un profilo pulito per ogni percorso, tre esecuzioni per versione e uno schermo simulato di 393 × 751 pixel. Riapre i sei PDF scaricati e controlla i titoli delle tre pagine.

Una prima ottimizzazione anticipava il download dei moduli JavaScript con `modulepreload`. Interrompendo una richiesta su WebKit, anche la ricarica poteva riusare l’errore. Tolto il precaricamento dei moduli, il [test di recupero](../tests/browser/startup.spec.mjs) richiede una nuova risposta per ciascun file interrotto e controlla che il link di partenza rimanga invariato.

## Quali dati arrivano nel PDF

Ho aperto gli stessi tre [documenti del festival Forma](OFFICE.md) con i convertitori di `3ea5856` e della versione 2.9.0. Ho poi unito le pagine nell’editor e riletto entrambi i PDF in PDFium. I due file avevano quattro pagine e il totale corretto. Contare le pagine sarebbe bastato a nascondere tre errori.

| Controllo sul PDF unito | 2.8.0 | 2.9.0 |
| --- | --- | --- |
| Piè di pagina di Word | Assente | Pagina 1 di 1 |
| Riga 9 di Excel, fuori da A1:D7 | “Nota interna” inclusa | Esclusa |
| Grafico nella seconda diapositiva | Assente | Sei categorie e valori 8, 14, 18, 14, 10, 6 |

Nella prima versione del campione il lettore trovava la numerazione anche nel PDF di Word, ma una figura bianca la copriva. Il modello ora riserva spazio al piè di pagina. Il controllo visivo sulle pagine esportate da Word e PowerPoint integra la lettura del testo. La [prova automatica](../tests/browser/office-import.spec.mjs) confronta anche l’ordine dei documenti dopo aver escluso una diapositiva.

[![Conversione delle ore settimanali in un grafico PDF](office-import-desktop.png)](https://pdfdelta.vercel.app/?demo=office)

## Da una fotografia a un importo ricercabile

La [demo dello scanner](https://pdfdelta.vercel.app/?demo=scanner) ricrea due fogli inclinati sul tavolo. Su una ricevuta con totale di **4.990,00 €**, in Chromium e Firefox l’OCR leggeva 1.990,00 € dopo la conversione diretta delle foto in PDF. Dopo il ritaglio automatico, la correzione della prospettiva e il bilanciamento della carta, tutti e tre i motori hanno restituito il totale corretto. WebKit ha interpretato il simbolo dell’euro sull'altro foglio come una lettera.

| Motore | Righe contabili corrette prima | Righe corrette con lo scanner | Peso con lo scanner |
| --- | ---: | ---: | ---: |
| Chromium | 5 su 10 | 10 su 10 | 540.577 byte |
| Firefox | 7 su 10 | 10 su 10 | 694.945 byte |
| WebKit | 5 su 10 | 10 su 10 | 508.449 byte |

Il riconoscimento dei bordi e la ricodifica richiedono più tempo della conversione diretta. Il controllo si limita a due fotografie sintetiche con un bordo ben visibile. [Metodo, errori residui e tempi](SCANNER-DEMO.md) · [Come avviene la correzione](SCANNER-ENGINE.md) · [Prova su venti fotografie](SCANNER-STRESS.md).

## Installare l’app con meno richieste

Su un profilo pulito la versione 2.6.0 richiedeva 168 file separati per le mappe
dei caratteri di PDF.js. Ora il [processo di build](../scripts/build-site.mjs)
li raggruppa in un file da 1.165.667 byte. Il [service worker](../sw.js) restituisce
l’intervallo richiesto dal lettore. I file singoli restano accessibili se il browser
sta ancora installando il sito. Il [test offline](../scripts/check-offline-protection.mjs)
confronta tutti i segmenti byte per byte con le mappe di origine.

| Misura locale | 2.6.0 | 2.7.0 |
| --- | ---: | ---: |
| Home pronta, mediana | 516 ms | 528 ms |
| App disponibile offline, mediana | 3.873 ms | 2.128 ms |
| Richieste GET al server | 327 | 169 |
| Totale corpi delle risposte | 11.489.318 byte | 11.571.580 byte |
| Voci nella cache dell’app | 282 | 122 |

Il 26 dicembre 2026 il [benchmark](../scripts/benchmark-install.mjs) ha alternato
quattro profili puliti per versione su Windows ARM64 e Chromium 153 headless a
1440 × 1000. Il server HTTP/1.1 locale aggiungeva 25 ms per richiesta, senza
compressione. L’attivazione del service worker ha richiesto il 45% di tempo
in meno. I byte complessivi sono aumentati dello 0,72%. I tempi della home
si sovrappongono, con intervalli di 509–530 e 518–544 ms.

Per ripetere la misura, prepara due build in cartelle distinte. La prima
deve contenere la versione `6faa638` e la seconda la 2.7.0. Esegui
`node scripts/benchmark-install.mjs dist/precedente dist/site 4 25`.
La prova riapre la pagina offline cambiando il parametro di tracciamento
e verifica che la cache non lo conservi. Su reti pubbliche e dispositivi
fisici le latenze possono essere diverse.

## Dove si perdeva tempo

La [versione iniziale](https://github.com/Kind3rin/PdfDelta/blob/f49519c9f2035e8f06c703257e449a073c620ff0/workspace.mjs)
aspettava il disegno in sequenza delle prime 60 miniature. Anche una sola
rotazione richiedeva di ridisegnare l'intera griglia.

Ora il [workspace](../workspace.mjs) usa `IntersectionObserver` per disegnare
le miniature vicine all'area visibile. Riordinando i fogli riusa i canvas
disponibili. Una rotazione invalida solo l'anteprima interessata. Parte del
lavoro si sposta allo scorrimento, quando può comparire un breve ritardo.

La [cronologia](../workspace-model.mjs) salva riferimenti alle pagine e rotazioni.
PDF.js disegna le anteprime. Al download pdf-lib copia le pagine dai documenti
in memoria, conservando il testo selezionabile. Unire i file può far perdere
campi interattivi, allegati o firme digitali. Va conservato l'originale.

## Un errore che il cronometro non vede

Con due PDF da una pagina, l'editor mostrava solo il primo. Dopo aver
applicato la firma, il secondo spariva dal risultato. Ora il
[coordinatore](../workspace-flow.mjs) prepara un documento unico anche prima
di qualsiasi modifica. Il [test di regressione](../tests/browser/multi-document.spec.mjs)
firma il secondo foglio e verifica entrambe le pagine nel file scaricato.

L'[architettura](CODEBASE-MAP.md) richiede solo hosting statico. I PDF restano
nella scheda. Bisogna scaricarli prima di chiuderla, anche con l'account
facoltativo che sincronizza solo tema e preferiti.

## Quanto costa conservare le modifiche?

Il [benchmark della cronologia](HISTORY-BENCHMARK.md) usa un rendiconto da
120 pagine con un JPEG diverso su ciascun foglio. Per aggiungere 49 rotazioni
dopo una filigrana è servito in mediana mezzo MiB di heap JavaScript nella
scheda. Le rotazioni condividono le sorgenti. Un'altra filigrana, invece,
richiederebbe una nuova copia del PDF. Dopo dieci cicli completi la memoria
privata del processo di rendering è aumentata di circa 100 MiB fra la prima
e l'ultima chiusura. Resta da individuare l'origine della crescita.

## Condizioni della prova

Misure del 26 dicembre 2026 su Windows ARM64 build 28000, NVIDIA RTX Spark N1X,
19 GiB RAM, Node 26.14.0. Chromium headless 153.0.8010.12 a 1440 × 1000,
movimento ridotto e service worker disattivato. Ogni mediana usa cinque
prove consecutive in sessioni ospite separate dopo una di riscaldamento.

I PDF sono leggeri (4.766 byte per il singolo PDF e 130.961 byte per la coppia).
Sulle 96 pagine l'apertura ha richiesto 2.317–2.493 ms nella versione iniziale
e 586–846 ms in quella nuova. Il confronto riguarda le due versioni complete,
con le attese di Playwright e il carico variabile del computer. Restano da misurare
scansioni pesanti, telefoni reali e tempi di completamento da parte degli utenti.

## Prova riproducibile

```sh
npm ci
npm run test:browsers:install -- chromium
node scripts/benchmark-workspace.mjs
```

Lo [script](../scripts/benchmark-workspace.mjs) genera rendiconti A4 con
20 righe e grafici vettoriali. Nell'app locale ruota il primo foglio di 90°,
lo sposta al secondo posto, scarica il PDF e lo riapre in una nuova scheda.
Verifica conteggio e rotazioni con pdf-lib, titolo univoco e totale di
**ogni pagina** con PDF.js. Rifiuta richieste HTTP diverse da GET locali e
segnala errori JavaScript non gestiti.

Le misure partono con l'app già caricata. Apertura e riapertura comprendono
il trasferimento del file da Playwright fino alla disponibilità delle prime
due miniature e del pulsante di download. L'esportazione va dal comando di
download alla lettura dei byte su disco. Le verifiche del contenuto sono
escluse dai tempi. L'output JSON contiene i campioni e le mediane.

Per ripetere la misura iniziale, copiare lo stesso script in `scripts/` in una
copia separata del commit `f49519c` ed eseguire gli stessi tre comandi.
