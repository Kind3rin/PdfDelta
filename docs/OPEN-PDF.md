# Aprire un PDF con password

Scegli un PDF tuo o che hai il permesso di modificare. Se il file richiede una password di apertura, controlla il nome nel dialogo e inserisci la password. Puoi usare **Mostra** per controllare i caratteri e **Apri PDF** o Invio per confermare. Se la password è errata il campo torna vuoto e puoi riprovare.

Con **Annulla** o Esc scarti tutto il gruppo di file appena scelto, compresi quelli già verificati. Le pagine, le selezioni, le rotazioni e la cronologia della sessione precedente restano disponibili. In un gruppo di più PDF protetti, ogni file richiede una conferma separata.

## Prima di scaricare

La password originale continua a proteggere il file di partenza. Le copie esportate sono **senza password** salvo quando scegli **Proteggi PDF** e imposti una password per il nuovo PDF. Quando scarichi dal workspace dopo aver aperto un PDF con password, puoi anche annullare il salvataggio. La scelta vale per quella copia. Verifica le copie prima di condividerle e conserva l'originale.

## Come avviene l'apertura

1. Il percorso di importazione esistente riconosce i PDF che richiedono una password. Solo il workspace apre il dialogo. Gli strumenti che incontrano direttamente un file protetto rimandano all'apertura nel workspace.
2. PDF.js verifica la password inserita e legge i permessi dell'originale. Se il documento aperto con password ha permessi limitati o il lettore non riesce a verificarli, l'importazione si ferma. Chiedi al proprietario una copia autorizzata.
3. Dopo la verifica, qpdf prepara in un worker locale una copia modificabile in memoria. L'importazione viene confermata soltanto dopo aver aperto tutti i file scelti. Restano i limiti di 100 MB per file, 200 MB per la sessione e 1.000 pagine attive.
4. Il workspace distingue le copie per le quali è stata chiesta una password. Il flusso di salvataggio conserva un avviso per l'intera sessione, anche quando cambi versione o crei un documento derivato. Svuota la sessione per chiudere anche la cronologia.

PdfDelta non invia la password né il PDF a un servizio, non li salva in un account e non conserva la password per riaprire l'originale. Il campo viene svuotato quando confermi o annulli. La copia di lavoro e le versioni possono restare in memoria finché la sessione è aperta. JavaScript non garantisce l'azzeramento immediato della memoria. Le impostazioni del browser, le estensioni, gli eventuali gestori di password e i file che scarichi restano sotto il tuo controllo.

## Limiti e prove

PdfDelta non recupera password dimenticate. I PDF protetti con modalità non gestite da entrambi i lettori possono essere rifiutati. Non sono supportate password con ritorni a capo o caratteri nulli. Dopo modifiche alle pagine, campi interattivi, allegati e firme digitali possono non conservarsi. L'apertura non equivale alla verifica di una firma.

Per ripetere i test locali usa il comando seguente dalla cartella del progetto.

~~~sh
npm run test:browsers -- tests/browser/password-open.spec.mjs tests/browser/workspace.spec.mjs --reporter=list --output=dist/open270
~~~

Le prove generano un PDF sintetico AES-256 con una password accentata e usano i documenti di test in [tests/fixtures/pdf](../tests/fixtures/pdf/README.md). Coprono errore e riprova, rifiuto di un file con restrizioni, annullamento nel mezzo di un gruppo, conservazione delle modifiche, conferma del download e riapertura di una copia non modificata con testo, campo e allegato.

Un'altra prova ruota una pagina del PDF, esporta la selezione con una nuova password contenente il simbolo € e riapre il file scaricato in una nuova scheda. Verifica sia la cifratura sia la rotazione della pagina. I controlli di rete del test di apertura usano un contesto con service worker disattivato. I profili mobili Playwright simulano schermi e input tattili.
