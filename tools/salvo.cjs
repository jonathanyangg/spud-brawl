// CAPTURE_DIR=/tmp/shots node tools/depotbench.cjs 960 low 30 --salvo
// Controlled effects replay. Eleven posed actors plus the camera player's
// tracer. No AI, hit or network timing is inferred from these samples.
const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async page => {
  const {shots, ...stats} = await page.evaluate(async capture => {
    const fx = await import('/effects.js');
    const {game:g} = bench;
    const {camera,renderer,scene,player,ents} = g;
    const V = player.pos.constructor, dt = 1/60;
    const { WEAPONS } = await import("/config.js");
    const actors = ents.filter(e=>e!==player);
    const puffs = scene.children.find(o=>o.geometry?.attributes.aAdd);
    const rays = scene.children.find(o=>o.geometry?.attributes.aW && o.geometry.attributes.aA);
    const gl = renderer.getContext(), shots = {};
    const draw = () => {
      renderer.info.reset();
      renderer.clear();
      renderer.render(scene,camera);
      return renderer.info.render.calls;
    };
    camera.fov = 54;
    camera.updateProjectionMatrix();
    camera.position.set(4,1.65,-2);
    camera.lookAt(3.75,1.24,-10);
    camera.updateMatrixWorld();
    for (const [i,e] of actors.entries()) {
      e.pos.set(2.4 + (i%3)*1.25 + .17*Math.floor(i/3),0,-6-i*1.65);
      e.vel.set(0,0,0);
      e.yaw = -.55 + (i%3)*.32;
      e.weapon = 0;
      e.pitch = 0;
      e.guns = [{...WEAPONS[3],sup:i%4===2}];
      e.mesh.visible = true;
      g.poseSoldier(e,0);
    }
    draw(); // warm shadows before measuring paired draws
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    const widths = [];
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    // Isolate line width from level occlusion and background contrast.
    const T = await import('three'), dark = new T.Scene();
    dark.background = new T.Color(0);
    dark.add(rays);
    const column = () => {
      renderer.clear();
      renderer.render(dark,camera);
      const data = new Uint8Array(4*h);
      gl.readPixels(w>>1,0,1,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
      return data;
    };
    for (const depth of [.3, 2, 12]) {
      fx.clearEffects();
      fx.updateEffects(dt,0,camera);
      const off = column();
      const point = x => new V(x,0,-depth).applyMatrix4(camera.matrixWorld);
      fx.streak(point(-depth),point(depth),true);
      fx.updateEffects(.04,0,camera);
      const on = column();
      widths.push(on.reduce((n,v,i)=>n+Number(i%4===0 && v-off[i]>5),0));
    }
    scene.add(rays);
    let peak = 0, streaks = 0, lost = 0, flashes = 0, calls = 0, extra = 0;
    const reference = [];
    for (const armed of [false,true]) {
      fx.clearEffects();
      resetSeed();
      for (let i=0;i<300;i++) {
        if (i%60===30) { resetSeed(); fx.boom(new V(5,.35,-9),4); }
        if (armed && i%6===0) {
          for (const e of actors) {
            const a = g.muzzleOf(e);
            const b = new V(-Math.sin(e.yaw),0,-Math.cos(e.yaw)).multiplyScalar(14).add(a);
            fx.streak(a,b,false,e);
          }
          fx.streak(new V(4.17,1.53,-2.3),new V(3,1.4,-21),true);
        }
        fx.updateEffects(dt,i*dt,camera);
        const {instanceCount:n,attributes:a} = puffs.geometry;
        let smoke = 0;
        for (let j=0;j<n;j++) if (!a.aAdd.getX(j)) smoke++;
        if (!armed) { reference.push(smoke); continue; }
        lost += reference[i]-smoke;
        if (i%6===0) for (let j=0;j<n;j++)
          if (a.aAdd.getX(j) && a.aData.getX(j)<.4) flashes++;
        peak = Math.max(peak,n);
        streaks = Math.max(streaks,rays.geometry.instanceCount);
        if (i!==0 && i!==96 && i!==138) continue;
        const full = draw();
        calls = Math.max(calls,full);
        if (capture) shots[i] = g.canvas.toDataURL().split(',')[1];
        puffs.visible = rays.visible = false;
        extra = Math.max(extra,full-draw());
      }
    }
    return {shots,widths,w,h,actors:actors.length,peak,streaks,flashes,lost,calls,extra,error:gl.getError()};
  },!!process.env.CAPTURE_DIR);
  console.log(stats);
  if (process.env.CAPTURE_DIR) {
    fs.mkdirSync(process.env.CAPTURE_DIR,{recursive:true});
    for (const [i,data] of Object.entries(shots)) fs.writeFileSync(process.env.CAPTURE_DIR+'/'+i+'.png',Buffer.from(data,'base64'));
  }
  assert.equal(stats.actors,11);
  assert.equal(stats.error,0);
  assert.equal(stats.flashes,800);
  assert.equal(stats.extra,2);
  assert.ok(stats.widths.every(n=>n>0) && stats.widths[0] <= Math.ceil(stats.h*.007)+1, 'tracer width outside budget');
  assert.equal(stats.lost,0,'live smoke particle-frames displaced by gunfire');
};
