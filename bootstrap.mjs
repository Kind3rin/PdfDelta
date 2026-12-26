const notice = document.getElementById('bootNotice');
const styles = [...document.querySelectorAll('link[rel="stylesheet"]')];

const libraries = [
  ['PDFLib', 'pdf-lib.min.js'], ['JSZip', 'jszip.min.js'], ['qrcode', 'qrcode-generator.js'],
];

// A failed link can still have an empty CSSStyleSheet in WebKit.
function hasStyles(link) {
  try { return !!link.sheet?.cssRules.length; } catch { return false; }
}
function resourcesReady() {
  return libraries.every(([key]) => window[key]) && styles.every(hasStyles);
}

// A transient 503 on a single resource used to strand the entire home.
// Retry once in the same position, without navigating or repeating app init.
function retryDependencies() {
  const pending = [];
  function replace(node, next) {
    pending.push(new Promise(resolve => {
      const timer = setTimeout(resolve, 3500);
      next.onload = next.onerror = () => { clearTimeout(timer); resolve(); };
    }));
    node.replaceWith(next);
    return next;
  }
  styles.forEach((link, index) => {
    if (!hasStyles(link)) styles[index] = replace(link, link.cloneNode(false));
  });
  for (const [key, file] of libraries) {
    if (window[key]) continue;
    const script = [...document.scripts].find(node => node.src.endsWith('/' + file));
    if (script) {
      // Cloning a script also clones its already-started flag.
      const next = document.createElement('script');
      next.src = script.src;
      replace(script, next);
    }
  }
  return Promise.all(pending);
}

async function start() {
  if (!resourcesReady() && document.readyState !== 'complete') {
    await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  }
  // Give late resource publication a short grace period only on the slow path.
  for (let attempt = 0; attempt < 12 && !resourcesReady(); attempt++) {
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  if (!resourcesReady()) await retryDependencies();
  if (!resourcesReady()) throw Error('Risorse di avvio incomplete');
  const [app, { initWorkspace }, { initFlow }] = await Promise.all([
    import('./app.js'), import('./workspace.mjs'), import('./workspace-flow.mjs'),
  ]);
  // workspace.mjs imports the PDF engine before initialization.
  const workspace = initWorkspace(app.workspaceBridge);
  initFlow(app.workspaceBridge, workspace);
  document.querySelector('.nav-links').hidden = false;
  document.querySelector('.header-actions').hidden = false;
  notice.remove();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  import('./account.mjs').then(({ initAccount }) => initAccount(app.workspaceBridge)).catch(() => console.warn('Account non disponibile; strumenti locali pronti.'));
}

// Let load fire independently of module evaluation.
start().catch(error => {
  notice.classList.add('failed');
  notice.querySelector('p').textContent = 'Caricamento incompleto. Controlla la connessione e riprova.';
  console.error(error);
});
