import assert from 'node:assert/strict';
import test from 'node:test';
import { tools } from './tool-catalog.mjs';
import { findTools } from './tool-search.mjs';

const active = tools.filter(tool => ['attivo', 'parziale'].includes(tool.status));
const ids = query => findTools(active, query).map(tool => tool.id);

test('every active tool can be found by name and a blank search preserves the supplied order', () => {
  const reversed = Object.freeze([...active].reverse());
  assert.deepEqual(findTools(reversed, ' \t '), reversed);
  for (const tool of reversed) assert.equal(findTools(reversed, tool.name)[0], tool, tool.name);
});

test('everyday Italian requests rank the intended action first', () => {
  const examples = {
    'compress-scan': ['riduci il peso', 'PDF troppo pesante', 'scadenza 500 kb', 'massimo 2MB'],
    merge: ['mettere insieme', 'Come posso unire due PDF?'],
    split: ['separa il PDF', 'dividi a 200 kb'], 'remove-pages': ['togli una pagina'],
    ocr: ['rendilo ricercabile', 'testo da una scansione'],
    'edit-pdf': ['mettere la firma'], redact: ['nascondi dati'],
    'scan-to-pdf': ['scansiona con telefono', 'Scansionare un documento con il telefono'],
    protect: ['metti una password'], 'reorder-pages': ['cambia l’ordine delle pagine'],
  };
  for (const [id, queries] of Object.entries(examples)) {
    for (const query of queries) assert.equal(ids(query)[0], id, query);
  }
});

test('source and destination distinguish Office and image conversions', () => {
  for (const [query, id] of [
    ['da Word a PDF', 'office-to-pdf'], ['PDF in Word', 'pdf-to-word'],
    ['converti .xlsx in PDF', 'office-to-pdf'], ['PDF → Excel', 'pdf-to-excel'],
    ['Power Point in PDF', 'office-to-pdf'], ['pdf in pptx', 'pdf-to-powerpoint'],
    ['converti foto in pdf', 'images-to-pdf'], ['PDF in JPEG', 'pdf-to-jpg'],
    ['PNG in PDF', 'images-to-pdf'], ['pdf in png', 'pdf-to-images'],
  ]) assert.deepEqual(ids(query), [id], query);
});

test('catalog, startup, comparisons and keyboard shortcuts retain their search results', () => {
  for (const [query, id] of [
    ['firma', 'edit-pdf'], ['vuoto', 'blank-pdf'], ['Unisci PDF', 'merge'], ['unisci', 'merge'],
    ['estrai pagine', 'extract-pages'], ['dividi per range', 'split-ranges'], ['Dividi PDF', 'split'],
    ['filigrana', 'watermark'], ['Excel', 'pdf-to-excel'], ['PowerPoint', 'pdf-to-powerpoint'],
    ['Word', 'pdf-to-word'], ['ACCESSIBILITA', 'audit'],
  ]) assert.equal(ids(query)[0], id, query);
  assert.ok(!ids('Unisci PDF').includes('split'));
  assert.deepEqual(ids('confronta'), ['compare-text', 'compare-visual']);
  assert.ok(ids('firma').includes('sign-text'));
  assert.ok(ids('Word').includes('office-to-pdf'));
  assert.ok(!ids('Word').includes('protect')); // "password"
});

test('typing mistakes fall back to known commands only when there are no direct hits', () => {
  for (const query of ['compirmi', 'compimi', 'comprrimi', 'comprini']) assert.equal(ids(query)[0], 'compress-scan', query);
  assert.equal(ids('unisic')[0], 'merge');
  assert.equal(ids('firna')[0], 'edit-pdf');
  assert.ok(!ids('forma').includes('edit-pdf'));
  for (const query of ['zzzz', 'attività inesistente', 'rimuovi password', '.*']) assert.deepEqual(ids(query), []);
});

test('aliases stay inside the selected category and visible labels rank above descriptions', () => {
  const privacy = active.filter(tool => tool.category === 'Privacy');
  for (const query of ['mettere insieme', 'pdf in word', 'comprrimi']) assert.deepEqual(findTools(privacy, query), []);
  const labels = { protect: ['Custodia', 'Con chiave'], redact: ['Anonimizza', 'Custodia'] };
  assert.equal(findTools(privacy, 'custodia', labels)[0].id, 'protect');
  assert.equal(findTools(privacy, 'chiave', labels)[0].id, 'protect');
});
