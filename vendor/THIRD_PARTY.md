# Third-party browser libraries

These files are served as static assets by PdfDelta to avoid runtime CDN dependency.

The [Manrope variable font](https://github.com/google/fonts/tree/main/ofl/manrope)
by The Manrope Project Authors is distributed under the
[SIL Open Font License 1.1](fonts/OFL-Manrope.txt). PdfDelta serves
`fonts/manrope-variable.woff2` locally, including offline. This file was
compressed from `fonts/manrope-variable.ttf` with FontTools and Brotli,
retaining the full character set, variable weights and original font metadata.
The accompanying copyright and license file applies to both formats.

| File | Package | Version | License | Source |
| --- | --- | --- | --- | --- |
| `pdf-lib.min.js` | pdf-lib | 1.17.1 | MIT | https://pdf-lib.js.org/ |
| `jszip.min.js` | JSZip | 3.10.1 | MIT or GPLv3 | https://stuk.github.io/jszip/ |
| `pdfjs/build/pdf.min.mjs` | PDF.js | 6.3.289 | Apache-2.0 | https://github.com/mozilla/pdf.js/releases/tag/v6.3.289 |
| `pdfjs/build/pdf.worker.min.mjs` | PDF.js worker | 6.3.289 | Apache-2.0 | https://github.com/mozilla/pdf.js/releases/tag/v6.3.289 |
| `qrcode-generator.js` | qrcode-generator | 1.4.4 | MIT | https://github.com/kazuhikoarase/qrcode-generator |

PDF.js local auxiliary assets: `pdfjs/cmaps`, `pdfjs/standard_fonts`, `pdfjs/wasm`,
`pdfjs/iccs`. License files are preserved in those directories and `pdfjs/LICENSE`.
Pinned archive integrity and per-file SHA-256: `pdfjs-manifest.json`.
Rebuild: `node scripts/vendor-pdfjs.mjs` (Node 22 and tar; network only at vendoring time).

## Normalizzazione PDF locale

qpdf 12.3.2, distribuzione WASM pdfstudio 0.4.0 (Apache-2.0), con zlib e IJG libjpeg.
Questo software si basa in parte sul lavoro dell'Independent JPEG Group.
Licenze, NOTICE, provenienza e checksum in qpdf/. Patch del limite heap a 512 MiB
registrata nel manifest e riproducibile con scripts/vendor-qpdf.mjs. Nessun CDN
runtime; nessun documento inviato a servizi esterni.

## Riconoscimento del testo

Tesseract.js 7.0.0, tesseract.js-core 7.0.0 e tessdata_fast 4.1.0 per italiano
e inglese, distribuiti con licenza Apache-2.0. Il browser richiede il motore
e le lingue al primo utilizzo. [Licenze, modifiche e riproduzione](ocr/README.md).

## Studio

- [Phosphor Icons](https://github.com/phosphor-icons/react), subset di icone bold di @phosphor-icons/react 2.1.10 incorporato in studio-icons.mjs. [Licenza MIT](PHOSPHOR-LICENSE.txt).
- [Caveat](https://github.com/google/fonts/tree/main/ofl/caveat), alfabeto latino 600 in WOFF2 per la firma digitata. [SIL Open Font License 1.1](fonts/OFL-Caveat.txt).
