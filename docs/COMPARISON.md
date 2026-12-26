# Cosa è cambiato nel preventivo?

Nell'[esempio](https://pdfdelta.vercel.app/?demo=confronto) la stampa passa da
10 a 12 ore alla stessa tariffa di 65 €. Le due ore aggiuntive spiegano i 130 €
di differenza sul totale. Il costo finale sale da 4.990 € a 5.120 € e la consegna
slitta dalla sesta alla settima settimana.

## Leggere due versioni

| Vista | Quando serve |
| --- | --- |
| Cursore | Trascina il divisore su una zona del foglio per controllare una firma o una correzione. Con la tastiera usa le frecce, Inizio e Fine. |
| Affiancate | Verifica le due pagine insieme e ingrandisci i particolari. Se manca un foglio l'app mostra quale versione lo contiene. |
| Differenze | I pixel cambiati appaiono in rosso. Il disegno tiene conto di rotazione e dimensioni delle pagine. |
| Testo | Leggi i valori prima e dopo e le righe aggiunte o rimosse. Il testo segue l'ordine di estrazione del PDF. |

Con due file scegli **Confronta PDF** o **Confronta testo**. Puoi selezionarli
in un'unica operazione oppure aprire il primo e poi aggiungere il secondo. Le
etichette **Prima** e **Dopo** seguono l'ordine dei file nel documento.
L'anteprima rispetta le modifiche apportate alle pagine di ciascun PDF.
I pulsanti per i report producono file HTML stampabili, consultabili offline.

## Tornare a una versione precedente

Apri **Cronologia** nella barra delle pagine. Con le frecce su e giù o con
un tocco scegli una versione. **In uso** resta sulla versione attiva mentre
sfogli le altre. **Scarica** esporta quella selezionata senza sostituire il
documento aperto. **Confronta** la affianca a quella attiva. Se selezioni
quella in uso, il confronto parte dalla modifica precedente quando disponibile.

**Ripristina** sposta il punto di lavoro. **Ripeti** rimane disponibile fino
alla prima nuova modifica. Se decidi di conservare unicamente la versione
attiva, premi il cestino e conferma. La rimozione non tocca i file sul disco.
I documenti usati da più versioni sono condivisi. Il peso indicato in alto
somma le sorgenti ancora presenti nella scheda, senza stimare la memoria
necessaria per rendering e decodifica.

La cronologia registra 51 stati al massimo, inclusa la versione di partenza.
Il limite di 200 MiB della sessione include le sorgenti mantenute per annullare
le modifiche. Firme e testo in corso di inserimento nell'editor entrano nella
cronologia del documento solo dopo **Applica modifiche**. Scarica i file che
vuoi conservare prima di ricaricare o chiudere la scheda.

## Come interpretare un risultato

- Le pagine sono abbinate per posizione. Se inserisci un foglio all'inizio, anche i confronti successivi possono mostrare variazioni.
- Il [confronto visivo](../comparison-pixels.mjs) usa la stessa scala per entrambi i fogli, con lato massimo di 2.048 pixel e circa due milioni di pixel per pagina. Il valore medio di sensibilità segnala uno scarto di almeno 12 livelli in un canale RGB. Alta usa 6, bassa 24. Anche il contorno dei caratteri può produrre differenze. Dettagli troppo piccoli o poco contrastati possono sfuggire.
- Il [confronto testuale](../comparison-text.mjs) normalizza il testo in NFC, ignora righe vuote e spazi ripetuti e allinea le righe comuni. Le colonne possono essere estratte in un ordine diverso da quello visivo. Per pagina accetta fino a 40.000 caratteri, 800 righe e 16.000 frammenti. La vista mostra le prime 100 variazioni. Il report include tutte quelle estratte entro i limiti e si interrompe se supera 12 milioni di unità UTF-16 di contenuto generato per le pagine.
- Il report visivo indica le zone cambiate su una griglia. Il report testuale può includere testo nascosto, compresi dati riservati. Controlla il contenuto prima di condividerlo. Una scansione senza livello testuale richiede l'OCR per il confronto del testo.
- Queste verifiche non attestano autenticità, validità delle firme o uguaglianza di allegati e metadati.

## Prove riproducibili

La [prova dei due file](../tests/browser/comparison-files.spec.mjs) genera documenti con una cifra diversa a corpo 10 su un foglio A4 e controlla che il report visivo indichi la pagina modificata, anche se la variazione occupa meno dello 0,2% del foglio. Verifica inoltre la distinzione tra pagine vuote e assenti e l'uso di caratteri HTML nel testo originale. Le prove di [cronologia](../tests/browser/history.spec.mjs) controllano i byte e le rotazioni dei PDF scaricati.
