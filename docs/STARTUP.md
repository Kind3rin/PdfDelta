# Avvio di PdfDelta su rete mobile simulata

Con la versione 2.10.0 il catalogo è utilizzabile dopo **1,52 secondi**,
contro 4,46 nella 2.9.0. La ricerca e il filtro rispondono mentre si
carica il motore PDF. Dalla navigazione al download della demo si passa
da 9,26 a **7,91 secondi**.

**L’attesa dopo il tocco aumenta di 1,51 secondi.** Si può premere
“Prova con un esempio” quasi tre secondi prima. Il motore è ancora in
preparazione e la demo parte appena è disponibile. In tutte e tre le prove
della 2.10.0 è bastato un solo tocco per aprire il documento.

## Confronto del 26 dicembre 2026

Mediane di tre prove per versione e percorso, in millisecondi. La build
2.9.0 corrisponde a `8d7b640` con `assets-374a6371075a0384`. La build
2.10.0 usa `assets-b3c6a894e7140151`. I dodici profili si sono chiusi senza
errori rilevati. Tutti e sei i PDF scaricati hanno superato la verifica
delle tre pagine e dei relativi titoli.

| Dalla navigazione, profilo catalogo | 2.9.0 | 2.10.0 | Variazione |
|---|---:|---:|---:|
| Catalogo visibile e abilitato | 4.461 | 1.522 | −65,9% |
| Risultato della ricerca verificato | 4.933 | 2.071 | −58,0% |
| Risultato del filtro verificato | 5.124 | 2.418 | −52,8% |
| Motore pronto | 4.257 | 4.365 | +2,5% |

| Dalla navigazione, profilo demo | 2.9.0 | 2.10.0 | Variazione |
|---|---:|---:|---:|
| Clic generato dal tocco | 4.589 | 1.636 | −64,3% |
| Motore pronto | 4.237 | 4.688 | +10,6% |
| Tre miniature e download abilitato | 8.797 | 7.488 | −14,9% |
| PDF scaricato e letto dal disco | 9.260 | 7.908 | −14,6% |

| Dal clic sulla demo | 2.9.0 | 2.10.0 | Variazione |
|---|---:|---:|---:|
| Tre miniature e download abilitato | 4.243 | 5.793 | +36,5% |
| PDF scaricato e letto dal disco | 4.706 | 6.212 | +32,0% |

Fra il primo frame utile e il clic sono passati 172 ms nella versione 2.9.0
e 165 ms nella 2.10.0. Il tempo totale fino al download variava da 9.177 a
9.756 ms nella prima versione e da 7.638 a 8.028 ms nella seconda. I tre
campioni per gruppo descrivono questa configurazione e non consentono di
stimare le prestazioni dell’intera popolazione di utenti.

### Traffico della pagina

| Punto di misura | Byte 2.9.0 | Byte 2.10.0 | Risposte 2.9.0 | Risposte 2.10.0 |
|---|---:|---:|---:|---:|
| Catalogo visibile | 636.317 | 97.511 | 44 | 17 |
| Motore pronto nel profilo catalogo | 633.444 | 526.238 | 42 | 45 |
| Download nel profilo demo | 1.039.861 | 931.434 | 48 | 50 |

Il catalogo anticipato è visibile con l’84,7% in meno di byte completati.
Nella 2.9.0 il segnale di motore pronto precedeva il primo frame del catalogo.
Entro il download della demo la riduzione del traffico è del 10,4%.
Il font [Manrope in WOFF2](FONT.md) pesa 53.244 byte anziché 165.420.
Il worker di PDF.js pesa 348.403 byte compressi in entrambe le versioni.
Nella demo la sua richiesta parte prima, a 3.840 ms anziché 6.003 ms dalla
navigazione. I PDF generati occupavano da 4.242 a 4.245 byte.

Ambiente di misura locale del 26 dicembre alle 08:07 UTC, con Chromium
153.0.8010.12, Node.js 26.14.0, Windows 10.0.28000 e NVIDIA RTX Spark N1X
con 20 processori logici e 19 GiB di RAM riportati dal sistema.

## Ripetere la misura

Lo [script di misura](../scripts/benchmark-startup.mjs) accetta due directory
di produzione, ciascuna con il proprio `index.html` e la cartella
`assets-…`. Basta una directory per eseguire un controllo su una sola versione.
Senza argomenti confronta `dist/baseline-290` e `dist/site`.

I comandi seguenti ricostruiscono il riferimento in una copia separata del
repository. Vanno eseguiti dalla radice del progetto con il commit `8d7b640`
disponibile localmente.

```sh
git worktree add --detach ../pdfdelta-290 8d7b640
npm --prefix ../pdfdelta-290 ci
npm --prefix ../pdfdelta-290 run build
npm ci
npm run test:browsers:install
npm run build
node scripts/benchmark-startup.mjs ../pdfdelta-290/dist/site dist/site > dist/startup.json
```

Le installazioni iniziali possono richiedere Internet. La misura usa soltanto
le build locali. Lo script stampa l’avanzamento su stderr e il JSON su stdout,
con cartelle di rilascio, ambiente, prove singole e mediane. Un errore nelle
verifiche interrompe l’esecuzione. I tempi non sono soglie da superare.

## Metodo

Ogni versione passa per tre turni, alternando l’ordine delle due build.
In ogni turno vengono avviati **due profili Chromium distinti a freddo**.
Nessun PDF personale entra nella prova.

1. **Catalogo e motore.** Il tempo parte dalla navigazione. Al primo frame
   con ricerca, filtro mobile, strumento Unisci e pulsante demo visibili e
   abilitati si registra `catalogMs`. Playwright cerca “Unisci PDF”, controlla
   che Dividi sparisca, filtra per Privacy, verifica che compaia Proteggi e
   torna a Popolari. `searchResultMs` e `filterResultMs` misurano il tempo
   dalla navigazione alla verifica di ciascuna risposta, in questa sequenza.
   L’attributo `data-flow="ready"` su `#visualWorkspace`
   determina `engineMs`. Il segnale indica l’inizializzazione del workspace.
   Il worker di lettura può essere scaricato alla prima apertura di un PDF.
2. **Demo immediata.** Un profilo nuovo evita che la prova dei filtri dia al
   motore tempo extra per caricarsi. Al primo frame utile Playwright tocca il
   centro di `#homeDemo`, senza attendere il motore. Il browser registra l’evento
   `click` generato dal tocco. Si attendono tre miniature renderizzate, workspace
   libero e pulsante Scarica PDF attivo. Il secondo tocco scarica il file.
   Il tempo finale comprende la lettura dei byte dal disco. Poi pdf-lib conta
   le pagine e PDF.js verifica in ordine “Proposta di progetto”, “Obiettivi e
   attività” e “Tempi e consegne” nel PDF scaricato.

I risultati separano i tempi dalla navigazione e quelli dal primo clic.
Il JSON include anche `tapDelayMs`, il tempo dal primo frame utile al clic,
e `demoEngineMs`, l’inizializzazione nel secondo profilo. Per ogni prova della
demo, `slowest` riporta le sei risorse locali di durata maggiore osservate
con Resource Timing. I loro intervalli possono sovrapporsi. Le mediane sono
calcolate separatamente per ogni grandezza.

## Condizioni e limiti

- Viewport 393 × 751 pixel CSS, densità 2, input touch, lingua italiana.
  Chromium DevTools limita la velocità a 250.000 byte/s (2 Mbit/s), imposta
  115 ms di latenza e rallenta la CPU di un fattore quattro.
- Un server HTTP/1.1 su `127.0.0.1` serve i file dalla memoria. HTML, CSS,
  JavaScript, JSON e SVG sono precompressi con Brotli livello 5. Playwright
  consente solo GET sull’origine locale della prova e blocca i WebSocket.
  L’intercettazione delle richieste disattiva la cache HTTP anche durante
  la navigazione. Sono esclusi il service worker e il precaricamento per
  l’uso offline.
- Al catalogo e al segnale del motore, Resource Timing conta le risposte già
  completate con corpo non vuoto, incluse le dimensioni compresse del documento
  HTML. Le risposte parziali restano escluse. Al download si contano tutti i
  corpi inviati dal server locale fino a quel momento, anche per i worker.
  Sono esclusi gli header HTTP e il PDF generato localmente.
- Il test segnala errori JavaScript, messaggi di errore in console, risposte
  HTTP non riuscite e richieste fallite. Non misura DNS, TLS, CDN, protocollo
  HTTP/2, installazione offline, qualità di una rete cellulare reale o
  prestazioni su uno specifico telefono.
