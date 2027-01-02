// node tools/teammatch.cjs --reentry [--high]
const assert = require('node:assert/strict');
module.exports = async (host, viewer, wait) => {
  await host.evaluate(() => { qa.advance(35); qa.send(); });
  await viewer.evaluate(() => qa.advance(35));
  await wait(viewer, () => !!qa.other().mesh.userData.model);
  const result = await viewer.evaluate(async capture => {
    const { keys } = await import('/player.js');
    const { game:g, player:p } = qa, e = qa.other(), u = e.mesh.userData;
    const { slow } = __spud.quality();
    p.pos.set(10,0,-8.5);
    p.pitch = 0;
    e.shotAt = -99;
    e.yaw = e.tyaw = 0;
    const toward = Math.PI/2 - .55; // keep the runner clear of the sight
    const rows = [];
    let shot;
    // On the last frame swing the camera back to a running opponent
    // changing aim. Cover every phase of the four-frame hidden cadence.
    for (const distance of [6, slow*1.35, slow*2.25]) {
      for (const hidden of [false,true]) for (let phase=0; phase<4; phase++) {
        p.yaw = hidden ? -toward : toward;
        e.pitch = 0;
        e.pos.set(10-distance,0,-8.5);
        e.target.copy(e.pos);
        qa.advance(3);
        g.poseSoldier(e,0);
        for (let i=0;i<12+phase;i++) {
          e.target.z = e.pos.z - .157/(1-Math.pow(.0001,1/60));
          qa.frame();
        }
        const before = u.poseN;
        p.yaw = toward;
        e.pitch = .5;
        const snap = capture && hidden && !phase && distance === 6;
        qa.frame(snap);
        if (snap) shot = g.canvas.toDataURL().split(',')[1];
        rows.push({distance,hidden,phase,before,lag:u.poseN,pitch:u.model.s.pitch,sprint:u.model.s.spr});
      }
    }
    // Exercise a real ADS change across a mesh cutoff.
    p.yaw = Math.PI/2;
    const { near } = __spud.quality();
    e.pos.set(10-near*1.1,0,-8.5);
    e.target.copy(e.pos);
    qa.advance(6);
    const scope = [];
    for (const hold of [true,false]) {
      keys[g.binds.scope] = hold;
      for (let i=0;i<10;i++) {
        qa.frame();
        scope.push([g.camera.fov*g.camera.position.distanceTo(e.pos)/75/near,u.model.lod]);
      }
    }
    // Alternate one second behind and in front of the camera at the far
    // cadence. Count solves separately from noisy elapsed CPU time.
    const times = [];
    let solves;
    for (let round=0; round<7; round++) {
      solves = 0;
      const t = performance.now();
      for (let i=0;i<1200;i++) {
        e.pos.x = 10 + (i%120<60 ? 1 : -1)*slow*2.25;
        g.poseSoldier(e,1/60);
        if (!u.poseN) solves++;
      }
      times.push((performance.now()-t)*1000/1200);
    }
    return {rows,scope,shot,solves,us:times.sort((a,b)=>a-b)[3]};
  }, !!process.env.CAPTURE_DIR);
  if (result.shot) {
    const fs = require('node:fs');
    fs.mkdirSync(process.env.CAPTURE_DIR,{recursive:true});
    fs.writeFileSync(process.env.CAPTURE_DIR+'/turn.png',Buffer.from(result.shot,'base64'));
  }
  console.log('solves/1200',result.solves,'median us per pose call',result.us);
  const revealed = result.rows.filter(r=>r.hidden);
  console.log('stale reveals',revealed.filter(r=>r.lag).length,'of',revealed.length,
    'visible near pitch',result.rows[0].pitch,'first reveal',revealed[0], 'scope levels',result.scope.map(r=>r[1]).join(''));
  assert.equal(result.solves,350); // 10 cycles of 15 hidden and 20 visible solves
  assert.ok(Math.abs(result.rows[0].pitch-revealed[0].pitch)<.001);
  for (const r of revealed) assert.ok(!r.lag && r.pitch>.15 && r.sprint>.65,JSON.stringify(r));
  assert.ok(result.scope.some(([d])=>d<.95));
  for (const [d,lod] of result.scope) if (Math.abs(d-1)>.04) assert.equal(lod,d<1?0:1);
};
