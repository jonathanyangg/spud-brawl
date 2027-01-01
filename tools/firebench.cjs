// node tools/depotbench.cjs 640 low 30 --fire
// Simulate 12 soldiers at 60 Hz. Sample representative frames with a fixed
// camera path. The ordinary benchmark still measures continuous frame pacing.
const assert = require('node:assert/strict');
module.exports = async page => {
  const result = await page.evaluate(async () => {
    const {game:g} = bench;
    const {player:p, camera, scene, renderer, parts, chips} = g;
    const gl = renderer.getContext();
    const V = p.pos.constructor;
    const sampleAt = new Set([-5,-1,30,60,90,120,150,180,210,240,270,299]);
    let clock = 1e6, shots = 0, reloads = 0, frags = 0;
    const timings = [], frames = [], replay = [];
    // Render the same frozen scene twice. The old meshes still supply
    // transforms so they can serve as an exact reference without a replay.
    const pixels = () => {
      renderer.info.reset();
      renderer.clear();
      renderer.render(scene, camera);
      const rgba = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles, rgba };
    };
    function compare() {
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      const batch = pixels();
      chips.visible = false;
      for (const {m} of parts) scene.add(m);
      const old = pixels();
      for (const {m} of parts) scene.remove(m);
      chips.visible = chips.count > 0;
      renderer.shadowMap.autoUpdate = auto;
      if (batch.triangles !== old.triangles || batch.calls + chips.count - Number(chips.visible) !== old.calls)
        throw Error('Different visibility or geometry');
      // Float instance matrices can round subpixel edges differently.
      let changed = 0;
      for (let i = 0; i < batch.rgba.length; i += 4) {
        for (let c = i; c < i+3; c++) {
          if (Math.abs(old.rgba[c] - batch.rgba[c]) > 2) { changed++; break; }
        }
      }
      return { old:old.calls, batch:batch.calls, visible:chips.count, changed };
    }
    resetSeed();
    p.pos.set(7,0,-3);
    p.yaw = Math.atan2(7,6);
    p.pitch = 0;
    for (let i = -60; i < 300; i++) {
      const render = sampleAt.has(i);
      const start = performance.now();
      if (i >= 0 && i < 240) {
        if (i % 5 === 0 && p.alive && g.tryFire(p)) shots++;
        if (i === 60 || i === 210) {
          g.startReload(p);
          if (p.reloading) reloads++;
        }
        // Simulate nearby wall impacts from the other shooters.
        const target = camera.getWorldDirection(new V()).multiplyScalar(5).add(camera.position);
        if (i % 3 === 0) g.burst(target,[0x8a8a84,0xc2bdb0],4,2.5,.035,.4);
        if (i % 60 === 30) {
          target.y = .3;
          g.detonate({type:'frag',pos:target,owner:p});
          frags++;
        }
      }
      g.tick(clock += 1000 / 60,render);
      if (!render) timings.push(performance.now()-start);
      if (i % 30 === 0) replay.push(g.ents.map(e => [...e.pos.toArray(),e.hp,e.kills,e.ammo[e.weapon]]));
      if (!render) continue;
      const info = __spud.info();
      const live = parts.filter(o=>o.m.visible);
      frames.push({i,calls:info.calls,triangles:info.triangles,geometries:info.geometries,live:live.length,...compare()});
      replay.push(live.map(o=>[o.life,...o.m.position.toArray(),o.m.material.color.getHex()]));
    }
    // Overflow the pool in front of the camera, then turn away, expire,
    // and start a fresh match while a new burst is still in flight.
    const target = camera.getWorldDirection(new V()).multiplyScalar(3).add(camera.position);
    g.burst(target,[0xffffff,0xaa7722],300,1);
    g.updateParts(.05);
    g.packParts();
    const full = chips.count;
    const buffers = [chips.instanceMatrix.array, chips.instanceColor.array];
    const overflow = compare();
    camera.rotateY(Math.PI);
    g.packParts();
    const behind = chips.count;
    camera.rotateY(-Math.PI);
    g.updateParts(2);
    g.packParts();
    const quiet = compare();
    g.burst(target,[0xffcc99],4,1);
    g.packParts();
    if (!chips.count) throw Error('Missing pre-rematch burst');
    g.startGame();
    if (chips.visible || chips.count || parts.some(o=>o.m.visible)) throw Error('Stale rematch debris');
    if (buffers[0] !== chips.instanceMatrix.array || buffers[1] !== chips.instanceColor.array)
      throw Error('Replaced chip buffers during rematch');
    const peak = key => Math.max(...frames.map(f=>f[key]));
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(replay)));
    return {shots,reloads,frags,frames,full,behind,quiet,overflow,peakOld:peak("old"),peakBatch:peak("batch"),peakCalls:peak('calls'),peakGeometries:peak('geometries'),
      p95:timings.sort((a,b)=>a-b)[Math.floor(.95*timings.length)], error:gl.getError(),
      replay:Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')};
  });
  console.table(result.frames);
  assert.equal(result.full,280);
  assert.equal(result.behind,0);
  assert.equal(result.quiet.visible,0);
  assert.equal(result.quiet.old,result.quiet.batch);
  assert.ok(result.peakOld > result.peakBatch);
  // Permit only isolated antialiasing differences in gameplay samples.
  assert.ok(result.frames.every(f => f.changed < 16));
  assert.equal(result.overflow.old - result.overflow.batch, 279);
  delete result.frames;
  console.log(result);
  assert.ok(result.shots && result.reloads && result.frags === 4);
  assert.equal(result.error,0);
};
