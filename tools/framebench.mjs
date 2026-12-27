// Run with npm start in a second terminal. Optional BASE_REF serves older client modules for A/B measurements.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const { BOTS = '5', MAP = 'depot', BASE_REF, QUALITY = 'auto', PORT = '3000', FRAMES = '30', DPR = '1' } = process.env;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: +DPR });
  const idleFps = await page.evaluate(async () => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const start = await frame();
    let end;
    for (let i = 0; i < 60; i++) end = await frame();
    return 60000 / (end - start);
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS|WebGLProgram:/.test(msg.text())) errors.push(msg.text().slice(0,1000)); });
  if (BASE_REF) await page.route('**/*.js', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.startsWith('/vendor/')) return route.continue();
    return route.fulfill({ contentType: 'text/javascript', body: execFileSync('git', ['show', BASE_REF + ':public' + path]) });
  });
  await page.addInitScript(([quality,map,bots]) => {
    let seed = 42;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    localStorage.setItem('spudbrawl', JSON.stringify({ quality, map, game: map === 'rock' ? 'br' : 'ffa', bots, music: false }));
  }, [QUALITY,MAP,+BOTS]);
  await page.goto('http://localhost:' + PORT + '/', { timeout: 90000 });
  await page.waitForFunction(() => window.__spud?.state === 'menu', null, { timeout: 90000 });
  const result = await page.evaluate(async ([count, map]) => {
    const s = window.__spud, canvas = document.querySelector('#game canvas');
    const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
    const key = (type, code) => document.dispatchEvent(new KeyboardEvent(type, { code }));
    s.startGame();
    const { currentMap, CHESTS, SPAWNS, groundAt } = await import('/world.js');
    if (currentMap !== map || s.game !== (map === 'rock' ? 'br' : 'ffa')) throw Error('Wrong match');
    if (map === 'rock') {
      // Start bots on foot, distributed across chest sites, then open spawns.
      // Otherwise most of the timed frames measure passengers hidden in the blimp.
      const bots = s.ents.filter(e => e.ai);
      bots.forEach((bot, i) => {
        const [x,z,y] = CHESTS[i] || SPAWNS[i - CHESTS.length];
        bot.drop = null;
        bot.pos.set(x, y ?? groundAt(x,z), z);
        bot.vel.set(0,0,0);
        bot.onGround = true;
        bot.mesh.visible = true;
      });
      s.player.drop = null;
      s.player.pos.set(1, 13, 24);
      s.player.vel.set(0, 0, 0);
      s.player.yaw = s.player.pitch = 0;
    }
    for (let i = 0; i < 12; i++) await frame();
    const intervals = [], response = [];
    let t = await frame();
    for (let i = 0; i < count; i++) {
      const code = i % 2 ? 'KeyD' : 'KeyA', before = s.player.pos.clone();
      const sent = performance.now();
      key('keydown', code);
      const next = await frame();
      key('keyup', code);
      if (before.distanceTo(s.player.pos) > 0) response.push(next - sent);
      intervals.push(next - t);
      t = next;
    }
    const pct = (a, p) => a.slice().sort((x,y) => x-y)[Math.ceil(a.length*p)-1];
    return { bots: s.ents.filter(e => e.ai).length, state: s.state, quality: s.quality().name, pixels: [canvas.width, canvas.height], fps: count * 1000 / intervals.reduce((a,b)=>a+b),
      medianMs: pct(intervals,.5), p95Ms: pct(intervals,.95), movedFrames: response.length, keyToNextMovingFrameMs: pct(response,.5), ...s.info() };
  }, [+FRAMES,MAP]);
  console.log({ MAP, ref: BASE_REF || 'working', QUALITY, DPR, FRAMES, idleFps, ...result });
  assert.deepEqual(errors, []);
  assert.equal(result.bots, +BOTS);
  assert.equal(result.state, 'playing');
  assert(result.movedFrames > 0 && result.triangles > 0);
} finally { await browser.close(); }
