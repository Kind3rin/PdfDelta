import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, relative } from 'node:path';

// The two hosts use the same release. Only ship the application and its licenses.
const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'dist/site');
const worker = readFileSync(resolve(root, 'sw.js'), 'utf8');
const entries = name => {
  const list = worker.split('const ' + name + ' = [')[1]?.split('];')[0];
  if (!list) throw new Error('Elenco mancante in sw.js: ' + name);
  return [...list.matchAll(/"\.\/([\w.-]+)"/g)].map(([, path]) => path);
};
const pages = entries('PAGES');
const stable = ['.nojekyll', '_headers', ...entries('STATIC')];
const bundle = entries('BUNDLE');
const assets = new Set([...stable, ...pages, ...bundle, 'sw.js']);
for (const entry of ['index.html', 'bootstrap.mjs', 'app.js', 'styles.css', 'manifest.webmanifest']) {
  if (!assets.has(entry)) throw new Error('Risorsa assente dalla cache offline: ' + entry);
}
for (const file of assets) {
  if (!statSync(resolve(root, file)).isFile()) throw new Error('Risorsa non valida: ' + file);
  if (!file.endsWith('.mjs') && !file.endsWith('.js')) continue;
  const source = readFileSync(resolve(root, file), 'utf8');
  for (const [, dep] of source.matchAll(/(?:from\s+|import\s*\(\s*|importScripts\(\s*)['"]\.\/([\w.-]+)['"]/g)) {
    if (!assets.has(dep)) throw new Error(file + ' dipende da una risorsa non in cache: ' + dep);
  }
}
// An older service worker can still control the first visit after deployment.
// Version the entire module tree, including nested imports, workers and CSS URLs.
const hash = createHash('sha256');
const vendor = resolve(root, 'vendor');
const files = readdirSync(vendor, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => relative(root, resolve(entry.parentPath, entry.name)).replaceAll('\\', '/'));
for (const path of [...assets, ...files, 'scripts/build-site.mjs'].sort()) {
  const bytes = readFileSync(resolve(root, path));
  const content = /\.(?:m?js|html|css|svg|md|json|webmanifest|txt)$/.test(path) || path === '_headers' || path === '.nojekyll'
    ? bytes.toString('utf8').replaceAll('\r\n', '\n') : bytes;
  hash.update(path).update('\0').update(content).update('\0');
}
const build = 'assets-' + hash.digest('hex').slice(0, 16);
const directory = resolve(out, build);
if (dirname(out) !== resolve(root, 'dist') || out !== resolve(root, 'dist', 'site')) throw new Error('Destinazione non valida');
if (existsSync(out)) rmSync(out, { recursive: true, force: true });
mkdirSync(directory, { recursive: true });
for (const file of stable) copyFileSync(resolve(root, file), resolve(out, file));
for (const file of bundle) copyFileSync(resolve(root, file), resolve(directory, file));
cpSync(vendor, resolve(directory, 'vendor'), { recursive: true });
for (const file of pages) {
  const html = readFileSync(resolve(root, file), 'utf8').replace(/(src|href)="([^"]+)"/g, (attr, key, path) => {
    if (path.startsWith('#') || (key === 'href' && path.startsWith('?')) || path === './' || pages.includes(path) || stable.includes(path)) return attr;
    if (!bundle.includes(path) && !files.includes(path)) throw new Error('Risorsa non distribuita: ' + path);
    return key + '="' + build + '/' + path + '"';
  });
  writeFileSync(resolve(out, file), html);
}
// Match the exact order used by PDF.js in the service worker. Keep the
// individual URLs available for the first visit and browsers without a worker.
const manifest = readFileSync(resolve(vendor, 'pdfjs-assets.js'), 'utf8');
const ordered = JSON.parse(manifest.slice(manifest.indexOf('['), manifest.lastIndexOf(']') + 1));
const maps = ordered.filter(path => path.endsWith('.bcmap')).map(path => {
  if (!/^\.\/vendor\/pdfjs\/cmaps\/[\w.-]+\.bcmap$/.test(path)) throw new Error('Percorso CMap non valido');
  return readFileSync(resolve(root, path));
});
if (!maps.length || !worker.includes("const BUILD = '';") || !worker.includes('const CMAP_SIZES = [];')) {
  throw new Error('Versione cache o mappe PDF.js mancanti');
}
writeFileSync(resolve(directory, 'vendor/pdfjs/cmaps.bin'), Buffer.concat(maps));
writeFileSync(resolve(out, 'sw.js'), worker
  .replace("const BUILD = '';", "const BUILD = '" + build + "';")
  .replace('const CMAP_SIZES = [];', 'const CMAP_SIZES = ' + JSON.stringify(maps.map(buf => buf.length)) + ';'));
console.log('PdfDelta · dist/site/' + build);
