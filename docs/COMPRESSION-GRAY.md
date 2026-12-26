# Scansioni in scala di grigio · PdfDelta 2.5.0

La modalità **Automatica** di [Comprimi PDF](../pdf-compress.mjs) può
ricodificare una scansione a 8 bit in `DeviceGray` senza trasformare tutta
la pagina in una fotografia. Testo, annotazioni e grafica vettoriale restano
oggetti PDF. La ricodifica JPEG è con perdita. Per conservare i campioni
originali scegliere **Struttura**.

## Prova locale riproducibile

Installare le dipendenze di sviluppo con `npm ci` e i browser con
`npm run test:browsers:install`. Eseguire i comandi dalla radice del progetto.

```sh
node scripts/benchmark-grayscale.mjs
npm run test:browsers -- tests/browser/gray-compression.spec.mjs tests/browser/compression.spec.mjs --output=dist/gray25 --reporter=list
```

Il [benchmark](../scripts/benchmark-grayscale.mjs) genera i documenti in
memoria, serve l’app su loopback e blocca le richieste a origini esterne.
Le pagine Flate mostrano un riepilogo di consegne, importi e otto toni di
grigio con rumore deterministico da −6 a +6 su 255. Il JPEG a un componente
contiene bande ottenute da blocchi uniformi di 8 × 8 pixel. È un caso di
verifica del formato. Nessuna scansione proviene da un documento reale.

### Misura del 26 dicembre 2026

Windows ARM64 10.0.28000, Node 26.14.0, Chromium 153.0.8010.12. Una prova
per caso con qualità 0,72 e scala 1,1. Le dimensioni in byte comprendono
l’intero PDF. Su questi file con sole immagini grigie, **Struttura**
riproduce il lavoro della precedente modalità automatica che saltava
quelle immagini. In tutti e quattro i casi ha mantenuto la dimensione iniziale.

| Campione | Originale e Struttura | Automatica | Riduzione | MAE | PSNR in dB |
| --- | ---: | ---: | ---: | ---: | ---: |
| Flate 1024 × 1280 | 758.618 | 143.947 | 81,0% | 1,24 | 43,78 |
| Flate con Predictor 15, 1024 × 1280 | 869.567 | 143.947 | 83,4% | 1,24 | 43,78 |
| JPEG 2048 × 2560 | 91.464 | 64.478 | 29,5% | 2,38 | 30,15 |
| 4 pagine con Predictor 15, 1680 × 2100 | 9.162.429 | 644.932 | 93,0% | 2,66 | 31,35 |

PDF.js riapre e disegna ogni pagina originale e compressa a scala 1. Sui
512 × 640 pixel della scansione si confrontano i livelli di grigio, con
errore assoluto medio (MAE) su 255 e rapporto segnale/rumore di picco
(PSNR). Nei quattro risultati la differenza massima tra canali del grigio
è stata zero. Per ogni pagina coincidono anche il testo selezionabile
del protocollo, l’indirizzo del link e il pixel campione del rettangolo blu.
Il test non valuta la leggibilità dei dettagli più minuti a forte zoom.

| Campione | Struttura, ms | Automatica, ms | Memoria V8 iniziale → massimo osservato, MiB | Campioni |
| --- | ---: | ---: | ---: | ---: |
| Flate | 71 | 307 | 5,8 → 15,2 | 5 |
| Predictor 15 | 85 | 293 | 5,8 → 15,6 | 4 |
| JPEG | 84 | 445 | 5,8 → 7,0 | 6 |
| Quattro pagine | 150 | 1.120 | 5,9 → 75,4 | 12 |

Il cronometro copre la chiamata a `compressPdf`, esclusi preparazione e
controllo del PDF. Dopo la prova strutturale e la garbage collection di V8,
il benchmark campiona `Runtime.getHeapUsage` tramite CDP prima, durante
(ogni 100 ms circa) e dopo la modalità automatica. Somma `usedSize` e
`backingStorageSize` della pagina. Restano esclusi i worker e la memoria
nativa di canvas e decodificatori. Picchi brevi possono sfuggire. Il dato
non misura la memoria totale del browser.

## Quando il motore conserva le immagini

- Il nuovo percorso accetta un solo filtro, `FlateDecode` o `DCTDecode`.
  Per Flate gestisce dati senza predittore e i predittori PNG da 10 a 15,
  con un campione a 8 bit per colonna. Righe incoerenti, campioni mancanti
  o eccedenti, parametri sconosciuti e predittore TIFF vengono esclusi.
- Restano escluse le maschere, anche quando il riferimento compare
  nell’immagine che usa la maschera. In presenza di gruppi di mascheratura,
  `DefaultGray`, `DefaultRGB` o `OutputIntents`, la ricodifica dei grigi
  viene disattivata per tutto il documento.
- Il motore salta i JPEG grigi con marcatori APP1 o APP2, dimensioni o
  componenti incoerenti o privi del marcatore finale. Il browser può
  produrre JPEG RGB a grigi neutri. Lo spazio colore dichiarato nel PDF
  segue i componenti effettivi del JPEG. Per lavori di stampa che richiedono
  un solo canale usare **Struttura**.
- Restano i limiti di 16 milioni di pixel e 8.192 pixel per lato. I flussi
  sotto 16 KiB vengono ignorati. Una sostituzione richiede un JPEG inferiore
  al 95% della dimensione del flusso. Il PDF completo viene proposto solo
  se più piccolo. La riscrittura può ridurre il file anche quando le immagini
  rimangono invariate.

Il codificatore dipende dal browser. Sul JPEG da 91.464 byte Firefox ha
prodotto un flusso da 100.052 byte, quindi PdfDelta ha conservato il PDF
originale. Sul campione più grande da 2560 × 3200 usato nei
[test del download](../tests/browser/gray-compression.spec.mjs) il PDF è
passato da 141.584 a 116.805 byte su Firefox. I test verificano anche tutti
i pixel prima della ricodifica per i sei predittori, oltre alle esclusioni.
Le prove desktop e mobili usano le viewport di Chromium, Firefox e WebKit
in Playwright. Restano da verificare i telefoni fisici e le scansioni reali.
