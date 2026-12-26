# Da Excel a PDF · PdfDelta 2.6.0

Apri **Office in PDF** e scegli un file `.xlsx`, oppure prova
[l’esempio Excel](https://pdfdelta.vercel.app/?demo=xlsx). Il browser prepara una copia
con testo selezionabile. Usa **Pagina Excel** per scegliere fra orientamento
automatico, verticale e orizzontale. Prima di scaricare il PDF o aprirlo nel
workspace, controlla l’anteprima e gli avvisi del singolo file.

**Controlla formule e aree di stampa.** Il PDF può includere celle visibili
fuori dall’area di stampa definita in Excel. Le formule mostrano i risultati
memorizzati al salvataggio, anche se obsoleti. Se manca il risultato compare
“Non calcolato”. Per aggiornare i risultati, ricalcola e salva il foglio in
un’applicazione di fiducia prima della conversione.

## Come viene composto il PDF

- [Il lettore locale](../office-package.mjs) apre solo le parti necessarie
  del pacchetto. Il [convertitore](../import-xlsx.mjs) legge i fogli
  nell’ordine della cartella di lavoro. Salta fogli nascosti o vuoti,
  righe e colonne nascoste, righe senza valori e colonne prive di contenuto
  al di fuori delle celle unite. Non esegue formule e non scarica risorse esterne.
- Stringhe condivise, testo in linea, valori logici, numeri e date diventano
  testo PDF. I formati supportati comprendono separatori italiani, decimali,
  percentuali, valuta esplicita, zeri iniziali e date con base 1900 o 1904.
  Se un formato numerico richiede un’interpretazione non disponibile, il
  convertitore può usare il valore memorizzato e mostrare un avviso.
- I caratteri standard PDF approssimano le famiglie del foglio originale.
  La conversione mantiene quando possibile corpo, grassetto, corsivo,
  sottolineatura, colori, sfondi pieni, bordi e allineamenti principali.
  Il testo lungo va a capo. L’altezza cresce in base al contenuto e le
  celle unite possono estendersi su più righe o colonne visibili.
- Ogni foglio inizia su una nuova pagina A4. In automatico si usa il
  formato orizzontale se la larghezza stimata supera lo spazio fra i margini
  laterali della pagina verticale. Le tabelle troppo larghe vengono
  suddivise in gruppi di colonne numerati. Se una cella unita attraversa
  due gruppi, il contenuto compare nel primo con un avviso.
- Le intestazioni si individuano tramite filtro automatico, riquadri
  bloccati o caratteristiche delle prime righe. Quando c’è spazio, una
  singola riga di intestazione viene ripetuta sulle pagine successive.
  Le righe unite verticalmente rimangono insieme. Se il gruppo è più alto
  della pagina la conversione si ferma e indica come intervenire.

Il risultato segue l’impaginazione di PdfDelta. Grafici, immagini, disegni
e note non sono inclusi. I collegamenti restano testo semplice. Esistono
limiti anche per formattazione condizionale, stili di tabella, testo
ruotato, caratteri non latini, formati contabili e personalizzati,
interruzioni di pagina e spazi lasciati intenzionalmente vuoti.

### Limiti per file

L’importazione accetta al massimo 25 MiB e 64 MiB espansi, con 10 MiB per
singola parte XML. Il [coordinatore](../office-import.mjs) limita il PDF a
500 pagine e 100 MiB. Per i fogli di calcolo valgono anche 500 fogli
visibili, 512 colonne usate per foglio, 200.000 celle lette, 300.000
posizioni nella griglia complessiva e 4 milioni di caratteri di contenuto.
I limiti condivisi del pacchetto XML possono intervenire prima.

## Verifiche locali del 26 dicembre 2026

Per eseguire i [test di importazione](../tests/browser/import-xlsx.spec.mjs)
con i browser Playwright installati usare il comando seguente.

```sh
npm run test:browsers -- tests/browser/import-xlsx.spec.mjs --output=dist/import-xlsx26 --reporter=list
```

Le 18 prove su Chromium, Firefox e WebKit con viewport desktop e mobile
hanno riaperto i PDF tramite PDF.js. Verificano testo, posizione, colori
campione, celle nascoste, formule memorizzate o mancanti, data con base 1904,
più fogli e gruppi di colonne. Una prova usa un XLSX generato dal percorso
inverso di PdfDelta. Con Chromium a 390 e 1440 pixel di larghezza,
il download dall’esempio dopo il cambio di orientamento ha prodotto
un PDF di 842 × 595 punti con totale di 4.990,00 €.

È stato controllato anche un XLSX sintetico generato con Microsoft Excel
per Windows in una sessione locale senza interfaccia. I due fogli con
riepilogo e 78 righe di articoli hanno prodotto quattro pagine. Il controllo
ha confermato il totale di 84.499,46 €, la data 29/02/2024, lo sconto
12,25%, l’importo di 1.083,33 € e l’ultimo codice 00080. I valori nella
riga e nella colonna nascoste erano assenti. L’ispezione del rendering ha
verificato il titolo unito, lo sfondo blu e la descrizione su due righe.

Le prove usano solo dati sintetici. Restano da verificare telefoni fisici e
cartelle di lavoro reali con impaginazioni complesse.
