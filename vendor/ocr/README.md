# OCR locale di PdfDelta

Il motore elabora una pagina per volta nel worker. Invia al worker il PNG in
memoria, riceve testo e coordinate e lo termina alla chiusura del documento o
all’annullamento. La cache applicativa conserva solo risorse statiche. Per usare
una lingua offline occorre averla caricata online con il service worker attivo
e avere ancora le risorse nella cache del browser per la versione in uso.

| Componente | Provenienza | Licenza |
|---|---|---|
| `worker.min.js` | [Tesseract.js 7.0.0](https://github.com/naptha/tesseract.js/tree/v7.0.0), distribuzione npm | Apache-2.0 |
| `tesseract-core-simd-lstm.js` e `.wasm` | [tesseract.js-core 7.0.0](https://github.com/naptha/tesseract.js-core/tree/v7.0.0), distribuzione npm | Apache-2.0 |
| `ita.traineddata.gz`, `eng.traineddata.gz` | [tessdata_fast 4.1.0](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0), modelli ufficiali compressi localmente | Apache-2.0 |

Il testo della licenza Apache è in [LICENSE](LICENSE). Per il worker consultare
anche [worker.min.js.LICENSE.txt](worker.min.js.LICENSE.txt) e
[NOTICE.txt](NOTICE.txt). I moduli inclusi idb-keyval e wasm-feature-detect
sono distribuiti con licenza Apache-2.0. [CORE-NOTICE.txt](CORE-NOTICE.txt)
raccoglie gli avvisi dei componenti nativi con i riferimenti alle revisioni
usate dal progetto upstream. Aggiornare questo documento quando cambia il core.
This software is based in part on the work of the Independent JPEG Group.

## Scelte di distribuzione

Il pacchetto contiene un solo motore LSTM e richiede WebAssembly SIMD.
I [modelli veloci](https://github.com/tesseract-ocr/tessdata_fast) limitano
i tempi e le dimensioni, con possibili errori di riconoscimento su scansioni
degradate o impaginazioni complesse. Controllare il risultato prima di usarlo.
Le cinque risorse eseguibili e linguistiche occupano insieme circa 6,3 MB
prima dell’eventuale compressione HTTP. Il primo utilizzo con una sola lingua
carica circa 4,3 MB per l’italiano o 5 MB per l’inglese.

Il worker differisce dal pacchetto npm in tre punti. I percorsi di riserva
rimangono sulla stessa origine, gli errori asincroni di avvio del WASM
raggiungono il chiamante e il riferimento alla mappa sorgente è rimosso.
`ocr-engine.mjs` usa il [protocollo del worker v7](https://github.com/naptha/tesseract.js/blob/v7.0.0/src/worker-script/index.js)
per poterlo annullare anche durante l’inizializzazione. Un aggiornamento della
libreria richiede di verificare nuovamente questo protocollo e le modifiche.

## Verifica e rigenerazione

La build usa i file già presenti. Eseguire `node scripts/vendor-ocr.mjs --check`
per confrontarli offline con i digest SHA-256 di [checksums.json](checksums.json)
e verificare i modelli dopo la decompressione. Lo script controlla inoltre
i digest dei file sorgente prima di rigenerare le risorse.

Solo per rigenerare, dalla radice del progetto con accesso alla rete, usare
questi comandi. I pacchetti aggiuntivi forniscono gli avvisi di licenza delle
dipendenze incluse nel [worker originale](https://github.com/naptha/tesseract.js/blob/v7.0.0/package-lock.json).

```sh
npm install --prefix dist/ocr-src --ignore-scripts --no-audit --no-fund --save-exact tesseract.js@7.0.0 tesseract.js-core@7.0.0 base64-js@1.5.1 bmp-js@0.1.0 buffer@6.0.3 ieee754@1.2.1 is-url@1.2.4 regenerator-runtime@0.13.11 zlibjs@0.3.1
node scripts/vendor-ocr.mjs
node verify-browsers.mjs ocr-engine
```

Le versioni di zlib possono produrre byte gzip diversi per lo stesso modello
decompresso. Confrontare anche gli hash dei modelli originali nello script.
