// Local fixed-step Depot workload. Run with Playwright installed.
// Default is a short 640x360 Low check. Width, quality and sample count can
// be supplied e.g. node tools/depotbench.cjs 1280 high 180.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');

// Append --cpu to measure gameplay updates excluding drawing and readback.
async function main() {
  const cpu = process.argv.includes('--cpu');
  const width = Number(process.argv[2] || 640);
  const quality = process.argv[3] || 'low';
  const count = Number(process.argv[4] || 30);
  assert.ok(Number.isInteger(width) && width >= 320 && width <= 3840);
  assert.ok(['low', 'high'].includes(quality));
  assert.ok(Number.isInteger(count) && count >= 20 && count <= 600);
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: '28772' } });
  let browser;
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Benchmark server failed to start'); })
    ]);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width, height: Math.round(width * 9 / 16) } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(quality => {
      localStorage.spudbrawl = JSON.stringify({ quality, mode: 'bots', map: 'depot', game: 'ffa', bots: 11 });
      window.requestAnimationFrame = () => 0;
      let seed = 42;
      window.resetSeed = () => { seed = 42; };
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    }, quality);
    await page.goto('http://localhost:28772/', { timeout: 120000 });
    await page.waitForFunction(() => __spud.MODELS.pending === 0, null, { polling: 200, timeout: 90000 });
    await page.evaluate(async () => {
      const game = await import('/game.js'), { world } = await import('/kit.js');
      window.bench = { game, world };
      // The offline menu caps FFA at seven bots. Stress the 12-player roster explicitly.
      __spud.settings.bots = 11;
      resetSeed();
      __spud.startGame();
      if (__spud.ents.length !== 12) throw Error('Expected 12 soldiers before warmup');
    });
    await page.waitForFunction(() => __spud.MODELS.pending === 0 &&
      bench.world.children.every(o => !o.material?.userData.tile || o.material.map), null, { polling: 200, timeout: 90000 });
    const result = await page.evaluate(({ count, cpu }) => {
      const { game } = bench;
      const gl = game.canvas.getContext('webgl2'), pixel = new Uint8Array(4);
      const samples = [], draws = [], triangles = [];
      resetSeed();
      let time = 1e6; // Same floating-point steps regardless of page load time.
      __spud.camAt(7, 1.62, -3, 0, 1.65, -9);
      for (let i = cpu ? -120 : -8; i < count; i++) {
        const start = performance.now();
        game.tick(time += 1000 / 60, !cpu);
        // Include GPU completion, independent of headless frame scheduling.
        if (!cpu) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i < 0) continue;
        samples.push(performance.now() - start);
        if (cpu) continue;
        const info = __spud.info();
        draws.push(info.calls); triangles.push(info.triangles);
      }
      const percentile = (values, p) => values.sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unknown',
        buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], soldiers: __spud.ents.length,
        state: __spud.state, medianMs: +percentile(samples, .5).toFixed(2), p95Ms: +percentile(samples, .95).toFixed(2),
        ...(cpu ? { kills: __spud.ents.map(e => e.kills), positions: __spud.ents.map(e => e.pos.toArray().map(n => +n.toFixed(2))) } :
          { medianCalls: percentile(draws, .5), medianTriangles: percentile(triangles, .5) }),
        glError: gl.getError()
      };
    }, { count, cpu });
    console.log({ quality, cpu, count, ...result });
    assert.equal(result.glError, 0);
    assert.equal(result.state, 'playing');
    assert.equal(result.soldiers, 12);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
