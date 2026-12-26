# Quanto cambia il risultato per un byte?

Su un PDF sintetico di sei pagine da **154.560 byte**, il limite di 78.658 byte
ha prodotto due file. Abbassandolo di un byte ne sono serviti tre. Il peso
complessivo è aumentato perché le pagine 1–3 usano la stessa immagine. Quando
il taglio cade dopo la seconda pagina, anche il file della terza deve
contenere una copia dell’immagine.

| Massimo per PDF | Pagine e byte delle parti | Totale prima dello ZIP |
| --- | --- | ---: |
| 78.658 byte | 1–3 (78.658), 4–6 (78.375) | 157.033 byte |
| 78.657 byte | 1–2 (77.884), 3 (76.837), 4–6 (78.375) | 233.096 byte |

La misura è stata eseguita in Chromium 153.0.8010.12 su Windows. Il test usa
due PNG generati in locale, trasparenze, testo, grafica vettoriale, collegamenti,
rotazioni e aree di ritaglio. Il numero di byte può variare con il browser.
La prova calcola il limite di riferimento dai due PDF ottenuti con i tagli
manuali e ripete la divisione alla soglia esatta e un byte sotto.

## Come funziona

Il [motore](../split-engine.mjs) lavora nel browser. In modalità manuale accetta
intervalli inclusivi numerati da 1. Ogni pagina deve essere presente una volta,
nell’ordine originale. Il download di una parte usa l’indice `only` a partire
da zero e scrive solo il gruppo richiesto, anche in un documento lungo.
In modalità dimensione, `maxBytes` ha la precedenza e
deve essere un intero positivo. L’interfaccia usa 1 MB = 1.000.000 byte.
Il limite vale **per ciascun PDF**, prima di creare l’eventuale ZIP.

Per ogni parte il motore prova gruppi di 1, 2, 4, 8 pagine e così via.
Appena il peso supera la soglia, restringe l’intervallo con una ricerca binaria.
Misura la struttura che pdf-lib scriverà, incluse risorse condivise, riferimenti
e tabella degli oggetti. Verifica di nuovo i byte effettivi del `Blob` finale.
Se una pagina da sola supera il limite, l’errore indica numero di pagina e byte
necessari. Non viene restituito un risultato parziale.

Le parti usano una tabella di riferimenti PDF classica. I flussi di immagini,
font e contenuto vengono copiati senza ricompressione. Un riferimento diretto
a una pagina inclusa viene ricollegato al foglio corrispondente. Se la pagina
è esclusa, la destinazione viene sostituita con `null` per evitare di includere
una copia nascosta della pagina collegata. Se la sorgente leggibile rientra già
nel limite, oppure si chiede un unico gruppo esplicito, il motore ne riusa i byte.

Il modulo [anteprime](../split-preview.mjs) disegna con PDF.js al massimo due
miniature per volta, entro 360 × 460 pixel ciascuna. Le libera oltre una fascia
di 140 pixel intorno all’area visibile. L’ingrandimento usa un canvas separato
fino a 1.800 × 2.200 pixel. Questi canvas servono solo per leggere le pagine.

## Limiti da conoscere

- La sorgente può avere fino a 100 MiB e 1.000 pagine. Il totale dei PDF prodotti
  per chiamata è limitato a 200 MiB. La memoria necessaria dipende anche dagli
  oggetti PDF, dalle copie temporanee e dalla creazione dello ZIP.
- L’annullamento viene controllato fra i gruppi, durante la copia delle pagine
  e dopo la scrittura. Una singola operazione interna di pdf-lib può dover terminare.
- La presenza di indicatori di firma digitale, fra cui `ByteRange`, blocca la
  divisione. Il controllo è prudenziale e non convalida i certificati.
- Conserva l’originale. Le parti riscritte possono perdere segnalibri, allegati,
  metadati, moduli interattivi e destinazioni esterne al gruppo. La divisione
  non certifica la rimozione di informazioni riservate dalle risorse del PDF.
- La copia dei riferimenti usa `PDFObjectCopier.traversedObjects` e la misura
  usa `PDFWriter.computeBufferSize` della versione inclusa nel progetto.
  A ogni aggiornamento di pdf-lib occorre riverificare queste API interne.

## Riproduzione

Dalla radice del progetto, dopo aver installato i browser Playwright, eseguire

```sh
npm run test:browsers -- split-engine.spec.mjs split-preview.spec.mjs --output=dist/proof25 --reporter=list
```

Le [prove del motore](../tests/browser/split-engine.spec.mjs) riaprono le due
parti alla soglia di riferimento e confrontano pixel, testo, rotazioni, ritagli e
flussi immagine con l’originale. Controllano anche gli errori e l’annullamento.
Le [prove delle anteprime](../tests/browser/split-preview.spec.mjs) verificano
rilascio dei canvas, zoom, annullamento, tastiera e ritorno del focus.
Le prove locali coprono Chromium, Firefox e WebKit con profili desktop e mobili
emulati. Restano da verificare i dispositivi fisici e i PDF reali più complessi.

## Scaricare la millesima pagina

Con `node scripts/benchmark-split.mjs` Chromium 153.0.8010.12 ha aperto
un PDF sintetico di 1.000 pagine da 225.135 byte, a 390 × 844 pixel.
Ogni pagina ha una larghezza diversa, così la verifica può identificare
l’ultima dopo aver riaperto il download.

| Posizione dello scorrimento | Anteprime presenti | Byte dei pixel RGBA |
| --- | ---: | ---: |
| Inizio | 8 | 2.723.200 |
| Metà | 10 | 4.342.400 |
| Fine | 8 | 4.215.440 |

Il PDF finale di 777 byte contiene la sola pagina di larghezza 280 punti.
Chiudendo il pannello il riepilogo indica ancora 1.000 pagine. I byte dei
canvas non comprendono la memoria del motore PDF, dei processi browser
o degli altri elementi dell’interfaccia. La prova usa un PC con viewport
mobile e fogli leggeri. Le scansioni possono impegnare molte più risorse.
