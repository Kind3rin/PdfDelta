# Dalla home al file scaricato

Il benchmark percorre cinque operazioni in Chromium e verifica il contenuto
dei download. Confronta la versione 2.4.1 (`490235a`) e la 2.5.0. I percorsi
sono prestabiliti. Il test non misura quanto sia facile trovarli.

**42 download verificati su 42 per versione**, di cui 30 dai percorsi
guidati e 12 dalle scorciatoie. Le impronte dei quattro PDF in ingresso
coincidono tra le due esecuzioni. Su entrambi gli schermi il percorso
guidato per unire due PDF e quello per dividere sei pagine a coppie
richiedono ciascuno un’azione in meno.

| Percorso | Azioni 2.4.1 → 2.5.0 | Desktop, ms 2.4.1 → 2.5.0 | Mobile simulato, ms 2.4.1 → 2.5.0 |
| --- | ---: | ---: | ---: |
| Unione guidata | 5 → 4 | 847 → 657 | 837 → 636 |
| Estrazione 2–3 guidata | 7 → 7 | 924 → 861 | 883 → 860 |
| Divisione a coppie | 6 → 5 | 889 → 1468 | 842 → 1284 |
| Compressione | 5 → 5 | 965 → 990 | 1012 → 1057 |
| Firma digitata | 8 → 8 | 1535 → 1584 | 1593 → 1600 |
| Unione da «Apri» | 3 → 3 | 598 → 635 | 551 → 641 |
| Estrazione dalle miniature | 5 → 5 | 698 → 665 | 740 → 711 |

Il tempo è la **mediana di tre esecuzioni automatiche** dopo una prima
prova esclusa dal conteggio. Le azioni sono uguali sulle due viewport.
La divisione con anteprima ha impiegato più tempo in ogni ripetizione.
Su desktop ha richiesto 1418–1481 ms contro 879–892 ms nella versione
precedente, sul mobile simulato 1269–1347 ms contro 842–874 ms. Il test
non isola il costo del rendering da quello delle altre operazioni.

Nella schermata di unione a 390 × 844, subito dopo l’apertura, prima
non si vedevano miniature. Ora sono visibili per intero le prime due
pagine insieme ai comandi per riordinare i due file. Nella prova di
compressione il campione con una sola immagine sintetica è passato da
299.872 a 58.473 byte in entrambe le versioni.

## Come si contano le azioni

Un clic o tocco, la compilazione di un campo e la conferma del selettore
dei file valgono ciascuno un’azione. Aprire il selettore e confermare due
file insieme richiede due azioni. La ricerca di un documento nelle cartelle,
i singoli tasti, lo scorrimento automatico di Playwright e i tempi di
lettura sono esclusi. Scrivere `1-2;3-4;5-6` e scrivere `2` valgono quindi
entrambi un’azione, pur richiedendo una diversa preparazione.

- **Unione**. Dalla scheda «Unisci PDF» si aprono insieme Offerta e
  Allegato, di due pagine ciascuno. Nella 2.4.1 lo script sceglie
  «Unisci PDF» e poi «Scarica PDF». Era già possibile saltare il primo
  comando, ma il nome proposto era quello del primo documento. Nella
  2.5.0 «Unisci e scarica» genera `Documenti-uniti.pdf`.
- **Estrazione**. Cercare «estrai pagine», scegliere la scheda, aprire
  Relazione di sei pagine, specificare `2-3`, applicare e scaricare.
- **Divisione**. Per ottenere tre PDF da Relazione la versione precedente
  richiede di cercare «dividi per range» e compilare i tre intervalli.
  Nella nuova scheda «Dividi PDF» si indica `2` nel campo delle pagine
  per file e si scarica lo ZIP.
- **Compressione**. Scegliere «Comprimi PDF», aprire Foto, mantenere le
  opzioni predefinite, applicare e scaricare.
- **Firma**. Scegliere «Compila e firma», aprire Offerta, scegliere Firma,
  scrivere «Ada Esempio», posizionare sulla prima pagina, applicare e
  scaricare. È una firma grafica digitata, senza certificato.

Sono provate anche due scorciatoie presenti già nella 2.4.1. Da «Apri un
documento» si possono scegliere entrambi i PDF e scaricarli insieme. Per
l’estrazione si possono selezionare le miniature 2 e 3 e scaricare solo la
selezione. Il confronto dei percorsi guidati non dà il minimo teorico.

## Verifiche sui risultati

Ogni tentativo deve produrre esattamente un download. PDF-lib verifica il
numero di pagine, le dimensioni (595 × 842 punti) e la rotazione. PDF.js
rilegge le etichette delle tavole e controlla su ogni pagina renderizzata
un pixel dell’intestazione blu. Per l’unione si attendono le quattro
tavole in ordine. Per l’estrazione si attendono solo la seconda e la
terza. Per la divisione JSZip verifica i CRC e i tre PDF vengono riaperti
per trovare le coppie 1–2, 3–4 e 5–6 in ordine. Il test richiede un PDF
compresso più piccolo con testo ancora leggibile e un pixel del riquadro
rosso. Per la firma cerca il nome e verifica che compaia inchiostro
nel corpo della prima pagina e che il corpo della seconda resti bianco.

## Riproduzione

Dalla radice del repository, con le dipendenze del progetto e Chromium
di Playwright installati e il commit `490235a` disponibile nella storia Git,
eseguire in sequenza i comandi seguenti.

```sh
node scripts/benchmark-journeys.mjs --baseline
node scripts/benchmark-journeys.mjs
```

Il [benchmark](../scripts/benchmark-journeys.mjs) estrae `git archive` della
versione di riferimento sotto `dist/journeys/baseline/snapshot`. La seconda
esecuzione usa i sorgenti correnti. Per ciascuna salva `results.json`, esempi
di download e schermate in `dist/journeys/baseline` o `dist/journeys/current`.
Nel JSON si trovano azioni, tempi individuali in millisecondi, nomi, dimensioni,
testo rilevato e impronte SHA-256 dei quattro input sintetici. L’opzione
`--smoke` riduce le ripetizioni a una, salta le schermate di routine e usa
cartelle separate con suffisso `-smoke`.

Lo script ammette solo richieste HTTP GET verso il server locale e blocca
i service worker. Ogni tentativo usa un contesto nuovo. I tempi comprendono
le attese automatiche per i controlli, l’apertura dei file e il download.
Partono a home pronta e terminano quando Playwright rende disponibile il
file. La generazione dei PDF, le schermate e le verifiche di contenuto sono
fuori misura. L’ambiente è Windows ARM64, Node 26.14.0, Chromium
153.0.8010.12 senza interfaccia grafica. Le viewport sono 1440 × 1000 e
390 × 844 con tocco simulato. Il test non coinvolge telefoni fisici o
persone. Tre misure locali risentono del carico della macchina e non
permettono conclusioni sulle prestazioni percepite.
