# Verifica degli output

82/82 strumenti attivi con almeno un caso sintetico riuscito per strumento.
Generato da verify-local.js e scripts/report-output-verification.mjs.

I PDF sono riaperti con pdf-lib e PDF.js, verificati nel numero di pagine e renderizzati.
Per il PDF cifrato viene usato PDF.js sia senza password sia con quella generata per la prova.
Controlli mirati verificano ordine/estrazione pagine, testo della firma e dei moduli,
metadati, annotazioni, allegati e suddivisioni ZIP. L'export finale senza modifiche
alle pagine è verificato anche byte per byte dalla suite workspace.

Per DOCX, XLSX e PPTX la suite controlla il CRC dell’archivio, legge le parti XML
e verifica che le relazioni puntino a file interni. Il caso Excel usa tutte le righe.
Word e PowerPoint usano il layout con testo modificabile. L’apertura nelle applicazioni
Office richiede una verifica separata.

Questa è copertura del caso di successo, non di ogni opzione o documento possibile.
I controlli su CSV, TXT e HTML coprono le proprietà di base. La suite degli strumenti gira in Chrome desktop. Il workspace dispone
anche di prove responsive ed editor mobile, ma queste non sostituiscono la prova
manuale di ciascuno strumento su telefono e altri browser.

| Strumento | Formato | Evidenza |
| --- | --- | --- |
| Unisci PDF | PDF | 2 pagine riaperte e renderizzate |
| Unisci PDF+immagini | PDF | 3 pagine riaperte e renderizzate |
| Intercala PDF | PDF | 2 pagine riaperte e renderizzate |
| Dividi PDF | ZIP | 3 file interni riaperti con CRC valido |
| Dividi per range | ZIP | 2 file interni riaperti con CRC valido |
| Separa pari/dispari | ZIP | 2 file interni riaperti con CRC valido |
| Estrai pagine | PDF | 2 pagine riaperte e renderizzate |
| Rimuovi pagine | PDF | 2 pagine riaperte e renderizzate |
| Riordina pagine | PDF | 3 pagine riaperte e renderizzate |
| Ruota PDF | PDF | 3 pagine riaperte e renderizzate |
| Inverti pagine | PDF | 3 pagine riaperte e renderizzate |
| Duplica pagine | PDF | 2 pagine riaperte e renderizzate |
| Ottimizza leggero | PDF | 1 pagina riaperta e renderizzata |
| Comprimi PDF | PDF | 1 pagina riaperta e renderizzata |
| Migliora scansione | PDF | 1 pagina riaperta e renderizzata |
| Scanner PDF | PDF | Due foto raddrizzate, controllo di carta, inchiostro, colore e proporzioni |
| JPG/PNG in PDF | PDF | 1 pagina riaperta e renderizzata |
| TXT in PDF | PDF | 1 pagina riaperta e renderizzata |
| Crea PDF vuoto | PDF | 1 pagina riaperta e renderizzata |
| PDF in testo | TXT | Contenuto testuale non vuoto |
| PDF in Markdown | MD | Contenuto testuale non vuoto |
| PDF in Word | DOCX | Testo modificabile e sfondo decodificato a 600 × 400 |
| PDF in Excel | XLSX | Testo nella cella A1 verificato, nessuna formula inattesa |
| PDF in PowerPoint | PPTX | Testo modificabile e sfondo decodificato a 600 × 400 |
| PDF in PNG | ZIP | 1 file interno riaperto con CRC valido |
| PDF in JPG | ZIP | 1 file interno riaperto con CRC valido |
| PDF in WebP | ZIP | 1 file interno riaperto con CRC valido |
| PDF in social | ZIP | 1 file interno riaperto con CRC valido |
| PDF in JPG lungo | JPG | Immagine decodificata a 300 × 636 |
| Scheda anteprime | PDF | 1 pagina riaperta e renderizzata |
| Office in PDF | PDF | 1 pagina riaperta e renderizzata |
| Filigrana | PDF | 1 pagina riaperta e renderizzata |
| Logo/immagine | PDF | 1 pagina riaperta e renderizzata |
| Numeri pagina | PDF | 3 pagine riaperte e renderizzate |
| Compila e firma | PDF | 1 pagina riaperta e renderizzata |
| Timbra nome file | PDF | 1 pagina riaperta e renderizzata |
| Copertina PDF | PDF | 2 pagine riaperte e renderizzate |
| Header/Footer | PDF | 1 pagina riaperta e renderizzata |
| Carta intestata | PDF | 1 pagina riaperta e renderizzata |
| Bates numbering | PDF | 1 pagina riaperta e renderizzata |
| Firma testuale | PDF | 1 pagina riaperta e renderizzata |
| N-up stampa | PDF | 2 pagine riaperte e renderizzate |
| Booklet stampa | PDF | 2 pagine riaperte e renderizzate |
| Poster multipagina | PDF | 4 pagine riaperte e renderizzate |
| QR su PDF | PDF | 1 pagina riaperta e renderizzata |
| Aggiungi margini | PDF | 1 pagina riaperta e renderizzata |
| Margine stampabile | PDF | 1 pagina riaperta e renderizzata |
| Segni di taglio | PDF | 1 pagina riaperta e renderizzata |
| Aggiungi pagine vuote | PDF | 2 pagine riaperte e renderizzate |
| Ritaglia margini | PDF | 1 pagina riaperta e renderizzata |
| Auto ritaglia bianco | PDF | 1 pagina riaperta e renderizzata |
| Normalizza formato | PDF | 1 pagina riaperta e renderizzata |
| Appiattisci moduli | PDF | 1 pagina riaperta e renderizzata |
| Leggi metadati | TXT | Contenuto testuale non vuoto |
| Scrivi metadati | PDF | 1 pagina riaperta e renderizzata |
| Pulisci metadati | PDF | 1 pagina riaperta e renderizzata |
| Rimuovi annotazioni | PDF | 1 pagina riaperta e renderizzata |
| Pulisci azioni | PDF | 1 pagina riaperta e renderizzata |
| Report allegati | TXT | Contenuto testuale non vuoto |
| Rimuovi allegati | PDF | 1 pagina riaperta e renderizzata |
| Allega file a PDF | PDF | 1 pagina riaperta e renderizzata |
| Sanitizza raster | PDF | 1 pagina riaperta e renderizzata |
| Scala di grigi | PDF | 1 pagina riaperta e renderizzata |
| Proteggi PDF | PDF | Password richiesta e 3 pagine riaperte in ordine con la password corretta |
| Oscura dati | PDF | 3 pagine riaperte e renderizzate |
| Automazioni | PDF | 3 pagine riaperte e renderizzate |
| Confronta testo | HTML | Contenuto testuale non vuoto |
| Confronta PDF | HTML | Contenuto testuale non vuoto |
| Accessibilità di base | TXT | Contenuto testuale non vuoto |
| Conta parole | CSV | Contenuto testuale non vuoto |
| Report documento | CSV | Contenuto testuale non vuoto |
| Report coda | CSV | Contenuto testuale non vuoto |
| Estrai per testo | PDF | 1 pagina riaperta e renderizzata |
| Rimuovi per testo | PDF | 1 pagina riaperta e renderizzata |
| Dividi per testo | ZIP | 2 file interni riaperti con CRC valido |
| Rimuovi pagine bianche | PDF | 3 pagine riaperte e renderizzate |
| Dividi su pagine bianche | ZIP | 3 file interni riaperti con CRC valido |
| Separa orientamento | ZIP | 2 file interni riaperti con CRC valido |
| Report formati pagina | CSV | Contenuto testuale non vuoto |
| Separa per formato | ZIP | 2 file interni riaperti con CRC valido |
| Rimuovi duplicati | PDF | 1 pagina riaperta e renderizzata |
| Riconosci testo | PDF | 1 pagina riaperta e renderizzata |
