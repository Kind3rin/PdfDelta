import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import local from '../../verify-local.js';
import PDFLib from '../../vendor/pdf-lib.min.js';

let site;
test.use({serviceWorkers:'block'});
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { site.server.closeAllConnections(); site.server.close(); });

async function open(page, demo) {
  const url = new URL('?demo=' + demo, process.env.PDFDELTA_TEST_URL || site.origin);
  const external = [];
  page.on('pageerror', e => external.push(e.message));
  page.on('request', r => {
    if (/^https?:/.test(r.url()) && (r.method() !== 'GET' || new URL(r.url()).origin !== url.origin)) external.push(r.url());
  });
  await page.goto(url.href);
  await expect(page.locator('#studioSheet[aria-busy=false]')).toBeVisible();
  return external;
}

async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'),page.locator('#wsExport').click()]);
  return PDFLib.PDFDocument.load(await readFile(await file.path()));
}

test('fill once, undo and redo the whole form, then edit its widgets outside Studio', async ({page}) => {
  const external = await open(page, 'modulo');
  const apply = page.locator('.field-dialog .primary');
  const name = page.getByLabel('Nome e cognome');
  const email = page.getByLabel('Email');
  const session = page.getByRole('combobox',{name:'Sessione'});
  const program = page.getByLabel('Ricevi il programma');
  await page.locator('#studioFill').click();
  await apply.click();
  await expect(page.locator('.field-alert')).toContainText('Nome e cognome');
  await name.fill('Renée Test');
  await email.fill('test@example.invalid');
  await session.selectOption('Pomeriggio');
  await program.check();
  await apply.click();
  await page.locator('#wsUndo').click();
  await page.locator('#studioFill').click();
  for (const control of [name,email,session]) await expect(control).toHaveValue('');
  await expect(program).not.toBeChecked();
  await page.locator('.field-cancel').click();
  await page.locator('#wsRedo').click();
  const pdf = await download(page);
  const form = pdf.getForm();
  expect(form.getFields()).toHaveLength(4);
  expect(form.getTextField('Nome e cognome').isRequired()).toBe(true);
  expect(form.getTextField('Nome e cognome').getText()).toBe('Renée Test');
  expect(form.getTextField('Email').getText()).toBe('test@example.invalid');
  expect(form.getDropdown('Sessione').getSelected()).toEqual(['Pomeriggio']);
  expect(form.getCheckBox('Ricevi il programma').isChecked()).toBe(true);
  form.getTextField('Nome e cognome').setText('Altro nome');
  form.getDropdown('Sessione').select('Mattina');
  form.getCheckBox('Ricevi il programma').uncheck();
  const widgets = await page.evaluate(async data => {
    const task = window.pdfjsLib.getDocument({data: Uint8Array.from(atob(data), c => c.charCodeAt(0)),owner:'workspace'});
    try {
      const doc = await task.promise;
      const fields = await (await doc.getPage(1)).getAnnotations();
      return Object.fromEntries(fields.map(f => [f.fieldName,f.fieldValue]));
    } finally { await task.destroy(); }
  },Buffer.from(await pdf.save()).toString('base64'));
  expect(widgets['Nome e cognome']).toBe('Altro nome');
  expect(widgets.Sessione).toEqual(['Mattina']);
  expect(widgets['Ricevi il programma']).toBe('Off');
  expect(external).toEqual([]);
});

test('add, edit and duplicate a field, then place a dropdown directly on the sheet', async ({page},info) => {
  if (info.project.use.hasTouch) await page.setViewportSize({width:320,height:568});
  const external = await open(page, 'proposta');
  const context = label => page.locator('#studioContext').getByRole('button',{name:label,exact:true});
  const apply = page.locator('.field-dialog .primary');
  await page.locator('#studioFields').click();
  await page.locator('#fieldName').fill('Provincia');
  await page.locator('#fieldText').fill('Padova');
  await apply.click();
  await context('Modifica campo').click();
  await page.locator('#fieldText').fill('Venezia');
  await apply.click();
  await context('Duplica elemento').click();
  await context('Compila').click();
  await page.getByLabel('Provincia 1').fill('Vicenza');
  await apply.click();
  await page.locator('#studioSheet').click({position:{x:50,y:80}});
  await context('Campo').click();
  await page.locator('.field-types [data-type=dropdown]').click();
  await page.locator('#fieldName').fill('Orario');
  await page.locator('#fieldChoices').fill('Mattina\nmattina');
  await apply.click();
  await expect(page.locator('.field-alert')).toContainText('duplicate');
  await page.locator('#fieldChoices').fill('Mattina\nSera');
  await page.locator('#fieldChoice').selectOption('Sera');
  await apply.click();
  await context('Fine').click();
  await page.locator('#studioFields').click();
  await page.locator('.field-types [data-type=checkbox]').click();
  await page.locator('#fieldName').fill('Conferma');
  await apply.click();
  const form = (await download(page)).getForm();
  const rect = field => field.acroField.getWidgets()[0].getRectangle();
  const checkbox = rect(form.getCheckBox('Conferma'));
  for (const name of ['Provincia','Provincia 1']) {
    const text = rect(form.getTextField(name));
    expect(checkbox.y + checkbox.height <= text.y || text.y + text.height <= checkbox.y).toBe(true);
  }
  expect(form.getTextField('Provincia').getText()).toBe('Venezia');
  expect(form.getTextField('Provincia 1').getText()).toBe('Vicenza');
  expect(form.getDropdown('Orario').getOptions()).toEqual(['Mattina','Sera']);
  expect(form.getDropdown('Orario').getSelected()).toEqual(['Sera']);
  expect(external).toEqual([]);
});
