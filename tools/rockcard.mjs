// Run from the repo root with Playwright available. Render the real level and model, without UI.
// Output goes to tools/out so refreshing an immutable card still requires a deliberate version bump.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const server = spawn(process.execPath, ['server.js'], { env: { PORT: '0' } });
try {
  const [line] = await once(server.stdout, 'data');
  const origin = String(line).match(/http:\/\/localhost:\d+/)[0];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  // Instrument only this local capture. Never expose the renderer in a served build.
  await page.route('**/models.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + '\nwindow.allTextures = () => Promise.all(textures.values());' });
  });
  await page.route('**/game.js', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + `
      import { idleSoldier } from './soldier.js';
      const actors = ents.filter(e => e.mesh);
      window.readyForCapture = () => scene.background.isTexture && currentMap === 'rock' &&
        actors.length && actors.every(e => hasModel(e.mesh));
      window.capture = ([pos, look, fov, close]) => {
        camera.position.set(...pos); camera.lookAt(...look); camera.fov = fov; camera.aspect = 16/9;
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        renderer.setDrawingBufferSize(1280, 720, 1);
        sun.target.position.set(...look); sun.position.copy(sun.target.position).add(SUN_AT);
        renderer.shadowMap.needsUpdate = true;
        for (const actor of actors) {
          actor.mesh.visible = !close;
          poseSoldier(actor, 0);
          if (actor.mesh.userData.tag) actor.mesh.userData.tag.visible = false;
        }
        // A posed character study using the same lighting and LOD rule as the playable scene.
        let subject;
        if (close) {
          subject = soldierMesh('', '#31579f', true, { uniform: 'arctic', camo: 'factory' });
          subject.position.set(1.3, 4, 22);
          subject.rotation.y = Math.PI + 0.22;
          detailFor(subject, camera);
          for (let i = 0; i < 20; i++) idleSoldier(subject, 1/60, 0);
          if (subject.userData.model.lod !== 0) throw Error('Expected highest soldier detail');
        }
        renderer.clear(); renderer.render(scene, camera);
        if (subject) scene.remove(subject);
        return ['image/webp','image/png'].map(type => canvas.toDataURL(type, 0.92).split(',')[1]);
      };
    ` });
  });
  await page.addInitScript(() => {
    let seed = 71;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    localStorage.setItem('spudbrawl', JSON.stringify({ quality: 'high', game: 'br', map: 'rock', mode: 'bots', music: false }));
  });
  await page.goto(origin, { timeout: 90000 });
  await page.waitForFunction(() => window.readyForCapture?.(), null, { timeout: 90000 });
  assert.ok(await page.evaluate(async () => (await window.allTextures()).every(Boolean)));
  mkdirSync('tools/out', { recursive: true });
  for (const [name, angle] of Object.entries({
    alcatraz: [[63, 29, 63], [-3, 6, 5], 46, false],
    soldier: [[2.65, 5.35, 25.25], [1.3, 4.99, 22], 34, true],
    detail: [[2.05, 5.55, 24], [1.3, 5.4, 22], 29, true],
  })) {
    const [webp, png] = await page.evaluate(a => window.capture(a), angle);
    writeFileSync('tools/out/' + name + '.webp', Buffer.from(webp, 'base64'));
    writeFileSync('tools/out/' + name + '.png', Buffer.from(png, 'base64'));
    console.log(name, 'ready');
  }
  assert.deepEqual(errors, []);
} finally {
  server.kill();
  await browser.close();
}
