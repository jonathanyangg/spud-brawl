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
    const { movementGrid } = await import('/nearby.js'), { stride } = await import('/strides.js');
    const grid = movementGrid(__spud.boxes);
    const platforms = __spud.boxes.filter(b => b.max.y > 1 && !b.dyn);
    const actors = Array.from({ length: 11 }, (_, i) => {
      const { min, max } = platforms[i * 7 % platforms.length];
      return { remote: true, alive: true, pos: { x: (min.x + max.x)/2, z: (min.z + max.z)/2, y: max.y } };
    });
    let count = 0;
    const times = [];
    for (let j = 0; j < 11; j++) {
      const start = performance.now();
      for (let i = 0; i < 2000; i++) for (const r of actors) count += stride(r, 6, 1/60, grid);
      times.push((performance.now() - start) / 2);
    }
    return { medianUsPer11: times.sort((a,b) => a-b)[5], count };
  }));
  assert.ok(await listener.evaluate(() => qa.checkFallback()), 'missing recordings retain spatial direction');
  const {walk, sprint, ...quiet} = result;
  console.log({ ...quiet, walk: walk.length, sprint: sprint.length });
  assert.deepEqual(quiet, { snap: 0, correction: 0, exit: 0, air: 0, slide: 0, seat: 0, knock: 0 });
  assert.ok(walk.length >= 5 && walk.length <= 7 && walk.every(s => s.x < 0 && !s.sprint));
  assert.ok(sprint.length >= 6 && sprint.length <= 8 && sprint.every(s => s.x > 0 && s.sprint));
};
