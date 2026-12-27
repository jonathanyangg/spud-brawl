// Checks the attachment numbers: `node tools/balance.mjs` prints what it finds; test.js runs the same checks.
// It builds every legal set of parts for every gun and compares each with the bare gun, axis by axis.
import { WEAPONS } from '../public/config.js';
import { ATTACH, CARRY, SLOTS, applyParts, attachFor } from '../public/attachments.js';
import { REACH } from '../hitcheck.js';

const EARLY = ['laser']; // the only part allowed to cost nothing
// how much a change is worth: [name, bigger-is-better value of a gun, weight on its log ratio]. Moving speed is felt at a few percent
const AXES = [
  ['accuracy', w => 1 / w.spread, 1], ['recoil', w => 1 / w.kick, 0.7], ['hip fire', w => 1 / (w.spread * (w.hipK || 1)), 0.4], ['moving aim', w => 1 / (w.moveK || 1), 0.35],
  ['range', w => w.range, 0.5], ['zoom', w => 1 / w.fov, 0.25], ['aim speed', w => w.adsK || 1, 0.8], ['aim walk', w => (w.adsMove || 1) * (w.speed || 1), 0.7], ['speed', w => w.speed || 1, 4],
  ['magazine', w => w.mag, 0.45], ['reload', w => 1 / w.reload, 0.5], ['quiet', w => (w.sup ? 1.35 : w.hush ? 1.2 : 1), 0.7],
];
const FELT = 0.02, MAX_SCORE = 0.55; // the least a cost must weigh to count, and the most a build may gain overall
const MOST = CARRY.at(-1)[0];
const rate = (w, base) => AXES.map(([, f, k]) => Math.log(f(w) / f(base)) * k), sum = a => a.reduce((t, v) => t + v, 0);
export function builds(wi, n = MOST) { // every set of up to n parts, one per slot
  let all = [[]]; for (const [s] of SLOTS) all = all.flatMap(b => (b.length < n ? [b, ...attachFor(wi, s).map(id => [...b, id])] : [b])); return all;
}
export function check() {
  const bad = [], tops = [];
  for (let wi = 0; wi < 4; wi++) {
    const base = WEAPONS[wi], say = (what, b) => bad.push(`${base.name}: ${what}: ${b.join(' ')}`), of = b => applyParts({ ...base }, b);
    for (const [s] of SLOTS) { // one part: a real cost, and no better twin in its slot
      const L = attachFor(wi, s).map(id => [id, rate(of([id]), base)]);
      for (const [id, r] of L) { if (!EARLY.includes(id) && !r.some(v => v <= -FELT)) say('costs nothing', [id]); if (r.every(v => v <= 1e-9)) say('does nothing good', [id]); for (const [o, q] of L) if (o !== id && r.every((v, i) => v <= q[i] + 1e-9)) say(`always worse than ${o}`, [id]); }
    }
    let list = [];
    for (const b of builds(wi)) {
      const w = of(b), r = rate(w, base), score = sum(r);
      if (w.dmg !== base.dmg || w.rate !== base.rate || w.pellets !== base.pellets || w.head !== base.head) say('changes time to kill', b);
      if (w.range > REACH[wi] - 5.9) say('reaches further than the server allows', b);
      if (w.spread < base.spread * 0.7) say('too accurate', b); if (w.kick < base.kick * 0.5) say('too little recoil', b);
      if (b.length === MOST) { if (!r.some(v => v <= -FELT)) say('five parts and no cost', b); list.push([score, b, r]); }
      if (score > MAX_SCORE) say(`runaway (${score.toFixed(2)})`, b);
    }
    list.sort((a, b) => b[0] - a[0]);
    const best = list[0]; if (list.every(o => o === best || o[2].every((v, i) => v <= best[2][i] + 1e-9))) say('simply best', best[1]);
    tops.push([base.name, list]);
  }
  return { bad, tops };
}
if (process.argv[1]?.endsWith('balance.mjs')) {
  const { bad, tops } = check(), kinds = {};
  for (const b of bad) { const k = b.split(': ').slice(0, 2).join(': ').replace(/ \(.*/, ''); (kinds[k] ||= []).push(b); }
  for (const k in kinds) console.log(`${k} x${kinds[k].length}\n  ${kinds[k].slice(0, 8).join('\n  ')}`);
  for (const [n, list] of tops) {
    console.log(`${n}: ${list.length} builds of ${MOST}, middle ${list[list.length >> 1][0].toFixed(2)}`); for (const [s, b] of list.slice(0, 6)) console.log('  ', s.toFixed(2), b.join(' '));
    const use = {}; for (const [, b] of list.slice(0, Math.ceil(list.length / 10))) for (const id of b) use[id] = (use[id] || 0) + 1; console.log('   in the top tenth:', Object.entries(use).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(100 * v / Math.ceil(list.length / 10))}%`).join(', '));
  }
  console.log(bad.length ? `${bad.length} problems` : 'balance ok');
}
