// Run with a local server. Freeze gameplay, then measure presentation in
// isolation. Compare raster output on the same camera and animation pose.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const { PORT = '3000', FRAMES = '32' } = process.env;
assert(Number.isInteger(+FRAMES) && +FRAMES > 0);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 500)); });
  // Only this local benchmark can stop simulation or bypass visibility.
  await page.route('**/game.js', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('  tick(t);', '  if (!window.frozen) tick(t);');
    assert(body.includes('window.frozen'));
    await route.fulfill({ response, body: body + `
      window.renderTest = { camera, renderer, drawWorld, vmScene, vmCam, scene, resetBatches };
    ` });
  });
  await page.addInitScript(() => {
    let seed = 42;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'performance', game: 'br', map: 'rock', bots: 50, music: false }));
  });
  await page.goto('http://localhost:' + PORT + '/', { timeout: 90000 });
  await page.waitForFunction(() => window.__spud?.ents.some(e => e.mesh?.userData.model), null, {timeout:90000});
  const out = await page.evaluate(async count => {
    const s = window.__spud;
    const { camera, renderer: r, drawWorld, vmScene, vmCam, scene, resetBatches } = window.renderTest;
    const { CHESTS, SPAWNS, groundAt } = await import('/world.js');
    s.startGame();
    if (s.game !== 'br' || s.ents.filter(e => e.ai).length !== 50) throw Error('Unexpected match');
    s.ents.filter(e => e.ai).forEach((bot,i) => {
      const [x,z,y] = CHESTS[i] || SPAWNS[i-CHESTS.length];
      bot.drop = null;
      bot.pos.set(x,y ?? groundAt(x,z),z);
      bot.vel.set(0,0,0);
      bot.onGround = bot.mesh.visible = true;
    });
    s.player.drop = null;
    s.player.pos.set(1,13,24);
    s.player.vel.set(0,0,0);
    s.player.yaw = s.player.pitch = 0;
    const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
    for (let i = 0; i < 24; i++) await frame();
    window.frozen = true;
    const draw = mode => {
      r.info.reset();
      if (mode === 'idle') return;
      r.clear();
      if (mode === 'unculled') { resetBatches(); r.render(scene,camera); }
      else if (mode !== 'hands') drawWorld();
      if (mode !== 'world') { r.clearDepth(); r.render(vmScene,vmCam); }
    };
    const results = {};
    for (const mode of ['idle','world','hands','full','unculled']) {
      for (let i = 0; i < 8; i++) { draw(mode); await frame(); }
      const start = await frame();
      for (let i = 0; i < count; i++) { draw(mode); await frame(); }
      const ms = (performance.now()-start) / count;
      const { calls, triangles } = s.info();
      results[mode] = { fps: +(1000/ms).toFixed(2), ms: +ms.toFixed(2), calls, triangles };
    }
    // Readbacks are synchronous. Keep them entirely outside the timed samples.
    const gl = r.getContext(), { width, height } = r.domElement;
    const pixels = mode => {
      draw(mode);
      const data = new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    };
    // The bay advances on the wall clock, even with game ticks stopped.
    // Hold the wave uniform constant only for each image comparison.
    scene.traverse(o => {
      if (o.material?.uniforms?.time) o.material.onBeforeRender = () => {};
    });
    const diff = [];
    const pose = camera.quaternion.clone();
    for (const angle of [0, 0.02, -0.02, 0.8, -1.1, Math.PI]) {
      camera.quaternion.copy(pose);
      camera.rotateY(angle);
      const a = pixels('full'), b = pixels('unculled');
      let changed = 0, peak = 0;
      for (let i = 0; i < a.length; i+=4) {
        const d = Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
        if (d) changed++;
        peak = Math.max(peak,d);
      }
      diff.push({angle, changed, peak});
    }
    return {width,height,results,diff};
  }, +FRAMES);
  console.log(out);
  assert.deepEqual(errors, []);
  assert(out.results.full.triangles > 0 && out.results.full.triangles < out.results.unculled.triangles);
  assert(out.diff.every(d => d.changed === 0), 'inspect the changed pixels before shipping');
} finally { await browser.close(); }
