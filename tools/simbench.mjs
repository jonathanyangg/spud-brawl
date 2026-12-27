// Local CPU check. Advance one 60 Hz tick at a time with gameplay, HUD and AI on,
// without drawing to WebGL. Repeat the same scripted drop with different rosters.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const server = spawn(process.execPath, ['server.js'], { env: { PORT: '0' } });
try {
  const [line] = await once(server.stdout, 'data');
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'performance', bots: 5, map:'rock', game:'br', music:false }));
  });
  await page.goto(String(line).match(/http:\/\/localhost:\d+/)[0]);
  await page.waitForFunction(() => window.__spud?.ents.some(e => e.mesh?.userData.model), null, { timeout: 90000 });
  const results = await page.evaluate(() => {
    const s = window.__spud, gl = document.querySelector('#game canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const data = { renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown' };
    for (const n of [5, 19, 50]) {
      let seed = 7846;
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      s.settings.bots = n;
      s.startGame();
      const bots = s.ents.filter(e => e.ai);
      if (bots.length !== n) throw Error('Unexpected roster');
      const samples = [];
      for (let i = 0; i < 60 * 40; i++) {
        const before = performance.now();
        s.step(1, false, 1000/60);
        if (i >= 60 * 15) samples.push(performance.now() - before);
      }
      samples.sort((a,b) => a - b);
      const pct = p => +samples[Math.ceil(p * samples.length)-1].toFixed(2);
      data[n] = { medianMs: pct(.5), p95Ms: pct(.95), p99Ms: pct(.99), overBudget: samples.filter(t => t > 1000/60).length,
        samples: samples.length, liveAt40s: bots.filter(e => e.alive).length, open: s.CH.list.filter(c => c.open).length };
      s.toMenu();
    }
    return data;
  });
  console.log(results);
  assert.deepEqual(errors, []);
} finally {
  server.kill();
  await browser.close();
}
