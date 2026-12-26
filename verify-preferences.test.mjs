import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const defaults = { theme: 'light', favorites: [] };
const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
let instance = 0;
test.afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'window', original);
  else delete globalThis.window;
});

// A new module URL represents a fresh page. The two imports within a page
// share the module, just as the early catalog and the workspace do.
async function page() {
  const target = new EventTarget();
  globalThis.window = target;
  const dataset = {}, meta = new Map(), button = new EventTarget();
  const events = [], accesses = [];
  target.document = {
    documentElement: { dataset },
    querySelector(selector) {
      if (selector === '#themeToggle') return button;
      if (selector === 'meta[name="theme-color"]') return { setAttribute: (key, value) => meta.set(key, value) };
      return null;
    },
  };
  for (const key of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(target, key, { get() {
      accesses.push(key);
      throw new Error('Storage disabled');
    } });
  }
  target.addEventListener('pdfdelta-favorites', event => events.push(event));
  const url = './preferences.mjs?test=' + ++instance;
  return { ...await import(url), url, events, accesses, dataset, meta, toggle: () => button.dispatchEvent(new Event('click')) };
}

test('catalog and workspace share a single listener, theme and favorites entirely in memory', async () => {
  const p = await page();
  const home = p.initPreferences();
  assert.deepEqual(home.getPreferences(), defaults);
  home.toggleFavorite('merge');
  const app = await import(p.url);
  assert.equal(app.initPreferences(), home);
  p.toggle();
  assert.deepEqual(app.preferences.getPreferences(), { theme: 'dark', favorites: ['merge'] });
  assert.equal(p.meta.get('content'), '#141519');
  app.preferences.toggleFavorite('merge');
  p.toggle();
  assert.equal(p.meta.get('content'), '#f7f6f2');
  assert.deepEqual(home.getPreferences(), defaults);
  assert.equal(p.events.length, 2);
  assert.deepEqual(p.accesses, []);
});

test('a fresh page starts with no favorites and the default theme', async () => {
  const p = await page();
  p.initPreferences().toggleFavorite('split');
  p.toggle();
  assert.deepEqual(p.preferences.getPreferences(), { theme: 'dark', favorites: ['split'] });
  assert.deepEqual(p.accesses, []);
  const next = await page();
  assert.deepEqual(next.initPreferences().getPreferences(), defaults);
  assert.deepEqual(next.accesses, []);
});

test('unknown tools and edits to a returned snapshot never alter the selection', async () => {
  const p = await page();
  const prefs = p.initPreferences();
  prefs.toggleFavorite('unknown');
  prefs.toggleFavorite('merge');
  const snapshot = prefs.getPreferences();
  snapshot.theme = 'dark';
  snapshot.favorites.push('rotate');
  assert.deepEqual(prefs.getPreferences(), { theme: 'light', favorites: ['merge'] });
  assert.equal(p.events.length, 1);
  assert.deepEqual(p.accesses, []);
});

const source = name => readFileSync(new URL(name, import.meta.url), 'utf8');

test('the application permits only same-origin and local blob connections', () => {
  for (const file of ['index.html', '_headers']) {
    const policy = source(file);
    assert.deepEqual([...policy.matchAll(/connect-src\s+([^;]+)/g)].map(m => m[1]), ["'self' blob:"], file);
    assert.match(policy, /form-action 'none'/, file);
  }
});

test('first-party runtime modules do not store user state across reloads', () => {
  const modules = [...source('sw.js').matchAll(/"\.\/([\w.-]+\.m?js)"/g)].map(match => match[1]);
  for (const name of ['preferences.mjs', 'workflow.mjs', 'home.mjs']) assert.ok(modules.includes(name));
  for (const name of [...modules, 'sw.js', 'index.html', 'privacy.html']) {
    assert.doesNotMatch(source(name), /\b(?:localStorage|sessionStorage|indexedDB|document\.cookie)\b/, name);
  }
});
