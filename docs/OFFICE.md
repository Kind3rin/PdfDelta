# PDF, Word, Excel e PowerPoint

## Dai file Office a un PDF

[Prova il dossier Forma](https://pdfdelta.vercel.app/?demo=office) o trascina fino a dieci documenti sulla pagina iniziale. Sfoglia l’anteprima e leggi gli avvisi in **Cosa può cambiare**. In un file di più pagine puoi togliere la spunta **Includi** a una pagina e premere **Reincludi tutte le pagine** per ripristinarla. Le frecce accanto a **Documenti** spostano l’intero file.

- **Unisci in PDF** scarica le pagine scelte in ordine, fino a 1.000 pagine e 100 MiB.
- **Scarica ZIP** tiene separati i documenti del gruppo. Puoi anche scegliere **Scarica questo PDF**.
- **Apri** porta le pagine nell’editor. Se avevi già modificato un PDF, **Annulla** rimuove le pagine aggiunte conservando le modifiche precedenti.
- La selezione avviene dopo l’impaginazione. I numeri stampati nei documenti di origine restano quelli della conversione completa. Per cambiare area e orientamento di un foglio Excel, reincludi prima le pagine escluse.

| Sorgente | Cosa verificare | Prova di confronto |
| --- | --- | --- |
| [Word](IMPORT-DOCX.md) | Intestazioni, tabelle e piè di pagina | Quattro pagine, due sezioni e 16 righe di testo coincidenti con Word nel campione con logo |
| [Excel](IMPORT-XLSX.md) | Ogni foglio visibile privo di area di stampa è incluso per intero | Nel file nativo di prova i cinque valori fuori area appaiono solo scegliendo **Tutte le celle visibili** |
| [PowerPoint](IMPORT-PPTX.md) | Grafici, forme e font | Nel dossier Forma sono leggibili i sei valori del grafico e le categorie da S1 a S6 |

Le formule e i grafici usano i dati salvati nei file. Aggiorna i calcoli e salva prima di convertire. I caratteri PDF standard possono modificare la larghezza delle parole e sostituire i simboli mancanti. Gli oggetti complessi, inclusi alcuni grafici, possono essere omessi.

Il [lettore](../office-package.mjs) accetta DOCX, XLSX e PPTX fino a 25 MiB per documento e dieci file per volta. Ingressi e risultati hanno ciascuno un limite complessivo di 100 MiB. Per documento valgono anche i limiti di 500 pagine, 2.500 voci di archivio, 64 MiB espansi, 10 MiB per parte XML e 16 MiB per immagine. Un dispositivo con poca memoria può fermarsi prima. I vecchi formati DOC, XLS e PPT, gli archivi cifrati e le macro sono esclusi. Le risorse esterne non vengono scaricate.

## Tabelle su più pagine

**Word.** Se vuoi ritrovare i nomi delle colonne in ogni pagina, imposta come intestazione le prime righe consecutive della tabella nel DOCX. PdfDelta le ripete con i loro sfondi e allineamenti verticali quando c’è spazio per i dati. Rispetta l’altezza minima delle righe e la posizione delle celle anche nelle righe che iniziano dalla seconda colonna di una griglia. Se l’altezza fissa è insufficiente, la riga si espande e compare un avviso. Una descrizione molto lunga può proseguire nella pagina successiva.

**Excel.** Le interruzioni manuali tra righe o colonne separano i gruppi di dati dentro ogni area di stampa. Le coordinate seguono il foglio originale anche se alcune righe sono nascoste. Più interruzioni consecutive senza dati visibili tra loro producono un solo cambio pagina. I titoli di stampa si ripetono se c’è spazio. Controlla gli avvisi se hai attivato l’adattamento alla pagina, se l’interruzione riguarda solo una parte della tabella o se attraversa righe unite. In questi casi il convertitore può ignorare l’interruzione. Il contenuto di una cella unita tra due gruppi di colonne compare nel primo gruppo.

Per ripetere le verifiche della versione 3.1 sui PDF generati, esegui dalla radice del progetto

```sh
npm run test:browsers -- tests/browser/import-docx.spec.mjs tests/browser/import-docx-headers.spec.mjs tests/browser/import-xlsx.spec.mjs --project=chromium-desktop --reporter=list --output=dist/office31
```

Le [prove Word](../tests/browser/import-docx.spec.mjs) controllano tra l’altro due intestazioni di 40 punti e una cella di 28 voci distribuite su tre pagine. Le [prove Excel](../tests/browser/import-xlsx.spec.mjs) controllano le quattro pagine prodotte da interruzioni in entrambe le direzioni, il colore dei titoli e l’esclusione dei dati nascosti o fuori area. I documenti sono sintetici e i PDF vengono riaperti con PDF.js. Il risultato di queste prove riguarda il convertitore locale. Per confrontarlo con la stampa di Office occorre un controllo separato.

## Ripetere la prova del dossier

Esegui `npm run samples:office`. Nella cartella locale `dist/office-proof/` troverai `Forma.docx`, `Forma.xlsx`, `Forma.pptx`, `Forma.zip` e `Forma.pdf`. Gli esempi sono sintetici e vengono rigenerati nel browser. Il [controllo offline](../scripts/check-offline-office.mjs) confronta il testo delle singole pagine nei tre percorsi di uscita. Il [benchmark](../scripts/benchmark-office.mjs) ripete l’operazione con dieci sorgenti distinte.

Il 26 dicembre 2026 Microsoft Open XML SDK ha validato i tre sorgenti della demo per Office 2016. Nelle esportazioni native con Word e PowerPoint 16.0 sono visibili la numerazione in basso a destra e le sei colonne del grafico. Per questo specifico foglio di calcolo è stata verificata la struttura con openpyxl 3.1.5. La stampa nativa del nuovo esempio XLSX resta da confermare.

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
