// Recreate the downloadable examples from the real UI for interoperability checks.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import verification from '../verify-local.js';

const folder = 'dist/office-proof';
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({ executablePath: verification.chromePath });
const site = await verification.startStaticServer();
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.on('pageerror', console.error);
  page.setDefaultTimeout(10000);
  async function save(button, name) {
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator(button).click()]);
    await download.saveAs(join(folder, name));
    console.log(name, download.suggestedFilename());
  }
  for (const [demo, extension, modes] of [
    ['word', 'docx', ['editable', 'flow', 'visual']],
    ['excel', 'xlsx', ['tables', 'rows']],
    ['powerpoint', 'pptx', ['editable', 'visual']],
  ]) {
    await page.goto(site.origin + '/?demo=' + demo);
    await page.waitForSelector('#runTool:enabled');
    if (demo === 'word') await save('#wsExport', 'source.pdf');
    for (const mode of modes) {
      await page.selectOption('#toolOptions [data-option="mode"]', mode);
      await save('#runTool', mode + '.' + extension);
    }
  }
  await page.goto(site.origin + '/?demo=proposta');
  await page.locator('[data-page]').nth(1).click();
  await page.locator('[data-edit="rotate"]').click();
  await page.click('#wsOtherFormats');
  await page.click('[data-export-tool="pdf-to-word"]');
  await save('#runTool', 'rotated.docx');
  await page.goto(site.origin + '/?demo=office');
  await page.waitForSelector('#officeJoin', { timeout: 30000 });
  await save('#officeJoin', 'Forma.pdf');
  await save('#officeSave', 'Forma.zip');
  for (const ext of ['docx', 'xlsx', 'pptx']) {
    const bytes = await page.evaluate(async ext => {
      const { officeExample } = await import(new URL('./office-examples.mjs', document.getElementById('entry').src).href);
      const source = await officeExample(ext, new AbortController().signal);
      return [...new Uint8Array(await source.arrayBuffer())];
    }, ext);
    await writeFile(join(folder, 'Forma.' + ext), Uint8Array.from(bytes));
  }
} finally {
  site.server.close();
  await browser.close();
}
