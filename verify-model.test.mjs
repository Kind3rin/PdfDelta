import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PageHistory, needsComposition } from './workspace-model.mjs';
import { inflateSync } from 'node:zlib';
import PDFLib from './vendor/pdf-lib.min.js';
import { createMarkWriter, markBox, markTextItems, paintMarks, textWidth, validateField, validateMarks } from './studio-marks.mjs';
const make = () => { const h = new PageHistory(); h.commit(['a', 'b', 'c', 'd'].map(id => ({ id, rotation: 0 }))); return h; };
test('initial import is the history base and cannot undo to an empty document', () => {
  const h = make(); assert.equal(h.canUndo, false); h.undo(); assert.equal(h.pages.length, 4);
});
test('history retains all 50 undo steps after eviction and releases discarded sources', () => {
  const h = new PageHistory();
  for (let i = 0; i <= 60; i++) h.commit([{ id: String(i), source: 'source-' + i, rotation: 0 }]);
  assert.equal(h.entries.length, 51); assert.equal(h.sourceIds.size, 51);
  assert.equal(h.sourceIds.has('source-9'), false);
  let undone = 0; while (h.canUndo) { h.undo(); undone++; }
  assert.equal(undone, 50); assert.equal(h.pages[0].source, 'source-10');
  h.commit([{ id: 'new', source: 'new-source', rotation: 0 }]);
  assert.deepEqual([...h.sourceIds], ['source-10', 'new-source']); assert.equal(h.canRedo, false);
});
test('non contiguous page selection moves one position preserving order', () => {
  const h = make(); h.move(new Set(['a', 'c']), 1);
  assert.deepEqual(h.pages.map(p => p.id), ['b', 'a', 'd', 'c']);
  h.undo(); assert.deepEqual(h.pages.map(p => p.id), ['a', 'b', 'c', 'd']);
  h.redo(); assert.deepEqual(h.pages.map(p => p.id), ['b', 'a', 'd', 'c']);
});
test('new edits discard redo, retain original page transforms', () => {
  const h = make(); h.rotate(new Set(['a'])); h.undo(); h.remove(new Set(['b']));
  assert.equal(h.canRedo, false); assert.equal(h.pages[0].rotation, 0);
  h.undo(); assert.equal(h.pages.length, 4);
});
test('all-page deletion rejected and empty movement terminates', () => {
  const h = make(); assert.throws(() => h.remove(new Set(['a', 'b', 'c', 'd'])));
  assert.equal(h.pages.length, 4); new PageHistory().move(new Set(), 1);
});
test('drag reorders only the intended page and rotation wraps', () => {
  const h = make(); h.moveTo('d', 'b');
  assert.deepEqual(h.pages.map(p => p.id), ['a', 'd', 'b', 'c']);
  for (let i = 0; i < 4; i++) h.rotate(new Set(['d']));
  assert.equal(h.pages[1].rotation, 0);
});

const sources = new Map([
  ['a', { rotations: [0, 90, 180] }],
  ['b', { rotations: [270, 0] }],
  ['c', { rotations: [0] }],
]);
function documentPages(source) {
  return sources.get(source).rotations.map((rotation, index) => ({ id: source + index, source, index, rotation }));
}

test('history labels and changed positions follow real edits, including removing the last page', () => {
  const h = new PageHistory();
  const input = documentPages('a');
  h.commit(input, 'Documento aperto');
  input[1].rotation = 0;
  assert.equal(h.pages[1].rotation, 90);
  h.rotate(new Set(['a1', 'missing']));
  const [, lastCopy] = h.duplicate(new Set(['a1', 'a2']));
  h.move(new Set(['a0', lastCopy]), 1); // only a0 can move
  h.moveTo('a0', 'a2', true);
  h.remove(new Set(['a0', lastCopy]));
  h.remove(new Set(['a2']));
  assert.deepEqual(h.steps, [
    { label: 'Documento aperto', pages: 3, position: 0 },
    { label: 'Pagina ruotata', pages: 3, position: 1 },
    { label: '2 pagine duplicate', pages: 5, position: 2 },
    { label: 'Pagina spostata', pages: 5, position: 0 },
    { label: 'Pagina spostata', pages: 5, position: 1 },
    { label: '2 pagine rimosse', pages: 3, position: 3 },
    { label: 'Pagina rimossa', pages: 2, position: 2 },
  ]);
  h.steps[0].label = 'Changed outside history';
  assert.equal(h.steps[0].label, 'Documento aperto');
});

test('jumping, no-op actions and failed edits preserve redo until the next real edit', () => {
  const h = new PageHistory();
  h.commit(documentPages('a'));
  h.rotate(new Set(['a0', 'a1']));
  h.commit([...h.pages, ...documentPages('b')], 'File aggiunto');
  assert.equal(h.goTo(0), true);
  for (const index of [-1, 0, 3, 1.5, '2', null, NaN]) assert.equal(h.goTo(index), false);
  assert.equal(h.cursor, 0);
  h.move(new Set(['a0']), -1);
  h.moveTo('a0', 'a1');
  h.rotate(new Set());
  h.remove(new Set(['b1']));
  h.duplicate(new Set());
  h.commit(documentPages('a'), 'No-op');
  assert.throws(() => h.commit([]));
  assert.throws(() => h.duplicate(new Set(['a0']), 3));
  assert.equal(h.steps.length, 3);
  assert.deepEqual([...h.sourceIds], ['a', 'b']);
  assert.equal(h.redo(), true);
  assert.equal(h.steps[h.cursor].label, '2 pagine ruotate');
  assert.equal(h.goTo(2), true);
  assert.equal(h.pages.length, 5);
  h.goTo(0);
  h.move(new Set(['a0', 'a1']), 1);
  assert.equal(h.canRedo, false);
  assert.deepEqual(h.steps.map(step => step.label), ['Modifica', '2 pagine spostate']);
  assert.deepEqual([...h.sourceIds], ['a']);
});

test('the 51 retained versions keep their labels and cursor in sync after eviction', () => {
  const h = new PageHistory();
  for (let n = 0; n < 60; n++) h.commit([...documentPages('a'), { id: String(n), rotation: 0 }], 'Stato ' + n);
  assert.equal(h.cursor, 50);
  assert.equal(h.steps.length, 51);
  for (const [i, step] of h.steps.entries()) {
    h.goTo(i);
    assert.equal(step.label, 'Stato ' + h.pages.at(-1).id);
    assert.equal(step.position, i ? 3 : 0);
  }
});

test('discard retains the current version alone, clear forgets the document and does not restore stale undo', () => {
  const h = new PageHistory();
  h.commit(documentPages('a'));
  h.commit(documentPages('b'));
  const first = h.duplicate(new Set(['b1']));
  h.commit(documentPages('c'));
  h.undo();
  const current = h.pages;
  h.discardOthers();
  assert.deepEqual(h.entries, [current]);
  assert.deepEqual(h.steps, [{ label: 'Documento attuale', pages: 3, position: 0 }]);
  assert.equal(h.cursor, 0);
  assert.deepEqual([...h.sourceIds], ['b']);
  assert.equal(h.undo() || h.redo(), false);
  const next = h.duplicate(first);
  assert.equal(first.has([...next][0]), false);
  assert.equal(h.steps[1].label, 'Pagina duplicata');
  h.clear();
  h.discardOthers();
  assert.deepEqual(h.entries, [[]]);
  assert.deepEqual(h.steps, []);
  assert.equal(h.sourceIds.size, 0);
  assert.equal(h.goTo(1), false);
  h.commit(documentPages('c'), 'Nuovo documento');
  assert.deepEqual(h.steps, [{ label: 'Nuovo documento', pages: 1, position: 0 }]);
  assert.equal(h.canUndo || h.canRedo, false);
});

test('composition checks active source blocks, original rotations, order and interleaving', () => {
  const a = documentPages('a'), b = documentPages('b'), c = documentPages('c');
  for (const pages of [[], a, b, [...b, ...a], [...a, ...c], [{ ...c[0], id: 'copy-1' }]]) {
    assert.equal(needsComposition(pages, sources), false);
  }
  for (const pages of [
    a.slice(0, 2), [a[1], a[0], a[2]], [...a, a[2]], [...c, ...c], [a[0], ...b, a[1], a[2]],
    [{ ...c[0], rotation: 90 }], [{ ...c[0], source: 'missing' }],
  ]) assert.equal(needsComposition(pages, sources), true);
});

test('composition follows edits across imports, jumps, undo, redo and history cleanup', () => {
  const h = new PageHistory();
  const needs = () => needsComposition(h.pages, sources);
  h.commit(documentPages('a'));
  h.rotate(new Set(['a2']));
  h.commit([...h.pages, ...documentPages('b')]);
  assert.equal(needs(), true);
  h.goTo(0);
  assert.equal(needs(), false);
  h.redo();
  assert.equal(needs(), true);
  h.undo();
  h.commit([...h.pages, ...documentPages('c')]);
  assert.equal(needs(), false);
  h.moveTo('c0', 'a2');
  assert.equal(needs(), true);
  h.undo();
  assert.equal(needs(), false);
  h.redo();
  h.discardOthers();
  assert.equal(needs(), true);
});

const highlighter = { id: 'm', kind: 'highlight', x: 10, y: 30, w: 40, h: 12, color: '#ffc000' };

test('studio marks create local, immutable versions and survive rotation, duplication and undo', () => {
  const h = new PageHistory();
  h.commit(documentPages('a'));
  const marks = [{ ...highlighter }];
  assert.equal(h.mark('missing', marks), false);
  assert.equal(h.mark('a1', []), false);
  assert.equal(h.mark('a1', marks, 'Evidenziazione aggiunta'), true);
  assert.deepEqual(h.steps.at(-1), { label: 'Evidenziazione aggiunta', pages: 3, position: 1 });
  assert.equal(h.mark('a1', [{ ...highlighter }]), false);
  marks[0].x = 900;
  marks.length = 0;
  const snapshot = h.pages[1].marks;
  assert.deepEqual(snapshot, [{ ...highlighter, rotation: 90 }]);
  assert.equal(needsComposition(h.pages, sources), true);
  h.rotate(new Set(['a1']));
  assert.equal(h.pages[1].rotation, 180);
  assert.equal(h.pages[1].marks, snapshot);
  const [copy] = h.duplicate(new Set(['a1']));
  h.mark(copy, [{ ...snapshot[0], x: 47 }, { ...highlighter, id: 'b' }]);
  assert.equal(h.pages[1].marks, snapshot);
  assert.equal(h.pages[2].marks[0].x, 47);
  assert.deepEqual(h.pages[2].marks.map(m => m.rotation), [90, 180]);
  assert.equal(h.steps.at(-1).position, 2);
  h.undo();
  assert.equal(h.pages[2].marks, snapshot);
  h.redo();
  assert.equal(h.pages[2].marks[0].x, 47);
  h.goTo(1);
  assert.equal(h.mark('a1', snapshot), false);
  assert.equal(h.canRedo, true);
  assert.equal(h.mark('a1', []), true);
  assert.equal(h.canRedo, false);
  assert.equal(needsComposition(h.pages, sources), false);
  h.undo();
  h.discardOthers();
  assert.equal(needsComposition(h.pages, sources), true);
  assert.deepEqual(h.pages[1].marks, snapshot);
});

test('studio bounds and overlay follow all relative page turns at different raster scales', async () => {
  const mark = { ...highlighter, rotation: 90 };
  for (const [rotation, x, y, w, h, angle] of [
    [90, 10, 30, 40, 12, 0],
    [180, 158, 10, 12, 40, 90],
    [270, 50, 158, 40, 12, 180],
    [0, 30, 50, 12, 40, 270],
  ]) {
    const item = { rotation, marks: [mark] };
    for (const scale of [1, 2.5]) {
      const width = (angle % 180 ? 200 : 100) * scale, height = (angle % 180 ? 100 : 200) * scale;
      const viewport = { width, height, scale };
      assert.deepEqual(markBox(mark, item, viewport), { x, y, w, h, angle });
      const events = [];
      const ctx = {
        save() {}, restore() {},
        setTransform(s) { events.push(s); },
        translate(a, b) { events.push(a, b); },
        rotate(a) { events.push(a); },
        fillRect(a, b, w, h) { events.push(this.fillStyle, this.globalAlpha, a, b, w, h); },
      };
      const canvas = { width, height, getContext: () => ctx };
      await paintMarks(canvas, item, viewport, () => true);
      assert.deepEqual(events, []);
      await paintMarks(canvas, item, viewport);
      assert.deepEqual(events, [scale, x+w/2, y+h/2, angle*Math.PI/180, -20, -6, mark.color, .37, 0, 0, 40, 12]);
    }
  }
});

test('studio accepts local PNG ink and single-line Latin text only', () => {
  const text = { ...highlighter, kind: 'text', text: 'Caffè', size: 18 };
  validateMarks([text, highlighter], PDFLib);
  for (const bad of [{ rotation: 33 }, { x: Infinity }, { h: 0 }, { kind: 'unknown' }, { color: 'red' },
    { kind: 'drawing', src: 'file:///image.png' }, { kind: 'signature', src: 'https://example.invalid/a.png' },
    { text: 'A\nB' }, { text: '🔵' }, { size: 0 }]) {
    assert.throws(() => validateMarks([{ ...text, ...bad }], PDFLib));
  }
});

const fieldMark = {
  id: 'm1', kind: 'field', fieldType: 'text', name: 'Persona', required: true,
  value: 'Rossi', choices: '', x: 40, y: 60, w: 140, h: 30, rotation: 0,
};

test('fields validate before placement and reject ambiguous paths, unsupported values and invalid choices', () => {
  assert.equal(validateField({ fieldType: 'text', name: 'Città', value: 'Caffè • 2,50 €' }), '');
  const dropdown = { fieldType: 'dropdown', choices: '  Sì\r\n No\n', value: 'Sì' };
  for (const valid of [dropdown, { ...dropdown, value: '' }, { fieldType: 'checkbox', value: 'yes' }]) {
    validateMarks([{ ...fieldMark, ...valid }], PDFLib);
  }
  for (const invalid of [
    { name: ' ' }, { name: 'nome.cognome' }, { name: 'a\u202eb' }, { name: 'a'.repeat(81) },
    { required: 'true' }, { fieldType: 'script' }, { value: 'a\nb' }, { value: 'a'.repeat(501) }, { value: '📱' },
    { fieldType: 'checkbox', value: 'false' }, { ...dropdown, value: 'Forse' },
    { ...dropdown, choices: 'Sì' }, { ...dropdown, choices: 'Sì\nsì' }, { ...dropdown, choices: 'Sì\n\nNo' },
    { ...dropdown, choices: 'Sì\n東京' }, { ...dropdown, choices: 'Sì\n' + 'a'.repeat(101) },
  ]) {
    const mark = { ...fieldMark, ...invalid };
    assert.ok(validateField(mark));
    assert.throws(() => validateMarks([mark], PDFLib));
  }
});

test('the dropdown indicator leaves room for both the empty hint and a selected option', async () => {
  for (const value of ['', 'Mattina']) {
    const mark = { ...fieldMark, fieldType: 'dropdown', w: 70, name: 'Sessione', choices: 'Mattina\nSera', value };
    const points = [];
    let label, right;
    const ctx = {
      save() {}, restore() {}, setTransform() {}, translate() {}, rotate() {},
      fillRect() {}, strokeRect() {}, beginPath() {}, stroke() {},
      measureText: text => ({ width: text.length * 52 }),
      fillText(text, x, y, width) { label = text; right = x + width; },
      moveTo(x) { points.push(x); }, lineTo(x) { points.push(x); },
    };
    const canvas = { width: 600, height: 800, getContext: () => ctx };
    await paintMarks(canvas, { rotation: 0, marks: [mark] }, { scale: 1, width: 600, height: 800 });
    assert.equal(label, value || 'Sessione');
    assert.equal(points.length, 3);
    assert.ok(points.every(x => x > right && x < mark.w));
    assert.equal(mark.value, value);
  }
});

// CropBox [30, 40, 550, 760], UserUnit 2. PDF.js maps visible points back
// to unrotated PDF space at the rotation in use when each field was placed.
const croppedSource = {
  getViewport({ scale, rotation }) {
    assert.equal(scale, 1);
    const conversions = {
      0: (x, y) => [30 + x / 2, 760 - y / 2],
      90: (x, y) => [30 + y / 2, 40 + x / 2],
      180: (x, y) => [550 - x / 2, 40 + y / 2],
      270: (x, y) => [550 - y / 2, 760 - x / 2],
    };
    return { userUnit: 2, convertToPdfPoint: conversions[rotation] };
  },
};

test('whole-document export preserves an existing AcroForm and all new widgets can be filled after reopening', async () => {
  const { PDFDocument, PDFName, PDFNumber, degrees } = PDFLib;
  const input = await PDFDocument.create();
  const page = input.addPage([600, 800]);
  page.setCropBox(30, 40, 520, 720);
  page.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
  const previous = input.getForm().createTextField('Persona');
  previous.setText('Originale');
  previous.addToPage(page, { x: 40, y: 250, width: 140, height: 24 });
  const output = await PDFDocument.load(await input.save());
  const rotations = [0, 90, 180, 270];
  const marks = rotations.map(rotation => ({ ...fieldMark, id: 't' + rotation, rotation }));
  marks.push({ ...fieldMark, id: 'c', fieldType: 'checkbox', name: 'Accetto', value: 'yes', y: 150, w: 30 });
  marks.push({ ...fieldMark, id: 'd', fieldType: 'dropdown', name: 'Sede', choices: 'Roma\nCittà', value: 'Città', y: 200, required: false });
  output.getPage(0).setRotation(degrees(90));
  await createMarkWriter(output, PDFLib, [input])(output.getPage(0), { rotation: 90, marks }, croppedSource);
  const loaded = await PDFDocument.load(await output.save({ updateFieldAppearances: false }));
  const form = loaded.getForm();
  assert.equal(form.getFields().length, 7);
  assert.equal(form.getTextField('Persona').getText(), 'Originale');
  const rectangles = [[50, 715, 70, 15], [60, 60, 15, 70], [460, 70, 70, 15], [505, 670, 15, 70]];
  for (const [i, rotation] of rotations.entries()) {
    const field = form.getTextField('Persona (' + (i + 2) + ')');
    assert.equal(field.isRequired(), true);
    assert.equal(field.getText(), 'Rossi');
    const [widget] = field.acroField.getWidgets();
    assert.ok(widget.getAppearances().normal);
    assert.equal(widget.getAppearanceCharacteristics().getRotation(), rotation);
    const [x, y, width, height] = rectangles[i];
    assert.deepEqual(widget.getRectangle(), { x, y, width, height });
  }
  const check = form.getCheckBox('Accetto'), menu = form.getDropdown('Sede');
  assert.equal(check.isChecked(), true);
  assert.equal(check.isRequired(), true);
  assert.equal(menu.isRequired(), false);
  assert.deepEqual(menu.getOptions(), ['Roma', 'Città']);
  assert.deepEqual(menu.getSelected(), ['Città']);
  check.uncheck();
  menu.select('Roma');
  form.getTextField('Persona (2)').setText('Altro nome');
  const filled = (await PDFDocument.load(await loaded.save())).getForm();
  assert.equal(filled.getTextField('Persona').getText(), 'Originale');
  assert.equal(filled.getTextField('Persona (2)').getText(), 'Altro nome');
  assert.equal(filled.getTextField('Persona (3)').getText(), 'Rossi');
  assert.deepEqual(filled.getDropdown('Sede').getSelected(), ['Roma']);
  assert.equal(filled.getCheckBox('Accetto').isChecked(), false);
});

test('a shared page copier isolates duplicate field widgets from one another and the unmarked original', async () => {
  const { PDFDocument, PDFName, PDFPage, PDFObjectCopier } = PDFLib;
  const input = await PDFDocument.create();
  const original = input.addPage([600, 800]);
  original.node.set(PDFName.Annots, input.context.register(input.context.obj([])));
  const output = await PDFDocument.create();
  const copier = PDFObjectCopier.for(input.context, output.context);
  const stamp = createMarkWriter(output, PDFLib, [input]);
  const checkbox = { ...fieldMark, fieldType: 'checkbox', w: 30, value: '' };
  for (const marks of [[checkbox], [checkbox], []]) {
    const node = copier.copy(original.node);
    const page = PDFPage.of(node, output.context.register(node), output);
    output.addPage(page);
    await stamp(page, { rotation: 0, marks }, croppedSource);
  }
  const loaded = await PDFDocument.load(await output.save({ updateFieldAppearances: false }));
  assert.deepEqual(loaded.getPages().map(page => page.node.Annots().size()), [1, 1, 0]);
  loaded.getForm().getCheckBox('Persona (2)').check();
  const filled = (await PDFDocument.load(await loaded.save())).getForm();
  assert.equal(filled.getCheckBox('Persona').isChecked(), false);
  assert.equal(filled.getCheckBox('Persona (2)').isChecked(), true);
});

test('adding a widget fails explicitly before pdf-lib can remove an XFA form', async () => {
  const doc = await PDFLib.PDFDocument.create();
  const page = doc.addPage();
  const xfa = PDFLib.PDFName.of('XFA');
  doc.getForm().acroForm.dict.set(xfa, doc.context.obj([]));
  const stamp = createMarkWriter(doc, PDFLib);
  await assert.rejects(stamp(page, { rotation: 0, marks: [fieldMark] }, croppedSource), /XFA/);
  assert.equal(doc.catalog.AcroForm().has(xfa), true);
});

test('stamping a cropped, rotated page isolates streams and resources from every other occurrence', async () => {
  const { PDFDocument, PDFPage, PDFObjectCopier, PDFName, PDFNumber, degrees } = PDFLib;
  const doc = await PDFDocument.create();
  const original = doc.addPage([600, 800]);
  original.setCropBox(30, 40, 520, 720);
  original.node.set(PDFName.of('UserUnit'), PDFNumber.of(2));
  original.setRotation(degrees(90));
  original.drawText('Prova', { x: 80, y: 190 });
  const input = await PDFDocument.load(await doc.save());
  const output = await PDFDocument.create();
  const copier = PDFObjectCopier.for(input.context, output.context);
  const stamp = createMarkWriter(output, PDFLib);
  const text = { kind: 'text', text: 'Studio', x: 58, y: 85, w: textWidth('Studio', 17, PDFLib), h: 22, size: 17, rotation: 90 };
  const image = { kind: 'signature', x: 32, y: 99, w: 144, h: 49, rotation: 90,
    src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' };
  // PDF.js viewport of the original 90-degree crop at scale 1, UserUnit 2.
  const source = { getViewport({ scale, rotation }) {
    assert.equal(scale, 1);
    assert.equal(rotation, 90);
    return { userUnit: 2, convertToPdfPoint: (x, y) => [30 + y / 2, 40 + x / 2] };
  } };
  const marked = { rotation: 180, marks: [text, { ...highlighter, rotation: 90 }, image] };
  const [run] = markTextItems(marked, source);
  assert.deepEqual(run.transform, [0, 8.5, -8.5, 0, 81, 69]);
  assert.equal(run.width, text.w / 2);
  for (const item of [{ rotation: 90 }, marked, { rotation: 270, marks: [{ ...text, text: 'Altro' }] }, { rotation: 90 }]) {
    const node = copier.copy(input.getPage(0).node);
    const page = PDFPage.of(node, output.context.register(node), output);
    page.setRotation(degrees(item.rotation));
    output.addPage(page);
    await stamp(page, item, source);
  }
  const loaded = await PDFDocument.load(await output.save());
  const commands = loaded.getPages().map(page => {
    const streams = page.node.Contents();
    return Array.from({ length: streams.size() }, (_, i) => inflateSync(streams.lookup(i).contents).toString('latin1')).join('\n');
  });
  assert.deepEqual(loaded.getPages().map(p => p.getRotation().angle), [90,180,270,90]);
  assert.deepEqual(loaded.getPages().map(p => p.node.Resources().lookup(PDFName.XObject).keys().length), [0,1,0,0]);
  assert.deepEqual(loaded.getPage(1).getCropBox(), { x: 30, y: 40, width: 520, height: 720 });
  for (const stream of commands) assert.match(stream, /<50726F7661> Tj/); // original selectable text
  assert.equal(commands[0], commands[3]);
  assert.doesNotMatch(commands[0], /53747564696F|416C74726F/);
  assert.match(commands[1], /81 69 Tm\s+<53747564696F> Tj/);
  assert.match(commands[1], /51 45 cm/);
  assert.match(commands[1], /104 56 cm/);
  assert.doesNotMatch(commands[1], /416C74726F/);
  assert.match(commands[2], /<416C74726F> Tj/);
  assert.doesNotMatch(commands[2], /53747564696F/);
});

import { createPageRenderer } from './editor-renderer.mjs';

test('preview ignores stale page loads and releases cancelled canvases', async () => {
  let firstPage, finish;
  const canvases = [], commits = [];
  const page = { getViewport: () => ({ width: 100, height: 200 }), render: () => ({ promise: Promise.resolve(), cancel() {} }) };
  const render = createPageRenderer({ createCanvas: () => { const c = { getContext: () => ({}) }; canvases.push(c); return c; }, viewportFor: () => ({ width:100, height:200 }), commit: (_,__,n) => commits.push(n) });
  const pdf = { getPage: n => n === 1 ? new Promise(r => { firstPage = r; }) : Promise.resolve(page) };
  const stale = render(pdf, 1, 100);
  await render(pdf, 2, 100);
  firstPage(page); await stale;
  assert.deepEqual(commits, [2]);
  assert.equal(canvases[0].width, 0);
  let cancelled = false;
  const slow = { ...page, render: () => ({ promise: new Promise((_, reject) => { finish = reject; }), cancel() { cancelled = true; finish(new Error('cancelled')); } }) };
  const rendering = render({ getPage: async () => slow }, 1, 100);
  await Promise.resolve();
  await render({ getPage: async () => page }, 3, 100);
  await rendering;
  assert.equal(cancelled, true);
  assert.deepEqual(commits, [2,3]);
  assert.ok(canvases.every(c => c.width === 0 && c.height === 0));
});

test('preview surfaces current errors and permits retry', async () => {
  let commits = 0;
  const render = createPageRenderer({ createCanvas: () => ({ getContext: () => ({}) }), viewportFor: () => ({ width:10,height:10 }), commit: () => commits++ });
  await assert.rejects(render({ getPage: async () => { throw new Error('broken'); } }, 1, 10), /broken/);
  await render({ getPage: async () => ({ getViewport: () => ({}), render: () => ({ promise: Promise.resolve(), cancel() {} }) }) }, 1, 10);
  assert.equal(commits, 1);
});

import { annotationGeometry } from './editor-geometry.mjs';
test('annotation mapping reverses rotated, cropped and scaled viewports', () => {
  for (const [matrix,height,expected,angle] of [
    [[1,0,0,-1,0,400],400,{x:30,y:80},0],
    [[0,1,1,0,-20,-10],300,{x:230,y:50},90],
    [[-1,0,0,1,300,0],400,{x:270,y:320},180],
    [[0,-1,-1,0,400,300],300,{x:80,y:370},-90],
    [[2,0,0,-2,-20,840],800,{x:25,y:60},0],
  ]) {
    const g = annotationGeometry({ transform:matrix,height });
    assert.deepEqual(g.point({x:30,y:80}), expected);
    assert.ok(Math.abs(Math.abs(g.angle)-Math.abs(angle)) < .0001);
  }
});

import { AnnotationHistory } from './editor-history.mjs';

test('annotation history restores mixed additions and page clearing in sequence order', () => {
  const history = new AnnotationHistory();
  const text = { sequence: 1, page: 1, type: 'text', text: 'Nome' };
  const stroke = { sequence: 2, page: 2, points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] };
  const signature = { sequence: 3, page: 1, type: 'signature-drawing', strokes: [[{ x: 2, y: 3 }, { x: 4, y: 5 }]] };
  let state = { marks: [text, signature], strokes: [stroke] };
  for (const mark of [text, signature]) history.record({ page: mark.page, added: { marks: [mark] } });
  history.record({ page: 2, added: { strokes: [stroke] } });
  history.record({ page: 1, removed: { marks: [text, signature] } });
  state.marks = [];
  state = history.move(state);
  assert.equal(state.page, 1);
  assert.deepEqual(state.marks, [text, signature]);
  assert.deepEqual(state.strokes, [stroke]);
  state = history.move(state, true);
  assert.deepEqual(state.marks, []);
  state = history.move(state);
  state = history.move(state);
  assert.equal(state.page, 2);
  assert.deepEqual(state.strokes, []);
  state = history.move(state, true);
  assert.equal(state.page, 2);
  assert.deepEqual(state.strokes, [stroke]);
});

test('annotation history snapshots nested points, clears redo on a new edit and resets per document', () => {
  const history = new AnnotationHistory();
  const mark = { sequence: 1, page: 1, strokes: [[{ x: 1, y: 2 }, { x: 3, y: 4 }]] };
  history.record({ page: 1, added: { marks: [mark] } });
  mark.strokes[0][0].x = 999;
  let state = history.move({ marks: [mark], strokes: [] });
  assert.equal(history.canRedo, true);
  state = history.move(state, true);
  assert.equal(state.marks[0].strokes[0][0].x, 1);
  state.marks[0].strokes[0][0].x = 555;
  state = history.move(state);
  state = history.move(state, true);
  assert.equal(state.marks[0].strokes[0][0].x, 1);
  state = history.move(state);
  history.record({ page: 2, added: { marks: [{ sequence: 2, page: 2, text: 'Nuovo' }] } });
  assert.equal(history.canRedo, false);
  assert.equal(history.move(state, true), null);
  history.reset();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
  assert.equal(history.move(state), null);
});

test('annotation history keeps 50 undoable operations and ignores empty actions', () => {
  const history = new AnnotationHistory();
  let state = { marks: [], strokes: [] };
  for (let sequence = 1; sequence <= 60; sequence++) {
    const mark = { sequence, page: 1, text: String(sequence) };
    state.marks.push(mark);
    history.record({ page: 1, added: { marks: [mark] } });
  }
  for (let i = 0; i < 50; i++) state = history.move(state);
  assert.deepEqual(state.marks.map(mark => mark.sequence), Array.from({ length: 10 }, (_, i) => i + 1));
  assert.equal(history.canUndo, false);
  history.record({ page: 1, added: { marks: [] }, removed: { strokes: [] } });
  assert.equal(history.canRedo, true);
  for (let i = 0; i < 50; i++) state = history.move(state, true);
  assert.equal(state.marks.length, 60);
  assert.equal(history.canRedo, false);
});
