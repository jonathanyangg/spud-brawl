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
    await page.evaluate(() => __spud.startGame());
    for (const [width, height] of [[640, 360], [390, 844], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      const result = await page.evaluate(async () => {
        const game = await import('/game.js'), ping = await import('/ping.js');
        const layer = document.getElementById('pings'), cross = document.getElementById('cross');
        let reads = 0;
        for (const key of ['clientWidth', 'clientHeight']) {
          const get = Object.getOwnPropertyDescriptor(Element.prototype, key).get;
          Object.defineProperty(layer, key, { configurable: true, get() { reads++; return get.call(this); } });
        }
        game.tick(0, false);
        game.tick(0, false);
        const empty = reads;
        const px = game.host.clientHeight / 2 / Math.tan(game.camera.fov * Math.PI / 360);
        const expected = (3 + game.currentSpread(game.player) * px).toFixed(1) + 'px';
        const gap = cross.style.getPropertyValue('--gap');
        ping.pings.set('me', { x: 1, y: 2, z: 3, at: game.now, name: 'Test' });
        ping.updatePings();
        const marker = layer.querySelector('.ping');
        const visible = marker?.textContent.includes('Test') && marker.style.transform.includes('translate');
        reads = 0;
        ping.pings.get('me').at -= 10;
        ping.updatePings();
        return { empty, gap, expected, visible, cleared: !layer.querySelector('.ping'), expiryReads: reads };
      });
      assert.equal(result.gap, result.expected);
      assert.ok(result.visible && result.cleared);
      assert.equal(result.empty + result.expiryReads, 0);
      console.log(width, height, result.gap, 'ping and expiry passed');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
