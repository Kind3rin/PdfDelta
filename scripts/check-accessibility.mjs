// Automated checks on the local site. Gradient contrast, reading order and
// actual assistive technology interactions still need manual verification.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import verification from '../verify-local.js';

process.env.PLAYWRIGHT_BROWSERS_PATH ||= fileURLToPath(new URL('../dist/playwright-browsers', import.meta.url));
const { chromium } = await import('@playwright/test');
const axe = fileURLToPath(import.meta.resolve('axe-core/axe.min.js'));
const { server, origin } = await verification.startStaticServer();
const review = new Set();
let failures = 0, checks = 0;

async function inspect(page, screen) {
  const label = `${page.viewportSize().width}px · ${screen}`;
  const { violations, incomplete, overflow } = await page.evaluate(async () => {
    await document.fonts.ready;
    const report = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations', 'incomplete'],
    });
    const summarize = rule => ({
      id: rule.id,
      targets: rule.nodes.map(node => node.target.join(' ')),
      message: rule.nodes[0]?.failureSummary,
    });
    return {
      violations: report.violations.map(summarize),
      incomplete: report.incomplete.map(summarize),
      overflow: Math.max(document.documentElement.scrollWidth - window.innerWidth,
        ...[...document.querySelectorAll('dialog[open]')].map(dialog => dialog.scrollWidth - dialog.clientWidth)),
    };
  });
  checks++;
  console.log(`${label} · violazioni ${violations.length} · verifiche manuali ${incomplete.length}`);
  for (const { id, targets, message } of violations) {
    failures++;
    console.error(`  ${id} (${targets.length}) · ${targets.slice(0, 5).join(', ')}\n  ${message}`);
  }
  for (const { id, targets } of incomplete) {
    const sample = targets.slice(0, 5).join(', ') + (targets.length > 5 ? '…' : '');
    review.add(`${screen} · ${id} (${targets.length}) · ${sample}`);
  }
  if (overflow > 0) {
    failures++;
    console.error(`  La pagina o una finestra di dialogo presenta uno scorrimento orizzontale di ${overflow}px`);
  }
}

async function checkViewport(browser, width, height) {
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800,
    locale: 'it-IT', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  page.on('pageerror', error => { failures++; console.error(error); });
  await page.addInitScript({ path: axe });
  async function load(path) {
    await page.goto(origin + path);
    await page.locator('#visualWorkspace[data-flow="ready"]').waitFor({ state: 'attached' });
  }
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(/\/(pdf-lib\.min\.js|pdf\.worker\.min\.mjs)$/, async route => {
    if (route.request().url().endsWith('pdf-lib.min.js')) await gate;
    else await readerGate;
    await route.continue();
  });
  let releaseReader;
  const readerGate = new Promise(resolve => { releaseReader = resolve; });
  try {
    await page.goto(origin + '/?fbclid=accessibility', { waitUntil: 'domcontentloaded' });
    await page.locator('#homeUpload').waitFor();
    await inspect(page, 'Catalogo durante l’avvio');
    await page.locator('#homeDemo').click();
    await page.locator('#engineWait').waitFor();
    await inspect(page, 'Avvio degli strumenti');
    release();
    await page.locator('#demoWait').waitFor();
    await inspect(page, 'Apertura dell’esempio');
    releaseReader();
    await page.locator('#studioPages').click();
    await page.locator('#wsExport:enabled').waitFor();
  } finally { release(); releaseReader(); }
  await page.unrouteAll({ behavior: 'wait' });
  await load('/');
  await inspect(page, 'Home chiara');
  await page.locator('.view-switch [aria-label="Elenco"]').click();
  await inspect(page, 'Strumenti in elenco');
  await page.locator('#homeSearch').fill('200 kb');
  await inspect(page, 'Ricerca con un limite');
  await page.locator('#homeSearch').press('Escape');
  await page.locator('.view-switch [aria-label="Griglia"]').click();
  await page.locator('#themeToggle').click();
  await page.locator('html[data-theme="dark"]').waitFor();
  await page.locator('#seeAll').click();
  await inspect(page, 'Catalogo scuro');
  await page.locator('[data-home-tool="merge"]').click();
  await page.locator('#flowOpen').waitFor();
  await inspect(page, 'Documento vuoto');
  await load('/');
  await page.locator('[data-home-tool="office-to-pdf"]').click();
  await page.locator('#officePick').waitFor();
  await inspect(page, 'Scelta Office');
  await page.locator('#officeAllSamples').click();
  await page.locator('#officeSave').waitFor();
  await page.locator('#officeSheet canvas').waitFor();
  await inspect(page, 'Anteprima Word');
  await page.locator('#officeList button').nth(1).click();
  await page.locator('#officeSheet canvas').waitFor();
  await inspect(page, 'Impostazioni Excel');
  await page.locator('#officeArea').selectOption('all');
  await page.locator('#officeSave').waitFor();
  await page.locator('#officeSheet canvas').waitFor();
  await inspect(page, 'Celle fuori stampa');
  await page.locator('#officeList button').nth(2).click();
  await page.locator('#officeSheet canvas').waitFor();
  await inspect(page, 'Diapositive PowerPoint');
  await page.locator('#officeInclude').uncheck();
  await inspect(page, 'Pagina esclusa');
  await load('/');
  await page.locator('[data-home-tool="scan-to-pdf"]').click();
  await page.locator('#scanPick').waitFor();
  await inspect(page, 'Scanner vuoto');
  await page.locator('#scanExample').click();
  await page.locator('.scanner-crop-frame').waitFor();
  await page.locator('#scanWait').waitFor({ state: 'hidden' });
  await inspect(page, 'Ritaglio prospettico');
  await page.locator('#scanResult').click();
  await page.locator('.scan-sheet canvas').waitFor();
  await inspect(page, 'Scansione raddrizzata');
  await page.locator('#scanRotate').click();
  await page.locator('#scanClose').click();
  await page.locator('#scanExit[open]').waitFor();
  await inspect(page, 'Conferma uscita scanner');
  await page.locator('#scanDiscard').click();
  await load('/?demo=proteggi');
  await page.locator('#protectPassword').waitFor();
  await inspect(page, 'Protezione con password');
  await page.locator('#protectSubmit').click();
  await inspect(page, 'Errore password');
  await page.locator('#protectGenerate').click();
  await page.locator('#protectShow').click();
  const saved = page.waitForEvent('download');
  await page.locator('#protectSubmit').click();
  const path = await (await saved).path();
  await page.locator('#wsExport').click();
  await page.locator('#saveProtected').waitFor();
  await inspect(page, 'Scelta protezione copia');
  await load('/');
  const input = page.locator('#wsFiles');
  await input.setInputFiles({ name: 'Esempio.pdf', mimeType: 'application/pdf', buffer: await readFile(path) });
  await page.locator('#passwordInput').waitFor();
  await inspect(page, 'Apertura con password');
  await load('/?demo=dividi');
  await page.locator('#splitOutline').click();
  await page.locator('#splitGrid canvas').first().waitFor();
  await inspect(page, 'Divisione in capitoli');
  if (await page.locator('#splitSwitch').isVisible()) await page.locator('#splitSwitch').click();
  await inspect(page, 'Rinomina parti');
  await page.locator('#splitClose').click();
  await page.evaluate(async () => {
    const pdf = await window.PDFLib.PDFDocument.create();
    pdf.addPage();
    const dt = new DataTransfer();
    dt.items.add(new File([await pdf.save()], 'Allegato.pdf', { type: 'application/pdf' }));
    const input = document.getElementById('wsFiles');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('#wsMerge li').first().waitFor();
  await inspect(page, 'Ordine dei PDF');
  await load('/?demo=proposta');
  await page.locator('#studioSheet[aria-busy="false"]').waitFor();
  await inspect(page, 'Pagina aperta nello studio');
  await page.locator('#studioPages').click();
  await page.locator('#wsExport:enabled').waitFor();
  await inspect(page, 'Documento di esempio');
  const firstPage = page.locator('[data-page]').first();
  await firstPage.click();
  await inspect(page, 'Pagina selezionata');
  await firstPage.click();
  await page.locator('#flowAllTools').click();
  await page.locator('#toolSearch').waitFor();
  await inspect(page, 'Scelta strumento');
  await page.keyboard.press('Escape');
  await page.locator('[data-flow-tool="compress-scan"]').click();
  await page.locator('#runTool:enabled').waitFor();
  await inspect(page, 'Compressione');
  await page.locator('#wsCompressionTarget').click();
  await page.locator('.compression-preview[data-ready][data-single]').waitFor();
  await inspect(page, 'Limite di peso');
  await load('/?demo=compressione');
  await page.locator('.compression-preview[data-ready]:not([data-single])').waitFor();
  await inspect(page, 'Anteprima compressa');
  await page.locator('#ctValue').fill('1');
  await page.locator('#ctRun').click();
  await page.locator('#compressionDialog[data-state=miss] .compression-preview[data-ready]').waitFor();
  await inspect(page, 'Limite superato');
  await load('/?demo=modulo');
  await page.locator('#studioSheet[aria-busy="false"]').waitFor();
  await page.locator('#studioFill').click();
  await inspect(page, 'Compilazione modulo');
  await page.keyboard.press('Escape');
  await page.locator('#studioFields').click();
  await page.locator('.field-types [data-type="dropdown"]').click();
  await inspect(page, 'Creazione elenco compilabile');
  await page.keyboard.press('Escape');
  await load('/?demo=firma');
  await page.locator('#studioSheet[aria-busy="false"]').waitFor();
  await page.locator('#studioSign').click();
  await page.locator('#studioSignatureType').click();
  await inspect(page, 'Firma sulla pagina');
  await page.keyboard.press('Escape');
  await page.locator('#studioPages').click();
  await page.locator('[data-flow-tool="edit-pdf"]').click();
  await page.locator('#editorPageInfo', { hasText: '1 / 3' }).waitFor();
  await inspect(page, 'Editor');
  await load('/?demo=confronto');
  await page.locator('#wsPreview #wsCompareSlider').waitFor();
  await inspect(page, 'Confronto');
  await page.locator('[data-compare="text"]').click();
  await page.locator('#wsTextChanges').waitFor();
  await inspect(page, 'Confronto del testo');
  await page.keyboard.press('Escape');
  await page.locator('#wsHistory').click();
  await page.locator('#versionPaper canvas').waitFor();
  await inspect(page, 'Cronologia');
  await page.locator('#versionsClear').click();
  await page.locator('#versionsConfirm').waitFor();
  await inspect(page, 'Conferma rimozione versioni');
  await load('/?demo=misto');
  await page.locator('#ocrStart:enabled').waitFor();
  await inspect(page, 'OCR su pagine miste');
  await page.locator('#ocrStart').click();
  await page.locator('#ocrReview').waitFor();
  await inspect(page, 'Risultato OCR');
  await page.locator('#ocrReview').click();
  await page.locator('#ocrCorrection').waitFor();
  await inspect(page, 'Verifica OCR');
  await page.close();
}

let browser;
try {
  browser = await chromium.launch();
  for (const [width, height] of [[1440, 940], [390, 844], [320, 640]]) {
    await checkViewport(browser, width, height);
  }
  for (const item of review) console.log('Verifica manuale · ' + item);
  console.log(`${checks} schermate analizzate in Chromium · ${failures} errori`);
  if (failures) process.exitCode = 1;
} finally {
  await browser?.close();
  server.close();
}
