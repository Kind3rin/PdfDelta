# Quanti documenti si possono elaborare gratis?

**PdfDelta 2.1 · 26 dicembre 2026**. Unire 30 documenti e preparare
50 allegati separati per la posta sono due casi riproducibili senza account.
I file di prova vengono generati localmente.

| Operazione in una volta | PdfDelta, prova completata | iLovePDF Basic, limite pubblicato |
| --- | --- | --- |
| Unire PDF | 30 PDF in ordine in un unico download | 25 file |
| Comprimere PDF | 50 PDF compressi singolarmente in uno ZIP | 2 file |
| Salvare una sequenza | Modelli locali personalizzabili, con importazione ed esportazione JSON | Workflows esclusi dal piano Basic |

I valori per iLovePDF provengono dalle sezioni sulle dimensioni dei lotti e
sulle funzioni incluse della [tabella ufficiale dei piani](https://www.ilovepdf.com/pricing).
I valori di PdfDelta descrivono i lotti verificati. L'unione è soggetta ai
limiti della sessione di 1.000 pagine e 200 MiB complessivi, con un massimo
di 100 MiB per file. Le automazioni accettano fino a 50 file alla volta,
con limiti di 200 MiB sugli ingressi e sui risultati. La memoria disponibile
sul dispositivo può ridurre la capacità effettiva.

## Come ripetere la prova

```sh
npm ci
npm run test:browsers:install -- chromium
npm run benchmark:free
```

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
