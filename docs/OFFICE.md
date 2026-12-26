# PDF, Word, Excel e PowerPoint

## Dai file Office a un PDF

[Prova il dossier Forma](https://pdfdelta.vercel.app/?demo=office). Apri uno o più documenti in **Office in PDF** o trascinali sulla pagina iniziale. Il PDF mostrato in anteprima è quello scaricabile. Apri **Cosa può cambiare** per leggere le note. Il comando **Apri** aggiunge i risultati all’area di lavoro. Se avevi già modificato un PDF, **Annulla** rimuove le pagine aggiunte conservando le modifiche precedenti.

| Sorgente | Cosa verificare | Prova con il programma di origine |
| --- | --- | --- |
| [Word](IMPORT-DOCX.md) | Ritorni a capo, tabelle e margini | Tre pagine con lo stesso testo estratto pagina per pagina |
| [Excel](IMPORT-XLSX.md) | Orientamento e celle visibili anche fuori dall’area di stampa | Due fogli, quattro pagine e totale di 84.499,46 € |
| [PowerPoint](IMPORT-PPTX.md) | Grafici, forme e font | Testo selezionabile e ordine delle diapositive visibili |

Le formule usano il valore salvato nel file. Aggiorna i calcoli in Excel prima di convertire. I caratteri PDF standard possono modificare la larghezza delle parole e sostituire i simboli mancanti. Grafici e altri oggetti complessi possono essere omessi.

Il [lettore](../office-package.mjs) accetta DOCX, XLSX e PPTX fino a 25 MiB per documento e dieci file per volta. Ingressi e risultati hanno ciascuno un limite complessivo di 100 MiB. Per documento valgono anche i limiti di 500 pagine, 2.500 voci di archivio, 64 MiB espansi, 10 MiB per parte XML e 16 MiB per immagine. Un dispositivo con poca memoria può fermarsi prima. I vecchi formati DOC, XLS e PPT, gli archivi cifrati e le macro sono esclusi. Le risorse esterne non vengono scaricate.

## Dal preventivo ai documenti modificabili

[Prova Word](https://pdfdelta.vercel.app/?demo=word) · [Prova Excel](https://pdfdelta.vercel.app/?demo=excel) · [Prova PowerPoint](https://pdfdelta.vercel.app/?demo=powerpoint)

Lo stesso preventivo contiene testo, una tabella con prezzi e un grafico.
La pagina a destra è passata attraverso Word per Windows. Il lettore PDF
ha disegnato le due pagine alla stessa scala. Le spaziature e la posizione
di alcuni caratteri cambiano leggermente.

| PDF sorgente | DOCX modificabile riaperto e stampato da Word |
| --- | --- |
| ![Preventivo con cinque voci e prezzo finale](office-source.png) | ![Preventivo dopo la conversione in caselle di testo e grafica](office-word.png) |

## Quale formato scegliere

| Obiettivo | Opzione | Che cosa puoi modificare |
| --- | --- | --- |
| Cambiare una frase conservando il disegno | Word o PowerPoint con layout modificabile | Caselle di testo sopra la grafica della pagina |
| Riscrivere il contenuto | Word, Testo e tabelle | Paragrafi, titoli e celle. Immagini escluse |
| Sommare e filtrare gli importi | Excel, Tabelle rilevate | Un foglio per tabella con celle, date e importi riconosciuti |
| Recuperare anche note e righe isolate | Excel, Tutte le righe | Un foglio per pagina contenente testo |
| Presentare le pagine conservandone l’aspetto | Word o PowerPoint, modalità immagine | L’immagine intera. Le singole scritte si possono modificare solo nella sorgente |

La freccia accanto a **Scarica PDF** apre i formati disponibili. Il campo
**Pagine** accetta ad esempio `1-3, 5`. Con più documenti si applica
l’intervallo a ciascuno e si ottiene un archivio ZIP. Se un file fallisce,
l’app indica quale ha causato l’errore e conserva i PDF aperti.

## Controllo con le applicazioni Windows

Il 26 dicembre 2026 la verifica della versione 2.2 ha usato gli esempi
sintetici creati da [questo script](../scripts/office-samples.mjs).
Gli otto file hanno superato la validazione con Microsoft Open XML SDK
per Office 2016. I controlli nelle applicazioni desktop Microsoft Office 16
hanno dato i risultati seguenti.

| File | Risultato osservato |
| --- | --- |
| `editable.docx` | Una pagina, 35 caselle di testo e uno sfondo |
| `flow.docx` | Una tabella Word di sette righe con quattro colonne |
| `visual.docx` | Una pagina con una sola immagine |
| `rotated.docx` | Tre pagine, la seconda in orizzontale dopo la rotazione nel workspace |
| `tables.xlsx` | D7 contiene il numero 4990. Excel lo visualizza come 4.990,00 € |
| `rows.xlsx` | Tredici righe. La stampa A4 include tutte le colonne sullo stesso foglio |
| `editable.pptx` | Una diapositiva con 36 elementi, compreso lo sfondo |
| `visual.pptx` | Una diapositiva con una sola immagine |

### Riprodurre il controllo

Esegui `npm ci`, quindi `npm run samples:office` su un PC con Chrome.
Apri i risultati in `dist/office-proof/`. In Word modifica un titolo e
controlla che il testo originale non rimanga sovrapposto. In Excel somma
D2–D6 e confronta il risultato con D7. In PowerPoint sposta una scritta e
controlla lo sfondo. Il PDF sorgente è disponibile come `source.pdf`.
Per confrontare il risultato esporta dalle applicazioni di destinazione in PDF.

L’app genera i documenti direttamente nel browser senza richiedere
l’installazione di Office. La verifica manuale in Office è separata dai
[test di struttura e contenuto](OUTPUT-VERIFICATION.md) eseguiti in CI.

## Limiti da conoscere

- Un PDF descrive posizioni, font e disegni. L’ordine di lettura, le colonne e le celle vengono dedotti. Controlla i risultati con più colonne, celle unite, date ambigue, alfabeti diversi o caratteri speciali.
- Se il testo non è separabile con sufficiente sicurezza dalla grafica, la modalità modificabile mantiene l’intera pagina come immagine. Una scansione richiede l’OCR per recuperare testo in Word con **Testo e tabelle** o in Excel.
- Le modalità di estrazione possono includere il livello OCR o testo nascosto. Per eliminare dati riservati usa prima **Oscura dati** e verifica la copia ottenuta.
- Word ridimensiona i fogli più grandi di 22 pollici. PowerPoint adatta pagine di dimensioni diverse allo stesso formato. Le immagini raster possono perdere definizione con lo zoom.
- Le prove riguardano file sintetici su questo PC. Restano da misurare la fedeltà su documenti complessi e il comportamento nei lettori mobili e nelle altre suite da ufficio.
