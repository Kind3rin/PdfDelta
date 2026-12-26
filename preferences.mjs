import { tools } from './tool-catalog.mjs';

const favoritesKey = 'pdfdelta-favorites';
const themeKey = 'pdfdelta-theme';
const known = new Set(tools.map(tool => tool.id));
let favorites, themeButton;

function read(key) {
  try { return window.localStorage.getItem(key); }
  catch { return null; }
}

function remember(key, value) {
  try { window.localStorage.setItem(key, value); }
  catch { /* Keep this session usable without browser storage. */ }
}

function selected(value) {
  return new Set(Array.isArray(value) ? value.filter(id => known.has(id)) : []);
}

function load() {
  if (favorites) return;
  try { favorites = selected(JSON.parse(read(favoritesKey))); }
  catch { favorites = new Set(); }
  const saved = read(themeKey);
  if (saved === 'dark' || saved === 'light') setTheme(saved);
}

function persistFavorites() {
  remember(favoritesKey, JSON.stringify([...favorites]));
  window.dispatchEvent(new Event('pdfdelta-favorites'));
}

function setTheme(theme) {
  window.document.documentElement.dataset.theme = theme;
  window.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#141519' : '#f7f6f2');
}

function toggleTheme() {
  const root = window.document.documentElement;
  setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  remember(themeKey, root.dataset.theme);
  window.dispatchEvent(new Event('pdfdelta-preferences'));
}

// Home, account and the optional PDF workspace share one in-memory selection.
export const preferences = {
  getPreferences() {
    load();
    const theme = window.document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    return { theme, favorites: [...favorites] };
  },
  toggleFavorite(id) {
    if (!known.has(id)) return;
    load();
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    persistFavorites();
    window.dispatchEvent(new Event('pdfdelta-preferences'));
  },
  applyPreferences(value) {
    // Account restore and guest restore refresh the views without emitting
    // the local-edit event that would upload the same settings again.
    favorites = selected(value?.favorites);
    const theme = value?.theme === 'dark' ? 'dark' : 'light';
    setTheme(theme);
    remember(themeKey, theme);
    persistFavorites();
  },
};

export function initPreferences() {
  load();
  const button = window.document.querySelector('#themeToggle');
  if (button !== themeButton) {
    themeButton?.removeEventListener('click', toggleTheme);
    themeButton = button;
    button?.addEventListener('click', toggleTheme);
  }
  return preferences;
}
