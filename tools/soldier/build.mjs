// Builds the game's soldier model from the licensed source (see docs/model-credits.md):
//   node tools/soldier/build.mjs [source.glb] [out.glb]
// Defaults: assets/source/swat_operator_source.glb -> public/models/soldier.v1.glb (raise the number after a change:
// versioned files are cached for good). The source stays out of public/ and out of git.
//
// What it does: drops the rifle and eyelashes; rebuilds the skeleton in its T-pose with plain Mixamo bone names, facing
// -z; sorts the mesh's separate pieces into parts (uniform, vest, helmet...) and simplifies each to its own budget, for
// three detail levels; writes a mask per vertex saying what the piece is; cleans the textures; packs with KTX2 + Meshopt.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SRC = resolve(process.argv[2] || ROOT + 'assets/source/swat_operator_source.glb');
const OUT = resolve(process.argv[3] || ROOT + 'public/models/soldier.v1.glb');

// triangles for each part at each detail level. Most of the source's triangles are in the goggles and the head hidden
// under the balaclava, so those give up the most; the clothes are already light and keep their silhouette.
// tubes: how many sides the goggles' tubes have. tiny: pieces of headgear smaller than this (metres, corner to corner) are left out
const PARTS = ['uniform', 'glove', 'boot', 'vest', 'helmet', 'balaclava', 'face', 'gear', 'goggles'];
const LODS = [
  { uniform: 1039, glove: 1050, boot: 900, vest: 2700, helmet: 760, balaclava: 480, face: 300, gear: 2500, tiny: 0.007, tubes: 14 },
  { uniform: 800, glove: 400, boot: 340, vest: 1150, helmet: 340, balaclava: 230, face: 110, gear: 640, tiny: 0.02, tubes: 8 },
  { uniform: 460, glove: 110, boot: 130, vest: 420, helmet: 160, balaclava: 90, face: 40, gear: 160, tiny: 0.05, tubes: 4 },
];
// the mask, per vertex (0-255): r takes the team colour, g the uniform's pattern, b skin
const MASK = { vest: [255, 0, 0, 0], helmet: [255, 0, 0, 0], uniform: [0, 255, 0, 0], face: [0, 0, 255, 0] };
const SCALE = 1; // the source is 1.84 m with its head centred at 1.71 m: the head hit sphere (1.67, r 0.22) covers it
const SHIFT_X = 0.022; // the source stands a little off centre

await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const src = await io.read(SRC);
const nodes = src.getRoot().listNodes();
const find = name => nodes.find(n => n.getMesh() && n.getSkin() && n.getMesh().listPrimitives()[0].getMaterial().getName().startsWith(name));
const body = find('Body'), head = find('HeadGear'); // everything else (rifle, eyelashes) is left behind

// ---------- skeleton ----------
const skin = body.getSkin(), joints = skin.listJoints(), clean = j => j.getName().replace(/_\d+$/, '').replace(/^mixamorig:?/, '');
const ibm = skin.getInverseBindMatrices(), bind = new Map();
joints.forEach((j, i) => {
  const m = new THREE.Matrix4().fromArray(ibm.getElement(i, [])).invert(), t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(t, q, s); t.x += SHIFT_X; t.multiplyScalar(SCALE);
  bind.set(j, new THREE.Matrix4().compose(t, q, new THREE.Vector3(1, 1, 1))); // unit scale: easier to attach guns to
});
const jointParent = j => { let p = j.getParentNode(); while (p && !joints.includes(p)) p = p.getParentNode(); return p; };
// tips of fingers, toes and head hold no skin: their weights go to the bone above, and so do the unnamed root's
const drop = j => /(_End|[A-Za-z]4)$/.test(clean(j)) || /rootJoint/.test(j.getName());
const keptParent = j => { let p = jointParent(j); while (p && drop(p)) p = jointParent(p); return p; };
const kept = joints.filter(j => !drop(j));
const jointIndex = joints.map(j => { let k = j; while (k && drop(k)) k = jointParent(k); return Math.max(0, kept.indexOf(k)); });

const doc = new Document(); doc.getRoot().getAsset().generator = 'spud-brawl tools/soldier/build.mjs';
doc.getRoot().getAsset().copyright = 'S.W.A.T. Operator - 4k Followers Special Remaster by SpatialNeglect, CC BY 4.0, modified';
const buffer = doc.createBuffer(), scene = doc.createScene('soldier');
// the source faces +z; the game's soldiers face -z. Turned here, above the hips, so Mixamo clips still apply as they are
const arm = doc.createNode('Armature').setRotation([0, 1, 0, 0]); scene.addChild(arm);
const outSkin = doc.createSkin('soldier'), made = new Map();
for (const j of kept) made.set(j, doc.createNode('mixamorig:' + clean(j)));
const ibmOut = new Float32Array(kept.length * 16);
kept.forEach((j, i) => {
  const p = keptParent(j), local = p ? new THREE.Matrix4().copy(bind.get(p)).invert().multiply(bind.get(j)) : bind.get(j).clone();
  const t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); local.decompose(t, q, s);
  made.get(j).setTranslation(t.toArray()).setRotation(q.toArray());
  (p ? made.get(p) : arm).addChild(made.get(j)); outSkin.addJoint(made.get(j));
  new THREE.Matrix4().copy(bind.get(j)).invert().toArray(ibmOut, i * 16);
});
outSkin.setInverseBindMatrices(doc.createAccessor('ibm').setType('MAT4').setArray(ibmOut).setBuffer(buffer));

// ---------- sort the pieces ----------
const names = joints.map(clean);
async function pieces(node, kind) {
  const pr = node.getMesh().listPrimitives()[0], get = a => pr.getAttribute(a).getArray();
  const P = Float32Array.from(get('POSITION')), N = Float32Array.from(get('NORMAL')), U = Float32Array.from(get('TEXCOORD_0')), J = get('JOINTS_0'), W = Float32Array.from(get('WEIGHTS_0')), I = Uint32Array.from(pr.getIndices().getArray());
  const map = pr.getMaterial().getBaseColorTexture().getImage(), img = await sharp(Buffer.from(map)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = P.length / 3, same = MeshoptSimplifier.generatePositionRemap(P, 3), up = Uint32Array.from(same);
  const root = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) { const a = root(same[I[t]]), b = root(same[I[t + k]]); if (a !== b) up[b] = a; }
  const C = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = root(same[I[t]]); if (!C.has(r)) C.set(r, { tri: [], rgb: [0, 0, 0], lo: Infinity, hi: -Infinity, fw: Infinity, bone: {} });
    const c = C.get(r); c.tri.push(I[t], I[t + 1], I[t + 2]);
    let u = 0, v = 0; for (let k = 0; k < 3; k++) { const i = I[t + k]; u += U[2 * i] / 3; v += U[2 * i + 1] / 3; c.lo = Math.min(c.lo, P[3 * i + 1]); c.fw = Math.min(c.fw, P[3 * i + 2]); c.hi = Math.max(c.hi, P[3 * i + 1]); const b = names[J[4 * i]]; c.bone[b] = (c.bone[b] || 0) + W[4 * i]; }
    const x = Math.min(img.info.width - 1, Math.floor((u % 1) * img.info.width)), y = Math.min(img.info.height - 1, Math.floor((v % 1) * img.info.height));
    for (let a = 0; a < 3; a++) c.rgb[a] += img.data[(y * img.info.width + x) * 3 + a];
  }
  const out = Object.fromEntries(PARTS.map(p => [p, []]));
  for (const c of C.values()) {
    const tris = c.tri.length / 3, bone = Object.entries(c.bone).sort((a, b) => b[1] - a[1])[0][0], [r, , b] = c.rgb.map(x => x / tris);
    let part;
    if (kind === 'body') part = /Hand/.test(bone) ? 'glove' : /Foot|Toe/.test(bone) || (c.hi < 0.35 && /Leg/.test(bone)) ? 'boot' : r > 60 && r - b > 15 && tris > 60 ? 'uniform' : 'vest';
    else if (c.fw > 0.118 && c.lo > 1.652 && c.hi < 1.722) continue; // the goggles' tubes (thousands of triangles each): rebuilt below
    else part = tris > 3000 ? 'face' : c.hi > 1.82 && tris > 800 ? 'helmet' : c.lo < 1.55 && tris > 600 ? 'balaclava' : 'gear';
    out[part].push(...c.tri);
  }
  return { P, N, U, J, W, n, out };
}
const M = { body: await pieces(body, 'body'), head: await pieces(head, 'head') };
for (const k in M) console.log(k, Object.entries(M[k].out).filter(e => e[1].length).map(([p, t]) => `${p} ${t.length / 3}`).join(', '));

// ---------- drop what nobody can see ----------
// The shirt under the vest, the head under the balaclava, the goggles' insides: hidden from every side, they'd only
// waste triangles, and once simplified they poke out through what covers them. The soldier is drawn into a depth buffer
// from all round, and a triangle stays if it's at the front (to within eps) from at least a few directions.
function cullHidden({ size, half, centre, eps, dirs = 160, least = 4 }, target) {
  const all = []; for (const k in M) for (const part of PARTS) for (let i = 0; i < M[k].out[part].length; i += 3) all.push([M[k], k, part, i]);
  const seen = new Uint8Array(all.length), px = size / (2 * half);
  for (let n = 0; n < dirs; n++) {
    const y = 0.95 - 1.55 * (n + 0.5) / dirs, r = Math.sqrt(1 - y * y), a = n * 2.399963; // from straight above to 37 degrees below
    const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), ux = new THREE.Vector3(0, 1, 0).cross(d).normalize(), uy = d.clone().cross(ux);
    const z = new Float32Array(size * size).fill(-Infinity), pt = new Float32Array(all.length * 9);
    all.forEach(([m, , part, i], t) => {
      const T = m.out[part];
      for (let k = 0; k < 3; k++) { const v = 3 * T[i + k], X = m.P[v] - centre[0], Y = m.P[v + 1] - centre[1], Z = m.P[v + 2] - centre[2];
        pt[9 * t + 3 * k] = (X * ux.x + Y * ux.y + Z * ux.z + half) * px; pt[9 * t + 3 * k + 1] = (X * uy.x + Y * uy.y + Z * uy.z + half) * px; pt[9 * t + 3 * k + 2] = X * d.x + Y * d.y + Z * d.z; }
      const [x0, y0, z0, x1, y1, z1, x2, y2, z2] = pt.subarray(9 * t, 9 * t + 9), den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(den) < 1e-9) return;
      for (let py = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)); py <= Math.min(size - 1, Math.max(y0, y1, y2) - 0.5); py++) for (let qx = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)); qx <= Math.min(size - 1, Math.max(x0, x1, x2) - 0.5); qx++) {
        const a0 = ((y1 - y2) * (qx + 0.5 - x2) + (x2 - x1) * (py + 0.5 - y2)) / den, a1 = ((y2 - y0) * (qx + 0.5 - x2) + (x0 - x2) * (py + 0.5 - y2)) / den; if (a0 < 0 || a1 < 0 || a0 + a1 > 1) continue;
        const depth = a0 * z0 + a1 * z1 + (1 - a0 - a1) * z2, o = py * size + qx; if (depth > z[o]) z[o] = depth;
      }
    });
    all.forEach(([, k], t) => {
      if (seen[t] >= least || !target.includes(k)) return;
      const q = pt.subarray(9 * t, 9 * t + 9);
      if (k === 'head' && (q[3] - q[0]) * (q[7] - q[1]) - (q[4] - q[1]) * (q[6] - q[0]) < 0) return; // facing away (the head is drawn one-sided)
      for (const [a0, a1] of [[1 / 3, 1 / 3], [0.7, 0.15], [0.15, 0.7], [0.15, 0.15]]) {
        const a2 = 1 - a0 - a1, X = Math.floor(a0 * q[0] + a1 * q[3] + a2 * q[6]), Y = Math.floor(a0 * q[1] + a1 * q[4] + a2 * q[7]); if (X < 0 || Y < 0 || X >= size || Y >= size) { seen[t] = least; return; } // off this picture: keep
        if (a0 * q[2] + a1 * q[5] + a2 * q[8] > z[Y * size + X] - eps) { seen[t]++; return; }
      }
    });
  }
  const keep = {}; all.forEach(([m, k, part, i], t) => { if (!target.includes(k)) return; const l = ((keep[k] ||= {})[part] ||= []); if (part === 'helmet' || seen[t] >= least) { const T = m.out[part]; l.push(T[i], T[i + 1], T[i + 2]); } });
  for (const k in keep) for (const part in keep[k]) M[k].out[part] = keep[k][part];
}
// first person: both arms from the upper sleeve to the fingertips, at the source's full detail (you see them up close).
// Taken before the hidden parts are dropped, because the cuffs show from the inside
const ARM_BONE = /Arm|Hand/, armTris = {};
for (const part of ['uniform', 'glove']) {
  const m = M.body, T = m.out[part], onArm = i => { let w = 0; for (let c = 0; c < 4; c++) if (ARM_BONE.test(names[m.J[4 * i + c]])) w += m.W[4 * i + c]; return w > 0.6; };
  armTris[part] = []; for (let t = 0; t < T.length; t += 3) if (onArm(T[t]) && onArm(T[t + 1]) && onArm(T[t + 2])) armTris[part].push(T[t], T[t + 1], T[t + 2]);
}
cullHidden({ size: 700, half: 1.05, centre: [0, 0.92, 0], eps: 0.006 }, ['body']);
cullHidden({ size: 900, half: 0.24, centre: [-0.02, 1.68, 0.05], eps: 0.0012 }, ['head']);
for (const k in M) console.log('visible', k, Object.entries(M[k].out).filter(e => e[1].length).map(([p, t]) => `${p} ${t.length / 3}`).join(', '));

// ---------- textures ----------
const texOf = node => { const m = node.getMesh().listPrimitives()[0].getMaterial(); return { base: m.getBaseColorTexture().getImage(), normal: m.getNormalTexture().getImage(), orm: m.getMetallicRoughnessTexture().getImage() }; };
// the maker's and safety labels in the headgear texture, painted over with what's round them: [x, y, w, h] at 1024
const LABELS = [[552, 474, 32, 30], [664, 708, 80, 54], [241, 683, 18, 34]];
async function paintLabels(png) {
  const { data, info } = await sharp(Buffer.from(png)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), W = info.width, k = W / 1024;
  for (const L of LABELS) {
    const [x, y, w, h] = L.map(v => Math.round(v * k)), at = (px, py) => (Math.max(0, Math.min(info.height - 1, py)) * W + Math.max(0, Math.min(W - 1, px))) * 3, copy = Buffer.from(data);
    const ring = []; for (let i = -2; i < w + 2; i++) ring.push(at(x + i, y - 2), at(x + i, y + h + 1)); for (let i = -2; i < h + 2; i++) ring.push(at(x - 2, y + i), at(x + w + 1, y + i));
    const mid = [0, 1, 2].map(c => ring.map(o => copy[o + c]).sort((a, b) => a - b)[ring.length >> 1]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const g = ((i * 7919 + j * 104729) % 9) - 4; for (let c = 0; c < 3; c++) data[at(x + i, y + j) + c] = Math.max(0, Math.min(255, mid[c] + g)); }
  }
  return sharp(data, { raw: info }).png().toBuffer();
}
// the uniform's printed camouflage becomes plain light cloth: the game lays its own uniforms over it (the folds are in
// the normal and occlusion maps, so they stay)
async function plainCloth(png, m) {
  const { width: w, height: h } = await sharp(Buffer.from(png)).metadata(), t = m.out.uniform; let d = '';
  for (let i = 0; i < t.length; i += 3) d += `M${[0, 1, 2].map(k => `${((m.U[2 * t[i + k]] % 1) * w).toFixed(1)} ${((m.U[2 * t[i + k] + 1] % 1) * h).toFixed(1)}`).join('L')}Z`;
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path d="${d}" fill="#b4b0a6" stroke="#b4b0a6" stroke-width="7" stroke-linejoin="round"/></svg>`);
  return sharp(Buffer.from(png)).removeAlpha().composite([{ input: svg }]).png().toBuffer();
}
const imageDecoder = async buf => { const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
const quiet = async fn => { const log = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };
async function texture(name, png, kind) {
  const opt = { generateMipmap: true, isKTX2File: true, imageDecoder, isSetKTX2SRGBTransferFunc: kind === 'base', isPerceptual: kind === 'base' };
  // normals in UASTC (block noise shows in the lighting); colour and occlusion/roughness/metal in the much smaller ETC1S
  const dir = ROOT + 'node_modules/.cache/soldier/', file = dir + createHash('sha1').update(png).update(kind + JSON.stringify(opt)).digest('hex') + '.ktx2'; // encoding is slow: keep the results
  const data = existsSync(file) ? new Uint8Array(readFileSync(file)) : await quiet(() => encodeToKTX2(new Uint8Array(png), kind === 'normal' ? { ...opt, isUASTC: true, isNormalMap: true, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1.5 } : { ...opt, isUASTC: false, qualityLevel: 225, compressionLevel: 2 }));
  mkdirSync(dir, { recursive: true }); writeFileSync(file, data);
  console.log(`  ${name}: ${(data.length / 1024).toFixed(0)} KB`);
  return doc.createTexture(name).setImage(data).setMimeType('image/ktx2');
}
doc.createExtension(KHRTextureBasisu).setRequired(true);
async function material(name, node, m, double) {
  const t = texOf(node), base = name === 'body' ? await plainCloth(t.base, m) : await paintLabels(t.base), orm = await texture(name + '_orm', t.orm, 'orm');
  return doc.createMaterial(name).setDoubleSided(double).setBaseColorTexture(await texture(name + '_base', base, 'base')).setNormalTexture(await texture(name + '_normal', t.normal, 'normal'))
    .setMetallicRoughnessTexture(orm).setOcclusionTexture(orm).setMetallicFactor(1).setRoughnessFactor(1); // no emissive: the goggles don't glow
}
console.log('textures (1024 px, with mipmaps)');
const mats = { body: await material('body', body, M.body, true), head: await material('head', head, M.head, false) };

// ---------- detail levels ----------
function simplify(m, tri, want) {
  if (!want || !tri.length) return new Uint32Array(0);
  const I = Uint32Array.from(tri); if (I.length <= want * 3) return I;
  const attr = new Float32Array(m.n * 5); for (let i = 0; i < m.n; i++) { attr.set(m.N.subarray(3 * i, 3 * i + 3), 5 * i); attr.set(m.U.subarray(2 * i, 2 * i + 2), 5 * i + 3); }
  let best = I;
  for (const flags of [['Prune'], ['Prune', 'Permissive']]) { // Permissive may merge across texture seams: only if it has to
    [best] = MeshoptSimplifier.simplifyWithAttributes(I, m.P, 3, attr, 5, [0.4, 0.4, 0.4, 0.6, 0.6], null, want * 3, 1, flags);
    if (best.length <= want * 3 * 1.1) break;
  }
  return best;
}
// gear without its smallest separate pieces
function bigPieces(m, tri, min) {
  const same = MeshoptSimplifier.generatePositionRemap(m.P, 3), up = Uint32Array.from(same), root = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }, box = new Map();
  for (let t = 0; t < tri.length; t += 3) for (const k of [1, 2]) { const a = root(same[tri[t]]), b = root(same[tri[t + k]]); if (a !== b) up[b] = a; }
  for (const i of tri) { const r = root(same[i]); if (!box.has(r)) box.set(r, new THREE.Box3()); box.get(r).expandByPoint(new THREE.Vector3().fromArray(m.P, 3 * i)); }
  const ok = new Map([...box].map(([r, b]) => [r, b.getSize(new THREE.Vector3()).length() >= min])), out = [];
  for (let t = 0; t < tri.length; t += 3) if (ok.get(root(same[tri[t]]))) out.push(tri[t], tri[t + 1], tri[t + 2]);
  return out;
}
// the shirt lying right under the vest: the simpler levels' vests dip below it, so there it's tucked 3.5 cm inward
const tucked = (() => {
  const m = M.body, V = i => new THREE.Vector3().fromArray(m.P, 3 * i), vest = [], T = m.out.vest, ray = new THREE.Ray(), hit = new THREE.Vector3(), out = new Set(), U = m.out.uniform;
  for (let t = 0; t < T.length; t += 3) vest.push([V(T[t]), V(T[t + 1]), V(T[t + 2])]);
  for (let t = 0; t < U.length; t += 3) {
    const [a, b, c] = [V(U[t]), V(U[t + 1]), V(U[t + 2])]; let covered = 0;
    for (const w of [[1 / 3, 1 / 3], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]]) {
      ray.origin.set(0, 0, 0).addScaledVector(a, w[0]).addScaledVector(b, w[1]).addScaledVector(c, 1 - w[0] - w[1]); new THREE.Triangle(a, b, c).getNormal(ray.direction); ray.origin.addScaledVector(ray.direction, -0.01);
      if (vest.some(v => ray.intersectTriangle(v[0], v[1], v[2], false, hit) && hit.distanceTo(ray.origin) < 0.09)) covered++;
    }
    if (covered >= 3) out.add(t);
  }
  const same = MeshoptSimplifier.generatePositionRemap(m.P, 3), open = new Set(), sum = new Map(), P = Float32Array.from(m.P);
  for (let t = 0; t < U.length; t++) if (!out.has(t - t % 3)) open.add(same[U[t]]); // part of a visible triangle: stays put
  for (const i of new Set(U)) { const k = same[i]; if (!sum.has(k)) sum.set(k, new THREE.Vector3()); sum.get(k).add(new THREE.Vector3().fromArray(m.N, 3 * i)); }
  for (const i of new Set(U)) if (!open.has(same[i])) V(i).addScaledVector(sum.get(same[i]).clone().normalize(), -0.035).toArray(P, 3 * i);
  return P;
})();
const partTris = (m, part, L, want) => {
  const T = m.out[part];
  if (part === 'gear') return bigPieces(m, T, want.tiny);
  return part === 'goggles' ? goggles[L] : T;
};
// the four goggle tubes: a tapered body, a wider front ring and a coated lens set into it, textured from flat patches
// of the headgear's own texture (found by colour, where the normal map is flat)
const headTex = texOf(head), raw = async b => sharp(Buffer.from(b)).removeAlpha().resize(1024, 1024).raw().toBuffer(), px = await raw(headTex.base), nx = await raw(headTex.normal);
function patch(rgb) {
  let best = null, bs = Infinity;
  for (let y = 8; y < 1010; y += 4) for (let x = 8; x < 1010; x += 4) {
    let sc = 0; for (const [i, j] of [[0, 0], [-6, -6], [6, -6], [-6, 6], [6, 6], [0, 6], [6, 0]]) { const o = ((y + j) * 1024 + x + i) * 3; for (let c = 0; c < 3; c++) sc += Math.abs(px[o + c] - rgb[c]) + 0.7 * Math.abs(nx[o + c] - [128, 128, 255][c]); }
    if (sc < bs) { bs = sc; best = [x / 1024, y / 1024]; }
  }
  return best;
}
const CASE = patch([92, 78, 58]), DARK = patch([34, 33, 31]), LENS = patch([46, 40, 78]), headBone = names.indexOf('Head');
function tubes(sides) {
  const m = M.head, out = [], P = [...m.P], N = [...m.N], U = [...m.U], J = [...m.J], W = [...m.W];
  const put = (p, n, uv) => { P.push(...p.toArray()); N.push(...n.toArray()); U.push(...uv); J.push(headBone, 0, 0, 0); W.push(1, 0, 0, 0); return P.length / 3 - 1; };
  for (const [bx, fx, fz] of [[-0.006, -0.001, 0.236], [0.05, 0.064, 0.216], [-0.046, -0.051, 0.236], [-0.102, -0.116, 0.216]]) {
    const a = new THREE.Vector3(bx, 1.686, 0.128), b = new THREE.Vector3(fx, 1.684, fz), dir = b.clone().sub(a), len = dir.length(); dir.normalize();
    const e1 = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), e2 = dir.clone().cross(e1);
    // [along, radius, texture]: eyepiece, body, step out to the front ring, ring, rim, and in to the lens
    const prof = sides > 6 ? [[0, 0.0125, DARK], [0.12, 0.0165, DARK], [0.14, 0.0165, CASE], [0.55, 0.0165, CASE], [0.58, 0.0205, CASE], [0.97, 0.0205, CASE], [1, 0.019, DARK], [0.93, 0.0165, DARK]] : [[0, 0.015, CASE], [1, 0.0205, CASE], [0.95, 0.0165, DARK]];
    for (let k = 0; k + 1 < prof.length; k++) {
      const [t0, r0, tx] = prof[k], [t1, r1] = prof[k + 1], slope = new THREE.Vector2((t1 - t0) * len, r1 - r0).normalize(), ring = [[], []];
      for (let i = 0; i <= sides; i++) {
        const g = (i / sides) * Math.PI * 2, o = e1.clone().multiplyScalar(Math.cos(g)).addScaledVector(e2, Math.sin(g)), n = o.clone().multiplyScalar(slope.x).addScaledVector(dir, -slope.y);
        [[t0, r0], [t1, r1]].forEach(([t, r], q) => ring[q].push(put(a.clone().addScaledVector(dir, t * len).addScaledVector(o, r), n, [tx[0] + (i / sides - 0.5) * 0.01, tx[1] + (q - 0.5) * 0.01])));
      }
      for (let i = 0; i < sides; i++) out.push(ring[0][i], ring[0][i + 1], ring[1][i], ring[1][i], ring[0][i + 1], ring[1][i + 1]);
    }
    const [t, r] = prof.at(-1), c = put(a.clone().addScaledVector(dir, t * len + 0.003), dir, LENS), rim = [];
    for (let i = 0; i <= sides; i++) { const g = (i / sides) * Math.PI * 2, o = e1.clone().multiplyScalar(Math.cos(g)).addScaledVector(e2, Math.sin(g)); rim.push(put(a.clone().addScaledVector(dir, t * len).addScaledVector(o, r), dir.clone().addScaledVector(o, 0.35).normalize(), [LENS[0] + Math.cos(g) * 0.005, LENS[1] + Math.sin(g) * 0.005])); }
    for (let i = 0; i < sides; i++) out.push(c, rim[i], rim[i + 1]);
  }
  Object.assign(m, { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), J: Uint16Array.from(J), W: Float32Array.from(W), n: P.length / 3 });
  return out;
}
const goggles = LODS.map(l => tubes(l.tubes));
const report = [];
for (const [L, want] of [...LODS.entries(), ['ARMS', {}]]) {
  const fp = L === 'ARMS', nm = fp ? 'ARMS' : 'LOD' + L, lod = doc.createNode(nm); arm.addChild(lod); let total = 0;
  for (const k of fp ? ['body'] : ['body', 'head']) {
    const m = L && !fp && k === 'body' ? { ...M.body, P: tucked } : M[k], pos = [], nor = [], uv = [], jnt = [], wgt = [], msk = [], idx = [];
    for (const part of PARTS) {
      const T = fp ? armTris[part] || [] : part === 'goggles' ? (k === 'head' ? goggles[L] : []) : simplify(m, partTris(m, part, L, want), want[part]), at = new Map(); // each part gets its own vertices, so its mask is exact
      for (const i of T) {
        if (!at.has(i)) {
          at.set(i, pos.length / 3);
          pos.push((m.P[3 * i] + SHIFT_X) * SCALE, m.P[3 * i + 1] * SCALE, m.P[3 * i + 2] * SCALE); nor.push(...m.N.subarray(3 * i, 3 * i + 3)); uv.push(m.U[2 * i], m.U[2 * i + 1]);
          const by = new Map(); for (let c = 0; c < 4; c++) { const w = m.W[4 * i + c]; if (w > 0) { const b = jointIndex[m.J[4 * i + c]]; by.set(b, (by.get(b) || 0) + w); } } // a dropped bone's weight joins its parent's
          const list = [...by].sort((a, b) => b[1] - a[1]), sum = list.reduce((a, b) => a + b[1], 0) || 1;
          for (let c = 0; c < 4; c++) { jnt.push(list[c]?.[0] ?? 0); wgt.push((list[c]?.[1] ?? 0) / sum); }
          msk.push(...(MASK[part] || [0, 0, 0, 0]));
        }
        idx.push(at.get(i));
      }
    }
    const acc = (type, arr, norm = false) => doc.createAccessor().setType(type).setArray(arr).setNormalized(norm).setBuffer(buffer);
    const pr = doc.createPrimitive().setMaterial(mats[k]).setIndices(acc('SCALAR', pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)))
      .setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)))
      .setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(jnt))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(wgt))).setAttribute('_MASK', acc('VEC4', new Uint8Array(msk), true));
    lod.addChild(doc.createNode(`${nm}_${k}`).setMesh(doc.createMesh(`${nm}_${k}`).addPrimitive(pr)).setSkin(outSkin));
    total += idx.length / 3;
  }
  report.push(total);
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizationVolume: 'scene' }));
mkdirSync(dirname(OUT), { recursive: true }); await io.write(OUT, doc);
console.log(`triangles: ${report.join(' / ')} · materials: ${doc.getRoot().listMaterials().length} · bones: ${kept.length} · ${(statSync(OUT).size / 1048576).toFixed(2)} MB -> ${OUT}`);
