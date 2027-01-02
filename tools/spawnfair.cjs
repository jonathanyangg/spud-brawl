// node tools/spawnview.cjs --fair. Paired synthetic layouts, not live deaths.
const assert = require('node:assert/strict');
module.exports = async page => {
  for (const map of ['depot','stack','yard','dunes','frost','highrise']) {
    const result = await page.evaluate(async map => {
      const g = await import('/game.js'), {EYE} = await import('/config.js');
      g.setMap(map);
      let seed = 417;
      const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 2**32;
      const sample = a => a[Math.floor(random()*a.length)];
      const points = __spud.SPAWNS;
      const player = __spud.player;
      const pos = ([x,z]) => player.pos.clone().set(x,0,z);
      const actor = s => ({pos:pos(s), crouch:0, slideK:0});
      const empty = () => ({visible:0,close:0,repeat:0,overlap:0,meters:0});
      const old = empty(), chosen = empty();
      const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
      const nearest = (p,group) => Math.min(...group.map(o=>distance(p,o.pos)));
      const record = (stats,p,enemies,team,death) => {
        const d = nearest(p,enemies);
        stats.meters += d;
        if (d<10) stats.close++;
        if (distance(p,death)<6) stats.repeat++;
        if (nearest(p,team)<2) stats.overlap++;
        const seen = enemies.some(o => [EYE,1.1].some(y => {
          const from = g.eyePos(o), delta = p.clone().setY(y).sub(from), len = delta.length();
          return g.rayWorld(from,delta.normalize(),len) >= len-.05;
        }));
        if (seen) stats.visible++;
        return seen;
      };
      let example, pickMs = 0;
      const n = 1200;
      const moved = {old:empty(),chosen:empty()};
      const shift = o => {
        const p = o.pos.clone();
        p.x += random()*12-6;
        p.z += random()*12-6;
        if (Math.max(Math.abs(p.x),Math.abs(p.z)) < __spud.LIMIT-1 && g.canStand({pos:p})) o.pos = p;
        return o;
      };
      for (const scattered of [false,true]) {
        const stats = scattered ? moved : {old,chosen};
        for (let i=0;i<n;i++) {
          const pool = points.slice();
          const take = () => actor(pool.splice(Math.floor(random()*pool.length),1)[0]);
          const enemies = Array.from({length:[1,3,6][i%3]},take);
          const team = Array.from({length:i%2 ? enemies.length-1 : 0},take);
          const death = pos(sample(points));
          if (scattered) {
            enemies.forEach(shift);
            team.forEach(shift);
          }
          const options = Array.from({length:5},()=>sample(points));
          const dx=random()-.5, dz=random()-.5;
          const baseline = options.reduce((a,b)=>nearest(pos(b),enemies)>nearest(pos(a),enemies)?b:a);
          const body = actor(baseline);
          g.placeSpawn(body,baseline,dx,dz);
          const exposed = record(stats.old,body.pos,enemies,team,death);
          const start = performance.now();
          const picked = g.fairSpawn(options,enemies,team,death,dx,dz);
          pickMs += performance.now()-start;
          if (!options.includes(picked)) throw Error('Unexpected spawn point');
          g.placeSpawn(body,picked,dx,dz);
          const visible = record(stats.chosen,body.pos,enemies,team,death);
          if (!example && exposed && !visible && enemies.length === 3 && !team.length) {
            example = {options,baseline,picked,dx,dz,death,enemies};
          }
          const gap = nearest(body.pos,enemies);
          if (gap < 10 && options.some(s => {
            g.placeSpawn(body,s,dx,dz);
            return nearest(body.pos,enemies)>gap;
          })) throw Error('Ignored a safer close-range option');
        }
      }
      // Exercise the actual FFA picker with identical offsets and candidate draws.
      // A fresh round must still use the previous distance-only choice.
      if (map === 'depot') {
        const {options,baseline,picked,dx,dz,death,enemies} = example;
        const bots = __spud.ents.filter(e => e.ai);
        if (bots.length !== 3) throw Error('Expected three opponents');
        bots.forEach((b,i) => b.pos.copy(enemies[i].pos));
        window.testSpawn = deaths => {
          player.alive = false;
          player.deaths = deaths;
          player.pos.copy(death);
          const draws = [...options.map(s => (points.indexOf(s)+.5)/points.length),dx+.5,dz+.5,.5];
          const original = Math.random;
          try {
            Math.random = () => draws.shift() ?? original();
            g.respawn(player);
          } finally { Math.random = original; }
          const expected = actor(baseline);
          g.placeSpawn(expected,deaths ? picked : baseline,dx,dz);
          if (player.pos.distanceTo(expected.pos) > .001) throw Error('Wrong spawn for deaths='+deaths);
        };
        window.testSpawn(0);
        window.testSpawn(1);
      }
      for (const r of [old,chosen,moved.old,moved.chosen]) r.meters = +(r.meters/n).toFixed(2);
      return {map,n,old,chosen,moved,meanMicros:Math.round(1000*pickMs/(n*2))};
    },map);
    console.log(result);
    if (map === 'depot' && process.env.CAPTURE_DIR) {
      await page.waitForLoadState('networkidle');
      for (const deaths of [0,1]) {
        await page.evaluate(d => { window.testSpawn(d); __spud.step(2); },deaths);
        await page.screenshot({path:process.env.CAPTURE_DIR+'/choice-'+deaths+'.png',timeout:60000});
      }
    }
    assert.ok(result.moved.chosen.visible <= result.moved.old.visible);
    assert.ok(result.chosen.visible < result.old.visible);
    assert.ok(result.chosen.overlap <= result.old.overlap);
    assert.ok(result.chosen.repeat <= result.old.repeat);
    assert.ok(result.chosen.close <= result.old.close);
  }
};
