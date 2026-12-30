// Run in local Chromium. Compare the exact same movement code with all solids
// and with the spatial index. Only the test browser can toggle the full scan.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const assert = require('node:assert/strict');

async function main() {
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: '28773' } });
  let browser;
  try {
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Server failed to start'); })]);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      window.requestAnimationFrame = () => 0;
      localStorage.spudbrawl = JSON.stringify({ quality: 'low', map: 'depot' });
    });
    await page.route('**/nearby.js', route => route.fulfill({ contentType: 'text/javascript', body: `
      import { movementGrid as build } from '/nearby.js?actual';
      export function movementGrid(boxes) {
        const grid = build(boxes);
        return {
          at: p => window.fullScan ? boxes : grid.at(p),
          resolving: p => window.fullScan ? boxes : grid.resolving(p)
        };
      }` }));
    await page.goto('http://localhost:28773/', { timeout: 120000 });
    for (const map of ['depot', 'yard', 'dunes', 'frost', 'stack', 'highrise', 'island', 'depot']) {
      const result = await page.evaluate(async map => {
        const game = await import('/game.js'), kit = await import('/kit.js');
        game.setMap(map);
        game.resetBR();
        let seed = 923;
        const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        const point = () => (rand() * 2 - 1) * kit.LIMIT;
        const samples = [];
        for (let i = 0; i < 1200; i++) {
          const b = kit.boxes[i % kit.boxes.length];
          const pos = new kit.V3(point(), i % 3 ? 0 : rand() * 15, point());
          if (i % 2) pos.copy(b.min).addScalar(rand() - .5);
          if (i % 7 === 0) pos.copy(b.max).addScalar(.38);
          const vel = new kit.V3(rand() * 24 - 12, rand() * 55 - 45, rand() * 24 - 12);
          samples.push({ pos, vel, onGround: !!(i % 2), crouch: i % 3 ? 0 : 1, slideK: i % 5 ? 0 : 1, knock: i % 11 === 0 });
        }
        for (const b of kit.boxes.filter(b => b.dyn)) {
          const shift = new kit.V3(-8, 0, 8);
          b.min.add(shift); b.max.add(shift);
          samples.push({ ...samples[1], pos: b.min.clone(), vel: new kit.V3() });
        }
        if (map === 'island') {
          for (const hz of [20, 30, 60, 120]) {
            const e = { pos: new kit.V3(-4.4, 4.25, 4.2), vel: new kit.V3(), onGround: true, crouch: 0, slideK: 0 };
            for (let i = 0; i < hz * 2; i++) {
              e.vel.x = 3;
              game.moveEntity(e, 1 / hz);
            }
            if (e.pos.x < 1.5 || Math.abs(e.pos.y - 8.5) > .001 || !e.onGround)
              throw Error('Radio Hill stairs blocked at ' + hz + ' Hz at ' + e.pos.toArray());
          }
        }
        function run(full, trace) {
          window.fullScan = full;
          const actors = samples.map(s => ({ ...s, pos: s.pos.clone(), vel: s.vel.clone() }));
          const start = performance.now();
          for (let frame = 0; frame < 4; frame++) {
            for (const e of actors) {
              game.moveEntity(e, [1/60, 1/30, .05, 1/120][frame]);
              e.stand = game.canStand(e);
              if (trace) trace.push(JSON.stringify(e));
            }
          }
          return { actors, time: performance.now() - start };
        }
        const baseline = [], indexed = [];
        run(true, baseline);
        run(false, indexed);
        for (let i = 0; i < baseline.length; i++) {
          if (baseline[i] !== indexed[i]) throw Error(map + ' movement differs at step ' + i);
        }
        const times = [[], []];
        for (let round = 0; round < 5; round++) {
          for (const i of round % 2 ? [1, 0] : [0, 1]) times[i].push(run(i === 0).time);
        }
        return { cases: samples.length, ms: times.map(t => t.sort((a,b) => a-b)[2].toFixed(1)) };
      }, map);
      console.log(map, result.cases, 'trajectories passed, median batch ms full / indexed', result.ms.join(' / '));
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
