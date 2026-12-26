# Scanner PDF · Prova locale con venti foto

[Lo script](../scripts/stress-scanner.mjs) apre lo scanner dalla home, importa venti JPEG e salva `Scansione.pdf`. Riapre il file scaricato con PDF.js e controlla tutte le pagine. La prova usa il codice dell'app servito su loopback, blocca le richieste a origini esterne e disattiva il service worker.

## Riproduzione

Servono le dipendenze del progetto e i browser Playwright installati. Il comando usa `dist/playwright-browsers` o il valore di `PLAYWRIGHT_BROWSERS_PATH`. Una volta installati i prerequisiti la prova può funzionare senza connessione.

```sh
npm run stress:scanner
npm run stress:scanner -- --fallback
npm run stress:scanner -- --mixed --desktop --cancel
npm run stress:scanner -- --webkit
```

Ogni esecuzione crea una cartella separata sotto `dist/stress-scanner/`, esclusa da Git. Conserva i venti JPEG sintetici, il PDF e `result.json` con opzioni, versioni, dimensioni, tempi, identificativi letti e campioni di memoria quando disponibili. Prevedere circa 85 MiB di spazio per la prova standard. Il comando termina con errore se il documento manca, se le pagine sono in ordine errato o se si verificano errori JavaScript.

## Campioni e controlli

- Lo script genera le venti immagini in un'istanza separata di Chromium e la chiude prima della misura. Ogni immagine contiene carta chiara su fondo scuro, testo, inclinazioni tra −4,5° e +4,5° e rumore ripetibile. Il lotto standard usa 3000 × 4000 pixel e qualità JPEG 0,95. `--mixed` usa qualità 0,92 con dieci foto a 3000 × 4000, cinque a 1920 × 2560 e cinque a 1440 × 1920.
- Playwright seleziona i percorsi dei file dal disco. Lo script controlla l'ordine dei nomi nelle miniature e richiede un solo download. Mantiene le impostazioni iniziali di ritaglio, colore e formato.
- Sei riquadri chiari o scuri al centro del foglio codificano il numero di pagina. Dal PDF rasterizzato a scala 0,6 lo script legge il valore medio del canale rosso su sei zone da 5 × 5 pixel. Sotto 120 assegna il bit 1. Sottrae 32 dal numero ricostruito e confronta l'intera sequenza con quella attesa. Il controllo segnala anche fogli vuoti, duplicati o mancanti.
- `--cancel` interrompe il primo caricamento dopo almeno due foto e verifica che la coda resti vuota. Ricarica le immagini, sposta il foglio 20 nella posizione 19, interrompe una prima esportazione e verifica che la coda conservi il nuovo ordine senza download. Riprova e richiede i codici da 1 a 18 seguiti da 20 e 19.
- `--fallback` rende indisponibile `createImageBitmap` nella sola scheda di prova durante la scansione. Attiva il percorso compatibile con `Image.decode()` di [scanner-files.mjs](../scanner-files.mjs). Ripristina la funzione prima della lettura del PDF.

## Come leggere le misure

L'importazione parte dalla selezione automatica dei file e termina con la verifica della coda. L'esportazione include il clic e il salvataggio su disco. Il totale va dalla selezione al PDF salvato, esclude preparazione dei JPEG e verifica del documento. In modalità `--cancel` il totale parte dalla seconda importazione e include il riordino e il tentativo di esportazione interrotto. Si tratta di tempi automatici arrotondati singolarmente al millisecondo.

Su Chromium lo script campiona l'heap JavaScript e i buffer tramite CDP ogni 230 ms circa. Su Windows legge anche `PrivateMemorySize64` e `WorkingSet64` dei processi di rendering associati a quell'istanza. Il campionatore PowerShell attende 180 ms tra letture e confronta gli identificativi dei processi all'inizio e alla fine. Il working set include anche pagine condivise. I due valori descrivono grandezze diverse e non vanno sommati. Picchi più brevi dell'intervallo possono sfuggire.

Prima di importare e subito dopo aver chiuso il dialogo lo script richiede al browser la raccolta dei rifiuti JavaScript. L'osservazione prosegue per 1,8 secondi dopo la chiusura, estendibili a 45 con `--observe`. Il monitoraggio si conclude prima di rasterizzare il PDF di verifica. Per WebKit la prova registra tempi e file senza raccogliere memoria.

## Risultati locali · versione 2.8.0

Windows, Chromium 153.0.8010.12 e WebKit 26.6. Il profilo mobile Playwright è `iPhone 13` con viewport 390 × 664 e tocco simulato. Il desktop usa 1366 × 800. Una sola esecuzione per configurazione su una macchina condivisa con altre suite di prova. I tempi dipendono anche dal carico concorrente.

| Prova | JPEG in byte | PDF in byte | Importazione | Esportazione | Totale | Pagine nell’ordine atteso |
|---|---:|---:|---:|---:|---:|---:|
| Chromium mobile, 20 × 12 MP | 78.480.839 | 6.973.057 | 5,373 s | 19,686 s | 25,058 s | 20/20 |
| Chromium mobile, 20 × 12 MP, `--fallback` | 78.480.839 | 7.488.566 | 8,125 s | 18,705 s | 26,830 s | 20/20 |
| Chromium desktop, misto, annullamenti | 35.803.700 | 7.046.922 | 4,197 s | 16,249 s | 22,847 s | 20/20 |
| WebKit mobile, 20 × 12 MP | 78.480.839 | 8.339.477 | 13,865 s | 32,884 s | 46,748 s | 20/20 |

Sul desktop entrambi gli annullamenti sono avvenuti alla terza foto. Dal comando automatico alla scomparsa dell'indicatore sono passati 180 ms durante l'importazione e 241 ms durante l'esportazione. La prima interruzione ha lasciato la coda vuota. La seconda ha mantenuto le venti pagine riordinate senza download parziale. Nel PDF salvato al tentativo successivo i codici finali erano 18, 20, 19.

### Memoria del processo di rendering in Chromium

Le venti impronte SHA-256 dei JPEG da 12 megapixel coincidono tra le due prove Chromium mobile. I processi osservati sono rimasti gli stessi per tutta la durata di ciascuna esecuzione.

| Percorso | Privata iniziale | Massimo privato | Privata alla fine | Massimo working set | Working set alla fine |
|---|---:|---:|---:|---:|---:|
| Standard | 77,18 MiB | 211,82 MiB | 102,72 MiB | 338,95 MiB | 222,57 MiB |
| Compatibilità con `--fallback` | 81,00 MiB | 441,18 MiB | 304,27 MiB | 1.101,41 MiB | 912,39 MiB |

Il percorso standard usa `createImageBitmap` quando disponibile e rilascia la bitmap dopo il disegno su canvas. In questa prova la memoria privata massima osservata è stata inferiore di 229,36 MiB. Entrambi i percorsi hanno restituito venti pagine nell'ordine previsto. L'ultimo campione è stato preso entro i primi 1,8 secondi dopo la chiusura. I valori residui non bastano a dimostrare la presenza o l'assenza di una perdita di memoria.

## Limiti

L'esecuzione usa browser headless su un computer, con viewport e tocco simulati nel profilo mobile. Non misura la memoria disponibile su un telefono né stabilisce quanti scatti regga un dispositivo reale. Formati, colori, rumore, illuminazione, sfondo, orientamento EXIF e peso delle foto reali possono variare. I codici confermano presenza e ordine, senza certificare la leggibilità del testo o la precisione degli angoli. Per quest'ultima verifica vedere [prove del motore](SCANNER-ENGINE.md) ed [esempi dello scanner](SCANNER-DEMO.md).
