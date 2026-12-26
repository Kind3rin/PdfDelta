import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import local from '../../verify-local.js';
import PDFLib from '../../vendor/pdf-lib.min.js';
import { tools } from '../../tool-catalog.mjs';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });
const url = () => process.env.PDFDELTA_TEST_URL || site.origin;
const ready = page => expect(page.locator('#studioSheet[aria-busy=false]')).toBeVisible();

async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'),page.locator('#wsExport').click()]);
  return readFile(await file.path());
}
async function inspect(page, bytes) {
  return page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({data: Uint8Array.from(atob(data), c => c.charCodeAt(0)),owner:'workspace'});
    try {
      const doc = await task.promise;
      const pages = [];
      for (let i=1; i<=doc.numPages; i++) {
        const sheet = await doc.getPage(i);
        const text = (await sheet.getTextContent()).items.map(t => t.str).join(' ');
        const images = (await sheet.getOperatorList()).fnArray.filter(n => n === pdfjsLib.OPS.paintImageXObject).length;
        pages.push({text,images,angle:sheet.rotate});
      }
      return pages;
    } finally { await task.destroy(); }
  },bytes.toString('base64'));
}

test('open proposal, write, sign the last page, undo, redo and download locally', async ({page}) => {
  const errors = [], external = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (/^https?:/.test(r.url()) && (r.method() !== 'GET' || new URL(r.url()).origin !== new URL(url()).origin)) external.push(r.url());
  });
  await page.goto(new URL('?demo=proposta&fbclid=mobile',url()).href);
  await ready(page);
  await expect(page.locator('#studioNum')).toHaveText('1 di 3');
  await expect(page.locator('#wsExport')).toBeInViewport();
  await page.locator('#studio [data-pen=text]').click();
  await page.locator('#studioSheet').click({position:{x:50,y:70}});
  await page.locator('#studioTextInput').fill('Revisione del progetto');
  await page.locator('[aria-label="Conferma testo"]').click();
  await page.locator('#studioSign').click();
  await page.locator('#studioSignatureType').click();
  await page.locator('#studioSignatureName').fill('Andrea Forma');
  await page.locator('#studioSignatureConfirm').click();
  await expect(page.locator('#studioNum')).toHaveText('3 di 3');
  await expect(page.locator('#studioSelection')).toBeVisible();
  await page.locator('#wsUndo').click();
  await expect(page.locator('#wsRedo')).toBeEnabled();
  await page.locator('#wsRedo').click();
  const result = await inspect(page, await download(page));
  expect(result).toHaveLength(3);
  expect(result[0].text).toContain('Revisione del progetto');
  expect(result[0].text).toContain('Proposta di progetto');
  expect(result[2].text).toContain('Firma per approvazione');
  expect(result[2].images).toBe(1);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
  await page.reload();
  await ready(page);
  await expect(page.locator('#wsUndo')).toBeDisabled();
  await expect(page.locator('#studioSignatureName')).toHaveCount(0);
});

test('one local file, marks across page changes and a catalog operation share the same PDF',async ({page}) => {
  const original = await PDFLib.PDFDocument.create();
  original.addPage([340,480]);
  original.addPage([300,450]);
  await page.goto(url());
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow','ready');
  await page.locator('#wsFiles').setInputFiles({name:'Bozza.pdf',mimeType:'application/pdf',buffer:Buffer.from(await original.save())});
  await ready(page);
  await page.locator('#studioNext').click();
  await ready(page);
  await page.locator('#studioSheet').click({position:{x:50,y:90}});
  await page.locator('#studioContext [aria-label="Scrivi qui"]').click();
  await page.locator('#studioTextInput').fill('Solo seconda');
  await page.locator('#studioTextInput').press('Enter');
  await page.locator('#studio [data-pen=highlight]').click();
  await page.locator('#studioSheet').click({position:{x:44,y:130}});
  await expect(page.locator('#studioSelection')).toBeVisible();
  await page.locator('#studioPrev').click();
  await expect(page.locator('#studioNum')).toHaveText('1 di 2');
  await page.locator('#studioTools').click();
  await expect(page.locator('#toolSearch')).toBeFocused();
  await page.locator('#toolSearch').fill('filigrana');
  await page.locator('[data-tool="watermark"] strong').click();
  await page.locator('[data-option="text"]').fill('VISTO');
  await page.locator('#runTool').click();
  await expect(page.locator('#wsTitle')).toHaveText('Bozza-filigrana.pdf');
  await page.locator('#studioOpen').click();
  await ready(page);
  const result = await inspect(page, await download(page));
  expect(result.map(p => p.text)).toEqual([expect.stringContaining('VISTO'),expect.stringContaining('VISTO')]);
  expect(result[0].text).not.toContain('Solo seconda');
  expect(result[1].text).toContain('Solo seconda');
});

test('studio exposes the complete available tool catalog and returns to a selected page',async ({page}) => {
  await page.goto(new URL('?demo=proposta',url()).href);
  await ready(page);
  await page.locator('#studioTools').click();
  await expect(page.locator('#flowToolPicker')).toBeVisible();
  const ids = await page.locator('#flowToolPicker [data-tool]').evaluateAll(nodes => nodes.map(n => n.dataset.tool));
  expect([...new Set(ids)].sort()).toEqual(tools.filter(t => t.status !== 'bloccato').map(t => t.id).sort());
  await page.keyboard.press('Escape');
  await page.locator('#studioPages').click();
  await page.locator('[data-position="1"]').click();
  await page.locator('#studioOpen').click();
  await ready(page);
  await expect(page.locator('#studioNum')).toHaveText('2 di 3');
  await page.locator('#studioHome').click();
  await expect(page.locator('#homeResume')).toBeVisible();
  await page.locator('#homeResume').click();
  await ready(page);
  await expect(page.locator('#studioNum')).toHaveText('2 di 3');
});
