# Da Excel a PDF · PdfDelta 2.9.0

Apri **Office in PDF** e scegli un file `.xlsx`, oppure prova
[l’esempio Excel](https://pdfdelta.vercel.app/?demo=xlsx). Il browser prepara una copia
con testo selezionabile. Prima di scaricare il PDF o aprirlo nell’area
di lavoro, controlla le pagine e gli avvisi del singolo file.

## Quali celle entrano nel PDF

- **Area di stampa** è la scelta iniziale. Il convertitore rispetta le
  selezioni di ciascun foglio, anche se il nome dell’area è nascosto in
  Excel. Ogni area con dati inizia su una pagina nuova, nell’ordine salvato
  nel file. Le celle tra due aree distinte restano escluse. Se le aree si
  sovrappongono, i dati comuni possono comparire in entrambe.
- **Un foglio visibile senza area di stampa viene incluso per intero.**
  La selezione corrente del mouse, l’ultima cella attiva e i riquadri
  bloccati non definiscono un’area di stampa.
- **Tutte le celle visibili** ignora le aree di stampa e può quindi
  includere dati riservati. Selezionala solo dopo aver verificato il
  contenuto degli altri fogli e delle celle fuori area. I fogli, le righe
  e le colonne nascosti restano esclusi in entrambe le modalità.
- Il [lettore delle aree](../import-xlsx-print.mjs) accetta riferimenti
  diretti a celle, rettangoli, righe e colonne intere. Riconosce anche
  nomi di foglio tra apici con apostrofi o virgole. Se l’area contiene
  riferimenti interrotti, formule dinamiche come `OFFSET`, cartelle esterne
  o indicazioni contraddittorie, la conversione del file si ferma.
  Correggi l’area in Excel o scegli esplicitamente tutte le celle visibili.
  Se tutte le aree sono vuote, il convertitore segnala che manca il contenuto.

**Controlla i risultati delle formule.** Una cella inclusa può mostrare un
risultato ottenuto da dati esterni all’area di stampa. L’area limita le
celle esportate, senza oscurare parti del testo o dei valori al loro interno.
Le formule mostrano i risultati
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
  celle unite possono estendersi su più righe o colonne visibili. Il valore
  di una cella unita compare solo se la cella in alto a sinistra è inclusa.
  I dati residui nelle celle coperte restano esclusi.
- **Orientamento** consente di impostare il verso verticale o orizzontale.
  In automatico si usa quello salvato in Excel. Se manca, il convertitore
  valuta la larghezza dei dati rispetto alla pagina verticale. Per la carta
  sono disponibili i formati A2, A3, A4, A5, A6, B4 e B5 JIS, Letter, Legal,
  Tabloid e Ledger. Se il formato manca o non è riconosciuto, si usa A4.
  Le tabelle troppo larghe vengono suddivise in gruppi di colonne
  numerati. Se una cella unita attraversa
  due gruppi, il contenuto compare nel primo con un avviso.
- Le righe e le colonne indicate come titoli di stampa si ripetono,
  quando c’è spazio, sulle pagine successive della stessa area. Anche
  nei titoli si escludono le celle fuori area. Senza righe esplicite
  il convertitore cerca una riga di intestazione tramite filtro automatico,
  riquadri bloccati o caratteristiche delle prime righe.
  Le righe unite verticalmente rimangono insieme. Se il gruppo è più alto
  della pagina la conversione si ferma e indica come intervenire.

Il risultato segue l’impaginazione di PdfDelta. Grafici, immagini, disegni
e note non sono inclusi. I collegamenti restano testo semplice. Esistono
limiti anche per formattazione condizionale, stili di tabella, testo
ruotato, caratteri non latini, formati contabili e personalizzati,
interruzioni di pagina, scala di stampa, margini della stampante e spazi
lasciati intenzionalmente vuoti.

### Limiti per file

L’importazione accetta al massimo 25 MiB e 64 MiB espansi, con 10 MiB per
singola parte XML. Il [coordinatore](../office-import.mjs) limita il PDF a
500 pagine e 100 MiB. Per i fogli di calcolo valgono anche 500 fogli
visibili, 500 aree per foglio, 512 colonne usate per area, 200.000 celle
lette, 300.000 posizioni nella griglia complessiva e 4 milioni di
caratteri di contenuto. Le celle ripetute fra aree contano più volte.
Le celle unite possono occupare fino a 500.000 posizioni per foglio.
I limiti condivisi del pacchetto XML possono intervenire prima.

## Verifiche della versione 2.9

Per eseguire i [test di importazione](../tests/browser/import-xlsx.spec.mjs)
con i browser Playwright installati usare il comando seguente.

```sh
npm run test:browsers -- tests/browser/import-xlsx.spec.mjs --output=dist/import-xlsx29 --reporter=list
```

Le 42 prove su Chromium, Firefox e WebKit con viewport desktop e mobile
coprono aree disgiunte, titoli ripetuti in entrambe le direzioni, nomi
nascosti, fogli senza area, righe e colonne intere, riferimenti non validi,
orientamento e scelta esplicita di tutte le celle visibili.

Una cartella sintetica generata con Excel per Windows, in un’istanza locale
senza interfaccia, conteneva un primo foglio `veryHidden`, un foglio con
un’unica cella selezionata e il foglio `L'anno, 2026` con aree `A1:B58` e
`D7:D9`. In Chromium, Firefox e WebKit la lettura del PDF con PDF.js ha
confermato quattro pagine, il formato A3 orizzontale di 1191 × 842 punti,
due righe di intestazione ripetute e la seconda area separata.
Nessuno dei cinque marcatori fuori area era nel testo estratto. Selezionando
tutte le celle visibili sono comparse tre pagine e tutti e cinque i marcatori.
Il dato del foglio nascosto è rimasto assente in entrambi i casi.

## Verifiche precedenti della versione 2.6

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
