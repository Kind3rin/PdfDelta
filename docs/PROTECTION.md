# Proteggi PDF · PdfDelta 2.7.0

**Proteggi PDF** crea una copia che richiede una password di apertura.
Puoi [provare un documento sintetico](https://pdfdelta.vercel.app/?demo=proteggi).
Scegli una password lunga e diversa da quelle usate per altri documenti.
Conservala separatamente. PdfDelta non offre il recupero della password.

## Compatibilità dei lettori

La copia richiede un lettore compatibile con PDF AES-256. Il 26 dicembre 2026
su Windows ARM64 la proposta della demo si è riaperta con PDF.js e con PDFium
161.0.8216.0 tramite pypdfium2 5.16.0. Con PDFium abbiamo confrontato il testo e
tutti i pixel a 595 × 842 per pagina. Le tre pagine coincidono con l’originale.

Sulla stessa macchina l’API di sistema `Windows.Data.Pdf.PdfDocument` ha disegnato
l’originale di tre pagine ma ha restituito `0x80048040` per la copia protetta
con la password corretta. Questa prova riguarda la sola API indicata. Microsoft aveva già [segnalato il limite con AES-256](https://learn.microsoft.com/en-us/answers/questions/2397/aes-256-bit-encrypted-pdf-file-open-error-pdfdocum).
Se il lettore del destinatario non supporta la copia, prova ad aprirla in PdfDelta.

## Prima di condividere il risultato

- Apri la copia scaricata nel lettore del destinatario e controlla che
  richieda la password. Verifica le pagine e gli allegati importanti.
- L’originale, la cronologia della scheda e le copie già scaricate restano
  invariati. La protezione si applica al nuovo PDF. Quando modifichi una
  copia di lavoro, controlla di nuovo le opzioni al momento del download.
- Con più documenti, **Proteggi PDF** genera PDF protetti separati in uno
  ZIP. Per avere tutte le pagine in un solo PDF, scegli **PDF con password**
  nel menu di esportazione. Lo ZIP è un contenitore ordinario. I nomi e le
  dimensioni dei file al suo interno sono visibili.
- Una persona che conosce la password può leggere e copiare il contenuto.
  La cifratura non dimostra l’autenticità del documento. Per nascondere
  dati prima della condivisione usa lo strumento di oscuramento e verifica
  la copia ottenuta.

## Che cosa fa il motore

[protectPdf](../pdf-protect.mjs) riceve un `File`, la password e, se
necessari, un segnale di annullamento e un tempo massimo. Restituisce
un nuovo `File` PDF con il nome originale. Il [coordinatore del download](../protect-export.mjs)
aggiunge il suffisso `-protetto` e distingue i nomi duplicati.

1. Il validatore richiede almeno 10 punti di codice Unicode e al massimo
   127 byte UTF-8. Rifiuta caratteri di controllo, interruzioni di riga,
   sequenze Unicode non valide e password di soli spazi. Conserva gli
   spazi iniziali e finali e non applica normalizzazioni Unicode.
2. Il coordinatore richiama `assertUnsigned` sui documenti sorgente.
   Il [worker monouso](../pdf-protect-worker.mjs) controlla anche il PDF
   effettivamente da cifrare. Interrompe il lavoro se rileva una firma,
   una marca temporale o una cifratura già presente. Il controllo esamina
   dizionari diretti e indiretti. Non valida certificati o firme.
3. La copia viene prodotta nel browser dalla [build locale di qpdf
   12.3.2](../vendor/qpdf/README.md), con il normale gestore di sicurezza PDF
   e [AES a 256 bit](https://qpdf.readthedocs.io/en/stable/encryption.html).
   Il worker richiede i [parametri di cifratura di qpdf](https://qpdf.readthedocs.io/en/stable/cli.html#encryption)
   con password di apertura e password proprietario distinte. Genera
   la seconda da 32 byte casuali tramite `crypto.getRandomValues` per ogni
   file. Non applica restrizioni aggiuntive alla stampa o alla copia.
4. Il worker accetta soltanto un esito senza errori o avvisi di qpdf.
   Controlla che pdf-lib riconosca la cifratura della copia prima di
   restituirne i byte. Un errore interrompe il download. Il motore non
   sostituisce mai la copia richiesta con i byte dell’originale.

La password passa al worker come buffer trasferibile. Il file di opzioni
usato da qpdf è temporaneo e risiede nel filesystem in memoria di WebAssembly.
L’app non scrive le password in archivi persistenti, URL, log o eventi di
download. Il worker azzera i buffer temporanei dove possibile, rimuove i
file in memoria a fine lavoro e termina. JavaScript e il browser possono
conservare temporaneamente copie interne dei dati. Non è possibile garantire
la cancellazione immediata di ogni copia in RAM.

## Limiti e verifiche

Il motore accetta fino a 100 MiB per file in ingresso e in uscita e 1.000
pagine. Il lotto accetta al massimo dieci file e 100 MiB complessivi per
gli ingressi e altrettanti per le copie. I flussi del documento restano
codificati. Le strutture degli oggetti PDF possono occupare più spazio
dopo la riscrittura. Il limite dello heap WASM è 512 MiB. Il browser usa
altra memoria per il parser e le copie temporanee. Il tempo massimo
predefinito è 60 secondi, configurabile fino a 120 secondi. L’annullamento
e la scadenza terminano il worker.

Con le dipendenze di sviluppo e i browser Playwright installati, eseguire
dalla radice del progetto il [test del motore](../tests/browser/protect-engine.spec.mjs).

```sh
npm run test:browsers -- tests/browser/protect-engine.spec.mjs --output=dist/engine270 --reporter=list
```

Il 26 dicembre 2026 sono passate 18 prove locali su Chromium, Firefox
e WebKit con viewport desktop e mobile. Su un documento sintetico di
due pagine, i controlli hanno verificato i parametri `AESV3`, revisione
6 e 256 bit, il riconoscimento della cifratura da parte di pdf-lib e la
richiesta della password da parte di PDF.js. Dopo l’apertura con la
password fornita di 127 byte sono stati verificati testo, colore campione,
rotazione, collegamento e allegato. Le altre prove hanno coperto firme
sintetiche, documenti già protetti, file non validi, disponibilità della
casualità, limiti della password, annullamento e scadenza.

In una prova locale separata, pypdf 6.21.4 ha riaperto una copia
sintetica e letto il testo con la stessa password di 127 byte. Il lettore
ha segnalato un carattere emoji e usato l’UTF-8 originale. La gestione dei
caratteri può variare fra lettori. Restano da verificare dispositivi
fisici e applicazioni desktop. Questi test non certificano la sicurezza.
