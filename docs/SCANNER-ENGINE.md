# Scanner da foto · PdfDelta 2.8

[Il motore](../scanner-engine.mjs) lavora nel browser su canvas 2D. Le immagini restano sul dispositivo. Il motore non importa librerie e non richiede modelli, servizi di riconoscimento o un worker separato.

## Dal bordo della carta alla pagina

1. `detectPaper(canvas, { signal })` misura la luminosità e i gradienti di Sobel su una copia con lato lungo al massimo di 480 pixel. Una trasformata di Hough limitata alle direzioni compatibili col gradiente propone quattro rette indipendenti. La valutazione considera area, luminosità interna e continuità del contrasto sui quattro lati, anche quando il piano è più chiaro della carta.
2. Quattro strisce sulla foto di ingresso permettono di rifinire le rette con una regressione che scarta gli scostamenti più grandi. Una striscia più larga viene esaminata se il primo bordo è incoerente. Al confine tra foglio e piano, la retta si sposta verso la carta di circa mezzo pixel per limitare gli aloni.
3. Il risultato contiene `detected` e `corners`. Gli angoli sono coordinate `{ x, y }` tra 0 e 1 nell’immagine di partenza, dall’alto a sinistra in senso orario. Se mancano evidenze sufficienti il risultato è `detected: false` con l’intera foto selezionata. Il ritaglio resta correggibile.
4. `validCorners(corners)` verifica orientamento, convessità, area minima e assenza di lati quasi degeneri. `projectPoint(corners, u, v)` proietta la griglia del ritaglio con la stessa omografia usata per campionare la foto.
5. `paperSize(canvas, corners, rotation, maxSide)` stima larghezza e altezza dalla maggiore delle due lunghezze opposte in pixel. `rectify(canvas, corners, { filter, rotation, maxSide, signal })` restituisce un nuovo canvas di quelle dimensioni. Calcola la posizione del centro di ogni pixel sulla foto con l’omografia e interpola i quattro pixel vicini. La rotazione finale di 0°, 90°, 180° o 270° in senso orario è inclusa nello stesso campionamento.

## Filtri e memoria

- `original` conserva i colori campionati.
- `color` bilancia localmente la carta e riduce le ombre. Una griglia stima il colore del fondo dal quinto più luminoso di ciascuna zona, escludendo colori molto saturi. Le stime sono smussate e interpolate tra zone vicine.
- `gray` calcola la luminanza della correzione colore. `mono` applica una soglia rispetto al bianco locale e restituisce canali RGB con valori 0 o 255 prima della codifica JPEG.

Il [flusso foto](../scanner-files.mjs) decodifica prima a 1.152 pixel sul lato lungo per la selezione, poi fino a 2.400 pixel per l’esportazione. Il motore accetta direttamente canvas fino a 16 milioni di pixel e 8.192 pixel per lato nella rettifica. Il lato massimo in uscita vale 2.400 per impostazione predefinita e può arrivare a 4.000. Una matrice RGBA di 2.400 × 2.400 richiede circa 22 MiB. Si sommano il canvas di ingresso, le matrici di lettura e scrittura, il canvas restituito e la memoria usata dal browser per decodifica e composizione.

Il motore controlla `AbortSignal` e restituisce periodicamente il controllo al browser tra gruppi di righe, candidati e strisce. Le operazioni native come `drawImage`, `getImageData` e `putImageData` sono sincrone. L’annullamento viene recepito al controllo successivo.

## Misure riproducibili

Dopo l’installazione delle dipendenze di sviluppo e dei browser Playwright, dalla radice del progetto eseguire i [test del motore](../tests/browser/scanner-engine.spec.mjs).

```sh
npm run test:browsers -- --reporter=list --output=dist/engine280 tests/browser/scanner-engine.spec.mjs --workers=1 --project=chromium-desktop
npm run test:browsers -- --reporter=list --output=dist/engine280 tests/browser/scanner-engine.spec.mjs --workers=3
```

Singola esecuzione locale su Windows, NVIDIA RTX Spark N1X, Chromium 153.0.8010.12 headless, un processo di test. Il test usa i due [JPEG sintetici](../scanner-demo.mjs) a 1.350 × 1.800, senza il ridimensionamento dell’anteprima. Le coordinate vere servono solo per calcolare l’errore euclideo massimo sui quattro vertici. I tempi escludono la creazione e decodifica del JPEG e il salvataggio del PDF.

| Foglio | Uscita in pixel | Errore massimo | Rilevamento | Rettifica colore | Intervallo massimo del timer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordine | 1.074 × 1.506 | 0,83 px | 299 ms | 519 ms | 41 ms |
| Ricevuta | 827 × 1.473 | 0,81 px | 184 ms | 382 ms | 30 ms |

L’ultima colonna misura la maggiore distanza tra due letture di un timer richiesto ogni 2 ms durante le due operazioni. Dipende anche dalla pianificazione del browser e dal carico di sistema. I test verificano i pixel di bordo, il testo scuro e la grafica rossa. In entrambe le immagini sono risultati zero pixel con verde sotto 128 nei due pixel più esterni.

Nel corpus aggiuntivo, tre prospettive su quattro piani (scuro, legno, chiaro e bianco) hanno dato 12 rilevamenti su 12 con errore massimo di 1,18 px per arrotondamento verso l’alto. I quattro casi incerti (fotogramma vuoto, contrasto minimo, foglio parziale e solo testo) hanno mantenuto l’inquadratura intera. Altre prove coprono omografia, interpolazione, rotazioni, filtri, input non validi e annullamento.

## Quando controllare il ritaglio

Il rilevamento è pensato per un solo foglio chiaro, piano e interamente visibile, vicino al centro e con superficie di almeno il 14% della foto. Riflessi, documenti sovrapposti, cornici interne marcate, prospettive estreme e sfondi complessi possono produrre una selezione errata. L’omografia non corregge la curvatura di un libro e le dimensioni stimate non costituiscono una misura fisica. Per disegni o note a matita molto chiare controllare l’anteprima e provare `original`.

Le prove usano immagini sintetiche e browser desktop con due dimensioni di viewport. Rimangono da verificare fotocamere, ottiche, prestazioni su telefoni reali e qualità su documenti fotografati in condizioni d’uso quotidiane.
