// From project root on a built dist/site: node scripts/benchmark-compression-memory.cjs [cycles]
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.resolve(__dirname, '../dist/playwright-browsers');
const { chromium } = require('@playwright/test');
const { startStaticServer } = require('../verify-local.js');
const cycles = Number(process.argv[2] || 6);
assert(Number.isInteger(cycles) && cycles >= 5);
const viewport = { width:390, height:844 };
const log = path.join(__dirname, '../dist/compression-memory.json');
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
(async () => {
  const site = await startStaticServer(0,true);
  let browser;
  try {
    browser = await chromium.launch();
    const context = await browser.newContext({viewport,deviceScaleFactor:3,isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const cdp = await context.newCDPSession(page);
    const failures = [], workerIds = new WeakMap();
    let created = 0, closed = 0;
    const isPdf = w => /pdf\.worker[^/]*\.mjs/.test(w.url());
    page.on('pageerror', err => failures.push(err.message));
    page.on('worker', w => {
      if (!isPdf(w)) return;
      workerIds.set(w,++created);
      w.on('close',()=>closed++);
    });
    const workers = () => page.workers().filter(isPdf).map(w => workerIds.get(w));
    await context.route('**/*', route => {
      const request=route.request(), url = new URL(request.url());
      if (request.method()==='GET' && url.origin===site.origin) return route.continue();
      failures.push(request.method()+' '+url.origin);
      return route.abort();
    });
    const preview = '.compression-preview[data-ready]';
    const click = css => page.locator(css).tap();
    const loaded = async selector => {await page.locator(selector).waitFor({state:'visible'});};
    async function close() {
      await click('#ctClose');
      await page.locator('#compressionDialog').waitFor({state:'detached'});
      await wait(400);
    }
    await page.goto(site.origin+'/?demo=compressione');
    await loaded('#compressionDialog[data-state=fits] '+preview);
    const original = await page.evaluate(async () => {
      const entry = document.querySelector('#entry').src;
      const { workspaceBridge } = await import(new URL('./app.js',entry).href);
      const file = workspaceBridge.getFiles()[0];
      window.checkSource = () => file===workspaceBridge.getFiles()[0];
      return { file:file.name,bytes:file.size,build:new URL(entry).pathname.split('/')[1] };
    });
    assert.equal(original.file,'Atlante alpino.pdf');
    assert.match(original.build,/^assets-/);
    await close();
    await loaded('#wsCompressionTarget');
    const report = {chromium:browser.version(),viewport,dpr:3,cycles,original,measurements:[],failures};
    console.log(JSON.stringify({version:report.chromium,original}));

    // Core measurement: worker count and live main-world HTMLCanvasElement
    // objects, including detached canvases. Release the inspector handles used
    // in the census before the next cycle, so they cannot pin old instances.
    async function canvases(){
      const objectGroup = 'canvas-census';
      try {
        const {result:{objectId:prototypeObjectId}} = await cdp.send('Runtime.evaluate',{expression:'HTMLCanvasElement.prototype',objectGroup});
        const {objects:{objectId}} = await cdp.send('Runtime.queryObjects',{prototypeObjectId,objectGroup});
        const {result,exceptionDetails} = await cdp.send('Runtime.callFunctionOn',{
          objectId,objectGroup,returnByValue:true,
          functionDeclaration: function(){
            const items = Array.from(this).filter(c=>c.width>0&&c.height>0);
            const pixels = a=>a.reduce((s,c)=>s+c.width*c.height,0);
            const connected = items.filter(c=>c.isConnected);
            const preview = connected.filter(c=>c.closest('.compression-preview'));
            return {allocated:items.length,connected:connected.length,preview:preview.length,
              totalPixels:pixels(items),previewPixels:pixels(preview)};
          }.toString()
        });
        if (exceptionDetails) throw new Error(exceptionDetails.text);
        return result.value;
      } finally {await cdp.send('Runtime.releaseObjectGroup',{objectGroup});}
    }
    async function measure(cycle,stage){
      assert(await page.evaluate(()=>window.checkSource()),'The workspace source changed');
      await cdp.send('HeapProfiler.collectGarbage');
      await wait(80);
      await cdp.send('HeapProfiler.collectGarbage');
      const heap=await cdp.send('Runtime.getHeapUsage');
      const canvas=await canvases();
      const row={cycle,stage,workers:workers(),created,closed,canvas,heap};
      report.measurements.push(row);
      fs.writeFileSync(log,JSON.stringify(report,null,2));
      console.log(cycle,stage,'worker IDs',row.workers,'canvases',canvas.allocated+'/'+canvas.preview,
        'px',canvas.totalPixels,'heap MiB',(heap.usedSize/2**20).toFixed(2),'backing MiB',(heap.backingStorageSize/2**20).toFixed(2));
      return row;
    }
    const base=await measure(0,'baseline');
    assert(base.workers.length>0);
    for(let i=1;i<=cycles;i++){
      await click('#wsCompressionTarget');
      await loaded(preview+'[data-single]');
      await click('[data-limit="200"]');
      await loaded('#compressionDialog[data-state=fits] '+preview+':not([data-single])');
      const size=await page.locator('#ctAfter').getAttribute('title');
      assert(Number(size.replace(/\D/g,''))>0 && Number(size.replace(/\D/g,''))<=200000,size);
      await click('[data-preview=more]');
      await click('[data-preview=more]');
      assert.equal(await page.textContent('[data-preview=fit]'),'200%');
      const r=await page.locator('.cp-stage').boundingBox();
      const touch=(type,pos)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:r.x+r.width*pos,y:r.y+r.height*.5}]});
      await touch('touchStart',.5);await touch('touchMove',.57);await touch('touchMove',.74);await touch('touchEnd',.74);
      assert(Number(await page.inputValue('.cp-stage input[type=range]'))>=70);
      await click('[data-preview=next]');
      await loaded(preview+' [data-preview=prev]:enabled');
      assert.equal(await page.inputValue('[data-preview=page]'),'2');
      const open=await measure(i,'page-2');
      open.output=size;
      assert.equal(open.canvas.preview,2);
      await close();
      const end=await measure(i,'closed');
      assert.deepEqual(end.workers, base.workers);
      assert.deepEqual(end.canvas, base.canvas);
      assert.equal(end.canvas.preview,0);
    }
    await wait(1250);
    const last=await measure(cycles,'idle');
    assert.deepEqual(last.workers,base.workers);
    assert.deepEqual(last.canvas,base.canvas);
    assert.deepEqual(failures,[]);
  } finally {
    await browser?.close();
    site.server.closeAllConnections();
    site.server.close();
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
