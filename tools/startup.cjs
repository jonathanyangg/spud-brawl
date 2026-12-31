// node tools/startup.cjs [--baseline] — local origin only, 8 Mbps and 60 ms latency.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = process.env.QA_PORT || '28832';
  const server = spawn(process.execPath, ['server.js'], { cwd:process.env.QA_ROOT || process.cwd(), env: { PORT: port } });
  let browser;
  try {
    await Promise.race([once(server.stdout,'data'), once(server,'exit').then(() => { throw Error('server'); })]);
    browser = await chromium.launch();
    const page = await browser.newPage({viewport:{width:800,height:480},deviceScaleFactor:0.375});
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      performance.setResourceTimingBufferSize(1500);
      localStorage.spudbrawl = JSON.stringify({quality:'low', game:'ffa', map:'depot'});
    });
    const client = await page.context().newCDPSession(page);
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', {offline:false, latency:60, downloadThroughput:1e6, uploadThroughput:5e5});
    for (const pass of ['cold','repeat']) {
      await page.goto('http://localhost:' + port + '/', {waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => window.__spud?.state === 'menu');
      await page.waitForFunction(() => ['/models/operator.v1.glb','/models/soldier.v1.glb'].every(k => __spud.MODELS.files.get(k)?.state === 'ready'));
      const report = await page.evaluate(() => {
        const entries = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')];
        const local = entries.filter(e => e.name.startsWith(location.origin + '/'));
        const code = local.filter(e => /\.(js|css|wasm)$/.test(e.name) || e.entryType === 'navigation');
        const sum = (list, key) => list.reduce((s,e) => s + e[key], 0);
        const modules = code.filter(e => e.name.endsWith('.js') && !e.name.endsWith('/basis_transcoder.js'));
        const models = local.filter(e => e.name.endsWith('.glb'));
        return { requests:local.length, lastModuleMs:Math.round(Math.max(...modules.map(e=>e.responseEnd))),
          codeBytes:sum(code,'transferSize'), decoded:sum(code,'decodedBodySize'),
          modelBytes:sum(models,'transferSize'), models:models.length, total:sum(local,'transferSize'),
          largest:[...local].sort((a,b)=>b.transferSize-a.transferSize).slice(0,5).map(e=>[e.name.split('/').pop(),e.transferSize]) };
      });
      console.log(pass, JSON.stringify(report));
      assert.equal(report.models, 2);
      if (!process.argv.includes('--baseline')) {
        assert.ok(report.decoded > 1e6);
        assert.ok(report.codeBytes < (pass === 'cold' ? report.decoded * 0.55 : 50000));
        if (pass === 'repeat') assert.equal(report.modelBytes, 0);
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser?.close(); server.kill(); }
}
main().catch(e => {console.error(e.stack);process.exitCode=1;});
