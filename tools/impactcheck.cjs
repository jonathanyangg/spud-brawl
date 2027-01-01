// node tools/firstframe.cjs --impact. Fixed camera, no other shooters.
// readPixels includes driver completion and is only used for this diagnostic.
const assert = require('node:assert/strict');
module.exports = async (page,rush) => {
  const rows = await page.evaluate(async () => {
    const g = await import('/game.js');
    const p = g.player, r = g.renderer, gl = r.getContext();
    if (g.ents.length !== 1) throw Error('Other shooters may have warmed effects');
    const before = probe.compiles;
    for (const cb of probe.deferred) cb();
    if (probe.compiles !== before) throw Error('Background preparation ran after Play');
    let t = performance.now();
    p.pos.set(7,0,-3);
    p.yaw = Math.atan2(7,6);
    p.pitch = -.35;
    const pixel = new Uint8Array(4), results = [];
    const sample = (name,action) => {
      const {compiles,uploads} = probe;
      const start = performance.now();
      action?.();
      g.tick(t += 16);
      const submit = performance.now();
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      const end = performance.now();
      results.push({name, shaders:probe.compiles-compiles, uploads:probe.uploads-uploads,
        submit:Math.round(submit-start), complete:Math.round(end-start),
        chips:g.chips.count, flash:g.vm.flashUntil > g.now, calls:r.info.render.calls, error:gl.getError()});
      for (let i=0;i<59;i++) g.tick(t += 16,false);
    };
    const shoot = () => { if (!g.tryFire(p)) throw Error('Missed shot'); };
    const blast = () => g.detonate({type:'frag',owner:p,pos:p.pos.clone().set(1,.3,-8)});
    // Isolate effects from Low's alternating shadow refresh.
    r.shadowMap.autoUpdate = true;
    sample('quiet');
    sample('shot',shoot);
    sample('repeat shot',shoot);
    sample('frag',blast);
    sample('repeat frag',blast);
    return results;
  });
  console.table(rows);
  if (!process.env.QA_ROOT && !rush) assert.ok(rows.every(row => row.shaders === 0));
  assert.ok(rows.every(row => !row.error));
  if (!process.env.QA_ROOT) {
    const diff = await page.evaluate(async () => {
      const g = await import('/game.js'), r = g.renderer, gl = r.getContext();
      const scene = g.vm.root.parent, light = scene.children.find(o => o.isPointLight);
      const group = scene.children.find(o => o.children.length === 3 &&
        o.children.every(m => m.material?.blending === 2 && m.geometry.type === 'PlaneGeometry'));
      if (!light || !group || light.intensity || group.visible) throw Error('Flash not idle');
      const frame = () => {
        r.clear();
        r.render(scene,g.vmCam);
        const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);
        return data;
      };
      const changed = (a,b) => a.reduce((n,v,i)=>n + (Math.abs(v-b[i]) > 1),0);
      const idle = frame();
      light.visible = false;
      const idleDiff = changed(idle,frame());
      light.visible = true;
      if (!g.tryFire(g.player)) throw Error('Could not fire comparison shot');
      g.tick(performance.now()+10000,false);
      // A tick caps dt at 50 ms, just longer than the muzzle flash.
      g.vm.flashUntil = g.now + .045;
      g.tick(performance.now(),false);
      if (!group.visible || light.intensity !== 2.2 || !light.position.equals(group.position))
        throw Error('Flash light misplaced');
      const lit = frame();
      group.add(light);
      light.position.set(0,0,0);
      group.children[0].material.forceSinglePass = false;
      return { idleDiff, litDiff:changed(lit,frame()), litChannels:changed(idle,lit), error:gl.getError() };
    });
    console.log(diff);
    assert.ok(diff.litChannels > 0 && !diff.idleDiff && !diff.litDiff && !diff.error);
  }
  assert.ok(rows[1].flash && rows[2].flash && rows[1].chips && rows[3].chips);
};
