const notice = document.getElementById('bootNotice');
try {
  if (!window.PDFLib || !window.JSZip || !window.qrcode ||
      [...document.querySelectorAll('link[rel="stylesheet"]')].some(link => !link.sheet)) {
    throw new Error('Risorse di avvio incomplete');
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
} catch (error) {
  notice.classList.add('failed');
  notice.querySelector('p').textContent = 'Caricamento incompleto. Controlla la connessione e riprova.';
  console.error(error);
}
