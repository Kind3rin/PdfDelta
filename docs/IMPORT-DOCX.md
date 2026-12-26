# Da Word a PDF sul dispositivo

Un documento sintetico di **tre pagine** creato con Microsoft Word 16.0 ha
prodotto tre pagine anche in PdfDelta. Il testo selezionabile e le dimensioni
dei fogli coincidevano pagina per pagina. Restano differenze visibili nelle
larghezze dei caratteri, nei bordi e nell’altezza delle righe della tabella.

## Intestazioni, piè di pagina e sezioni

Un secondo documento sintetico, creato da zero con Word 16.0 tramite COM
invisibile su Windows, contiene **quattro pagine in due sezioni**. La prima
pagina ha un'intestazione propria. Le altre mostrano un marchio PNG rosso e
la scritta “Studio Forma”. La seconda sezione eredita l'intestazione dalla
prima e cambia il piè di pagina. In ogni piè di pagina Word usa due campi,
`PAGE` e `NUMPAGES`.

Word ha salvato il DOCX ed esportato il PDF di riferimento. PdfDelta ha
convertito il DOCX in Chromium sullo stesso computer. In entrambi i PDF
riaperti con PDF.js le quattro pagine misurano 540 × 720 punti. Il confronto
ordina gli elementi di testo dall'alto in basso e poi da sinistra a destra.
Le 16 righe estratte coincidono, quattro per pagina.

| Pagina | Intestazione | Piè di pagina in entrambi i PDF |
|---|---|---|
| 1 | STUDIO FORMA - COPERTINA | Copertina 1 di 4 |
| 2 | Marchio e Studio Forma | Pagina 2 di 4 |
| 3 | Marchio e Studio Forma | Allegato 3 di 4 |
| 4 | Marchio e Studio Forma | Allegato 4 di 4 |

A un pixel per punto, il riquadro dei pixel rossi del logo sulle pagine 2–4
occupa le colonne 48–119 e le righe 21–42 in Word, 23–44 in PdfDelta. Nella
pagina di copertina non ci sono pixel rossi. La linea di base dei piè di
pagina è a 692,76 punti dal bordo superiore in Word e 692,70 in PdfDelta.
Lo scarto più grande fra le origini delle righe di testo è 5,82 punti in
orizzontale e 1,81 in verticale. I dati riguardano questo singolo esempio.

### Regole di impaginazione

Il [lettore delle intestazioni](../import-docx-headers.mjs) seleziona la parte
Word per prima pagina, pagine pari o pagine normali. L'assenza di un
riferimento conserva la variante della sezione precedente. Un riferimento
esplicito a una parte vuota la cancella. Ogni parte risolve i propri loghi
mediante le relazioni interne del DOCX.

Prima di impaginare il corpo, il motore misura lo spazio per testo, loghi
e tabelle nelle due fasce. Allarga i margini se necessario. Se una fascia è
troppo alta per lasciare spazio al corpo, la omette con un avviso. Il numero
iniziale può cambiare per sezione. Sono gestiti cifre, lettere e numeri
romani. I campi semplici e composti `PAGE`, `NUMPAGES`, `SECTION` e
`SECTIONPAGES` nelle fasce usano la paginazione del PDF prodotto. I totali
sono ricalcolati dopo le interruzioni automatiche.

## Confronto con Word su paragrafi e tabelle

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
vengono segnalati. Grafici, formule, note, colonne multiple, tabelle annidate
e forme complesse possono mancare o apparire semplificati. Le unioni verticali
e i bordi personalizzati restano approssimativi. Le sezioni iniziano su un
nuovo foglio anche quando Word specifica una sezione continua. Non vengono
inserite pagine bianche per forzare l'inizio su una pagina pari o dispari.

Nelle intestazioni e nei piè di pagina le immagini mobili e le caselle di
testo entrano nel flusso della fascia. Vanno controllate le tabulazioni,
gli oggetti posizionati sopra il corpo, le filigrane e le immagini ruotate.
Campi bloccati, formule complesse, campi nel corpo e altri valori dinamici
mantengono il risultato visibile già salvato, se disponibile. Le istruzioni
dei campi non vengono eseguite.

Le revisioni eliminate e il testo marcato come nascosto vengono esclusi dal
flusso. Il convertitore non sostituisce uno strumento di oscuramento. Verifica
anche il testo selezionabile prima di condividere un documento riservato.

Il [convertitore comune](../office-import.mjs) limita l’ingresso a 25 MiB e
l’uscita a 500 pagine e 100 MiB. Il corpo del documento è limitato a un
milione di caratteri, 100.000 per paragrafo, 10.000 disegni e 128 colonne
per tabella. Un limite aggiuntivo tiene conto di testo ed elementi XML
nelle intestazioni e nei piè di pagina ripetuti. L’elaborazione non richiede
un account o Microsoft Word.

## Riproduzione delle prove automatiche

```sh
npm run test:browsers -- tests/browser/import-docx --output=dist/word290 --reporter=list
```

I [quattro scenari](../tests/browser/import-docx.spec.mjs) generano i documenti
in memoria e riaprono il PDF per verificare testo, coordinate, colore dei pixel
e numero delle pagine. Includono un riferimento esterno che deve restare
inattivo, 130 etichette da mandare a capo, una tabella di 25 righe e due fogli
con caselle di testo orientate diversamente. Altri [quattro casi dedicati alle
intestazioni](../tests/browser/import-docx-headers.spec.mjs) verificano prima
pagina, parti ereditate, pagine pari e dispari, campi, logo, righe nascoste,
contenuti esterni e distanze dal corpo. Le prove usano Chromium, Firefox
e WebKit con profili desktop e mobili emulati. La verifica con Word è stata
eseguita separatamente. Non sono stati usati documenti privati o telefoni fisici.
