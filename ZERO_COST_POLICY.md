# PdfDelta - Zero cost policy

## Regola principale

Il progetto deve poter vivere a costo assoluto `0`.

## Hosting approvato

- GitHub Pages.
- Cloudflare Pages Free.
- Vercel Hobby, hosting statico collegato a GitHub (autorizzato dall'utente).
- Sottodominio gratuito `*.github.io`.
- Sottodominio gratuito `*.pages.dev`.
- Sito statico puro.

## Vietato

- Workers Paid.
- Pages Functions o Workers se diventano necessari per funzioni PDF core.
- R2, D1, KV, Stream, Images, Argo, Load Balancing, Queues.
- API AI o OCR cloud.
- API di conversione Office.
- Database a pagamento o contenenti documenti utente.
- Storage file.
- Dominio custom finche l'obiettivo e zero euro.

## Consentito

- Supabase Free facoltativo per autenticazione, tema e strumenti preferiti (autorizzato il 5 settembre 2026). Nessun PDF, firma o nome di documento nel database. Nessun upgrade automatico a piani a pagamento.

- HTML/CSS/JS statico.
- Librerie open source caricate dal browser.
- Librerie frontend vendorizzate come asset statici locali.
- Elaborazione file locale nel browser.
- Backend opzionale solo per feature non critiche e con limite free duro.
- ADS futuri se non richiedono spesa e non bloccano funzioni.

## Policy prodotto

Le funzioni che dipendono da servizi a pagamento restano fuori dal catalogo attivo.
Sono ammessi motori WebAssembly e modelli locali con licenze compatibili, distribuiti come risorse statiche. Per l’OCR l’app scarica solo il motore e le lingue richieste. I documenti e i testi riconosciuti restano nel browser.

Feature privacy-heavy consentite devono girare nel browser. Esempio: la sanitizzazione raster usa rendering locale PDF.js e ricostruzione locale pdf-lib, senza upload o compute server.

## Deploy Cloudflare Pages

- Build command: vuoto.
- Output directory: `/`.
- Functions: non usare.
- Environment variables: nessuna.
- Custom domain: non necessario.

## Backend opzionale

Vedi `FREE_BACKEND_STRATEGY.md`. Nessun PDF utente deve passare da backend free.
