// What's underfoot, for the sound of a step. Read once from the finished map, from what each floor is made of.
import { boxGeo, world } from './kit.js';

const OF = { grass: 'grass', thatch: 'grass', sand: 'sand', gravel: 'gravel', path: 'gravel', snow: 'snow', planks: 'wood', logs: 'wood', ribs: 'metal', sheet: 'metal', steel: 'metal' }; // the scan (surfaces.js) -> the step; the rest is stone
const soundOf = m => OF[m.userData.set] || (m.metalness > 0.4 ? 'metal' : 'stone');
let tops = []; // { x, z, hw, hd, c, s, y, k }: every level surface, turned by c and s
export function readFooting() {
  tops = [];
  for (const o of world.children) {
    if (!o.isMesh || Array.isArray(o.material)) continue;
    const box = o.geometry === boxGeo, p = o.geometry.parameters, flat = o.geometry.type === 'PlaneGeometry' && Math.abs(o.rotation.x + Math.PI / 2) < 0.01;
    if (box ? Math.abs(o.rotation.x) > 0.01 || Math.abs(o.rotation.z) > 0.01 : !flat) continue;
    const hw = (box ? o.scale.x : p.width) / 2, hd = (box ? o.scale.z : p.height) / 2;
    if (Math.min(hw, hd) < 0.12) continue; // rails, painted lines, the tops of thin walls
    const a = box ? o.rotation.y : o.rotation.z;
    tops.push({ x: o.position.x, z: o.position.z, hw, hd, c: Math.cos(a), s: Math.sin(a), y: o.position.y + (box ? o.scale.y / 2 : 0), k: soundOf(o.material) });
  }
}
// pos: where the feet are. The highest thing at foot level wins, so a rug of gravel on asphalt sounds like gravel
export function underfoot(pos) {
  let best = null, by = -Infinity;
  for (const edge of [0, 0.4]) { // standing on an edge, your middle can be past it
    for (const t of tops) {
      if (t.y < by || t.y > pos.y + 0.12 || t.y < pos.y - 0.12) continue;
      const dx = pos.x - t.x, dz = pos.z - t.z;
      if (Math.abs(dx * t.c - dz * t.s) <= t.hw + edge && Math.abs(dx * t.s + dz * t.c) <= t.hd + edge) { best = t.k; by = t.y; }
    }
    if (best) return best;
  }
  return 'stone';
}
