# Verifica dei flussi nel browser

Il 26 dicembre 2026 la suite locale su Windows ha completato **150 prove su 150**. Ogni motore ha eseguito gli stessi 25 casi in due dimensioni. Le [istruzioni di esecuzione](../tests/browser/README.md) includono anche la matrice Linux di GitHub Actions.

| Motore Playwright | Desktop 1440 × 1050 | Schermo stretto 390 × 844 |
| --- | ---: | ---: |
| Chromium | 25/25 | 25/25 |
| Firefox | 25/25 | 25/25 |
| WebKit | 25/25 | 25/25 |

## Cosa viene controllato

- Ricerca, preferiti, tema, esempio e creazione senza file iniziale.
- Importazione, errori recuperabili, tutela della sessione e riapertura di un download reale.
- Selezione, ordine, rotazioni, duplicazione, anteprima, confronto e riciclo delle miniature.
- Testo e firme dopo il trascinamento. La prova con due sorgenti verifica che firmare il secondo foglio conservi anche il primo.
- Compressione, risparmio effettivo, conservazione del testo nel caso automatico, alternativa raster, interruzione e nomi duplicati negli archivi.

I test esaminano anche i byte esportati. La [verifica degli output](OUTPUT-VERIFICATION.md) copre separatamente i 74 strumenti. Le [misure delle prestazioni](CASE-STUDY.md) usano documenti sintetici, con tempi riferiti alla macchina indicata.

## Limiti

Il profilo stretto simula tocchi. Firefox usa una finestra ridotta senza emulazione mobile completa. Restano da verificare Safari su iPhone, Android su hardware reale, lettori di schermo e accesso Google con un account reale. I test automatizzati dell'account usano dati simulati. Una prova con utenti alle prime armi servirà a misurare gli errori e il tempo necessario per completare il lavoro.
