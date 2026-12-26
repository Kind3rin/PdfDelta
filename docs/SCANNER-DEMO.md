# Scanner PDF · Prova con due fotografie sintetiche

Apri **Scanner PDF** e scegli l'esempio, oppure usa `?demo=scanner`. Il browser disegna un ordine e la ricevuta dello Studio Forma, con un totale di **4.990,00 €** su entrambi i documenti. Il marchio è un disegno originale. Le barre sulla ricevuta sono decorative. Non ci sono dati personali o transazioni reali.

## Come nasce la prova

[scanner-demo.mjs](../scanner-demo.mjs) disegna su Canvas il testo in Manrope, il marchio, la grafica e le righe contabili. Proietta ciascun foglio su un quadrilatero diverso e simula fibre della carta, luce, ombre e venature del legno. Produce due file JPEG da 1350 × 1800 pixel, con inclinazioni opposte. Le immagini vengono create su richiesta. Il disegno cede periodicamente il controllo al browser per consentire l'annullamento.

La demo usa un generatore indipendente dal motore di ritaglio. Solo il codice di verifica confronta gli angoli rilevati con `scannerTruth`, le coordinate dei vertici noti in frazioni di larghezza e altezza della foto. L'ordine è alto a sinistra, alto a destra, basso a destra, basso a sinistra. Il rilevatore riceve soltanto i pixel del JPEG decodificato.

## Riproduzione locale

Con le dipendenze di sviluppo e i browser Playwright già installati, dalla cartella del progetto esegui le prove seguenti.

```sh
npm run test:browsers -- tests/browser/scanner-demo.spec.mjs --reporter=list --output=dist/ex280
npm run benchmark:scanner -- chromium
npm run benchmark:scanner -- firefox
npm run benchmark:scanner -- webkit
```

Il test controlla la firma dei JPEG, le dimensioni, la precisione degli angoli sulla foto e sull'anteprima, il riconoscimento del totale e di almeno quattro voci su cinque dopo il ritaglio, oltre all'annullamento. La soglia di regressione per ciascun angolo è 18 pixel nella foto originale, l'1% del lato lungo.

Il [benchmark](../scripts/benchmark-scanner.mjs) esegue un confronto distinto. Genera i due JPEG una volta per browser, li passa a entrambe le procedure, riapre i PDF con PDF.js e chiama `readScans` in italiano per tutte e quattro le pagine. L'eventuale correzione automatica dell'inclinazione dell'OCR rimane attiva in entrambi i percorsi. Nessun testo è precaricato nei PDF. Il rapporto JSON include le trascrizioni integrali, i tempi, le dimensioni, gli errori per pagina e le distanze dei singoli angoli. Il server è locale, i service worker sono disattivati e il test blocca le richieste HTTP diverse dai GET alla stessa origine.

- **Immagini in PDF** usa lo strumento effettivo tramite `workspaceBridge`. Inserisce gli originali JPEG su pagine A4 con margini di 28 punti e conserva tavolo e prospettiva.
- **Scanner PDF** usa `preparePhoto` e `createScan` con i valori predefiniti. Rileva il foglio sull'anteprima con lato lungo di 1152 pixel, corregge la prospettiva, applica il filtro a colori e ricodifica in JPEG. La pagina si adatta al foglio.

## Come leggere i risultati

L'errore sulle parole (WER) divide il numero minimo di inserimenti, eliminazioni e sostituzioni per le 63 parole di riferimento. Si sommano le distanze delle singole pagine. Contano le sequenze di lettere Unicode in ordine di lettura, compresi intestazioni e piè di pagina. Si ignorano maiuscole, punteggiatura e numeri. Le parole spurie che l'OCR ricava dal logo o dai bordi contano come errori.

Per le cifre si applica lo stesso calcolo alle 140 cifre in ordine, includendo date, identificativi, numeri sotto le barre e totali. Le 20 celle numeriche delle tabelle vengono controllate separatamente come valori formattati, rispettando le ripetizioni. Una riga completa richiede la descrizione e i numeri corretti nello stesso ordine sulla stessa riga. I totali richiedono la parola “Totale” e il valore 4.990,00 sulla stessa riga. Per questi confronti si ignorano gli spazi intorno a punti e virgole tra cifre. Il simbolo € è conteggiato anche separatamente.

## Risultati sui due documenti

Una prova per motore su Windows ARM64 10.0.28000, con browser Playwright senza interfaccia grafica. Ogni riga aggrega le due pagine. Il ritaglio ha reso leggibili tutte le righe contabili in questi esempi. In Chromium e Firefox l'OCR della foto originale ha letto **1.990,00 €** sulla ricevuta. Nel PDF dello scanner ha letto **4.990,00 €**. In WebKit, dopo il ritaglio, l'importo dell'ordine era corretto ma il simbolo € è diventato “È”.

| Motore | PDF | WER | Errori su 140 cifre | Celle su 20 | Righe su 10 | Totali su 2 | Totali con € |
|---|---|---:|---:|---:|---:|---:|---:|
| Chromium 153.0.8010.12 | Immagini | 30,16% | 11 | 18 | 5 | 1 | 1 |
| Chromium 153.0.8010.12 | Scanner | 11,11% | 2 | 20 | 10 | 2 | 2 |
| Firefox 155.0 | Immagini | 31,75% | 22 | 19 | 7 | 1 | 1 |
| Firefox 155.0 | Scanner | 12,70% | 0 | 20 | 10 | 2 | 2 |
| WebKit 26.6 | Immagini | 52,38% | 29 | 18 | 5 | 0 | 0 |
| WebKit 26.6 | Scanner | 17,46% | 0 | 20 | 10 | 2 | 1 |

In Chromium i due errori sulle cifre del PDF dello scanner sono inserimenti spuri accanto al titolo dell'ordine e prima del marchio sulla ricevuta. Le 20 celle numeriche delle tabelle e i due importi totali sono corretti.

Lo scarto massimo sugli otto angoli è stato di 1,433 pixel in Chromium, 1,375 in Firefox e 1,317 in WebKit. Il calcolo usa la distanza euclidea tra il punto atteso e quello rilevato nell'anteprima, riportati alla risoluzione originale.

| Motore | PDF | Dimensione in byte | Creazione PDF | Apertura e OCR |
|---|---|---:|---:|---:|
| Chromium | Immagini | 1.472.323 | 113 ms | 7.250 ms |
| Chromium | Scanner | 540.577 | 1.791 ms | 4.621 ms |
| Firefox | Immagini | 1.824.126 | 71 ms | 1.813 ms |
| Firefox | Scanner | 694.945 | 898 ms | 2.146 ms |
| WebKit | Immagini | 1.421.950 | 209 ms | 6.933 ms |
| WebKit | Scanner | 508.449 | 2.412 ms | 6.163 ms |

La creazione dello scanner include anteprime e rilevamento dei bordi. Quella di Immagini in PDF misura l'esecuzione dello strumento fino alla consegna del risultato al workspace. La generazione delle foto sintetiche è separata e ha richiesto 1.679 ms in Chromium, 845 ms in Firefox e 3.812 ms in WebKit. I tempi dipendono anche dal carico della macchina, dal primo avvio dei worker e dalla cache. L'OCR di Immagini in PDF viene eseguito per primo.

## Limiti

I risultati riguardano due documenti con testi simili, buona luce, bordi visibili e forte contrasto con il tavolo. I due percorsi cambiano insieme ritaglio, scala, prospettiva, filtro e compressione, quindi la misura descrive il risultato complessivo. I browser possono rendere diversamente il carattere e codificare diversamente il JPEG. Non sono state misurate foto di telefoni reali, fogli piegati, scrittura a mano, riflessi o bordi tagliati. Prima di usare un importo o un dato riconosciuto è opportuno confrontarlo con l'originale.
