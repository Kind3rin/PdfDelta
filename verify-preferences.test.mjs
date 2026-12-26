import assert from 'node:assert/strict';
import test from 'node:test';
import { createPreferenceSync } from './account-preferences.mjs';

const theme = 'pdfdelta-theme';
const stars = 'pdfdelta-favorites';
const changed = 'pdfdelta-preferences';
const defaults = { theme: 'light', favorites: [] };
let instance = 0;
const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
test.afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'window', original);
  else delete globalThis.window;
});

// Each module URL stands for a fresh page. The second import within that
// page shares its state, just as bootstrap and app do in the browser.
async function page(entries = {}, failure) {
  const target = new EventTarget();
  globalThis.window = target;
  const dataset = {};
  const button = new EventTarget();
  target.document = {
    documentElement: { dataset },
    querySelector(selector) { return selector === '#themeToggle' ? button : null; },
  };
  const values = new Map(Object.entries(entries));
  const storage = {
    getItem(key) {
      if (failure === 'read') throw new Error('Storage disabled');
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      if (failure === 'write') throw new Error('Quota exceeded');
      values.set(key, value);
    },
  };
  Object.defineProperty(target, 'localStorage', { get() {
    if (failure === 'access') throw new Error('Blocked storage');
    return storage;
  } });
  const url = './preferences.mjs?test=' + ++instance;
  const module = await import(url);
  const events = [];
  for (const type of [stars, changed]) target.addEventListener(type, () => events.push(type));
  return { ...module, url, values, events, dataset, toggle: () => button.dispatchEvent(new Event('click')) };
}

test('home and workspace share a single selection and theme listener without the engine', async () => {
  const p = await page();
  const home = p.initPreferences();
  assert.deepEqual(home.getPreferences(), defaults);
  assert.equal(p.values.size, 0);
  home.toggleFavorite('merge');
  const app = await import(p.url);
  assert.equal(app.initPreferences(), home);
  assert.equal(app.preferences, p.preferences);
  assert.deepEqual(app.preferences.getPreferences().favorites, ['merge']);
  p.toggle();
  assert.equal(p.dataset.theme, 'dark');
  assert.equal(p.values.get(theme), 'dark');
  assert.equal(p.values.get(stars), '["merge"]');
  assert.deepEqual(p.events, [stars, changed, changed]);
  const next = await page(Object.fromEntries(p.values));
  next.initPreferences();
  assert.deepEqual(next.preferences.getPreferences(), { theme: 'dark', favorites: ['merge'] });
  assert.deepEqual(next.events, []);
  next.preferences.toggleFavorite('merge');
  next.toggle();
  assert.equal(next.values.get(stars), '[]');
  assert.equal(next.values.get(theme), 'light');
  assert.deepEqual(next.preferences.getPreferences(), defaults);
});

test('malformed or unexpected storage data does not become an active preference', async () => {
  for (const invalid of ['{', 'null', '5', '"merge"', '{"merge":true}']) {
    const p = await page({ [stars]: invalid, [theme]: 'unknown' });
    assert.deepEqual(p.initPreferences().getPreferences(), defaults);
    assert.deepEqual(p.events, []);
  }
  const p = await page({ [stars]: '["split",null,"split","private.pdf",{},"merge"]', [theme]: 'dark' });
  assert.deepEqual(p.initPreferences().getPreferences(), { theme: 'dark', favorites: ['split', 'merge'] });
  p.preferences.toggleFavorite('private.pdf');
  assert.deepEqual(p.events, []);
  p.preferences.toggleFavorite('split');
  assert.equal(p.values.get(stars), '["merge"]');
});

for (const failure of ['access', 'read', 'write']) {
  test('storage failure during ' + failure + ' leaves session changes intact when app initializes', async () => {
    const p = await page({}, failure);
    p.initPreferences();
    p.preferences.toggleFavorite('rotate');
    p.toggle();
    const app = await import(p.url);
    app.initPreferences();
    assert.deepEqual(app.preferences.getPreferences(), { theme: 'dark', favorites: ['rotate'] });
    assert.deepEqual(p.events, [stars, changed, changed]);
    app.preferences.applyPreferences({ theme: 'light', favorites: ['split'] });
    assert.deepEqual(p.preferences.getPreferences(), { theme: 'light', favorites: ['split'] });
    assert.equal(p.dataset.theme, 'light');
    assert.deepEqual(p.events, [stars, changed, changed, stars]);
  });
}

test('preference snapshots and restored guest values are isolated from caller mutations', async () => {
  const p = await page();
  const value = { theme: 'dark', favorites: ['split', 'split', 'bad', 'merge'], file: 'private.pdf' };
  p.preferences.applyPreferences(value);
  value.favorites.pop();
  const bridge = { ...p.initPreferences() };
  const snapshot = bridge.getPreferences();
  snapshot.theme = 'light';
  snapshot.favorites.length = 0;
  assert.deepEqual(p.preferences.getPreferences(), { theme: 'dark', favorites: ['split', 'merge'] });
  assert.deepEqual(Object.fromEntries(p.values), { [stars]: '["split","merge"]', [theme]: 'dark' });
  assert.deepEqual(p.events, [stars]);
  bridge.applyPreferences({ theme: 'bad', favorites: 'merge' });
  assert.deepEqual(p.preferences.getPreferences(), defaults);
});

test('remote restore and logout refresh both views without uploading the restored values', async () => {
  const p = await page({ [stars]: '["merge"]' });
  const bridge = p.initPreferences();
  const guest = bridge.getPreferences();
  const writes = [];
  const remote = { theme: 'dark', favorites: ['split'] };
  const client = { from: () => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: remote }) }) }),
    upsert: async value => { writes.push(value); return {}; },
  }) };
  const sync = createPreferenceSync(client, new Set(['split', 'merge']), () => {});
  let saved;
  window.addEventListener(changed, () => { saved = sync.save(bridge.getPreferences()); });
  await sync.connect('test-user', guest, bridge.applyPreferences);
  assert.deepEqual(bridge.getPreferences(), remote);
  assert.equal(saved, undefined);
  bridge.toggleFavorite('merge');
  await saved;
  assert.deepEqual(writes, [{ user_id: 'test-user', theme: 'dark', favorites: ['split', 'merge'] }]);
  sync.disconnect();
  bridge.applyPreferences(guest);
  assert.deepEqual(bridge.getPreferences(), { theme: 'light', favorites: ['merge'] });
  assert.deepEqual(p.events, [stars, stars, changed, stars]);
});
