// node tools/spawnview.cjs --routes. Repeat the same sheltered positions and
// opposing runs through the real movement solver, independent of render rate.
const assert = require('node:assert/strict');
module.exports = async page => {
  for (const map of ['depot','stack']) {
    const stats = await page.evaluate(async map => {
      const g = await import('/game.js'), {MOVE} = await import('/config.js');
      g.setMap(map);
      let seed = 77;
      const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 2**32;
      const sample = list => list[Math.floor(random()*list.length)];
      const actor = ([x,z]) => ({pos:g.player.pos.clone().set(x,0,z),vel:g.player.vel.clone().setScalar(0),onGround:true,crouch:0,slideK:0});
      const move = (e,dir) => {
        e.vel.x = dir.x*MOVE.walk;
        e.vel.z = dir.z*MOVE.walk;
        g.moveEntity(e,1/60);
      };
      const visible = (a,b) => {
        const eye = g.eyePos(a), delta = g.eyePos(b).sub(eye), d = delta.length();
        return g.rayWorld(eye,delta.normalize(),d) >= d-.05;
      };
      // Fixed examples from the shortest runs on 275ada1, for matched captures.
      const fixture = map === 'stack' ? [-.524165,-12.32509] : [-14.257505,-28.626902];
      let n=0, exits=0, progress=0, contacts=0, first=0, early=0, cost=0;
      window.routeShot = null;
      for (let i=0;i<450;i++) {
        const points=__spud.SPAWNS;
        const options=Array.from({length:5},()=>sample(points));
        const enemies=Array.from({length:3},()=>actor(sample(points)));
        const dx=random()-.5,dz=random()-.5;
        const s=g.fairSpawn(options,enemies,[],actor(sample(points)).pos,dx,dz);
        const p=actor(s);
        g.placeSpawn(p,s,dx,dz);
        const start=p.pos.clone(), yaw=Math.atan2(start.x,start.z)+.8*random()-.4;
        if (enemies.some(o=>visible(o,p))) continue;
        const begin=performance.now();
        const heading=g.spawnView(start,yaw);
        cost+=performance.now()-begin;
        const dir=g.fwdVec(heading,0);
        const runs=enemies.map(o=>g.fwdVec(Math.atan2(o.pos.x,o.pos.z),0));
        let contact=0, bumped=false;
        for (let t=1;t<=90;t++) {
          move(p,dir);
          if (t<=36 && p.bumped) bumped=true;
          enemies.forEach((o,j)=>move(o,runs[j]));
          if (!contact && t%3===0 && enemies.some(o=>visible(o,p))) contact=t;
        }
        n++;
        if (!bumped) exits++;
        const traveled=p.pos.clone().sub(start).dot(dir);
        progress+=traveled;
        if (contact) {contacts++; first+=contact; if (contact<=30) early++;}
        if (Math.hypot(start.x-fixture[0],start.z-fixture[1]) < .001)
          window.routeShot={map,start,heading,yaw,traveled};
      }
      return {map,n,exits,progress:progress/n,contacts,first:first/contacts/60,early,meanMicros:Math.round(cost*1000/n),
        example:window.routeShot};
    },map);
    console.log(JSON.stringify(stats));
    assert.ok(stats.n>300);
    assert.equal(stats.exits,stats.n,'First 0.6 seconds clear of collisions');
    assert.ok(stats.progress>(map==='stack'?7:8.8));
    assert.ok(stats.early <= (map==='stack'?135:49),'Early sightlines increased');
    assert.ok(stats.example.traveled>3.9);
    if (process.env.CAPTURE_DIR) {
      await page.waitForLoadState('networkidle');
      await page.evaluate(async () => {
        const {start,heading}=window.routeShot;
        const p=__spud.player;
        p.pos.copy(start); p.yaw=heading; p.pitch=0;
        __spud.step(2);
      });
      await page.screenshot({path:process.env.CAPTURE_DIR+'/'+map+'.png',timeout:60000});
    }
  }
};
