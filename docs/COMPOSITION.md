# Risorse condivise durante l’esportazione

Un PDF di prova di 17 pagine passa da **1.040.921 a 126.492 byte** (−87,8%).
Il documento contiene due immagini diverse, ciascuna riutilizzata su più
pagine. Il risultato dipende da quanto le pagine condividono. Il guadagno
può essere minimo per scansioni con un’immagine diversa su ogni pagina.

## Caso riproducibile

Il [test](../tests/browser/composition.spec.mjs) crea due PDF di otto pagine
da 63.610 byte ciascuno, con un’immagine rossa nel primo e blu nel secondo.
Nell’interfaccia sposta l’ultima pagina di A dopo la prima di B, la duplica
e ruota la copia. L’originale resta a 90° e la copia passa a 180°.

| Misura | Ciclo di `490235a` riprodotto in Node | Download dal workspace |
| --- | ---: | ---: |
| Pagine | 17 | 17 |
| Oggetti immagine | 17 | 2 |
| Byte | 1.040.921 | 126.491–126.492 |

Il controllo usa la stessa libreria locale e lo stesso ordine finale.
Chiama `copyPages` separatamente per ogni pagina, come nella versione
precedente. Il nuovo [codice](../workspace.mjs) conserva un
`PDFObjectCopier` per documento sorgente durante l’esportazione. La mappa
dei riferimenti permette di riusare i dati dell’immagine anche quando le
pagine sono intervallate. Ogni pagina mantiene un proprio dizionario.
Le risorse uguali provenienti da documenti diversi rimangono distinte.

Il test riapre il download in PDF.js, verifica testo e rotazione di ogni
pagina e controlla il colore centrale dopo il rendering. Controlla inoltre
che, dopo aver annullato una copia di 90 pagine durante la preparazione,
sia possibile scaricare nuovamente tutte le pagine con le modifiche
intatte. L’annullamento è cooperativo. Il browser riprende il controllo
dopo la prima pagina e poi ogni dieci. La copia sincrona di una singola
pagina complessa può ancora richiedere un’attesa.

## Esecuzione locale

Con le dipendenze del progetto e i browser Playwright installati in `dist`,
da PowerShell nella radice del progetto si può eseguire il comando seguente.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = (Resolve-Path 'dist/playwright-browsers').Path
node node_modules/@playwright/test/cli.js test tests/browser/composition.spec.mjs --reporter=list --output=dist/composition-results
```

Eseguiti 12 test su 12 con esito positivo su Windows ARM64, Chromium,
Firefox e WebKit, ciascuno in modalità desktop e con viewport mobile
simulata. La dimensione in byte può variare con i metadati generati.
La soglia del test richiede meno di un quarto dei byte del controllo per
questo specifico campione.
