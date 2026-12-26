// The catalog is independent of the PDF engine. A stalled conversion library
// must never hide search, preferences, help, or the native file chooser.
const notice = document.getElementById('bootNotice');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function ready(node) {
  if (node.dataset.library) return Boolean(window[node.dataset.library]);
  // WebKit can leave an empty CSSStyleSheet behind on an HTTP error.
  try { return Boolean(node.sheet?.cssRules.length); } catch { return false; }
}

function load(resource) {
  const { template, current } = resource;
  if (current && ready(current)) return Promise.resolve(true);
  const node = document.createElement(template.localName);
  for (const attr of template.attributes) node.setAttribute(attr.name, attr.value);
  resource.current = node;
  return new Promise(resolve => {
    const finish = loaded => {
      clearTimeout(timer);
      node.onload = node.onerror = null;
      resolve(loaded);
    };
    const timer = setTimeout(() => finish(false), 20000);
    node.onload = () => finish(true);
    node.onerror = () => finish(false);
    // Keep the original cascade order when replacing a failed sheet.
    if (current) current.replaceWith(node);
    else document.head.append(node);
  });
}

async function ensure(resources) {
  const available = () => resources.every(({ current }) => ready(current));
  for (let attempt = 0; attempt < 2; attempt++) {
    const loaded = await Promise.all(resources.map(load));
    // Some mobile browsers publish the sheet/global shortly after load.
    for (let i = 0; loaded.every(Boolean) && i < 12 && !available(); i++) await delay(75);
    if (available()) return true;
    if (!attempt) await delay(350);
  }
  return false;
}

async function start() {
  const sheet = document.querySelector('link[rel="stylesheet"]');
  const [{ startCatalog }, styled] = await Promise.all([
    import('./startup.mjs'), ensure([{ template: sheet, current: sheet }]),
  ]);
  if (!styled) throw new Error('Stili del catalogo non disponibili.');
  const catalog = startCatalog(prepare);
  notice.remove();
  const group = id => Array.from(document.getElementById(id).content.children, template => ({ template, current: null }));
  const resources = group('engineResources');
  const compression = group('compressionResources');

  // Do not modulepreload the module graph. After a network failure WebKit
  // can reuse a failed preload across a reload, even after reconnection.
  let running = false;
  async function prepare() {
    if (running) return;
    running = true;
    catalog.loading();
    try {
      const [available, { initWorkspace }, { initFlow }] = await Promise.all([
        ensure(resources), import('./workspace.mjs'), import('./workspace-flow.mjs'),
      ]);
      if (!available) {
        running = false;
        catalog.failed(false);
        return;
      }
      const { workspaceBridge } = await import('./app.js');
      const workspace = initWorkspace(workspaceBridge);
      const actions = initFlow(workspaceBridge, workspace, catalog, () => ensure(compression));
      catalog.connect(actions);
      // Sign-in must check for unsaved documents before navigating away.
      import('./account.mjs').then(({ initAccount }) => initAccount(workspaceBridge))
        .catch(() => console.warn('Account non disponibile. Strumenti locali pronti.'));
      if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
      }
    } catch (error) {
      // A failed ES module is cached for the lifetime of this document.
      // Avoid duplicate listeners after a partially completed initialization.
      catalog.failed(true);
      console.error(error);
    }
  }
  void prepare();
}

start().catch(error => {
  notice.classList.add('failed');
  notice.querySelector('p').textContent = 'Caricamento incompleto. Controlla la connessione e riprova.';
  console.error(error);
});
