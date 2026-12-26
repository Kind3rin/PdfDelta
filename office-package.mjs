// Only read package members needed by the renderer. Nothing from the input
// becomes a URL for fetch, a navigation target or a node in the live DOM.
const MiB = 1024 * 1024;
const maximum = 64 * MiB;
const tooLarge = () => new Error('Il documento Office è troppo complesso. Salva una copia con meno pagine o immagini più piccole.');
const invalid = () => new Error('Documento Office non valido. Aprilo nel programma originale e salva una nuova copia senza password.');

function checkDirectory(data) {
  const view = new DataView(data);
  let offset = data.byteLength - 22;
  const min = Math.max(0, offset - 65535);
  while (offset >= min && view.getUint32(offset, true) !== 0x06054b50) offset--;
  if (offset < min || view.getUint16(offset + 4, true) || view.getUint16(offset + 6, true)) throw invalid();
  const count = view.getUint16(offset + 10, true);
  if (!count || count > 2500) throw tooLarge();
  let pos = view.getUint32(offset + 16, true), total = 0;
  const names = new Set();
  for (let i = 0; i < count; i++) {
    if (pos + 46 > offset || view.getUint32(pos, true) !== 0x02014b50) throw invalid();
    if (view.getUint16(pos + 8, true) & 1 || ![0, 8].includes(view.getUint16(pos + 10, true))) throw invalid();
    const length = view.getUint16(pos + 28, true);
    const next = pos + 46 + length + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
    if (!length || length > 1024 || next > offset) throw invalid();
    const path = new TextDecoder().decode(new Uint8Array(data, pos + 46, length));
    if (/^(?:\/|.*[\\:\0])|(?:^|\/)\.{1,2}(?:\/|$)/.test(path) || names.has(path)) throw invalid();
    names.add(path);
    if (/vbaProject\.bin$|(^|\/)activeX\//i.test(path)) throw new Error('Il documento contiene macro o controlli attivi. Salva una copia senza questi elementi.');
    total += view.getUint32(pos + 24, true);
    if (total > maximum) throw tooLarge();
    pos = next;
  }
  if (pos !== offset || !names.has('[Content_Types].xml')) throw invalid();
}

function resolveTarget(source, target) {
  if (!target || /[\\:\0?#]/.test(target)) return null;
  const parts = target.startsWith('/') ? [] : source.split('/').slice(0, -1);
  for (const segment of target.split('/')) {
    if (segment === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else if (segment && segment !== '.') parts.push(segment);
  }
  return parts.join('/');
}

export async function officePackage(file, { signal, warn }) {
  if (file.size > 25 * MiB) throw new Error('Apri un documento Office da 25 MiB o meno.');
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  checkDirectory(data);
  const zip = await window.JSZip.loadAsync(data).catch(() => { throw invalid(); });
  let expanded = 0, elements = 0;
  const cache = new Map();
  function bytes(path) {
    signal.throwIfAborted();
    if (cache.has(path)) return cache.get(path);
    const member = zip.file(path);
    if (!member) return null;
    // Do not trust the advertised uncompressed size. Stop the stream as soon
    // as the actual bytes exceed either the per-part or whole-package limit.
    const pending = new Promise((resolve, reject) => {
      const stream = member.internalStream('uint8array');
      const chunks = [];
      let size = 0;
      const limit = /\.(xml|rels)$/i.test(path) ? 10 * MiB : 16 * MiB;
      const stop = reason => {
        stream.pause();
        signal.removeEventListener('abort', abort);
        chunks.length = 0;
        reject(reason);
      };
      const abort = () => stop(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      stream.on('error', () => stop(invalid()));
      stream.on('data', chunk => {
        expanded += chunk.length;
        size += chunk.length;
        if (size > limit || expanded > maximum) return stop(tooLarge());
        chunks.push(chunk);
      });
      stream.on('end', () => {
        signal.removeEventListener('abort', abort);
        const result = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
        resolve(result);
      });
      stream.resume();
    });
    cache.set(path, pending);
    return pending;
  }

  const parsed = new Map();
  async function xml(path, required = false) {
    signal.throwIfAborted();
    if (parsed.has(path)) return parsed.get(path);
    const input = path && await bytes(path);
    if (!input) {
      if (required) throw invalid();
      return null;
    }
    const encoding = input[0] === 255 ? 'utf-16le' : input[0] === 254 ? 'utf-16be' : 'utf-8';
    const source = new TextDecoder(encoding, { fatal: true }).decode(input);
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw invalid();
    const tag = /<[\p{L}_]/gu;
    while (tag.test(source)) if (++elements > 250000) throw tooLarge();
    const document = new DOMParser().parseFromString(source, 'application/xml');
    if (document.getElementsByTagNameNS('*', 'parsererror').length) throw invalid();
    // Bound nesting before any renderer walks runs and groups recursively.
    let node = document.documentElement, depth = 1;
    while (node) {
      if (node.firstElementChild) {
        if (++depth > 128) throw tooLarge();
        node = node.firstElementChild;
      } else {
        while (node && !node.nextElementSibling) { node = node.parentElement; depth--; }
        node = node?.nextElementSibling;
      }
    }
    parsed.set(path, document);
    return document;
  }

  async function rels(path) {
    const parts = path.split('/');
    const name = parts.pop();
    const rel = await xml([...parts, '_rels', name + '.rels'].join('/'));
    const map = new Map();
    if (rel) for (const item of rel.getElementsByTagNameNS('*', 'Relationship')) {
      const id = item.getAttribute('Id'), type = item.getAttribute('Type');
      if (!id || !type) continue;
      if (item.getAttribute('TargetMode') === 'External') {
        if (!type.endsWith('/hyperlink')) warn('Le risorse esterne non sono state scaricate.');
        continue;
      }
      const target = resolveTarget(path, item.getAttribute('Target'));
      if (target) {
        let local = target;
        if (!zip.file(local)) {
          try { local = resolveTarget('', decodeURIComponent(target)); } catch { continue; }
        }
        if (local && zip.file(local)) map.set(id, local);
      }
    }
    return map;
  }
  const types = await xml('[Content_Types].xml', true);
  for (const node of types.documentElement.children) {
    if (/macroEnabled|vbaProject/i.test(node.getAttribute('ContentType'))) throw invalid();
  }
  return { xml, rels, bytes };
}
