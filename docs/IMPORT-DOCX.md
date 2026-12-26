# Da Word a PDF sul dispositivo

Un documento sintetico di **tre pagine** creato con Microsoft Word 16.0 ha
prodotto tre pagine anche in PdfDelta. Il testo selezionabile e le dimensioni
dei fogli coincidevano pagina per pagina. Restano differenze visibili nelle
larghezze dei caratteri, nei bordi e nell’altezza delle righe della tabella.

## Confronto con Word

Su Windows, un’automazione COM invisibile ha creato un nuovo documento con
titoli, testo in grassetto e corsivo, accenti italiani, una lista numerata,
una tabella di tre righe per due colonne e un’interruzione di pagina.
Word ha salvato il DOCX ed esportato il PDF di riferimento. Chromium ha
convertito localmente il DOCX con PdfDelta. PDF.js ha riaperto entrambi i PDF.

| Misura | Word | PdfDelta |
| --- | ---: | ---: |
| Pagine | 3 | 3 |
| Dimensioni di ciascun foglio | 540 × 720 pt | 540 × 720 pt |
| Origine orizzontale del titolo iniziale | 48,02 pt | 48,00 pt |
| Larghezza del titolo «Progetto Forma» | 123,89 pt | 138,94 pt |

Il confronto testuale unisce gli elementi estratti in ordine e normalizza
gli spazi. La prima pagina contiene il titolo e le due voci numerate, la
seconda la tabella e la terza il testo finale. Ho controllato anche le sei
pagine renderizzate. La misura riguarda un solo documento sintetico.

Il caso ha rivelato un problema specifico. Le celle ereditavano
`pageBreakBefore` da un titolo, quindi la prima versione del convertitore
creava cinque pagine. Ora l’interruzione nella prima cella agisce all’inizio
della tabella. Un test riproduce la stessa struttura senza richiedere Office.

## Cosa viene convertito

Il [lettore del pacchetto](../office-package.mjs) apre solo le parti necessarie
del DOCX. Le relazioni esterne non vengono seguite. Il [motore Word](../import-docx.mjs)
legge stili e formattazione diretta, misura i caratteri dei font PDF e
impagina il contenuto usando dimensioni e margini di ogni sezione.

- Il testo resta selezionabile. Sono gestiti titoli, colori, dimensioni,
  grassetto, corsivo, sottolineature, spaziatura, rientri, allineamenti,
  elenchi e interruzioni esplicite.
- Le tabelle mantengono le colonne della griglia, gli sfondi delle celle e le
  unioni orizzontali. Una riga troppo alta può continuare sulla pagina successiva.
- Le immagini PNG e JPEG incorporate possono essere inserite nel testo o
  posizionate sulla pagina. Le immagini con un ritaglio esplicito sono omesse
  per evitare di ripristinare zone nascoste.
- Per i DOCX [esportati da PdfDelta](../office-docx.mjs), il motore ricostruisce
  lo sfondo e le caselle di testo ruotate. Nella modalità visiva la pagina
  resta un’immagine, senza riconoscimento automatico delle parole.

## Quando controllare il risultato

I caratteri standard PDF sostituiscono quelli di Word. Le righe possono quindi
andare a capo in posizioni diverse. I caratteri non rappresentabili in WinAnsi
vengono segnalati. Grafici, formule, note, intestazioni, piè di pagina, colonne
multiple, tabelle annidate e forme complesse possono mancare o apparire
semplificati. Le unioni verticali e i bordi personalizzati non sono fedeli.
I campi mostrano i risultati già salvati senza ricalcolarli.

Le revisioni eliminate e il testo marcato come nascosto vengono esclusi dal
flusso. Il convertitore non sostituisce uno strumento di oscuramento. Verifica
anche il testo selezionabile prima di condividere un documento riservato.

Il [convertitore comune](../office-import.mjs) limita l’ingresso a 25 MiB e
l’uscita a 500 pagine e 100 MiB. Il motore Word gestisce fino a un milione di
caratteri complessivi, 100.000 per paragrafo, 10.000 disegni e 128 colonne per
tabella. L’elaborazione non richiede un account o Microsoft Word.

## Riproduzione delle prove automatiche

```sh
npm run test:browsers -- import-docx.spec.mjs --output=dist/proof26 --reporter=list
```

I [quattro scenari](../tests/browser/import-docx.spec.mjs) generano i documenti
in memoria e riaprono il PDF per verificare testo, coordinate, colore dei pixel
e numero delle pagine. Includono un riferimento esterno che deve restare
inattivo, 130 etichette da mandare a capo, una tabella di 25 righe e due fogli
con caselle di testo orientate diversamente. Le prove usano Chromium, Firefox
e WebKit con profili desktop e mobili emulati. La verifica con Word è stata
eseguita separatamente. Non sono stati usati documenti privati o telefoni fisici.
