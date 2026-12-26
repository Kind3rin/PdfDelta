# Quanto aiuta raddrizzare una scansione?

Su Chromium una lettera sintetica di **76 parole**, inclinata di 6° e compressa
con qualità JPEG 0,15, richiedeva 23 correzioni a livello di parola. Dopo il
raddrizzamento automatico ne servivano 3. Con la stessa compressione e il
foglio già diritto, rimanevano 8 errori in entrambe le letture. Raddrizzare
il foglio non recupera i dettagli persi nella compressione.

## Risultati

Ogni cella indica **errori prima → dopo** il raddrizzamento. Le colonne
riportano il parametro `quality` di `canvas.toBlob`. L'angolo positivo
indica una rotazione in senso orario.

| Browser Playwright | Angolo | JPEG 0,95 | JPEG 0,50 | JPEG 0,30 | JPEG 0,15 |
|---|---:|---:|---:|---:|---:|
| Chromium | 0° | 0 → 0 | 0 → 0 | 0 → 0 | 8 → 8 |
| Chromium | 1° | 3 → 0 | 3 → 1 | 2 → 1 | 11 → 6 |
| Chromium | 3° | 2 → 0 | 4 → 0 | 7 → 0 | 8 → 8 |
| Chromium | −3° | 2 → 0 | 5 → 1 | 2 → 0 | 16 → 6 |
| Chromium | 6° | 20 → 0 | 18 → 1 | 24 → 2 | 23 → 3 |
| Firefox | 0° | 0 → 0 | 0 → 0 | 0 → 0 | 8 → 8 |
| Firefox | 1° | 1 → 0 | 1 → 0 | 4 → 1 | 11 → 8 |
| Firefox | 3° | 3 → 0 | 4 → 0 | 10 → 0 | 14 → 5 |
| Firefox | −3° | 2 → 0 | 4 → 1 | 6 → 0 | 9 → 5 |
| Firefox | 6° | 19 → 0 | 19 → 0 | 27 → 0 | 27 → 0 |
| WebKit | 0° | 5 → 5 | 2 → 2 | 9 → 9 | 33 → 33 |
| WebKit | 1° | 4 → 0 | 5 → 1 | 15 → 5 | 31 → 21 |
| WebKit | 3° | 10 → 3 | 12 → 5 | 18 → 10 | 33 → 21 |
| WebKit | −3° | 9 → 3 | 7 → 1 | 21 → 3 | 32 → 24 |
| WebKit | 6° | 30 → 3 | 36 → 0 | 32 → 4 | 52 → 18 |

Il numero di errori è diminuito in 47 delle 48 prove con testo inclinato
ed è rimasto invariato nelle 12 prove a 0°. Ripetendo le 20 prove su
Chromium ho ottenuto gli stessi conteggi e le stesse stime degli angoli.
La [stima dell'angolo](../scan-geometry.mjs) ha restituito l'inclinazione
impostata in 59 casi su 60. Su WebKit a 3° con qualità 0,30 ha indicato 3,1°.

**I confronti più utili sono all'interno di una cella.** I tre browser
generano file JPEG diversi anche partendo dallo stesso testo. Per
esempio, per la pagina a 0° e qualità 0,95 i digest SHA-256 dei JPEG iniziano
con `4a375c40` su Chromium, `abd63355` su Firefox e `8d64aa89` su WebKit.
Le differenze fra righe dipendono anche dalla generazione delle immagini.

## Metodo

Lo [script](../scripts/benchmark-ocr.mjs) disegna una lettera italiana inventata
di 14 righe in Manrope 20 px, testo `#555` su sfondo `#eee`, in un canvas
di 780 × 1.024 pixel. Verifica che il testo resti entro la pagina e genera
20 immagini variando l'inclinazione e la compressione. Ogni JPEG viene
decodificato una volta. Due worker distinti usano lo [stesso motore OCR](../ocr-engine.mjs)
con il [modello italiano](../vendor/ocr/README.md). Il primo legge l'immagine
originale, il secondo riceve il risultato di `prepareScan`. Ogni worker viene
riutilizzato nelle 20 prove, in ordine di tabella.

La distanza di Levenshtein sulle parole conta il minimo di inserimenti,
cancellazioni e sostituzioni per passare dal testo di riferimento alla
trascrizione. Lo script separa le parole sugli spazi e sugli a capo,
conservando accenti, maiuscole e punteggiatura. Il tasso di errore sulle
parole (WER) divide il conteggio per 76. I 23 e 3 errori dell'esempio
corrispondono al 30,26% e al 3,95%. Il punteggio di confidenza di Tesseract
è una stima distinta. Su Chromium a 1° e qualità 0,50 valeva 95/100 sia
prima sia dopo, mentre gli errori scendevano da 3 a 1.

## Riproduzione e limiti

Esecuzione locale del 26 dicembre 2026 su Windows ARM64 10.0.28000 con
Node.js 26.14.0, Playwright 1.63.0, Chromium 153.0.8010.12, Firefox 155.0
e WebKit 26.6. Dalla radice del progetto si possono ripetere le prove con
i seguenti comandi.

```sh
npm ci
npm run test:browsers:install
node scripts/vendor-ocr.mjs --check
node scripts/benchmark-ocr.mjs chromium
node scripts/benchmark-ocr.mjs firefox
node scripts/benchmark-ocr.mjs webkit
```

Il riepilogo progressivo va su stderr. Il JSON su stdout contiene le versioni,
i digest di immagini e componenti, i testi, le stime degli angoli e i conteggi.
La prova usa soltanto dati sintetici e richiede risorse locali durante la lettura.

Le 20 varianti per browser ripetono lo stesso testo. La prova misura il
riconoscimento su canvas. Restano da valutare scansioni reali, foto in
prospettiva, impaginazioni complesse, altre lingue e telefoni fisici.
Il [test sul PDF esportato](../tests/browser/ocr-skew.spec.mjs) controlla
separatamente l’allineamento del testo su un caso sintetico con pagina
ruotata e ritagliata. I risultati non stimano la precisione generale del prodotto.

## Documenti con testo e immagini

Il [campione bilingue](OCR-CORPUS.md) misura anche date, codici, importi e
memoria. La [nota spese](https://pdfdelta.vercel.app/?demo=misto) illustra
un problema diverso. Una pagina con un titolo selezionabile può includere
informazioni ancora invisibili alla ricerca.

Di norma una pagina con testo resta invariata. Attivando la lettura delle
immagini, [il motore](../ocr-mixed.mjs) individua le regioni occupate da
immagini nel disegno finale e copre i blocchi di testo presenti. Accetta
solo parole con il centro nelle regioni rimaste. La copia aggiunge queste
parole come testo invisibile. Il TXT le riordina insieme ai blocchi nativi.
Il criterio geometrico può sbagliare su colonne, sovrapposizioni e tabelle.
Per il testo verticale, oltre 20.000 frammenti di testo o coordinate non
utilizzabili, il motore conserva il testo già presente. Oltre 150.000 operazioni
di disegno con immagini o 4.096 regioni valide suggerisce di disattivare
l’opzione. Le parole che sfuggono al riconoscimento possono restare assenti.

La [revisione](../ocr-review.mjs) segnala ogni parola con cifre e ogni
punteggio inferiore a 80. Non può segnalare un numero interamente omesso.
Il ritaglio viene dalla pagina originale. **Conferma** accetta il testo nel
campo, **Salta** mantiene la segnalazione per il giro successivo. Il comando
di annullamento ripristina anche lo stato della parola nella coda.

La [prova di geometria](../tests/browser/ocr-mixed.spec.mjs) riapre il PDF,
confronta i pixel e ripete il riconoscimento. La [prova di revisione](../tests/browser/ocr-review.spec.mjs)
verifica l’esportazione del TXT e del PDF, la nuova ricerca e il ritorno
all’originale. I documenti usati nelle due prove sono sintetici.
