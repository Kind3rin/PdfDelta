# Progettare attorno al documento

Chi arriva può partire dal file o dal risultato che vuole ottenere. Le due strade convergono nella stessa sessione. **Prova con un esempio** genera un documento modificabile, così si può esplorare il prodotto senza un PDF a portata di mano.

## Se la rete è lenta

La prima schermata espone ricerca, preferiti e scelta del documento appena sono utilizzabili. Un tocco su **Apri un documento** richiama subito il selettore del dispositivo. Se serve aspettare, la finestra mostra il nome del file o dello strumento scelto. L’indicatore rimane indeterminato perché il browser non conosce il tempo di download. **Annulla** scarta la richiesta e lascia intatta la ricerca.

Il [confronto dei tempi](STARTUP.md) parte da un profilo senza cache. Il [controllo del carattere](FONT.md) include sia la schermata iniziale sia le due immagini usate per provare lo scanner.

## Controllare i file Office prima di scaricarli

Nella [demo](https://pdfdelta.vercel.app/?demo=office) ogni file ha un contatore delle pagine da includere. Su telefono i documenti scorrono di lato sotto l’anteprima. Le frecce accanto a **Documenti** cambiano l’ordine dei file. Quelle accanto al numero di pagina sfogliano il documento. Togliendo la spunta a **Includi**, la pagina si attenua e il conteggio si aggiorna. Resta possibile riattivarla prima di salvare.

**Unisci in PDF** genera un documento unico. **Scarica ZIP** conserva i documenti separati. **Apri** porta le pagine selezionate nell’editor e consente di aggiungere una firma. Le tre azioni usano lo stesso [modulo di composizione](../office-results.mjs).

[![Grafico PowerPoint e tre documenti da rivedere](office-import-desktop.png)](https://pdfdelta.vercel.app/?demo=office)

## Spostare documenti e scegliere tagli

Nella [prova a 390 pixel](JOURNEYS.md), dopo aver scelto due PDF il nome del primo file e due comandi rossi rendevano ambiguo il risultato. Ora il titolo indica il file di destinazione e il riepilogo conta sorgenti e pagine. **Unisci e scarica** rimane visibile accanto ad **Aggiungi file**. L’elenco sposta blocchi contigui per rispettare le pagine già alternate. Le prime miniature vengono prima degli strumenti aggiuntivi su telefono.

Nella [divisione](SPLIT-ENGINE.md) il numero sopra ogni foglio indica il PDF di destinazione. Ogni pulsante con le forbici annuncia il numero di pagina e lo stato del taglio. Una miniatura apre la vista ingrandita. Su telefono **Nomi e file** usa lo spazio delle anteprime per mostrare nomi, misure e download singoli. La barra inferiore conserva l’azione principale in entrambe le viste.

<p>
  <img src="split-mobile.png" width="36%" alt="Divisione per capitoli con forbici dopo la terza e la quarta pagina">
  <img src="split-size.png" width="36%" alt="In tema scuro, tre parti misurate entro il limite di 0,06 MB ciascuna">
</p>

## Gerarchia visiva

Il marchio a triangolo richiama la piega della carta dell'illustrazione. Il rosso segnala il comando principale e la selezione. Ogni pagina selezionata ha anche un segno di spunta e lo stato `aria-pressed`. Le pagine restano bianche in entrambi i temi.

| Ruolo | Tema chiaro |
| --- | --- |
| Fondo e superficie | `#fafafb` · `#ffffff` |
| Tavolo delle pagine | `#eff0f3` |
| Testo e istruzioni | `#1d1d24` · `#646570` |
| Azione e testo accentato | `#de2e32` · `#cd222b` |
| Conferma | `#157452` |

[styles.css](../styles.css) definisce le variabili dei due temi e carica Manrope in locale. [workspace.css](../workspace.css) governa griglia, lettore ed editor. Le icone sono SVG con etichette testuali o nomi accessibili sui pulsanti.

## Interazioni da conservare

- La ricerca si apre con `/`. Freccia giù raggiunge il primo risultato ed Esc azzera la ricerca. Si può aggiungere uno strumento ai preferiti anche come ospite.
- Sulla griglia, Maiusc estende la selezione. I pulsanti di spostamento offrono un'alternativa al trascinamento. Scaricare la selezione mantiene la sessione.
- L'anteprima ha zoom e navigazione con le frecce. Alla chiusura il focus torna al comando di apertura.
- La [cronologia](COMPARISON.md) permette di esplorare i passaggi senza modificare il documento attivo. **In uso** distingue il passaggio corrente dalla selezione. Il confronto testuale indica **Prima** e **Dopo** anche senza colore.
- Dopo il primo tocco su una miniatura compaiono le azioni disponibili. Su telefono il riepilogo di un singolo file segue le pagine, così il documento si vede prima.
- Nell'editor, testo e firme si possono spostare. La cronologia delle aggiunte è separata dalla cronologia delle pagine. Le scorciatoie di annullamento rispettano i campi di testo.
- Nella [nota spese](https://pdfdelta.vercel.app/?demo=misto) i numeri e le letture incerte entrano in un unico elenco ordinato per pagina. Ogni verifica accosta il ritaglio alla parola. Tab attraversa il testo con una sola sosta. Freccia destra e sinistra cambiano parola, Inizio e Fine raggiungono gli estremi. Invio apre la correzione. **Salta** la conserva nell’elenco per la prossima verifica. Su telefono i comandi restano fuori dall’area che scorre.
- Su schermi stretti le azioni si dispongono su più righe. Verificare anche la pagina a zoom elevato, il tema scuro, gli errori di importazione e i nomi lunghi.

[Anteprima del workspace](workspace.png) · [Controlli sui browser](BROWSER-VERIFICATION.md)
