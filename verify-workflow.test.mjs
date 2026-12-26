import assert from 'node:assert/strict';
import test from 'node:test';
import { examples, outputName, stepFor, validatePreset } from './workflow-model.mjs';

test('workflow presets round-trip as plain data and do not share mutable steps', () => {
  for (const preset of examples) {
    const copy = validatePreset(JSON.parse(JSON.stringify(preset)));
    assert.deepEqual(copy, preset);
    copy.steps[0].value = 'changed';
    assert.notEqual(preset.steps[0].value, 'changed');
  }
});

test('reject unrecognised data, duplicate steps, invalid options and control characters', () => {
  const valid = examples[0];
  const step = stepFor('rotate');
  for (const modifications of [
    { version: 2 }, { name: '' }, { name: 'x'.repeat(51) }, { name: 'a\nb' }, { file: 'confidential.pdf' },
    { steps: [] }, { steps: [null] }, { steps: [step, step] }, { steps: [{ ...step, value: '7' }] },
    { steps: [{ ...step, path: 'example.pdf' }] }, { steps: [{ type: 'constructor', value: '' }] },
    { steps: [{ type: 'watermark', value: '  ' }] }, { steps: [{ type: 'watermark', value: 'a'.repeat(61) }] },
    { steps: [{ type: 'metadata', value: 'x' }] }, { steps: [{ type: 'compress', value: 'raster' }] },
    JSON.parse('{"__proto__":{"bad":true}}'),
  ]) assert.throws(() => validatePreset({ ...valid, ...modifications }));
});

test('archive names are safe, unique after normalization and never equal the input name', () => {
  const names = new Set();
  assert.equal(outputName('Stima.pdf', names), 'Stima-elaborato.pdf');
  assert.equal(outputName('stima.PDF', names), 'stima-elaborato-2.pdf');
  assert.equal(outputName('STIMA.pdf', names), 'STIMA-elaborato-3.pdf');
  assert.equal(outputName('Attività.pdf', names), 'Attività-elaborato.pdf');
  assert.match(outputName('Attivita\u0300.pdf', names), /-2\.pdf$/);
  assert.doesNotMatch(outputName('../A:B\\C.pdf', names), /[\\/:]/);
});
