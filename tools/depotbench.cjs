// Local fixed-step Depot workload. Run with Playwright installed.
// Default is a short 640x360 Low check. Width, quality and sample count can
// be supplied e.g. node tools/depotbench.cjs 1280 high 180.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');

// Append --cpu to measure gameplay updates excluding drawing and readback.
// --pace uses actual browser frames without a blocking readback. Add --headed
// on a laptop. Check the reported renderer before interpreting the result.
async function main() {
  // --pace --pings draws a 6v6 match with five active teammate markers.
  // --fire samples a fixed five-second firefight and paired world draws.
  const salvo = process.argv.includes('--salvo');
  const fire = salvo || process.argv.includes('--fire');
  const pings = process.argv.includes('--pings');
  // --cpu --compare path/to/previous/public replays a moving, turning player.
  const compare = process.argv.includes('--compare') && process.argv[process.argv.indexOf('--compare') + 1];
  const layout = process.argv.includes('--layout');
  const pace = process.argv.includes('--pace');
  // --cpu --profile samples the JS stack, including the 120 warmup ticks.
  const profile = process.argv.includes('--profile');
  const cpu = process.argv.includes('--cpu');
  assert.ok(!fire || !(layout || cpu || pace || pings || compare), 'Run --fire separately');
  assert.ok(!profile || cpu, 'Use --cpu --profile');
  assert.ok(!pings || pace, 'Use --pace --pings to measure rendered frames');
  assert.ok(!compare || cpu && !layout, 'Use --cpu --compare without --layout');
  assert.ok(!layout || cpu, 'Use --cpu --layout for a paired layout comparison');
  assert.ok(!(pace && cpu), "Choose either --pace or --cpu");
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
    browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
    if (layout || compare) {
      // Reverse order on the second pair. Only compare matching replays.
      let reference;
      for (const sync of [true, false, false, true]) {
        const { replay, medianMs, p95Ms, layouts, styleRecalculations } = await run(sync);
        if (reference) assert.ok(JSON.stringify(reference) === JSON.stringify(replay), 'Replay diverged');
        reference = replay;
        console.log(compare ? (sync ? 'previous' : 'current') : (sync ? 'per-frame' : 'observer'),
          { medianMs, p95Ms, checkpoints: replay.length, layouts, styleRecalculations });
      }
    } else await run(false);
  } finally {
    await browser?.close();
    server.kill();
  }

  async function run(sync) {
    const page = await browser.newPage({ viewport: { width, height: Math.round(width * 9 / 16) } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(({ quality, cpu }) => {
      // Sample decoding races the simulation and changes the random draws
      // for sound variations. Exclude audio only from the CPU comparison.
      if (cpu) window.AudioContext = window.webkitAudioContext = undefined;
      localStorage.spudbrawl = JSON.stringify({ quality, mode: 'bots', map: 'depot', game: 'ffa', bots: 11 });
      window.nextFrame = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = () => 0;
      let seed = 42;
      window.resetSeed = () => { seed = 42; };
      Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    }, { quality, cpu: cpu || fire });
    if (fire) await page.route('**/game.js', async route => {
      const response = await route.fetch();
      const body = await response.text() + '\nexport { parts, renderer, detonate, updateParts, chips, packParts };';
      await route.fulfill({ response, body });
    });
    if (compare) for (const file of ['hud.js', 'soldier.js']) {
      const body = require('node:fs').readFileSync(require('node:path').join(compare, file), 'utf8');
      await page.route('**/' + file, route => sync ? route.fulfill({ contentType: 'text/javascript', body }) : route.continue());
    }
    if (layout) await page.route('**/game.js', async route => {
      const response = await route.fetch();
      const source = await response.text();
      const marker = "typeof ResizeObserver === 'function'";
      assert.ok(source.includes(marker));
      await route.fulfill({ response, body: source.replace(marker, String(!sync)) });
    });
    await page.goto('http://localhost:28772/', { timeout: 120000 });
    await page.waitForFunction(() => __spud.MODELS.pending === 0, null, { polling: 200, timeout: 90000 });
    await page.evaluate(async pings => {
      const game = await import('/game.js'), { world } = await import('/kit.js');
      window.bench = { game, world };
      // The offline menu caps FFA at seven bots. Stress the 12-player roster explicitly.
      __spud.settings.bots = 11;
      if (pings) Object.assign(__spud.settings, { game: 'tdm', ts: 6 });
      resetSeed();
      __spud.startGame();
      if (__spud.ents.length !== 12) throw Error('Expected 12 soldiers before warmup');
    }, pings);
    await page.waitForFunction(() => __spud.MODELS.pending === 0 &&
      bench.world.children.every(o => !o.material?.userData.tile || o.material.map), null, { polling: 200, timeout: 90000 });
    if (fire) {
      await require(salvo ? './salvo.cjs' : './firebench.cjs')(page);
      assert.deepEqual(errors, []);
      await page.close();
      return;
    }
    let baseline, metrics;
    if (pings || compare) {
      const session = await page.context().newCDPSession(page);
      await session.send('Performance.enable');
      metrics = async () => Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
      await page.exposeFunction('startMetrics', async () => { baseline = await metrics(); });
    }
    const profiler = profile && await page.context().newCDPSession(page);
    if (profiler) {
      await profiler.send('Profiler.enable');
      await profiler.send('Profiler.setSamplingInterval', { interval: 100 });
      await profiler.send('Profiler.start');
    }
    const result = await page.evaluate(async ({ count, cpu, pace, layout, pings, turn }) => {
      const replay = [];
      const keys = layout && (await import('/player.js')).keys;
      const { game } = bench;
      const ping = pings && await import('/ping.js');
      let reads = 0, writes = 0, observer;
      if (pings) {
        const layer = document.getElementById('pings');
        for (const key of ['clientWidth', 'clientHeight']) {
          const get = Object.getOwnPropertyDescriptor(Element.prototype, key).get;
          Object.defineProperty(layer, key, { get() { reads++; return get.call(this); } });
        }
        const allies = __spud.ents.filter(e => game.sameTeam(e, game.player));
        if (allies.length !== 5) throw Error('Expected five teammates');
        allies.forEach((e, i) => ping.remotePing({ peer: 'bot' + i, team: e.team, name: e.name },
          [1, 'pg', -12 + 6 * i, 2, -10, i % 2]));
        observer = new MutationObserver(records => { writes += records.length; });
      }
      const gl = game.canvas.getContext('webgl2'), pixel = new Uint8Array(4);
      const samples = [], draws = [], triangles = [];
      resetSeed();
      let time = 1e6; // Same floating-point steps regardless of page load time.
      // updatePlayer replaces the camera on every tick. Place the player
      // at the viewpoint so that the view survives the next gameplay update.
      if (!cpu) {
        const p = __spud.player;
        p.pos.set(7, 0, -3); p.vel.set(0, 0, 0); p.yaw = Math.atan2(7, 6); p.pitch = 0;
      }
      let previous;
      const frame = () => new Promise(resolve => nextFrame(resolve));
      for (let i = cpu ? -120 : -8; i < count; i++) {
        if (pace) {
          if (pings && i === -1) {
            await startMetrics();
            for (const el of document.querySelectorAll('#pings .ping b')) observer.observe(el, { childList: true });
          }
          const t = await frame();
          if (document.hidden) throw Error('Benchmark tab was hidden');
          if (i >= 0) {
            samples.push(t - previous);
            const info = __spud.info();
            draws.push(info.calls); triangles.push(info.triangles);
          }
          previous = t;
          // Refresh at simulation time, including on slow software renderers.
          if (pings) for (const marker of ping.pings.values()) marker.at = game.now;
          if (pings && !i) { reads = writes = 0; }
          game.tick(t);
          if (pings && document.querySelectorAll('#pings .ping').length !== 5) throw Error('Missing marker');
          continue;
        }
        if (layout) {
          if (turn) {
            if (!i) await startMetrics();
            __spud.player.yaw = i * Math.PI / 180;
          }
          keys[game.binds.fwd] = i >= 0 && i % 120 < 40;
          keys[game.binds.scope] = i >= 0 && i % 120 >= 60;
          if (i % 30 === 0) replay.push(__spud.ents.map(e => [...e.pos.toArray(), e.kills, e.hp]));
        }
        const start = performance.now();
        game.tick(time += 1000 / 60, !cpu);
        // Include GPU completion, independent of headless frame scheduling.
        if (!cpu) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (i < 0) continue;
        samples.push(performance.now() - start);
        if (turn && (i === count - 1 || i % 120 === 0)) {
          const posed = __spud.ents.filter(e => e.mesh?.userData.model);
          if (!posed.length) throw Error('Missing soldier rigs');
          replay.push(posed.map(e => Object.values(e.mesh.userData.model.bones)
            .map(b => [...b.position.toArray(), ...b.quaternion.toArray()])));
          replay.push(__spud.ents.map(e => [...e.pos.toArray(), e.kills, e.hp]));
        }
        if (cpu) continue;
        const info = __spud.info();
        draws.push(info.calls); triangles.push(info.triangles);
      }
      const percentile = (values, p) => values.sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        replay,
        ...(pings ? { dimensionReads: reads, labelRewrites: writes + observer.takeRecords().length } : {}),
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unknown',
        buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], soldiers: __spud.ents.length,
        state: __spud.state, medianMs: +percentile(samples, .5).toFixed(2), p95Ms: +percentile(samples, .95).toFixed(2),
        ...(pace ? { averageFps: +(1000 * count / samples.reduce((a,b) => a + b)).toFixed(1),
          over33ms: samples.filter(t => t > 33.5).length, over50ms: samples.filter(t => t > 50).length } : {}),
        ...(cpu ? { kills: __spud.ents.map(e => e.kills), positions: __spud.ents.map(e => e.pos.toArray().map(n => +n.toFixed(2))) } :
          { medianCalls: percentile(draws, .5), medianTriangles: percentile(triangles, .5) }),
        glError: gl.getError()
      };
    }, { count, cpu, pace, layout: layout || !!compare, pings, turn: !!compare });
    if (pings || compare) {
      const end = await metrics();
      result.layouts = end.LayoutCount - baseline.LayoutCount;
      result.styleRecalculations = end.RecalcStyleCount - baseline.RecalcStyleCount;
    }
    if (profiler) {
      const { profile: { nodes } } = await profiler.send('Profiler.stop');
      const byId = new Map(nodes.map(n => [n.id, n]));
      const totals = new Map();
      function visit(node) {
        const name = node.callFrame.functionName;
        const samples = (node.hitCount || 0) + (node.children || []).reduce((n,id) => n + visit(byId.get(id)), 0);
        if (name) totals.set(name, (totals.get(name) || 0) + samples);
        return samples;
      }
      visit(nodes[0]);
      const ticks = totals.get('tick');
      assert.ok(ticks > 0);
      const groups = ['updateBot','canSee','moveEntity','rayWorld','poseSoldier','updateHUD','updateCodHud'];
      console.log('Inclusive % of tick samples (nested costs overlap)', Object.fromEntries(
        groups.map(k => [k, +((totals.get(k) || 0) * 100 / ticks).toFixed(1)])));
      console.log('Self samples', nodes.sort((a,b) => b.hitCount-a.hitCount).slice(0,12)
        .map(n => [n.callFrame.functionName,n.hitCount]));
      await profiler.detach();
    }
    if (!layout && !compare) console.log({ quality, cpu, pace, count, ...result });
    assert.equal(result.glError, 0);
    assert.equal(result.state, 'playing');
    assert.equal(result.soldiers, 12);
    assert.deepEqual(errors, []);
    await page.close();
    return result;
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
