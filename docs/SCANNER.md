# Scanner PDF

[Prova con due fotografie di esempio](https://pdfdelta.vercel.app/?demo=scanner) · [Versione su GitHub Pages](https://kind3rin.github.io/PdfDelta/?demo=scanner)

![Un ordine fotografato con i quattro bordi selezionati](scanner-crop.png) ![Lo stesso ordine visto dopo il ritaglio](scanner-result.png)

## Scatta e ritaglia

1. Scegli **Scansiona** sulla home del telefono o **Scanner PDF** tra gli strumenti. Tocca **Scatta foto** se disponibile, oppure **Scegli foto**. Puoi anche trascinare immagini nella finestra. Per provare senza fotografie personali usa **Prova con due foto di esempio**.
2. Appoggia un foglio alla volta su un piano di colore diverso dalla carta. Lascia spazio attorno ai quattro lati. Cerca una luce uniforme e tieni la fotocamera il più possibile parallela al foglio.
3. Controlla **Bordi**. Se il foglio viene riconosciuto vedi quattro punti sul contorno. In caso di dubbio viene selezionata la foto intera. Trascina un punto per regolarlo usando la lente. Da tastiera raggiungi un angolo con Tab e usa le frecce. Con Maiusc lo spostamento è dieci volte maggiore. **Auto** recupera i bordi rilevati. Il pulsante accanto seleziona tutta la foto.
4. Scegli **Risultato** per vedere la pagina raddrizzata. Controlla i margini, i segni a matita e i numeri piccoli. Ruota il risultato se serve. Il ritaglio rimane regolabile sulla foto originale.
5. Tocca una miniatura per cambiare pagina. Le frecce muovono la pagina selezionata. Dopo il cestino scegli subito **Annulla rimozione** per ripristinarla. **Aggiungi** permette di continuare con altre foto.

## Scegli l'aspetto e il formato

| Filtro della pagina | Quando usarlo |
| --- | --- |
| Originale | Mantiene il colore della foto. Utile per disegni e segni chiari. |
| Colore | Riduce ombre e dominanti sulla carta. È il filtro iniziale. |
| Grigio | Elimina il colore e conserva i toni intermedi. |
| B/N | Aumenta il contrasto sulle stampe. Verifica che i tratti sottili restino visibili. |

**Come la foto ritagliata** conserva le proporzioni stimate del foglio. **A4 con margini bianchi** adatta il contenuto al foglio, centrato e senza deformarlo. La scelta vale per tutte le pagine e l'orientamento può cambiare da una pagina all'altra. Il ritaglio corregge la prospettiva di un piano. Un libro curvo, forti riflessi e angoli mancanti possono richiedere un nuovo scatto. La scansione non conserva le misure fisiche del documento.

## Scarica o continua

- **Scarica PDF** salva tutte le pagine in ordine come immagini in Scansione.pdf. Per rendere il testo selezionabile e ricercabile scegli invece **Riconosci testo**, poi controlla l'OCR e scarica la copia con il testo.
- In un documento reso ricercabile puoi cercare **4.990,00**. Il lettore riconosce anche lo spazio che l’OCR può aggiungere davanti o dopo il separatore in **4.990, 00**. Confronta i due risultati nell’ordine e nella ricevuta. La tolleranza agli spazi riguarda la ricerca in PdfDelta. Il testo salvato nel PDF rimane quello riconosciuto o corretto da te.
- **Apri e modifica** porta il PDF nell'area di lavoro per firmarlo, annotarlo o proteggerlo. Se avevi un PDF aperto, **Aggiungi al PDF** inserisce le nuove pagine in fondo. Puoi annullare l'aggiunta e tornare alla versione precedente.
- Se interrompi l'esportazione, resta disponibile la sequenza di pagine. L'annullamento viene eseguito al successivo punto di controllo. La decodifica di un'immagine grande può richiedere qualche secondo. Conserva gli originali e verifica il PDF scaricato prima di chiudere. Ricaricando il sito si perde il lavoro in memoria.

## File, riservatezza e limiti

JPG, PNG e WebP statici. Fino a 20 foto, 25 MiB e 50 megapixel per foto, 16.384 pixel per lato, 100 MiB complessivi. Per HEIC o AVIF esporta prima una copia JPEG. Lo scanner legge le dimensioni nel primo MiB del file. Una foto con metadati eccezionalmente lunghi può essere rifiutata. Se la memoria è scarsa, dividi le foto in piccoli gruppi e unisci i PDF.

La fotocamera è gestita dal browser e dal sistema operativo, che possono proporre il selettore di file o salvare una copia in galleria. PdfDelta elabora gli scatti sul dispositivo. Ricrea ogni pagina in JPEG con lato massimo di 2.400 pixel senza trasferire il nome del file o i dati EXIF della foto. Restano visibili nel PDF tutte le informazioni fotografate dentro il ritaglio. Controlla sempre che nessuna parte importante sia tagliata e verifica cifre e nomi dopo l'OCR.

Per lavorare offline apri il sito con la connessione attiva e attendi l'installazione delle risorse. Se il browser cancella i dati del sito è necessario un nuovo accesso online.

## Come lo verifichiamo

- [Motore di rilevamento, filtri e prospettiva](SCANNER-ENGINE.md)
- [Confronto OCR con e senza ritaglio](SCANNER-DEMO.md)
- [Prova di memoria e ordine di venti fotografie](SCANNER-STRESS.md)
- [Verifiche nel browser](../tests/browser/scanner.spec.mjs) e [controllo offline](../scripts/check-offline-scanner.mjs)

Le immagini di prova sono sintetiche. Restano da verificare la fotocamera e la memoria disponibile su telefoni fisici e il comportamento con fotografie reali in condizioni di luce diverse.
