# Cronologia delle versioni

## 2.12.1 · 26 dicembre 2026

- **Riprova** può recuperare il file di avvio anche dopo un errore 404 temporaneo su Vercel. Il browser verifica di nuovo le risorse. Una cartella di versione nuova evita di riusare eventuali errori della precedente.
- L’installazione offline ritenta una volta se una risorsa della versione corrente non è ancora raggiungibile. Un errore persistente lascia attiva la copia precedente. [Prova di regressione](tests/browser/cache-recovery.spec.mjs).

## 2.12.0 · 26 dicembre 2026

- Nuova schermata iniziale con illustrazioni di carta, quattro azioni in evidenza e un’icona per ciascuno degli 82 strumenti. La vista a elenco resta memorizzata nel browser.
- Ricerca in italiano con correzione di refusi comuni. Invio apre il primo risultato. Cercando “200 KB” il limite passa direttamente a **Comprimi PDF**.
- Con il documento chiuso, il tocco su **Unisci PDF** apre subito la scelta dei file anche su rete lenta. Annullando la scelta si resta nella schermata dello strumento.
- Su telefono le pagine seguono il nome del file. La barra inferiore raccoglie gli strumenti e il comando principale. Durante una modifica, il download della versione corrente rimane disponibile accanto al titolo.
- Controlli di accessibilità estesi alla ricerca, alla vista a elenco e alla selezione di una pagina. [Prima e dopo](docs/CASE-STUDY.md#dove-inizia-la-prima-pagina).

## 2.11.0 · 26 dicembre 2026

- In **Comprimi PDF** puoi indicare un peso massimo in KB o MB. Il risultato mostra il risparmio e segnala quanto manca se la copia supera ancora il limite.
- Confronto delle pagine originali e compresse con divisore, zoom e navigazione da tastiera. Il download diretto lascia invariato il documento aperto. Puoi anche applicare la modifica e annullarla.
- Nuova [guida illustrata di esempio](https://pdfdelta.vercel.app/?demo=compressione), disponibile anche dopo l’installazione offline. Gli stili del confronto si caricano solo su richiesta.
- Controllo delle firme digitali sulle sorgenti prima di ricomporre le pagine per la compressione. La copia aperta con password richiede conferma per il download in chiaro anche quando è già sotto il limite.

## 2.10.1 · 26 dicembre 2026

- **Automazioni** riutilizza un unico lettore delle immagini per comprimere il lotto, anche con la cache del browser disabilitata. Se interrompi l’avvio del lettore, puoi riprendere dalla coda. La [prova su 50 documenti](MARKET_ANALYSIS.md) controlla anche le singole copie nello ZIP.
- La prova OCR offline di Chromium controlla e usa la stessa versione WOFF2 di Manrope installata dall’app. La 2.10.0 era arrivata su Vercel. Il controllo fermato sul vecchio font TTF ha impedito il rilascio di quella versione su GitHub Pages.

## 2.10.0 · 26 dicembre 2026

- **[Primo avvio](docs/STARTUP.md)**. Puoi già cercare uno strumento, scegliere un file, cambiare tema e salvare preferiti mentre il browser prepara il motore PDF.
- Se il lettore tarda ad arrivare puoi annullare l’apertura dell’esempio e riprovare. La ricerca rimane al suo posto. Il primo tocco sull’esempio avvia in anticipo il lettore.
- Il [carattere Manrope](docs/FONT.md) richiede 112.176 byte in meno. L’installazione offline riutilizza i file della stessa versione quando il browser li conserva e riprova dopo un errore temporaneo.
- La [verifica nei browser](docs/BROWSER-VERIFICATION.md) comprende un file scelto prima del caricamento, la sua esportazione e il recupero sullo stesso link.

## 2.9.0 · 26 dicembre 2026

- **[Office in PDF](https://pdfdelta.vercel.app/?demo=office)** permette di spostare interi documenti, escludere singole pagine e scaricare direttamente il PDF unito. L’editor e lo ZIP conservano la stessa selezione.
- Word conserva intestazioni, piè di pagina, loghi e numerazione in più sezioni. Excel rispetta le aree di stampa e gestisce titoli ripetuti e formato del foglio. PowerPoint disegna grafici a colonne, barre, linee e torta 2D dai dati salvati nella presentazione.
- L’importazione di un foglio si ferma se l’area di stampa è illeggibile. Se cambi impostazione, una copia precedente con più celle viene scartata prima del nuovo tentativo.
- La [prova del festival Forma](docs/CASE-STUDY.md) confronta i risultati con la 2.8.0. Il controllo offline verifica il contenuto delle quattro pagine nel PDF unito, nei documenti separati e dopo il passaggio nell’editor.

## 2.8.0 · 26 dicembre 2026

- **[Scanner PDF](https://pdfdelta.vercel.app/?demo=scanner)** cerca i quattro bordi di un foglio fotografato e corregge la prospettiva. La lente aiuta a regolare gli angoli prima di scegliere il filtro di ogni pagina.
- **Scansiona** sulla home mobile apre la scelta fra fotocamera e foto salvate. Puoi riordinare fino a 20 immagini, scaricare un PDF, riconoscere il testo o aggiungere le pagine al documento aperto.
- La ricerca trova **4.990,00** anche quando l’OCR ha inserito uno spazio tra la virgola e i centesimi. L'evidenziazione segue le cifre originali.
- Lo scanner ricrea le pagine senza trasferire i metadati EXIF delle foto. Le elabora una alla volta e libera i pixel decodificati dopo l'uso. Funziona anche dopo l'installazione offline.
- Il catalogo comprende 82 strumenti. Le verifiche coprono l'orientamento della fotocamera tramite JPEG sintetici, la rimozione e il recupero di una foto, il passaggio all'OCR e la riapertura del PDF.

## 2.7.0 · 26 dicembre 2026

- **[Proteggi PDF](https://pdfdelta.vercel.app/?demo=proteggi)** crea copie con password sul dispositivo. Puoi proteggere fino a dieci PDF in uno ZIP oppure unire le pagine in un solo documento protetto.
- Il [dialogo di apertura](docs/OPEN-PDF.md) permette di riprovare la password e di annullare un gruppo di file senza perdere le modifiche precedenti. Al salvataggio puoi proteggere anche la nuova copia.
- Due documenti con lo stesso nome, peso e orario di modifica rimangono distinti. I nomi duplicati nello ZIP ricevono un numero progressivo.
- L’installazione offline ottiene le 168 mappe dei caratteri di PDF.js in una richiesta. In caso di risposta HTTP 429 alla riapertura di un link, il browser può riutilizzare la versione già installata.
- Il catalogo mostra 81 strumenti, 16 in evidenza. La verifica automatica di accessibilità copre 75 schermate.

## 2.6.0 · 26 dicembre 2026

- **[Office in PDF](https://pdfdelta.vercel.app/?demo=office)** accetta fino a dieci DOCX, XLSX e PPTX insieme. Il browser prepara i PDF sul dispositivo. Ogni anteprima include uno zoom e segnala eventuali differenze. Il foglio di calcolo può passare da verticale a orizzontale.
- Puoi scaricare un PDF, ottenere uno ZIP oppure aggiungere le pagine a una sessione già aperta. I file illeggibili restano separati. Puoi rimuoverli o ritentare senza perdere i risultati pronti.
- Aggiunti quattro esempi e controlli di riapertura dello ZIP e del PDF unito anche senza rete. Le prove con documenti generati in [Word](docs/IMPORT-DOCX.md), [Excel](docs/IMPORT-XLSX.md) e [PowerPoint](docs/IMPORT-PPTX.md) indicano cosa controllare prima di condividere.
- L’esportazione Excel mantiene gli anni a quattro cifre senza aggiungere il separatore delle migliaia fuori dalle colonne di importi.

## 2.5.0 · 26 dicembre 2026

- **[Dividi PDF](https://pdfdelta.vercel.app/?demo=dividi)** con miniature ingrandibili, tagli manuali, gruppi regolari e capitoli dai segnalibri. Puoi rinominare i risultati, scaricare un solo gruppo o ottenere uno ZIP.
- **Dimensione** misura i byte delle parti. Se una pagina supera da sola il limite, il messaggio indica la pagina e il peso necessario. La divisione si ferma se trova una firma digitale.
- **Unisci e scarica** riunisce i comandi di unione e download. Le frecce spostano documenti o blocchi di pagine contigue e la cronologia ne conserva l’ordine. Le risorse condivise della stessa sorgente si copiano una volta per esportazione.
- La compressione automatica tratta anche scansioni grigie compatibili a 8 bit. La codifica JPEG è con perdita. **Struttura** conserva i campioni originali.
- Aggiunte [misure dei percorsi](docs/JOURNEYS.md), [prove di divisione](docs/SPLIT-ENGINE.md) e verifiche su 51 schermate con axe-core.

## 2.4.1 · 26 dicembre 2026

- Se un foglio di stile o una libreria di avvio manca dopo il caricamento, il browser riprova una volta senza cambiare indirizzo. Se il problema persiste, resta il comando **Riprova**.
- I comandi di revisione OCR diventano disponibili quando è pronto anche il ritaglio da controllare. Il focus iniziale raggiunge il pulsante di verifica quando ci sono parole da esaminare.

## 2.4.0 · 26 dicembre 2026

- **[Nota spese di esempio](https://pdfdelta.vercel.app/?demo=misto)** con due ricevute. L’OCR può includere le immagini nelle pagine con testo già selezionabile.
- Revisione guidata di numeri e parole incerte su più pagine. Si possono saltare parole, correggerle e annullare le correzioni prima di salvare il TXT o applicare il testo al PDF.
- **Cerca nelle immagini** ripete la ricerca dopo aver applicato l’OCR. Su telefono i comandi di salvataggio occupano uno spazio separato.
- Rilascio delle miniature fuori vista anche sotto le 60 pagine, dimensioni limitate per gli scontrini e liberazione dei disegni interrotti.
- [Accuratezza OCR](docs/OCR-CORPUS.md) misurata su documenti sintetici in italiano e inglese e [prove di memoria](docs/HISTORY-BENCHMARK.md) su 120 cicli.

## 2.3.0 · 26 dicembre 2026

- **Cronologia** con anteprima, download e ripristino di un passaggio. Fino a 51 versioni nella scheda. Prima di rimuovere le altre viene richiesta una conferma.
- **[Confronto interattivo](https://pdfdelta.vercel.app/?demo=confronto)** tra due PDF o tra versioni della stessa sessione. Cursore, affiancamento, pixel evidenziati e differenze nel testo, anche con numeri di pagine diversi.
- Report HTML utilizzabili offline. Una singola cifra può occupare meno dello 0,2% del foglio. Il report visivo ora indica anche questi piccoli cambiamenti. Quello testuale segnala le pagine senza testo estraibile.
- Su telefono i comandi di modifica appaiono dopo la selezione. Migliorata la navigazione da tastiera fra catalogo, preferiti, editor e finestre di confronto. Controlli automatici di accessibilità inclusi nella CI.

## 2.2.2 · 26 dicembre 2026

- Corretto il caso in cui l’esportazione Office perdeva grassetto e corsivo quando il browser completava il caricamento dei caratteri dopo l’estrazione del testo.

## 2.2.1 · 26 dicembre 2026

- Attesa delle librerie e degli stili che diventano disponibili in ritardo. Se il caricamento fallisce, **Riprova** mantiene il link di partenza.
- Aggiornamento dell’HTML anche per un link già visitato. Il sito può aprire la versione installata offline o in caso di errore temporaneo del server.

## 2.2.0 · 26 dicembre 2026

- Esportazione locale in Word con layout modificabile, paragrafi e tabelle o pagine come immagini.
- Nuovi strumenti Excel e PowerPoint. Il menu di esportazione apre le opzioni del formato scelto.
- Tre esempi [Office](docs/OFFICE.md), conversione per intervallo, annullamento e ZIP separato per formato quando si elaborano più PDF.
- Recupero guidato quando una scansione richiede l’OCR o Excel non trova tabelle.

## 2.1.1 · 26 dicembre 2026

- Cinque [esempi accessibili da link](README.md#provalo-in-un-minuto) sul sito pubblico e tre PDF di prova disponibili direttamente in Automazioni.
- Su mobile l'anteprima della scansione rimane visibile al termine del riconoscimento. Sui documenti di una pagina i comandi di navigazione sono nascosti.
- Il calcolo della versione delle risorse tiene conto delle terminazioni di riga Windows anche per i testi delle licenze e i file statici di configurazione.

## 2.1.0 · 26 dicembre 2026

- OCR locale italiano e inglese, raddrizzamento automatico della scansione per il riconoscimento, correzione parola per parola e scaricamento TXT o PDF ricercabile.
- Ricerca nel lettore con evidenziazione dei risultati e avvio diretto dell'OCR sulle scansioni.
- Oscuramento manuale con anteprima della copia e ricostruzione delle pagine a partire dai pixel già oscurati.
- Automazioni salvabili ed esportabili con elaborazione separata di 50 PDF, esito per file, interruzione, ripresa dei file rimasti e archivio ZIP.
- Un solo worker PDF.js per le anteprime della sessione. Su schermi piccoli, otto scorciatoie disposte su due righe e lista dei file inizialmente chiusa oltre tre documenti.

## 2.0.1 · 26 dicembre 2026

Risolto il blocco all'avvio da link con parametri per i visitatori che avevano
già aperto una vecchia versione. La pagina e tutte le sue dipendenze usano la
stessa versione anche alla prima visita dopo un aggiornamento. Il comando
**Riprova** resta disponibile se la connessione interrompe l'avvio.

Su schermi stretti il menu **Categorie** sostituisce le voci fuori schermo.
La prova `npm run test:upgrade` riproduce il passaggio da una vecchia cache
al pacchetto di produzione e controlla la riapertura dello stesso link offline.

## 2.0.0 · 26 dicembre 2026

- Nuova pagina iniziale con ricerca da tastiera, preferiti ed esempio modificabile. Nuovo marchio, temi chiaro e scuro e icone per l'installazione.
- Anteprime caricate a vista, lettore con zoom, duplicazione, selezione di intervalli, esportazione parziale e confronto prima/dopo.
- Testo e firme spostabili, con dimensione, colore e cronologia. Corretto il caso in cui firmare un insieme di documenti conservava soltanto la prima sorgente.
- Compressione automatica delle immagini idonee con controllo del risparmio. Interruzione delle operazioni supportate e gestione dei nomi duplicati negli archivi.
- Distribuzione statica comune ai due host, test in tre motori, [benchmark ripetibile](docs/CASE-STUDY.md) e [mappa del codice](docs/CODEBASE-MAP.md).

### Distribuzione e ripristino

La build prepara `dist/site`. Il collegamento Git di Vercel avvia la pubblicazione su push di `main`. GitHub Pages attende le verifiche di Windows e la matrice browser su Linux.

Per ripristinare il comportamento precedente, partire da un ramo aggiornato e usare `git revert` sui commit della versione, dal più recente al più vecchio. Il riferimento di partenza è [f49519c](https://github.com/Kind3rin/PdfDelta/commit/f49519c9f2035e8f06c703257e449a073c620ff0). Assegnare alla cache di `sw.js` una versione nuova, verificare gli asset e ripetere i test prima di integrare il ripristino. Controllare entrambi gli indirizzi in una sessione pulita e in una già visitata. Verificare anche riapertura offline, download e numero delle pagine. Questa versione non richiede migrazioni del database.
