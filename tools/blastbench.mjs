// node tools/blastbench.mjs [path to previous checkout]
// Replay two detonations per second. Only the effects update and creation
// are timed. Report CPU time, excluding the renderer and map construction.
import assert from 'node:assert/strict';
import { Scene, Vector3, PerspectiveCamera } from 'three';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const ctx = new Proxy({}, {get:()=>()=>ctx,set:()=>true});
globalThis.document = {createElement:()=>({getContext:()=>ctx})};
const camera = new PerspectiveCamera();
const paths = process.argv[2] ? [process.argv[2],'.'] : ['.'];
for (const name of ['depot','island']) {
  const trials = [];
  for (const path of paths) {
    const load = file => import(pathToFileURL(resolve(path,'public',file+'.js')));
    const fx = await load('effects'), kit = await load('kit'), scene = new Scene();
    kit.clearMap(scene);
    (await load('maps/'+name)).default();
    fx.initEffects(scene);
    const pos = new Vector3(2.02,.18,-11.5);
    if (name === 'island') {
      // Select the densest ground neighbourhood using the map solids.
      let best = 0;
      for (const {min,max} of kit.boxes) {
        if (min.y > 1 || max.y < .2) continue;
        const x = min.x-.3, z = (min.z+max.z)/2;
        if (kit.boxes.some(b=>b.min.y<=.18 && b.max.y>=.18 && b.min.x<x && b.max.x>x && b.min.z<z && b.max.z>z)) continue;
        const n = kit.boxes.filter(b=>b.min.x<x+10 && b.max.x>x-10 && b.min.z<z+10 && b.max.z>z-10).length;
        if (n>best) { pos.set(x,.18,z); best=n; }
      }
    }
    // Compare the actual packed particle positions at every tick, including
    // mixed frame times, before collecting timings.
    const replay = [];
    let seed = 462;
    Math.random = () => (seed=seed*16807%2147483647)/2147483647;
    for (let i=0;i<360;i++) {
      if (i%30===0) fx.boom(pos,6.5,0);
      fx.updateEffects(1/[20,30,60,120][i%4],i/60,camera);
      const { attributes, instanceCount } = scene.children[0].geometry;
      replay.push(attributes.aPos.array.slice(0,3*instanceCount));
    }
    if (trials.length) {
      assert.deepEqual(pos,trials[0].pos);
      assert.deepEqual(replay,trials[0].replay);
    }
    const times = [];
    trials.push({times,pos,replay,run() {
      let seed = 462;
      Math.random = () => (seed=seed*16807%2147483647)/2147483647;
      const start = process.cpuUsage();
      for (let n=0;n<6;n++) {
        fx.clearEffects();
        for (let i=0;i<180;i++) {
          if (i%30===0) fx.boom(pos,6.5,0);
          fx.updateEffects(1/60,i/60,camera);
        }
      }
      const {user,system} = process.cpuUsage(start);
      times.push((user+system)/1080);
    }});
  }
  for (let i=0;i<8;i++) for (const t of trials.reverse()) t.run();
  console.log(name,trials.map(t=>({at:t.pos.toArray(),medianUs:t.times.slice(3).sort((a,b)=>a-b)[2].toFixed(1)})));
}
