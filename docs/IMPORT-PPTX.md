# Da PowerPoint a PDF sul dispositivo

[Il convertitore](../import-pptx.mjs) crea una pagina PDF per ogni
diapositiva visibile nel file `.pptx`. Mantiene l’ordine della presentazione
e le dimensioni originali. Esclude note del relatore, diapositive nascoste
e segnaposto di esempio dello schema. Non apre PowerPoint, non esegue
azioni o macro e non scarica immagini collegate.

La prova dei gruppi controlla anche le coordinate di un’ellisse verde. Nella prima build WebKit su Linux aveva mostrato verde a (174, 4) invece che a (160, 210). Il PDF della prova aperto in Poppler mostrava invece la posizione corretta. Nell’anteprima WebKitGTK le traslazioni del titolo e della tabella influivano sugli elementi successivi. Per i testi e le tabelle senza rotazione né riflessione il convertitore usa coordinate dirette. La larghezza dei caratteri viene regolata con l’operatore tipografico Tz. Il test controlla la presenza di testo nelle quattro celle, entrambi i punti dell’ellisse e un angolo esterno.

## Cosa controllare prima di condividere il PDF

- Il testo delle caselle e delle celle resta selezionabile. Una slide che
  contiene solo un’immagine rimane un’immagine. Per estrarre il testo
  da una scansione serve l’OCR.
- Il convertitore legge schema, layout, colori del tema, sfondi, dimensioni
  del testo, grassetto, corsivo, elenchi semplici e allineamenti. Usa
  caratteri PDF standard e, per Aptos e Calibri, adatta le larghezze con
  le metriche locali disponibili. Controlla in particolare i ritorni a capo.
  I simboli non rappresentabili possono diventare punti interrogativi.
- Conserva immagini PNG e JPEG incorporate, ritagli rettangolari, gruppi,
  rotazioni, forme comuni e tabelle. Bordi, effetti, sfumature, forme
  personalizzate ed elenchi complessi possono differire. Il testo in colonne
  o verticale viene impaginato in orizzontale.
- SmartArt e oggetti incorporati possono mancare. Audio, video,
  transizioni e animazioni non vengono riprodotti. Leggi gli avvisi mostrati
  prima del download e confronta le diapositive interessate con l’originale.

## Grafici vettoriali

[Il modulo dei grafici](../import-pptx-chart.mjs) legge solo i punti salvati
nel componente XML del grafico sotto `ppt/charts/`. Usa i valori letterali
o le copie `numCache` e `strCache`. Non esegue formule, non consulta le
relazioni del grafico e non apre cartelle di lavoro incorporate o esterne.
Se i dati sono cambiati dopo la creazione della presentazione, aggiorna il
grafico in PowerPoint e salva una nuova copia prima di convertirla.

- Colonne e barre affiancate usano un asse lineare che include lo zero.
  I valori negativi sono tracciati sul lato opposto. Le linee sono formate
  da segmenti, con punti distinti anche in presenza di una lacuna.
- La posizione `idx` conserva l’ordine delle categorie anche quando il file
  elenca i punti in ordine diverso. In modalità `gap` il disegno si
  interrompe nei punti vuoti. Le torte richiedono una sola serie con valori
  non negativi e totale positivo.
- Titoli, categorie e legenda restano selezionabili. Il convertitore
  ridisegna scala, sfondo bianco, dimensioni dei caratteri, colori e
  marcatori. Le etichette dei dati possono essere omesse se si
  sovrappongono. La torta riporta i valori o le percentuali nella legenda.
  Verifica eventuali differenze di stile, assi personalizzati e unità.
- Sono esclusi grafici combinati, cumulati, 3D, con assi di date, doppi o
  logaritmici, dati mancanti o categorie incoerenti. Il resto della
  diapositiva rimane visibile e la conversione segnala il problema.
- Il convertitore esamina fino a 100 grafici per presentazione. Un grafico
  richiede almeno 128 × 84 punti e può contenere fino a 8 serie,
  60 categorie e 240 valori, oppure 12 spicchi. Un grafico troppo fitto
  può richiedere più spazio. Sono ammessi fino a 5.000 elementi XML
  discendenti e 512 caratteri per etichetta. Si possono interrompere
  lettura e disegno durante la conversione.

## Prove automatiche

I [test Playwright](../tests/browser/import-pptx.spec.mjs) creano i file
nel browser con [l’esportatore di PdfDelta](../office-pptx.mjs). Controllano
entrambe le modalità di esportazione e un documento con ordine delle
diapositive diverso dall’ordine dei file nell’archivio. PDF.js riapre il
risultato. I test verificano testo e angolo di rotazione, dimensioni e
posizione delle immagini, forme raggruppate, celle, segnaposto ereditati,
colori dello schema e del tema. Escludono riferimenti esterni, note e una
diapositiva nascosta. Verificano anche gli avvisi per elementi omessi.

Le [prove sui grafici](../tests/browser/import-pptx-chart.spec.mjs)
includono quattro grafici, sette casi di esclusione e l’annullamento
durante una serie. PDF.js controlla il testo, le coordinate e i percorsi
vettoriali. I test confrontano i pixel delle colonne, verificano lo spazio
senza linea dove manca un dato e misurano le proporzioni della torta.
Controllano anche che nessuna richiesta raggiunga il collegamento esterno
di prova e che JSZip non decomprima il foglio incorporato o le relazioni
del grafico.

Dalla radice del progetto, con i browser di Playwright già installati in `dist`,
il comando PowerShell è il seguente.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path 'dist/playwright-browsers').Path
node node_modules/@playwright/test/cli.js test tests/browser/import-pptx --reporter=list --output=dist/import-pptx/results
```

Le sei prove vengono eseguite su Chromium, Firefox e WebKit con viewport
desktop e mobile simulata. I test coprono il convertitore, senza telefoni
fisici né valutazioni da parte di utenti.

## Confronto con PowerPoint 16.0

Su Windows ARM64 è stato creato localmente con PowerPoint, senza finestra
visibile, un file sintetico di quattro diapositive da 960 × 540 punti.
Conteneva un titolo e un sottotitolo, un elenco puntato, due forme di cui
una ruotata di 12°, un’immagine, una tabella di tre righe per due colonne,
note e una diapositiva nascosta. La conversione in Chromium ha prodotto
tre pagine. PDF.js ha letto i titoli, le tre voci dell’elenco e tutte le
sei celle. Non ha restituito le note o il titolo della slide nascosta.

Sono state confrontate le immagini PNG esportate da PowerPoint con le
pagine renderizzate da PDF.js alla stessa risoluzione di 960 × 540 pixel.
Nelle zone dei due titoli si è misurato il rettangolo dei pixel con tutti
e tre i canali RGB sotto 170.

| Titolo | PowerPoint, larghezza × altezza in px | PDF in Chromium, px |
| --- | ---: | ---: |
| Analisi del trimestre | 478 × 40 | 477 × 43 |
| Attivita e priorita | 286 × 37 | 293 × 41 |

Gli otto pixel campionati fra sfondo, forme, immagine e tre righe della
tabella coincidevano nei tre canali RGB. Restano visibili differenze nei
caratteri e nello spessore dei bordi. Questi dati riguardano il solo
campione locale, con i font disponibili su quella macchina.

### Verifica dei grafici nella 2.9

Su un secondo campione sintetico sono stati inseriti quattro grafici
DrawingML in una presentazione creata con PowerPoint. PowerPoint 16.0
ha riconosciuto i quattro grafici, esportato le diapositive in PNG
e salvato una nuova copia PPTX. La conversione di questa copia in Chromium
ha prodotto quattro pagine da 960 × 540 punti. PDF.js ha letto i quattro
titoli e le categorie. Ha contato rispettivamente 15, 12, 12 e 8 operatori
`constructPath` e zero immagini nelle quattro pagine.

Le immagini esportate da PowerPoint e le pagine del PDF sono state
confrontate a 960 × 540 pixel. Per ciascun colore delle serie sono stati
contati i pixel con scarto inferiore a 8 per canale RGB nell’area del
grafico, escludendo la legenda.

| Misura | PowerPoint | PdfDelta |
| --- | ---: | ---: |
| Altezza massima della colonna blu | 142 px | 132 px |
| Lunghezza massima della barra blu orizzontale | 474 px | 483 px |
| Aree relative dei tre spicchi | 25,0%, 50,1%, 24,9% | 25,0%, 50,1%, 24,9% |

La linea si interrompe al terzo punto in entrambe le versioni. Cambiano
la scala degli assi, i marcatori, lo spessore dei tratti e la posizione
della legenda. I risultati riguardano il campione sintetico locale.
