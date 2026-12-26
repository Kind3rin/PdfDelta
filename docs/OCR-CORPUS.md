# OCR di comunicazioni italiane e inglesi

Sulle 72 pagine sintetiche, il raddrizzamento ha ridotto gli errori
sulle parole in 41 pagine e li ha lasciati invariati nelle altre 31.
**Dopo la correzione, 12 importi su 144 non corrispondevano esattamente
al riferimento.** Nove di questi errori riguardavano le scansioni a 90 dpi.
Conviene controllare cifre, separatori e codici sulla pagina originale.

[Benchmark riproducibile](../scripts/benchmark-ocr-corpus.mjs) ·
[Prova precedente su una lettera italiana](OCR-QUALITY.md) ·
[Motore e licenze](../vendor/ocr/README.md)

## Accuratezza su 36 pagine per lingua

La colonna **Correzione** indica il raddrizzamento automatico della pagina.
Per ogni lingua il controllo e il percorso ordinario ricevono **lo stesso
PDF**. Le 72 pagine di partenza producono 144 letture. Ogni riga conta
72 importi, 72 riferimenti e 36 date. L’ultima colonna conta le pagine
in cui l’OCR ha restituito tutti e cinque i valori esatti.

| Lingua | Correzione | WER | CER | Importi errati | Riferimenti errati | Date errate | 5 valori esatti |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Italiano | No | 9,51% | 1,24% | 9 | 8 | 2 | 23 |
| Italiano | Sì | 3,49% | 0,41% | 7 | 4 | 2 | 27 |
| Inglese | No | 5,96% | 0,94% | 7 | 8 | 5 | 22 |
| Inglese | Sì | 1,39% | 0,22% | 5 | 1 | 2 | 30 |

- **Italiano**. Su 2.208 parole gli errori passano da 210 a 77. Su 16.004 caratteri passano da 198 a 65. Gli errori sulle parole diminuiscono in 21 pagine, restano invariati nelle altre 15.
- **Inglese**. Su 2.232 parole gli errori passano da 133 a 31. Su 14.984 caratteri passano da 141 a 33. Il numero di errori sulle parole diminuisce in 20 pagine, resta invariato nelle altre 16.

Per esempio, nella pagina 5 del PDF italiano corretto l’OCR legge
`15/05/2034` invece di `16/05/2034`. Nella pagina 20 inglese restituisce
`157,07` invece di `157.07`. Il secondo errore riguarda il separatore.
La stima dell’angolo coincide con quello impostato in 68 pagine su 72
e differisce di 0,1° nelle altre quattro.

### Risoluzione della scansione

Ogni riga raggruppa 12 pagine, con 24 importi e 24 codici. Le coppie
mostrano **senza → con** raddrizzamento. I secondi includono l’avvio
del riconoscimento nella prima pagina a 90 dpi.

| Lingua | dpi sorgente | WER | CER | Importi errati | Riferimenti errati | Lettura (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Italiano | 90 | 17,66% → 9,78% | 2,27% → 1,11% | 6 → 6 | 7 → 4 | 19,31 → 26,48 |
| Italiano | 150 | 5,03% → 0,27% | 0,64% → 0,04% | 1 → 0 | 1 → 0 | 17,42 → 14,22 |
| Italiano | 300 | 5,84% → 0,41% | 0,81% → 0,07% | 2 → 1 | 0 → 0 | 9,62 → 12,52 |
| Inglese | 90 | 11,83% → 3,90% | 1,94% → 0,62% | 4 → 3 | 7 → 1 | 24,75 → 12,79 |
| Inglese | 150 | 2,96% → 0,27% | 0,42% → 0,04% | 2 → 2 | 0 → 0 | 8,28 → 11,33 |
| Inglese | 300 | 3,09% → 0,00% | 0,46% → 0,00% | 1 → 0 | 1 → 0 | 9,01 → 10,82 |

Le risoluzioni si riferiscono ai JPEG inseriti nel PDF. [Il lettore](../ocr-document.mjs)
rende tutte le pagine di questo corpus a 1.190 × 1.684 pixel prima della
correzione, circa 144 dpi. A 300 dpi il lettore riduce la risoluzione
dell’immagine prima di consegnarla al motore. I codici e le cifre cambiano tra le
pagine. Per attribuire un effetto alla correzione, confrontare i due valori
della stessa coppia.

## Tempi e dimensioni

I tempi partono dal PDF già in memoria. L’apertura include la creazione
del lettore PDF.js. La lettura comprende estrazione del testo esistente,
rendering, avvio di Tesseract, eventuale correzione, codifica in PNG,
riconoscimento sequenziale e chiusura del worker OCR. La scrittura usa
`addTextLayer`. La riapertura di controllo avviene dopo il campionamento.
La lettura italiana con correzione è durata circa sette secondi in più,
quella inglese circa sette in meno. Una sola prova per condizione non
permette di isolare il costo della correzione dalle variazioni di carico.

| Lingua | Correzione | Ingresso (MiB) | Apertura (s) | Lettura (s) | Scrittura (s) | Copia (MiB) | Pagine con testo |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Italiano | No | 2,54 | 0,17 | 46,35 | 0,60 | 2,59 | 36 / 36 |
| Italiano | Sì | 2,54 | 0,17 | 53,22 | 0,62 | 2,63 | 36 / 36 |
| Inglese | No | 2,52 | 0,17 | 42,04 | 0,66 | 2,57 | 36 / 36 |
| Inglese | Sì | 2,52 | 0,21 | 34,94 | 0,70 | 2,61 | 36 / 36 |

PDF.js riapre la copia e verifica se ogni pagina contiene testo estraibile.
WER e CER misurano la trascrizione del motore prima dell’esportazione.
La prova non misura l’allineamento dei glifi né la resa dei caratteri
che il font del livello invisibile potrebbe omettere.

I cinque file richiesti dal motore OCR occupano 6.289.498 byte in totale. Si contano
3.058.235 byte per worker, codice e WASM, 1.269.108 per il modello italiano
e 1.962.155 per quello inglese. I due modelli sono compressi. Il trasferimento
effettivo dipende dalla cache e dal server.

## Memoria campionata

Ogni lettura avviene in un nuovo Chromium. Le misure in MiB iniziano
con il file in memoria e terminano dopo l’esportazione e il rilascio
dei lettori. La generazione delle scansioni avviene in un browser separato.

| Lingua | Correzione | Renderer iniziale | Max renderer | Renderer finale¹ | Max CDP aggregato | Max worker OCR | Max worker PDF.js |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Italiano | No | 65,43 | 408,98 | 127,28 | 29,33 | 15,55 | 7,37 |
| Italiano | Sì | 62,63 | 419,48 | 125,27 | 61,01 | 15,54 | 7,29 |
| Inglese | No | 63,82 | 415,25 | 128,17 | 35,41 | 21,72 | 7,48 |
| Inglese | Sì | 63,30 | 454,38 | 125,99 | 62,57 | 22,61 | 7,52 |

¹ Ultima osservazione disponibile, con il file sorgente e la copia ancora
in memoria e senza forzare la liberazione della memoria JavaScript.

Nelle quattro esecuzioni Chromium ha usato un processo di rendering
per prova. Lo script ha raccolto 680 misure del processo e 314 cicli CDP,
290 dei quali con dati del worker OCR. Sei richieste ai worker sono
rimaste senza risposta utile e sono escluse dal rispettivo campione.

Il campionamento Windows legge `PrivateMemorySize64` per i processi
`renderer` individuati da Chromium, a intervalli nominali di 250 ms.
Sono byte privati impegnati, distinti dalla RAM residente. Restano fuori
gli altri processi, fra cui la GPU. Il valore è disponibile solo su Windows
e soltanto se l’elenco dei processi rimane stabile.

Il Chrome DevTools Protocol (CDP) legge `Runtime.getHeapUsage` sulla pagina
e su ogni worker dedicato. Per ciascuno somma `usedSize` e `backingStorageSize`.
Il massimo aggregato usa le letture di uno stesso ciclo di campionamento.
Le richieste ai diversi contesti sono asincrone. Il ciclo successivo parte
250 ms dopo il precedente e può subire ritardi durante il riconoscimento.
I massimi individuali possono cadere in istanti diversi. Questi contatori
non coprono tutte le allocazioni native o WASM. **Non sommare i valori CDP
ai byte privati del processo.** Entrambi i metodi possono perdere picchi brevi.

## Metodo e riproduzione

Ogni lingua ha sei modelli sintetici per consegna, preventivo, rimborso,
laboratorio, prenotazione e rinnovo. Ogni modello usa 14 righe in Manrope
a 11 punti, su pagina da 595 × 842 punti. I modelli hanno rispettivamente
inclinazione 0°, −3°, +5°, 0°, +3° e −5°. Il primo ciclo di 18 pagine usa
JPEG 0,85, il secondo 0,32. In ogni ciclo si ripetono i sei modelli a
90, 150 e 300 dpi. Prima della codifica lo script verifica i margini.
Il riferimento contiene solo dati fittizi.

- **WER e CER** dividono la somma delle distanze di Levenshtein per le
  parole o i caratteri del riferimento. La normalizzazione NFC conserva
  maiuscole, accenti e punteggiatura. Ogni sequenza di spazi e a capo
  diventa uno spazio. Il CER conta anche questi spazi e usa punti di codice
  Unicode. Le parole sono separate da spazi.
- **Valori esatti** richiedono che totale, acconto, codice alfanumerico,
  numero con zeri iniziali e data compaiano ciascuno come parola intera
  nella pagina corretta. Anche un separatore diverso o due parole unite
  contano come errore. Il controllo non verifica la posizione del campo.
- **Confronto**. Nel solo contesto di controllo Playwright intercetta
  `ocr-document.mjs` e sostituisce la chiamata a `prepareScan` con il canvas
  invariato. Il percorso corretto usa il modulo originale. Lo script verifica
  il digest di ogni PDF in entrambi i browser. Per l’italiano il controllo
  parte per primo, per l’inglese parte per secondo.

Esecuzione locale del 26 dicembre 2026 su Windows ARM64 10.0.28000,
Node.js v26.14.0, Chromium 153.0.8010.12 e Playwright 1.63.0.
SHA-256 dei PDF di questa prova in forma abbreviata, per riconoscere
gli input prodotti in ambiente equivalente.

- Italiano · `a6318c4dced0c810` · 2.663.409 byte
- Inglese · `0866526e440eb1bc` · 2.641.907 byte

```sh
npm ci
npm run test:browsers:install -- chromium
node scripts/vendor-ocr.mjs --check
node scripts/benchmark-ocr-corpus.mjs
```

Il comando finale emette un JSON su stdout e l’avanzamento su stderr.
Il numero opzionale di pagine per lingua, da 1 a 108, preleva un prefisso
o ripete il ciclo con nuovi codici e importi. Per una verifica breve usare
`node scripts/benchmark-ocr-corpus.mjs 6`. Le tabelle si riferiscono a 36 pagine per lingua.
Il JSON conserva testi di riferimento, trascrizioni, digest, dimensioni,
pagine, tempi, angoli stimati e campioni di memoria.

La prova usa un server locale e blocca richieste esterne e service worker.
L’installazione degli strumenti può richiedere rete. Il benchmark non
verifica la cache offline del sito. Una sola esecuzione per condizione
include il costo della strumentazione e dipende dal carico della macchina.
L’impaginazione è uniforme e i modelli si ripetono. Restano da misurare
scansioni reali, prospettiva, documenti mistilingui, altri font e dispositivi
fisici, soprattutto telefoni con memoria limitata.
