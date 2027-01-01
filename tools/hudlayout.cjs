// Run from the repo root with Playwright and Chromium installed.
// Uses only an isolated local relay. No accounts, public rooms or paid services.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const port = 28779;
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  let browser;
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Local Depot relay could not start'); })
    ]);
    browser = await chromium.launch();
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 0;
      localStorage.spudbrawl = JSON.stringify({ mode: 'bots', map: 'depot', quality: 'low', game: 'ffa' });
    });
    await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
    await page.evaluate(async () => {
      __spud.startGame();
      const game = await import('/game.js');
      window.clockMs = 1e6; window.hostReads = 0;
      for (const key of ['clientWidth', 'clientHeight']) {
        const get = Object.getOwnPropertyDescriptor(Element.prototype, key).get;
        Object.defineProperty(game.host, key, { get() { hostReads++; return get.call(this); } });
      }
    });
    const waitSize = (width, height) => page.waitForFunction(([w, h]) => {
      const canvas = document.querySelector('#game canvas');
      return canvas.width === w && canvas.height === h;
    }, [width, height], { polling: 100, timeout: 15000 });
    for (const [width, height] of [[640, 360], [390, 844], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await waitSize(width, height);
      await require("./headingcheck.cjs")(page);
      const result = await page.evaluate(async () => {
        const game = await import('/game.js'), ping = await import('/ping.js');
        const layer = document.getElementById('pings'), cross = document.getElementById('cross');
        let reads = 0;
        for (const key of ['clientWidth', 'clientHeight']) {
          const get = Object.getOwnPropertyDescriptor(Element.prototype, key).get;
          Object.defineProperty(layer, key, { configurable: true, get() { reads++; return get.call(this); } });
        }
        const { keys } = await import('/player.js');
        keys[game.binds.scope] = innerHeight > innerWidth;
        hostReads = 0;
        for (let i = 0; i < 8; i++) game.tick(clockMs += 20, false);
        const measurements = hostReads;
        if (game.zoomed !== keys[game.binds.scope]) throw Error('Wrong aim state');
        const empty = reads;
        const px = game.host.clientHeight / 2 / Math.tan(game.camera.fov * Math.PI / 360);
        const expected = (3 + game.currentSpread(game.player) * px).toFixed(1) + 'px';
        const gap = cross.style.getPropertyValue('--gap');
        const point = game.camera.getWorldDirection(game.camera.position.clone()).multiplyScalar(10).add(game.camera.position);
        ping.pings.set('me', { x: point.x, y: point.y, z: point.z, at: game.now, name: 'Test' });
        game.tick(clockMs, false);
        const marker = layer.querySelector('.ping');
        const label = marker.querySelector('b').firstChild;
        const pos = new DOMMatrix(marker.style.transform);
        if (Math.abs(pos.e - innerWidth / 2) > 1 || Math.abs(pos.f - innerHeight / 2) > 1)
          throw Error('Ping is off center');
        game.tick(clockMs, false);
        if (label !== marker.querySelector('b').firstChild) throw Error('Rewrote unchanged label');
        const visible = marker.textContent.includes('Test');
        Object.assign(ping.pings.get('me'), { x: point.x + 25, enemy: true });
        game.tick(clockMs, false);
        if (!marker.textContent.startsWith('Enemy') || !marker.classList.contains('enemy'))
          throw Error('Stale marker after replacement');
        const active = reads;
        reads = 0;
        ping.pings.get('me').at -= 10;
        ping.updatePings();
        return { measurements, active, empty, gap, expected, visible, cleared: !layer.querySelector('.ping'), expiryReads: reads };
      });
      assert.equal(result.measurements, 0);
      assert.equal(result.gap, result.expected);
      assert.ok(result.visible && result.cleared);
      assert.equal(result.empty + result.active + result.expiryReads, 0);
      console.log(width, height, result.gap, 'ping and expiry passed');
    }
    // Resize the host without a window resize, then simulate a visibility
    // restore before the next observer callback.
    await page.evaluate(() => { document.getElementById('game').style.width = '840px'; });
    await waitSize(840, 720);
    await page.evaluate(async () => {
      const game = await import('/game.js');
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      game.host.style.width = '960px';
      Object.defineProperty(document, 'hidden', { configurable: true, value: false });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      if (game.camera.aspect !== 960 / 720 || game.canvas.width !== 960) throw Error('Resume size stale');
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
