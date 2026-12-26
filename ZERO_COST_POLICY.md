# PdfDelta · Regole di costo

Il progetto deve restare utilizzabile a costo zero. Le funzionalità
disponibili non richiedono account, registrazione, abbonamenti o crediti.

## Distribuzione consentita

- Sito statico su GitHub Pages, Cloudflare Pages Free o Vercel Hobby.
- Sottodominio gratuito fornito dall’hosting.
- Risorse statiche locali, comprese librerie open source e modelli OCR
  con licenze compatibili.
- Elaborazione nel browser anche tramite worker e WebAssembly.

La build si esegue con `npm run build` e produce `dist/site`. Il sito
funziona senza variabili d’ambiente o credenziali utente. Per i controlli
locali usare `npm test` e `node audit-zero-cost.js`.

## Limiti

- Nessun backend di autenticazione, identificativo utente, database
  di preferenze o sincronizzazione fra dispositivi.
- Nessun invio di documenti a servizi remoti per conversione, OCR,
  riparazione, firma o archiviazione.
- Nessuna persistenza automatica di documenti, preferenze o modelli.
  I download scelti dalla persona restano sul dispositivo.
- Nessun servizio, dominio o passaggio di piano a pagamento senza
  autorizzazione esplicita.

La cache offline conserva le risorse dell’app. Se un browser elimina la
cache, serve una connessione per scaricarle nuovamente.

[Architettura gratuita e locale](FREE_BACKEND_STRATEGY.md)
