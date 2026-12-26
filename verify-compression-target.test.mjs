import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseTarget } from './compression-target.mjs';

const originalBytes = 1200;
const limitBytes = 1000;
const budget = { originalBytes, limitBytes };

test('a PDF at or below the exact byte limit stays untouched', async () => {
  for (const originalBytes of [limitBytes - 1, limitBytes]) {
    const result = await chooseTarget({
      originalBytes, limitBytes, encode: assert.fail, onProgress: assert.fail,
    });
    assert.deepEqual(result, { status: 'already', bytes: null, attempts: 0, quality: null, scale: null });
  }
});

test('the first fit wins, even when it hits the limit exactly in a larger backing buffer', async () => {
  const first = new Uint8Array(limitBytes + 1);
  const exact = new Uint8Array(new ArrayBuffer(3000), 16, limitBytes);
  const events = [];
  const result = await chooseTarget({
    ...budget,
    async onProgress(event) { events.push(event); },
    async encode(profile, attempt) {
      assert.equal(events.length, attempt);
      assert.deepEqual(events.at(-1), { attempt, total: 5, ...profile });
      assert.deepEqual(Object.keys(profile).sort(), ['quality', 'scale']);
      if (attempt === 1) return first;
      if (attempt === 2) return exact;
      assert.fail('Unexpected extra recompression');
    },
  });
  assert.equal(result.bytes, exact);
  assert.deepEqual(result, { status: 'fits', attempts: 2, bytes: exact, quality: .72, scale: 1.1 });
});

test('five ordered automatic profiles, with the highest detail winning ties on a miss', async () => {
  const candidates = [null, 1060, 1001, 1001, 1140].map(n => n === null ? null : new Uint8Array(n));
  const profiles = [];
  const result = await chooseTarget({
    ...budget,
    async encode(profile, attempt) {
      profiles.push(profile);
      assert.equal(attempt, profiles.length);
      return candidates[attempt - 1];
    },
  });
  assert.deepEqual(profiles, [
    { quality: .86, scale: 1.35 }, { quality: .72, scale: 1.1 }, { quality: .63, scale: .9 },
    { quality: .55, scale: .8 }, { quality: .45, scale: .6 },
  ]);
  assert.equal(result.bytes, candidates[2]);
  assert.deepEqual(result, { status: 'miss', attempts: 5, bytes: candidates[2], ...profiles[2] });
});

test('empty, unchanged, larger or absent outputs never replace the source', async () => {
  const result = await chooseTarget({
    ...budget,
    encode: async (_, attempt) => [null, new Uint8Array(), new Uint8Array(originalBytes),
      new Uint8Array(originalBytes + 1), null][attempt - 1],
  });
  assert.deepEqual(result, { status: 'miss', attempts: 5, bytes: null, quality: null, scale: null });
});

test('a document without eligible images stops after one pass and keeps any structural saving', async () => {
  for (const bytes of [null, new Uint8Array(limitBytes + 1)]) {
    const events = [];
    const result = await chooseTarget({
      ...budget,
      onProgress({ attempt }) { events.push('progress ' + attempt); },
      async encode(_, attempt) { events.push('encode ' + attempt); return bytes; },
      canRetry() { events.push('check'); return false; },
    });
    assert.deepEqual(events, ['progress 1', 'encode 1', 'check']);
    assert.deepEqual(result, { status: 'miss', attempts: 1, bytes, quality: bytes ? .86 : null, scale: bytes ? 1.35 : null });
  }
});

test('every combination of null, larger, missed and fitting profiles chooses the best available copy', async () => {
  const outcomes = [null, 13, 11, 10, 9];
  // All 5^5 combinations include early fits, late fits, plateaus and reversals.
  for (let n = 0; n < outcomes.length ** 5; n++) {
    const sizes = Array.from({ length: 5 }, (_, i) => outcomes[Math.floor(n / outcomes.length ** i) % outcomes.length]);
    const fit = sizes.findIndex(size => size !== null && size <= 10);
    const fallback = sizes.indexOf(11);
    const selected = fit < 0 ? fallback : fit;
    let attempts = 0;
    const result = await chooseTarget({
      originalBytes: 12, limitBytes: 10,
      async encode() {
        const size = sizes[attempts++];
        return size === null ? null : new Uint8Array(size).fill(attempts);
      },
    });
    assert.equal(result.status, fit < 0 ? 'miss' : 'fits');
    assert.equal(result.attempts, attempts);
    assert.equal(attempts, fit < 0 ? 5 : fit + 1);
    assert.equal(result.bytes?.[0] ?? 0, selected + 1);
  }
});

test('cancellation before work, during progress or during encoding cannot publish a copy', async () => {
  for (const when of ['before', 'progress', 'encode']) {
    const controller = new AbortController();
    const reason = new DOMException('Interrotto', 'AbortError');
    const stop = phase => { if (when === phase) controller.abort(reason); };
    let encodes = 0, updates = 0;
    stop('before');
    await assert.rejects(chooseTarget({
      ...budget, signal: controller.signal,
      onProgress() { updates++; stop('progress'); },
      async encode() { encodes++; stop('encode'); return new Uint8Array(900); },
    }), error => error === reason);
    assert.equal(updates, when === 'before' ? 0 : 1);
    assert.equal(encodes, when === 'encode' ? 1 : 0);
  }
});

test('invalid byte counts and encoder failures surface instead of returning a partial copy', async () => {
  for (const value of [-1, 1.5, NaN, Infinity, '1000', Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(chooseTarget({ originalBytes: value, limitBytes, encode: assert.fail }), RangeError);
    await assert.rejects(chooseTarget({ originalBytes, limitBytes: value, encode: assert.fail }), RangeError);
  }
  await assert.rejects(chooseTarget({ originalBytes, limitBytes: 0, encode: assert.fail }), RangeError);
  await assert.rejects(chooseTarget({ ...budget, encode: async () => ({ length: 1 }) }), TypeError);
  const failure = new Error('Lettura non riuscita.');
  await assert.rejects(chooseTarget({
    ...budget, async encode(_, attempt) {
      if (attempt === 1) return new Uint8Array(limitBytes + 1);
      throw failure;
    },
  }), error => error === failure);
});
