// node tools/vehiclematch.cjs --steps. Observe a real relay correction, then
// replay controlled tracks through the receiver's normal interpolation path.
const assert = require('node:assert/strict');
module.exports = async ([driver, listener], wait) => {
  const move = x => driver.evaluate(x => { qa.player.pos.set(x, 0, 0); qa.send(); }, x);
  await move(-8);
  await wait(listener, () => qa.other().target.x === -8);
  await listener.evaluate(async () => {
    const { game, sync, other } = qa, r = other();
    const { sfx, audioOut } = await import('/audio.js');
    const { listen } = await import('/space.js');
    const { ready } = await import('/samples.js');
    qa.loaded = () => ['stone', 'grass', 'wood', 'sand', 'metal', 'gravel'].every(k => ready('step-' + k));
    const { ac } = audioOut(), create = ac.createPanner.bind(ac);
    ac.createPanner = () => (qa.panner = create());
    game.camera.position.set(0, 1.6, 0);
    game.camera.rotation.set(0, 0, 0);
    game.camera.updateMatrixWorld();
    listen(game.camera);
    r.pos.copy(r.target);
    sync.updateRemotes(0);
    // Trace actual audio routing, including reused actor channels. The
    // position of an unrelated panner alone cannot verify a new cue.
    const links = new WeakMap(), connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(target, ...args) {
      links.set(this, target);
      return connect.call(this, target, ...args);
    };
    qa.buffers = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      qa.buffers.push(this);
      return start.apply(this, args);
    };
    qa.pan = src => {
      for (let i = 0; i < 10 && src; i++, src = links.get(src))
        if (src instanceof PannerNode) return src.positionX.value;
      return null;
    };
    qa.steps = [];
    qa.checkFallback = () => {
      const last = qa.panner;
      step(0.5, 'missing', false, {pos: {x: -7, y: 0, z: 1}});
      return qa.panner !== last && qa.panner?.positionX.value === -7;
    };
    const step = sfx.step;
    sfx.step = (v, material, sprint, from) => {
      if (from !== r) return;
      step(v, material, sprint, from);
      listen(game.camera);
      qa.steps.push({ v, material, sprint, x: qa.panner?.positionX.value });
    };
  });
  await wait(listener, () => qa.loaded());
  await move(8);
  await wait(listener, () => qa.other().target.x === 8);
  const result = await listener.evaluate(() => {
    const { sync, steps } = qa, r = qa.other();
    sync.updateRemotes(.05);
    const snap = steps.length;
    function track(x, y, speed, state = {}) {
      Object.assign(r, { seated: false, slideK: 0, crouch: 0, knock: null, drop: null }, state);
      r.pos.set(x, y, -4);
      r.target.copy(r.pos);
      sync.updateRemotes(0);
      steps.length = 0;
      for (let i = 0; i < 40; i++) {
        r.target.z += speed * .05;
        sync.updateRemotes(.05);
      }
      return steps.slice();
    }
    function correction(dx, seated) {
      r.pos.set(1, 0, 0);
      r.target.copy(r.pos);
      r.seated = seated;
      sync.updateRemotes(.05);
      r.seated = false;
      steps.length = 0;
      r.target.x += dx;
      for (let i = 0; i < 20; i++) sync.updateRemotes(.05);
      return steps.length;
    }
    return { snap, correction: correction(5, false), exit: correction(3, true), walk: track(-6, 0, 6.6), sprint: track(6, 0, 9.4),
      air: track(-6, 30, 8).length, slide: track(6, 0, 12, { slideK: 1 }).length,
      seat: track(6, 0, 10, { seated: true }).length,
      knock: track(6, 0, 3, { knock: { hp: 30 } }).length };
  });
  // Time the contact check on the real Island grid, excluding audio and rendering.
  console.log(await listener.evaluate(async () => {
    const { movementGrid } = await import('/nearby.js'), { movementCue } = await import('/strides.js');
    const grid = movementGrid(__spud.boxes);
    const platforms = __spud.boxes.filter(b => b.max.y > 1 && !b.dyn);
    const actors = Array.from({ length: 11 }, (_, i) => {
      const { min, max } = platforms[i * 7 % platforms.length];
      const pos = { x: (min.x + max.x)/2, z: (min.z + max.z)/2, y: max.y };
      return { remote: true, alive: true, pos, target: {...pos}, slideK: 0 };
    });
    let count = 0;
    const times = [];
    for (let j = 0; j < 11; j++) {
      const start = performance.now();
      for (let i = 0; i < 2000; i++) for (const r of actors) count += movementCue(r, 6, 1/60, grid);
      times.push((performance.now() - start) / 2);
    }
    return { medianUsPer11: times.sort((a,b) => a-b)[5], count };
  }));
  // Run a jump and a slide through the actual two-client relay. Advance
  // simulation only after the listener has the corresponding position.
  await listener.evaluate(async () => {
    const { sfx } = await import('/audio.js'), { listen } = await import('/space.js');
    const { ready } = await import('/samples.js');
    const names = ['land', 'slide-hard', 'slide-gravel', 'slide-soft'];
    qa.hasCues = () => names.every(ready);
    qa.noCues = () => !names.some(ready);
    qa.cues = [];
    const actor = qa.other(), { land, slide } = sfx;
    function record(type, from, surface, volume) {
      if (from !== actor) return;
      listen(qa.game.camera);
      qa.cues.push([type, surface, volume, qa.buffers.map(qa.pan)]);
    }
    sfx.land = (v, surface, from) => {
      qa.buffers.length = 0;
      land(v, surface, from);
      record('land', from, surface, v);
    };
    sfx.slide = (surface, from, v) => {
      qa.buffers.length = 0;
      const sound = slide(surface, from, v);
      record('slide', from, surface, v);
      if (sound && from === actor) {
        const stop = sound.stop.bind(sound);
        sound.stop = fade => { qa.stops++; stop(fade); };
      }
      return sound;
    };
    qa.stops = 0;
  });
  if (!process.argv.includes('--fallback')) await wait(listener, () => qa.hasCues());
  const pose = async (x, y, slideK, frames) => {
    await driver.evaluate(([x,y,s]) => {
      qa.player.pos.set(x, y, 0);
      qa.player.slideK = s;
      qa.send();
    }, [x,y,slideK]);
    await wait(listener, ([x,y,s]) => {
      const r = qa.other();
      return r.target.x === x && r.target.y === y && r.slideK === s && !r.knock && !r.seated;
    }, [x,y,slideK]);
    await listener.evaluate(n => { for (let i = 0; i < n; i++) qa.sync.updateRemotes(.05); }, frames);
  };
  await pose(-6, 0, 0, 10);
  for (const y of [.7, 1.2, 1.55, 1.6, 1.3, .85, .3, 0]) await pose(-6, y, 0, 2);
  await pose(-6, 0, 0, 10);
  await pose(6, 0, 0, 10);
  await pose(6.6, 0, .8, 1);
  await pose(7.2, 0, 1, 3);
  await pose(7.8, 0, 1, 1);
  await pose(8, 0, 0, 3);
  if (process.argv.includes('--fallback')) assert.ok(await listener.evaluate(() => qa.noCues()));
  const [cues, stops] = await listener.evaluate(() => [qa.cues, qa.stops]);
  console.log({ cues, stops });
  assert.deepEqual(cues.map(c => c[0]), ['land', 'slide']);
  assert.equal(cues[0][3].length, process.argv.includes('--fallback') ? 1 : 2);
  assert.equal(cues[1][3].length, 1);
  assert.ok(cues[0][3].every(x => x < 0) && cues[1][3].every(x => x > 0));
  assert.ok(cues.every(c => c[1] && c[2] > 0 && c[2] < 1));
  assert.equal(stops, 1);
  await pose(8.6, 0, .9, 2);
  await driver.evaluate(() => dropRelay());
  await wait(listener, () => qa.stops === 2);
  assert.equal(await listener.evaluate(() => qa.cues.length), 3, 'one interrupted slide on disconnect');
  assert.ok(await listener.evaluate(() => qa.checkFallback()), 'missing recordings retain spatial direction');
  const {walk, sprint, ...quiet} = result;
  console.log({ ...quiet, walk: walk.length, sprint: sprint.length });
  assert.deepEqual(quiet, { snap: 0, correction: 0, exit: 0, air: 0, slide: 0, seat: 0, knock: 0 });
  assert.ok(walk.length >= 5 && walk.length <= 7 && walk.every(s => s.x < 0 && !s.sprint));
  assert.ok(sprint.length >= 6 && sprint.length <= 8 && sprint.every(s => s.x > 0 && s.sprint));
};
