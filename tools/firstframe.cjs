// Local Chromium. Compare identical viewports with QA_ROOT pointing at the old worktree.
// Measures render submission and curtain opacity, not physical display latency.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = process.env.QA_PORT || '28841';
  const server = spawn(process.execPath, ['server.js'], {cwd:process.env.QA_ROOT || process.cwd(),env:{PORT:port}});
  let browser;
  try {
    await Promise.race([once(server.stdout,'data'),once(server,'exit').then(() => {throw Error('server');})]);
    browser = await chromium.launch();
    const page = await browser.newPage({viewport:{width:800,height:480},deviceScaleFactor:0.375});
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.spudbrawl = JSON.stringify({quality:'low',game:'ffa',map:'depot'});
      let seed = 42;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      window.probe = {menuFrames:0, menuDraws:0, compiles:0};
      const gl = WebGL2RenderingContext.prototype;
      for (const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','compileShader']) {
        const draw = gl[name];
        gl[name] = function(...args) {
          if (name === 'compileShader') probe.compiles++;
          else if (window.__spud?.state === 'menu') probe.menuDraws++;
          return draw.apply(this,args);
        };
      }
      const raf = requestAnimationFrame;
      window.requestAnimationFrame = callback => raf(function(t) {
        callback(t);
        if (callback.name === 'frame' && window.__spud?.state === 'menu') {
          probe.menuFrames++;
          if (probe.menuFrames === 4) probe.firstFourDraws = probe.menuDraws;
        }
      });
    });
    await page.goto('http://localhost:' + port + '/', {waitUntil:'domcontentloaded'});
    await page.waitForFunction(() => window.__spud && !__spud.MODELS.pending && probe.menuFrames >= 4);
    const result = await page.evaluate(async () => {
      const game = await import('/game.js'), {MODELS} = __spud;
      const clock = () => Math.round(performance.now());
      const vm = game.vm.root.parent, curtain = document.querySelector('#loading');
      const modelStates = [...MODELS.files.values()].map(m => [m.state,m.variant || 'scene']);
      const before = {...probe,modelStates};
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(Error('No unobscured frame')), 90000);
        const start = clock();
        let first, frames = 0, missing = 0, clipped = false;
        vm.onAfterRender = renderer => {
          clipped ||= renderer.getScissorTest();
          if (game.state !== 'playing') return;
          first ??= clock() - start;
          frames++;
          if (frames === 1) queueMicrotask(() => {
            probe.fadeStarted = !curtain.classList.contains('show');
          });
          let hands = false;
          vm.traverseVisible(o => {if (o.isSkinnedMesh || o.name === 'backupArms') hands = true;});
          if (!hands) missing++;
          if (getComputedStyle(curtain).opacity !== '0') return;
          clearTimeout(timeout);
          vm.onAfterRender = () => {};
          queueMicrotask(() => resolve({...before, start, clickMs, first, clear:clock()-start, frames,
            missing, clipped, fadeStarted:probe.fadeStarted, newShaders:probe.compiles-before.compiles}));
        };
        document.querySelector('#playBtn').click();
        const clickMs = clock()-start;
      });
    });
    console.log(result);
    assert.equal(result.missing,0);
    assert.equal(result.clipped,false);
    if (!process.env.QA_ROOT) assert.equal(result.fadeStarted,true);
    assert.equal(result.modelStates.length,2);
    for (const [state] of result.modelStates) assert.equal(state,'ready');
    assert.deepEqual(errors,[]);
  } finally {await browser?.close(); server.kill();}
}
main().catch(e => { console.error(e.stack);process.exitCode=1; });
