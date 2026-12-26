# Memoria della cronologia

In cinque prove con un rendiconto di 120 pagine, passare da 2 a **51 versioni**
ha richiesto altri **0,56 MiB** di heap JavaScript nella scheda (mediana delle
differenze). Sono rimasti due documenti PDF in memoria. Togliendo le versioni
precedenti ne è rimasto uno. Dopo la chiusura di tutti i file non risultavano
più istanze di `PDFLib.PDFDocument` o `File` né worker PDF.js. **La memoria privata del processo di
rendering è invece cresciuta tra un ciclo e l’altro.** La causa resta aperta.

## Cinque cicli nella stessa scheda

Mediane in MiB (1 MiB = 1.048.576 byte). Le ultime due colonne riportano
rispettivamente la memoria dei buffer del worker e l’impegno privato complessivo
dei processi Chromium su Windows.

| Fase | Heap scheda | Buffer scheda | Heap worker | Buffer worker | Chromium privato |
|---|---:|---:|---:|---:|---:|
| Prima dell’apertura | 6,32 | 2,08 | 0 | 0 | 371,29 |
| PDF aperto | 7,00 | 5,39 | 3,44 | 4,71 | 412,21 |
| Filigrana applicata, 2 versioni | 7,76 | 8,72 | 3,87 | 8,10 | 433,46 |
| Dopo 49 rotazioni, 51 versioni | 8,32 | 8,73 | 3,89 | 8,10 | 449,59 |
| Conservando la sola versione attuale | 7,50 | 5,42 | 3,33 | 4,74 | 428,90 |
| Tutti i file chiusi | 6,34 | 2,08 | 0 | 0 | 373,20 |

I conteggi di PDF e file coincidono in tutti e cinque i cicli. La somma
delle dimensioni dei due file è passata da 7.088.216 a 3.559.759 byte
con la rimozione dell’originale, quindi a zero a sessione vuota. Nessun canvas
scollegato dal DOM è stato rilevato. A sessione chiusa i contatori sono tornati
a 1.691 nodi, 216 listener e 3 canvas dell’interfaccia.

In ordine di esecuzione, dopo la chiusura di tutti i file, la memoria privata di
Chromium era di 351,58 / 371,93 / 373,20 / 390,68 / 405,27 MiB. L’heap della
scheda è passato da 6,25 a 6,42 MiB nello stesso intervallo. La mediana da sola
nasconde questa crescita.

## Controllo della crescita residua

In due nuove istanze Chromium ho ripetuto dieci cicli per scenario, preceduti
da un riscaldamento. Ho escluso i censimenti intermedi. Dopo ogni chiusura
ho atteso 500 ms e richiesto al motore JavaScript di liberare la memoria
inutilizzata. Ho poi simulato
una notifica di pressione critica alla sola istanza del test tramite
`Memory.simulatePressureNotification`, ripetendo l’attesa e la richiesta.

La tabella riporta la memoria privata dopo la notifica, in MiB. Il ciclo
completo comprende filigrana, 49 rotazioni e pulizia. Nel controllo ho
soltanto aperto lo stesso PDF, atteso la prima miniatura e chiuso tutti i file.

| Ciclo | Chromium completo | Renderer completo | Chromium controllo | Renderer controllo |
|---|---:|---:|---:|---:|
| 1 | 372,69 | 235,11 | 299,75 | 165,95 |
| 2 | 382,95 | 245,27 | 306,86 | 172,04 |
| 3 | 404,81 | 266,29 | 312,99 | 178,29 |
| 4 | 411,83 | 273,29 | 316,89 | 182,19 |
| 5 | 436,98 | 298,34 | 323,38 | 188,48 |
| 6 | 438,27 | 304,65 | 327,56 | 192,70 |
| 7 | 440,47 | 305,85 | 333,02 | 198,14 |
| 8 | 448,73 | 315,08 | 337,07 | 201,37 |
| 9 | 455,57 | 321,96 | 341,41 | 205,79 |
| 10 | 468,66 | 334,93 | 341,39 | 205,59 |

La crescita del renderer tra la prima e la decima chiusura è stata di
**99,82 MiB** nel ciclo completo e **39,64 MiB** nel controllo. È quindi presente
anche senza accumulare versioni. L’heap JavaScript della scheda è cresciuto di
0,44 MiB e 0,36 MiB rispettivamente. In ciascuna serie il numero di nodi,
listener e font è rimasto stabile. Il filtro del catalogo per cercare Filigrana
cambia il numero di nodi tra le due serie.

### Il trasferimento dei byte attraverso Playwright spiega la crescita?

Ho ripetuto i dieci cicli di sola apertura e chiusura in una terza istanza,
con lo stesso riscaldamento e le stesse notifiche. Ho salvato il PDF una
sola volta su disco e passato il percorso assoluto a `setInputFiles`.
L’impronta SHA-256 era identica. Tra la prima e la decima chiusura la memoria
privata del renderer è passata da **163,01 a 211,69 MiB** (+48,68 MiB).
La crescita è quindi presente anche quando Playwright evita di trasferire
ripetutamente i byte del file. Una serie per modalità non basta per stabilire
quale consumi meno memoria.

Il test non separa il costo del rendering, dei PDF elaborati, delle cache
native di Chromium e dell’automazione. Per attribuire la crescita occorre un
profilo delle allocazioni native e una serie più lunga che identifichi un
eventuale plateau. Le misure disponibili non dimostrano né escludono una
perdita di memoria.

## Metodo

La prova usa un rendiconto sintetico di **120 pagine A4**, con 24 righe di dati
per pagina, testo selezionabile, barre vettoriali e un grafico JPEG diverso per
ogni sede. Il generatore fissa date e dati. Costruisce i grafici in una pagina
separata e la chiude prima della prova.

[Lo script](../scripts/benchmark-history.mjs) apre una sola scheda sulla versione
locale di PDFDelta, blocca i service worker e consente solo richieste GET al server
locale. Dopo un ciclo completo di riscaldamento esegue **cinque cicli consecutivi**
nella stessa scheda, senza ricaricarla. Ciascuno segue la stessa sequenza.

1. Misura la pagina iniziale, importa il PDF e attende le miniature visibili e quelle entro 600 px dal bordo inferiore.
2. Applica la filigrana BOZZA all’intero documento. La seconda versione ha una nuova sorgente PDF.
3. Ruota di 90° le prime 49 pagine, una alla volta, tramite i comandi della griglia. Il modello ora contiene 51 stati da 120 pagine. L’interfaccia monta le prime 60 miniature e disegna quelle vicine allo schermo.
4. Apre la cronologia, verifica il numero di versioni, visualizza l’originale e chiude l’anteprima. Riapre la cronologia e conferma la rimozione delle altre versioni. Controlla che restino una versione, il file con la filigrana e le 49 rotazioni.
5. Chiude tutti i file e verifica che la griglia e l’elenco siano vuoti.

In ogni misura della serie principale lo script riporta la vista in alto, attende
il completamento delle anteprime e altri 200 ms. Con Chrome DevTools Protocol
(CDP) richiede la pulizia dell’heap tramite `HeapProfiler.collectGarbage` nella scheda e nel
worker PDF.js, se presente. Legge `Runtime.getHeapUsage` in entrambi e
`Memory.getDOMCounters` nella scheda. Usa `Runtime.queryObjects` per contare
le istanze di `PDFLib.PDFDocument`, `File` e `HTMLCanvasElement`, poi rilascia
i riferimenti creati dalla misura.

### Riproduzione

Dalla radice del progetto, dopo l’installazione delle dipendenze e del browser Playwright, eseguire

```sh
node scripts/benchmark-history.mjs
node scripts/benchmark-history.mjs --pressure
node scripts/benchmark-history.mjs --pressure --open-only
node scripts/benchmark-history.mjs --pressure --open-only --from-disk
```

I comandi eseguono la serie principale, la diagnosi con pressione simulata e
i due controlli di sola apertura. Con `--from-disk` lo script crea e rimuove
un PDF temporaneo dentro `dist/`. L’output JSON contiene dati di ambiente,
impronta del PDF, campioni grezzi e mediane. Le misure di memoria sono in
byte. Il progresso va su stderr. Su
Windows lo script legge anche `PrivateMemorySize64` con `Get-Process` per i
soli processi restituiti da `SystemInfo.getProcessInfo` dell’istanza Chromium
avviata dal test. Se questa misura non è disponibile il valore è `null`.

## Ambiente e limiti

Prova del 26 dicembre 2026 con PDFDelta 2.3.0, Node.js 26.14.0, Chromium
headless 153.0.8010.12, viewport 1440 × 1000, Windows ARM64 10.0.28000
e 19 GiB di RAM indicati da Node. PDF originale di 3.528.457 byte, SHA-256
`619d004b99c2d3bfb323b0241a54470acf6bcaebc1dacba004a64e826a878c3e`.
La codifica JPEG può variare in altri ambienti.

- L’heap indica `usedSize` e i buffer indicano `backingStorageSize` di V8.
  Questi campioni descrivono memoria trattenuta dopo una raccolta forzata.
  Non misurano il picco durante l’elaborazione.
- L’impegno privato comprende anche memoria nativa del processo. È diverso
  dalla RAM residente. Il renderer è già compreso nel totale Chromium.
  Sommare questi valori a quelli CDP conterebbe due volte parte della memoria.
- Il censimento dei canvas osserva gli oggetti accessibili a V8. Non misura
  direttamente i pixel, le risorse GPU o i file temporanei.
- I risultati riguardano il documento e le operazioni indicati. Un archivio
  di scansioni o 51 versioni ottenute elaborando ogni volta l’intero PDF
  cambierebbero il carico. Mancano misure su dispositivi mobili reali.
