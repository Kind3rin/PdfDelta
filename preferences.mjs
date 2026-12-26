import { tools } from './tool-catalog.mjs';

const known = new Set(tools.map(tool => tool.id));
const favorites = new Set();
let themeButton;

function setTheme(theme) {
  window.document.documentElement.dataset.theme = theme;
  window.document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#141519' : '#f7f6f2');
}

function toggleTheme() {
  const root = window.document.documentElement;
  setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
}

// One selection shared by the catalog and workspace for this page only.
export const preferences = {
  getPreferences() {
    const theme = window.document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    return { theme, favorites: [...favorites] };
  },
  toggleFavorite(id) {
    if (!known.has(id)) return;
    if (favorites.has(id)) favorites.delete(id);
    else favorites.add(id);
    window.dispatchEvent(new Event('pdfdelta-favorites'));
  },
};

export function initPreferences() {
  const button = window.document.querySelector('#themeToggle');
  if (button !== themeButton) {
    themeButton?.removeEventListener('click', toggleTheme);
    themeButton = button;
    button?.addEventListener('click', toggleTheme);
  }
  return preferences;
}
