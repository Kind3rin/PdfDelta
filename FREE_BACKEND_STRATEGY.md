# PdfDelta · Architettura gratuita e locale

PdfDelta 3.0 funziona come sito statico. Per usare gli strumenti bastano
il browser e i file scelti dalla persona. Non occorrono registrazione,
identificativi utente, chiavi API o un database.

## Dove sono i dati

| Dati | Dove si trovano | Durata |
| --- | --- | --- |
| PDF, immagini, firme, risultati OCR e anteprime | Memoria della pagina | Fino alla rimozione o alla fine della sessione |
| Tema, preferiti, vista del catalogo e modelli di automazione | Memoria della singola scheda | Fino alla ricarica o alla chiusura |
| PDF, archivi e modelli JSON esportati | Destinazione scelta per il download | Gestita dalla persona |
| Codice, stili, font e risorse OCR | Cache dell’app sul dispositivo | Dipende dalla versione e dal browser |

Il servizio di hosting riceve le richieste delle risorse statiche.
La conversione dei documenti, la firma e il riconoscimento del testo
avvengono sul dispositivo. I file e le preferenze non vengono sincronizzati.

## Distribuzione

La build pubblica solo il contenuto di `dist/site`. La stessa distribuzione
può essere servita da GitHub Pages, Vercel o Cloudflare Pages. Le librerie
del prodotto e i caratteri sono inclusi nella distribuzione. L’OCR carica
il motore e le lingue necessarie dalla stessa origine.

Per valutare una nuova funzione verificare il costo, il comportamento
senza rete e quali dati conserva. I limiti dei servizi gratuiti non
autorizzano l’attivazione di piani a pagamento.

[Regole di costo](ZERO_COST_POLICY.md) · [File e privacy](privacy.html)
