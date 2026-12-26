const notice = document.getElementById('bootNotice');
const styles = [...document.querySelectorAll('link[rel="stylesheet"]')];

// All stylesheets are same-origin. A failed link can still have an empty
// CSSStyleSheet in WebKit. A successful link can be pending at module start.
function resourcesReady() {
  return window.PDFLib && window.JSZip && window.qrcode &&
    styles.every(link => link.sheet?.cssRules.length);
}

async function start() {
  if (!resourcesReady() && document.readyState !== 'complete') {
    await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  }
  // Give late resource publication a short grace period only on the slow path.
  for (let attempt = 0; !resourcesReady(); attempt++) {
    if (attempt === 12) throw Error('Risorse di avvio incomplete');
    await new Promise(resolve => setTimeout(resolve, 75));
  }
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
