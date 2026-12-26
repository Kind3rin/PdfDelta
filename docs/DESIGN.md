# Progettare attorno al documento

Chi arriva può partire dal file o dal risultato che vuole ottenere. Le due strade convergono nella stessa sessione. **Prova con un esempio** genera un documento modificabile, così si può esplorare il prodotto senza un PDF a portata di mano.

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
