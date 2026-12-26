import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

// The two hosts use the same release. Only ship the application and its licenses.
const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, 'dist/site');
const worker = readFileSync(resolve(root, 'sw.js'), 'utf8');
const assets = new Set(['.nojekyll', '_headers', 'sw.js']);
for (const [, file] of worker.matchAll(/^\s*"\.\/([\w.-]+)",/gm)) assets.add(file);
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
if (dirname(out) !== resolve(root, 'dist') || out !== resolve(root, 'dist', 'site')) throw new Error('Destinazione non valida');
if (existsSync(out)) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const file of assets) copyFileSync(resolve(root, file), resolve(out, file));
cpSync(resolve(root, 'vendor'), resolve(out, 'vendor'), { recursive: true });
console.log('PdfDelta · ' + assets.size + ' file e librerie locali in dist/site');
