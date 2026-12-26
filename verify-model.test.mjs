import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PageHistory, needsComposition } from './workspace-model.mjs';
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
