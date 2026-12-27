// Maps: which ones there are, and loading one. Each map is built in its own file in ./maps/ from the pieces in kit.js.
// Most maps are 64 x 64 inside the perimeter wall. Battle Royale also has two larger islands.
// HALF is how far from the center the playable ground reaches, for bots and spawns that pick random spots.
import * as THREE from 'three';
import { indexBoxes } from './collision.js';
import { R } from './config.js';
import { mutedSRGB, lerpSRGB } from './look.js';
import { world, boxes, SPAWNS, CHESTS, VEHICLES, clearMap, mergeWorld, separateFaces } from './kit.js';
import { readFooting } from './footing.js';
import depot from './maps/depot.js';
import yard from './maps/yard.js';
import dunes from './maps/dunes.js';
import frost from './maps/frost.js';
import stack from './maps/stack.js';
import highrise from './maps/highrise.js';
import island from './maps/island.js';
import rock from './maps/rock.js';
import { terrainY } from './maps/ridge.js';
import { applyLightmap } from './lightmap.js';
import drydock from './maps/drydock.js';
import { MAPS } from './maps.js';
export { BR_ONLY, MAPS, mapFor } from './maps.js';
export { boxes, SPAWNS, STAIRS, PADS, PAD_R, ICE, CHESTS, VEHICLES, boxGeo, LIMIT } from './kit.js';

const BUILD = { depot, yard, dunes, frost, stack, highrise, drydock, island, rock };
export let collisions = indexBoxes(boxes);
export let currentMap = null;
export const groundAt = (x, z) => currentMap === "rock" ? terrainY(x, z) : 0;
// ---------- the realistic grade ----------
// every map material once: colours desaturated and a touch darker (military drab, not toy-bright), and plain surfaces
// get a faint weathering texture so nothing looks freshly painted. Glowing and see-through things keep their colour.
const muted = mutedSRGB; // in sRGB, as r128 graded
const graded = new WeakSet();
let grime = null;
function grimeTex() {
  if (grime) return grime;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) { const v = 205 + Math.random() * 50 | 0; g.fillStyle = `rgba(${v},${v},${v - 6},.55)`; g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3); }
  for (let i = 0; i < 26; i++) { const x = Math.random() * 128, y = Math.random() * 128, r = 6 + Math.random() * 20, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(120,112,98,.22)'); gr.addColorStop(1, 'rgba(120,112,98,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  grime = new THREE.CanvasTexture(c); grime.colorSpace = THREE.SRGBColorSpace; grime.wrapS = grime.wrapT = THREE.RepeatWrapping;
  return grime;
}
function grade(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || graded.has(m) || !m.color) continue;
      graded.add(m);
      if (m.transparent || m.isMeshBasicMaterial || m.isMeshStandardMaterial) continue; // lamps, glass, water, beams
      muted(m.color, 0.5, 0.86); // (r128: 0.58; the linear pipeline adds a little saturation in the shade, this takes it back)
      if (!m.map && m.isMeshLambertMaterial) { m.map = grimeTex(); m.needsUpdate = true; }
    }
  });
}
export let HALF = 29;

// Clears the current map and builds `name` (falls back to the default map).
export let mapLook = null; // 'day': the realistic lighting (game.js setLook); null: the older look
export function loadMap(scene, name) {
  if (!Object.hasOwn(MAPS, name)) name = 'depot';
  clearMap(scene);
  const m = BUILD[name]();
  separateFaces(); // no two surfaces in the same place (they flicker)
  currentMap = name;
  collisions = indexBoxes(boxes);
  applyLightmap(name);
  HALF = m.half || 29; mapLook = m.look || null;
  scene.add(world);
  readFooting(); // before the pieces are merged
  grade(world);
  mergeWorld();
  // a muted, hazy sky: the map's own colour pulled toward overcast grey, and the fog closer in
  const sky = lerpSRGB(muted(new THREE.Color(m.sky), 0.35, 0.92), new THREE.Color(0xa9b0b4), 0.35);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, m.fog[0] * 0.7, m.fog[1] * 0.85);
  for (const [x, z] of m.spawns) if (!boxes.some(b => b.min.y < groundAt(x, z) + 1 && x + R > b.min.x && x - R < b.max.x && z + R > b.min.z && z - R < b.max.z)) SPAWNS.push([x, z]);
  if (Array.isArray(m.chests)) CHESTS.push(...m.chests);
  if (Array.isArray(m.vehicles)) VEHICLES.push(...m.vehicles);
  console.assert(SPAWNS.length >= 8, `map ${name} has only ${SPAWNS.length} clear spawns`);
  return name;
}
