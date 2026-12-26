# Quanti documenti si possono elaborare gratis?

**PdfDelta 2.7.0 · 26 dicembre 2026**. Quattro prove riproducibili senza account
misurano l’unione di PDF, la compressione per la posta, la conversione di file
Office e la protezione con password. I file di prova vengono generati localmente.

| Operazione in una volta | PdfDelta, prova completata | iLovePDF Basic, limite pubblicato |
| --- | --- | --- |
| Unire PDF | 30 PDF in ordine in un unico download | 25 file |
| Comprimere PDF | 50 PDF compressi singolarmente in uno ZIP | 2 file |
| Da Office a PDF | 10 documenti misti in uno ZIP, poi un PDF unito | 1 file |
| Proteggere PDF | 10 documenti protetti con la stessa password in uno ZIP | 2 file |
| Salvare una sequenza | Modelli locali personalizzabili, con importazione ed esportazione JSON | Workflows esclusi dal piano Basic |

I valori per iLovePDF provengono dalle sezioni sulle dimensioni dei lotti e
sulle funzioni incluse della [tabella ufficiale dei piani](https://www.ilovepdf.com/pricing).
I valori di PdfDelta descrivono i lotti verificati. L'unione è soggetta ai
limiti della sessione di 1.000 pagine e 200 MiB complessivi, con un massimo
di 100 MiB per file. Le automazioni accettano fino a 50 file alla volta,
con limiti di 200 MiB sugli ingressi e sui risultati. La memoria disponibile
sul dispositivo può ridurre la capacità effettiva.

## Una sola inizializzazione per 50 documenti

La [prova sulle automazioni](scripts/benchmark-free.mjs) conta i worker di PDF.js avviati prima del download dello ZIP. Nella 2.10.0 ogni file con immagini poteva richiedere un altro download del lettore se la cache era disabilitata. La 2.10.1 avvia un solo worker per lotto e distrugge il singolo documento PDF.js al termine della sua elaborazione. Le riaperture indipendenti per verificare lo ZIP avvengono dopo il conteggio.

| Chromium su Windows, 50 file | 2.10.0 | 2.10.1 |
|---|---:|---:|
| Avvii del lettore | 50 | 1 |
| Desktop | 14,05 s | 8,06 s |
| Pixel 7 simulato | 13,52 s | 6,50 s |
| Dimensione dello ZIP | 3.164.044 byte | 3.164.044 byte |

Un’esecuzione per versione e profilo, con browser già aperto, service worker bloccato e richieste intercettate da Playwright. La prova locale usa il pacchetto della 2.10.0 e i sorgenti della 2.10.1. Il tempo va dall’inserimento dei file alla lettura dello ZIP e risente del carico sul PC. Sono stati verificati CRC, nomi, testo, presenza delle immagini e rimozione dei metadati in ciascuna copia. Le misure riguardano il campione sintetico di 14.993.342 byte in ingresso.

## Come ripetere la prova

```sh
npm ci
npm run test:browsers:install -- chromium
npm run benchmark:free
npm run benchmark:office
npm run test:browsers -- protect-export.spec.mjs --project=chromium-mobile
```

### Protezione di più PDF nella versione 2.7.0

Il [test](tests/browser/protect-export.spec.mjs) crea dieci schede, ruota la prima
e verifica il CRC dello ZIP. Per ogni PDF controlla che serva la password, poi
verifica testo e rotazione con quella appena scelta. Infine unisce le dieci pagine
e le verifica con una seconda password. Il limite locale del lotto è 100 MiB.
I nomi dei file restano visibili. Il confronto riguarda la quantità per operazione.
Usa password distinte se i documenti sono destinati a persone diverse.

### Conversione Office nella versione 2.6.0

[La prova](scripts/benchmark-office.mjs) genera quattro DOCX, tre XLSX e tre PPTX
con titoli distinti. Cronometra dalla selezione alla lettura dello ZIP, con
la pagina già aperta. Verifica CRC, ordine, nomi, testo e numero di pagine
per file. Poi riapre il PDF unito e confronta testo e dimensioni delle
tredici pagine con le copie singole. Il browser ammette solo richieste GET
allo stesso sito durante la prova.

Su Windows, con Chromium 153.0.8010.12, lo ZIP ha richiesto 4,392 s su
desktop e 4,001 s simulando un Pixel 7 sullo stesso PC. È una misura per
profilo durante altre verifiche. La prova non include telefoni fisici.
La coda accetta fino a 25 MiB per documento e 100 MiB complessivi.
La [fedeltà della conversione](docs/OFFICE.md) varia con i contenuti.

### Unione e compressione misurate nella versione 2.1

[Lo script](scripts/benchmark-free.mjs) crea 50 file da una pagina con un
identificativo distinto, titolo, autore e lo stesso PNG sintetico di 600 × 400 px.
Apre l'app locale, consente solo richieste GET alla stessa origine e usa i
comandi visibili. Riapre i download con PDF.js, verifica ordine e testo e
campiona un pixel colorato nell'immagine di ogni pagina. Per lo ZIP controlla
anche CRC, nomi, riduzione di ogni file e assenza di titolo e autore con pdf-lib.

| Esecuzione Chromium 153.0.8010.12 | Unione di 30 file | Pulizia metadati e compressione di 50 file |
| --- | ---: | ---: |
| Desktop 1440 × 1000 | 3,215 s | 12,982 s |
| Pixel 7 simulato sullo stesso PC | 2,821 s | 13,418 s |

Tempi di una singola esecuzione per profilo su Windows, NVIDIA RTX Spark N1X.
Partono dalla selezione dei file e terminano con la lettura del download,
a pagina già aperta. Altre prove giravano in parallelo. Le verifiche successive
dei contenuti sono escluse. Le 30 anteprime condividono un solo worker PDF.js.

Il modello *Invio via email* ha ridotto il totale da **14.993.342** a
**3.157.122 byte**. Lo ZIP pesa 3.164.044 byte. Il rumore del PNG è
particolarmente comprimibile con perdita. Un PDF già ottimizzato può mantenere
le stesse dimensioni. Il controllo dei pixel rileva un'immagine mancante,
senza misurarne la qualità percepita.

## Dove il confronto resta aperto

- [Smallpdf](https://smallpdf.com/pricing) indica download limitati nel piano gratuito. PdfDelta non applica quote giornaliere.
- [PDF24](https://tools.pdf24.org/en/) offre elaborazione sul server per il web e un programma installabile per l'uso offline. PdfDelta elabora i file nel browser, anche senza rete dopo il caricamento delle risorse necessarie.
- [BentoPDF](https://www.bentopdf.com/) offre uso offline, automazioni e modifica del testo esistente. Su PdfDelta l'editor permette di aggiungere testo e firme. Le correzioni OCR riguardano il livello ricercabile della scansione.

Il confronto riguarda funzioni e limiti pubblicati. Nessun PDF è stato inviato
ad altri servizi. I tempi misurati sono solo quelli di PdfDelta. Restano da
confrontare fedeltà dei layout Office, qualità di compressione, precisione su
scansioni reali, consumo di memoria e facilità d'uso su telefoni fisici.
Il [piano](PIANO.md) descrive la prova con persone alla prima esperienza.
