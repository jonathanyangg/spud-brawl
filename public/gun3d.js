// A gun (or a throwable) you can turn: the Guns and Gunsmith screens. It draws the game's own models with its own small
// renderer. Every attachment and perk is something you can see on the gun, and highlight() lights one up.
import * as THREE from 'three';
import { ATTACH, attachFits, withPart } from './attachments.js';
import { gunPiece, gunPlan } from './guns.js';
import { paintGun } from './skins.js';
import { bandageProp, medkitProp, nadeProp } from './loot.js';
const PROP = { bandage: bandageProp, medkit: medkitProp }; // besides the throwables, for the inventory pictures
const EXTRAS = ['quick', 'thick', 'ghost', 'rush', 'steady', 'legs'];

function envMap(r) { // a soft studio: bright ceiling, darker floor, two strip lights
  const s = new THREE.Scene(), box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x23262a, side: THREE.BackSide })); s.add(box);
  const strip = (x, y, z, w, h, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c, c, c), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  strip(0, 4.8, 0.6, 8, 3, 8); strip(4.8, 1.5, 1.5, 1.6, 6, 4); strip(-4.8, 1.5, -1, 1.6, 6, 5); strip(0, 1, 4.9, 7, 1.2, 1.6); strip(0, -4.8, 0, 9, 9, 0.1); // dark studio
  const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, 0.03).texture; p.dispose(); return t;
}

// el: an element with a size. opts: gun 0-5 or nade (a throwable's id), camo id, att [ids], perks [ids], yaw, pitch, zoom, accent (hex)
export function gunView(el, opts = {}) {
  const S = { gun: 3, camo: 'factory', att: [], perks: [], nade: null, yaw: 0, pitch: 0, zoom: 1, accent: 0xd0281e, ...opts };
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  const cv = r.domElement; cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab'; el.appendChild(cv);
  const scene = new THREE.Scene(); scene.environment = envMap(r); const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(1.5, 3, 2.5); scene.add(key); const rim = new THREE.DirectionalLight(S.rim ?? 0xffa060, 2.4); rim.position.set(3, 1, -2.5); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(20, 1, 0.05, 20), pivot = new THREE.Group(); scene.add(pivot);
  const darkM = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.42 }), camoM = new THREE.MeshStandardMaterial({ color: 0x2b2e33, metalness: 0.25, roughness: 0.5 });
  const glassM = new THREE.MeshStandardMaterial({ color: 0x9fb4c4, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false });
  const lit = m => { const c = m.clone(); c.emissive = new THREE.Color(S.accent); c.emissiveIntensity = 0.55; return c; }; // the highlighted copy of a material
  // Highlighted attachments used to keep a clone of the previous camo
  // when switching back from the Camo tab. Share one lit finish per view.
  const litCamo = lit(camoM);
  function setFinish() {
    paintGun(camoM, S.camo);
    paintGun(litCamo, S.camo);
  }
  const ghostM = new THREE.MeshBasicMaterial({ color: S.accent, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const plain = (color, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  let g = null, groups = {}, points = {}, size = 1, span = 1, hot = null, listeners = [], nodes = new Map(), plan = null, worn = '', far = {};
  // the gun is drawn piece by piece, so a part can light up alone and take the place of what it replaces
  const KIND = { camo: camoM, dark: darkM, glass: glassM, mag: darkM, pump: darkM }, slotOf = n => (n[0] === '_' ? n.slice(1) : ATTACH[n].slot), fits = l => l.filter(a => attachFits(a, S.gun));

  const mesh = (geo, mat, to) => { const m = new THREE.Mesh(geo, mat); m.userData.mat = mat; to.add(m); return m; };
  const boxOf = o => new THREE.Box3().setFromObject(o);
  function build() {
    if (g) pivot.remove(g); pivot.rotation.set(0, 0, 0); pivot.updateMatrixWorld(true); // measured unturned
    if (S.nade) { // a throwable: scaled up to fill the view
      g = new THREE.Group(); groups = {}; points = {}; const o = (PROP[S.nade] || nadeProp)(S.nade).clone(); g.add(o); const b = boxOf(o), d = b.getSize(new THREE.Vector3()), k = 0.4 / Math.max(d.x, d.y, d.z);
      o.position.sub(b.getCenter(new THREE.Vector3())); g.scale.setScalar(k); pivot.add(g); size = span = 0.4; render(); return;
    }
    g = new THREE.Group(); groups = {}; points = {}; nodes = new Map(); plan = null; worn = '-'; pivot.add(g); setFinish(); dress(); render();
  }
  const node = e => { const key = `${e.name} ${e.kind}`; let h = nodes.get(key); if (!h) { nodes.set(key, h = new THREE.Group()); g.add(h); for (const k in KIND) if (e.p[k]) mesh(e.p[k], KIND[k], h).userData.kind = k; } h.position.z = e.dz; return h; };
  const boxIn = list => { const b = new THREE.Box3(), q = new THREE.Box3(); for (const [e, kinds] of list) for (const k of kinds) if (e.p[k]) b.union(q.copy(e.p[k].boundingBox || (e.p[k].computeBoundingBox(), e.p[k].boundingBox)).translate(new THREE.Vector3(0, 0, e.dz))); return b; };
  const ALL = Object.keys(KIND), SOLID = ['camo', 'dark', 'pump'], mid = b => b.getCenter(new THREE.Vector3());
  // measures the gun you've built: where its parts are, and where perks can sit on it
  function measure(att) {
    const P = gunPlan(S.gun, 1, att), G = P.info, bare = gunPlan(S.gun, 1).list, B = boxIn(bare.map(e => [e, SOLID])), mags = P.list.filter(e => e.p.mag), mb = mags.length ? boxIn(mags.map(e => [e, ['mag']])) : B;
    const F = boxIn([...bare, ...P.list, ...(S.gun < 4 ? [{ p: gunPiece(S.gun, 1, 'sup'), dz: 0 }] : [])].map(e => [e, ALL])); size = B.max.z - B.min.z; span = F.max.z - F.min.z;
    const c = mid(F), at = v => v.clone(), mz = G.muzzle; far = {};
    // rays against the gun find where things can sit
    const solid = P.list.flatMap(e => node(e).children.filter(m => m.userData.kind === 'camo' || m.userData.kind === 'dark')), ray = new THREE.Raycaster(), saved = pivot.rotation.clone(); g.position.set(0, 0, 0); pivot.rotation.set(0, 0, 0); pivot.updateMatrixWorld(true);
    const hit = (o, d) => { ray.set(new THREE.Vector3(...o), new THREE.Vector3(...d)); return ray.intersectObjects(solid, false)[0]?.point; };
    points = { muzzle: at(mz), optic: at(G.sight), grip: G.left ? at(G.left) : at(G.right).add(new THREE.Vector3(0, -0.02, 0)), stock: at(G.stock), mag: mags.length ? mid(mb) : at(G.right), barrel: new THREE.Vector3(mz.x, mz.y, mz.z + size * 0.12) };
    points.ammo = S.gun === 1 && !mags.length ? new THREE.Vector3(-0.031, 0.066, -0.076) : points.mag; if (G.left) points.fore = at(G.left);
    for (const k of EXTRAS) if (groups[k]) { g.remove(groups[k]); groups[k].traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.userData.mat.dispose(); m.userData.lit?.dispose(); } }); delete groups[k]; }
    if (S.gun !== 5) extras(G, B, mb, hit, mags.length > 0);
    for (const k of EXTRAS) if (groups[k]) points[k] = mid(boxOf(groups[k]));
    pivot.rotation.copy(saved); g.position.copy(c).negate(); pivot.updateMatrixWorld(true);
  }
  // each perk is a thing you can see on the gun
  function extras(G, B, mb, hit, hasMag) {
    const add = k => { const h = groups[k] = new THREE.Group(); g.add(h); return h; }, put = (m, x, y, z) => { m.position.set(x, y, z); return m; };
    const mz = G.muzzle, L = size;
    { // Quick Peel: a cord pull loop on the magazine
      const h = add('quick'), x = (mb.min.x + mb.max.x) / 2, z = mb.max.z - (mb.max.z - mb.min.z) * 0.35, low = hit([x, mb.min.y - 0.2, z], [0, 1, 0])?.y; const y = hasMag && S.gun !== 4 ? mb.min.y : (low ?? mb.min.y);
      const c = new THREE.CatmullRomCurve3([[0, 0.014, -0.01], [0, -0.012, -0.014], [0, -0.034, 0], [0, -0.012, 0.014], [0, 0.014, 0.01]].map(p => new THREE.Vector3(...p)));
      put(mesh(new THREE.TubeGeometry(c, 24, 0.0032, 8), plain(0x7a6a45), h), x, y, z); put(mesh(new THREE.BoxGeometry(0.02, 0.01, 0.032), plain(0x23251f), h), x, y + 0.004, z);
    }
    { // Thick Skin: a riveted steel plate on both sides of the receiver
      const h = add('thick'), z = G.right.z - L * 0.11, y = [0.045, 0.03, 0.06, 0.08, 0.1].find(v => hit([0.4, v, z], [-1, 0, 0])) ?? 0.045, p = hit([0.4, y, z], [-1, 0, 0]), q = hit([-0.4, y, z], [1, 0, 0]);
      const sh = new THREE.Shape(), w = L * 0.075, t = 0.021; sh.moveTo(-w + 0.008, -t); sh.lineTo(w - 0.008, -t); sh.lineTo(w, -t + 0.008); sh.lineTo(w, t - 0.008); sh.lineTo(w - 0.008, t); sh.lineTo(-w + 0.008, t); sh.lineTo(-w, t - 0.008); sh.lineTo(-w, -t + 0.008);
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2 }), st = plain(0x6d7170, 0.45, 0.8), rv = new THREE.SphereGeometry(0.0032, 10, 6);
      for (const [pt, s] of [[p, 1], [q, -1]]) if (pt) { const pl = new THREE.Group(); mesh(geo, st, pl); for (const a of [-1, 1]) for (const b of [-1, 1]) put(mesh(rv, st, pl), a * (w - 0.009), b * (t - 0.008), 0.005); pl.rotation.y = s * Math.PI / 2; pl.position.set(pt.x + s * 0.001, y, z); h.add(pl); }
    }
    { // Root Ghost: burlap wrapped round the barrel
      const h = add('ghost'), z0 = mz.z + L * 0.07, M = plain(0x6f6a45, 1), M2 = plain(0x55573a, 1); let last = 0.014;
      for (let i = 0; i < 7; i++) { const z = z0 + i * 0.012, p = hit([mz.x + 0.3, mz.y, z], [-1, 0, 0]), rad = p ? Math.min(0.034, Math.max(0.008, Math.abs(p.x - mz.x))) : last; last = rad; const t = put(mesh(new THREE.TorusGeometry(rad + 0.002, 0.0072, 7, 20), i % 2 ? M : M2, h), mz.x, mz.y, z); t.rotation.set(i % 2 ? 0.22 : -0.16, i % 3 ? 0.1 : -0.12, i); }
      const tail = new THREE.CatmullRomCurve3([[0, 0, 0], [0.01, -0.02, 0.006], [0.004, -0.042, 0.002], [0.012, -0.06, 0.012]].map(p => new THREE.Vector3(...p))); for (const d of [0, 0.02]) { const m = put(mesh(new THREE.TubeGeometry(tail, 14, 0.006, 5), M, h), mz.x, mz.y - last, z0 + 0.03 + d); m.scale.x = 0.45; }
    }
    { // Starch Rush: steel identity tags on a chain
      const h = add('rush'), drum = hasMag && mb.max.x > 0.05, z = drum ? Math.min(G.right.z - L * 0.2, mb.min.z - 0.014) : G.right.z - L * 0.2, /* clear of a drum */ y = hit([0, -0.4, z], [0, 1, 0])?.y ?? 0, x = 0.012, br = plain(0xc79a3c, 0.3, 0.9);
      for (let i = 0; i < 5; i++) { const t = put(mesh(new THREE.TorusGeometry(0.0042, 0.0012, 6, 12), plain(0x9a9c98, 0.35, 0.9), h), x, y - 0.004 - i * 0.0068, z); t.rotation.y = i % 2 ? Math.PI / 2 : 0; }
      const st = plain(0xaeb2b0, 0.32, 0.9); for (const [dx, dz, t] of [[0, 0, 0.1], [0.003, 0.004, -0.22]]) { const p = put(mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.0012, 20), st, h), x + dx, y - 0.056, z + dz); p.scale.set(1, 1, 1.75); p.rotation.set(Math.PI / 2, 0, Math.PI / 2 + t, 'ZYX'); p.rotation.set(0, 0, 0); p.rotateX(t); p.rotateZ(Math.PI / 2); p.rotateY(Math.PI / 2); }
    }
    { // Steady Spud: cloth tape round the grip
      const h = add('steady'), M = plain(0x3f4334, 1), M2 = plain(0x2c3026, 1);
      for (let i = 0; i < 6; i++) { const y = 0.012 - i * 0.0125, far = [], probe = [];
        for (const f of [-0.045, -0.03, -0.015, 0, 0.015, 0.03, 0.045]) { const p = hit([0.2, y, G.right.z + f - y * 0.28], [-1, 0, 0]); if (p && p.x < 0.03 && p.x > 0.006) { far.push(p.z); probe.push(p.x); } }
        if (far.length < 2) continue; const a = Math.min(...far), b = Math.max(...far), cx = (a + b) / 2, t = put(mesh(new THREE.TorusGeometry(1, 0.22, 8, 26), i % 2 ? M : M2, h), 0, y, cx); t.rotation.set(Math.PI / 2 + 0.28 + (i % 2 ? 0.08 : -0.05), 0, 0); t.scale.set(Math.max(...probe) * 0.98, (b - a) / 2 + 0.008, 0.03); }
    }
    { // Long Legs: a sling from the stock to the fore-end
      const h = add('legs'), a = G.stock.clone(), b = (G.left || G.muzzle).clone(); const bare = a.z < 0.1; if (!bare) a.z -= L * 0.05; b.z -= L * 0.06; // with no stock it hangs from the loop on the end plate a.y = bare ? a.y - 0.022 : (hit([0, -0.5, a.z], [0, 1, 0])?.y ?? a.y - 0.04); b.y = (hit([0, -0.5, b.z], [0, 1, 0])?.y ?? b.y - 0.03);
      const m = a.clone().lerp(b, 0.5); m.y = Math.min(a.y, b.y) - L * 0.2; m.x = hasMag ? Math.max(0.05, mb.max.x + 0.02) : 0.05; if (bare) m.y -= L * 0.1; const c = new THREE.CatmullRomCurve3([a, a.clone().lerp(m, 0.45).add(new THREE.Vector3(0.012, -L * 0.07, 0)), m, b.clone().lerp(m, 0.45).add(new THREE.Vector3(0.012, -L * 0.07, 0)), b]), n = 60, w = 0.013, pos = [], idx = [];
      for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n), tw = 0.55 + 0.35 * Math.sin(i / n * Math.PI); pos.push(p.x - w * Math.cos(tw), p.y - w * Math.sin(tw), p.z, p.x + w * Math.cos(tw), p.y + w * Math.sin(tw), p.z); if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const M = plain(0x6a7050, 1); M.side = THREE.DoubleSide; mesh(geo, M, h);
      for (const q of [a, b]) mesh(new THREE.TorusGeometry(0.012, 0.002, 6, 16), plain(0x8b8d88, 0.4, 0.8), h).position.copy(q);
    }
  }
  // what's shown: your gun, with the part you're looking at in its place even when you haven't got it
  function dress() {
    if (S.nade) return; const att = fits(S.att), id = ATTACH[hot] && attachFits(hot, S.gun) ? hot : null, all = id && !att.includes(id) ? withPart(att, id) : att, key = all.join(); if (key !== worn) { worn = key; measure(all); }
    plan = gunPlan(S.gun, 1, all); for (const h of nodes.values()) h.visible = false;
    const paint = (h, hl, on) => h.traverse(m => {
      if (!m.isMesh) return;
      const u = m.userData;
      if (!hl) m.material = u.mat;
      else if (!on) m.material = ghostM;
      else m.material = u.mat === camoM ? litCamo : (u.lit ||= lit(u.mat));
    });
    for (const e of plan.list) { const h = node(e); h.visible = true; paint(h, id ? e.name === id : hot && slotOf(e.name) === hot, !id || att.includes(id)); }
    for (const k of EXTRAS) if (groups[k]) { const on = S.perks.includes(k); groups[k].visible = on || hot === k; paint(groups[k], hot === k, on); }
  }
  // where a part sits, fitted or not, in the gun's space
  function spotOf(id) { const l = fits(S.att), e = gunPlan(S.gun, 1, l.includes(id) ? l : withPart(l, id)).list.find(q => q.name === id); return mid(boxIn([[e, ALL]])); }
  const v3 = new THREE.Vector3();
  function render() {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    const pr = r.getPixelRatio(); if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) r.setSize(w, h, false);
    cam.aspect = w / h; const t = Math.tan(cam.fov * Math.PI / 360), fit = Math.max(span * 0.55 / (t * cam.aspect), 0.24 / t); cam.position.set(0, 0, fit / S.zoom); cam.updateProjectionMatrix();
    pivot.rotation.set(S.pitch, S.yaw + Math.PI / 2 * -1, 0, 'XYZ'); r.render(scene, cam); for (const f of listeners) f(api);
  }
  // the picture position of a named point: { x, y } in CSS pixels inside el, back: true when it's on the far side
  function at(name) { const p = points[name] || (g && !S.nade && ATTACH[name] && attachFits(name, S.gun) ? (far[name] ||= spotOf(name)) : null); if (!p || !g) return null; v3.copy(p).add(g.position); pivot.updateMatrixWorld(true); v3.applyMatrix4(pivot.matrixWorld); const back = v3.z < -0.02; v3.project(cam); return { x: (v3.x + 1) / 2 * el.clientWidth, y: (1 - v3.y) / 2 * el.clientHeight, back }; }
  let goal = null, drag = null, vx = 0, last = performance.now();
  cv.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; goal = null; vx = 0; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
  cv.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag = [e.clientX, e.clientY]; S.yaw += dx * 0.009; vx = dx * 0.009; S.pitch = Math.max(-1.1, Math.min(1.1, S.pitch + dy * 0.007)); render(); });
  const up = () => { drag = null; cv.style.cursor = 'grab'; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); S.zoom = Math.max(0.7, Math.min(2.6, S.zoom * Math.exp(-e.deltaY * 0.0012))); render(); }, { passive: false });
  function frame(t) { requestAnimationFrame(frame); const dt = Math.min(0.05, (t - last) / 1000); last = t; if (!el.clientWidth || !el.offsetParent) return; let ch = false;
    if (goal) { const k = 1 - Math.exp(-dt * 7); S.yaw += (goal[0] - S.yaw) * k; S.pitch += (goal[1] - S.pitch) * k; if (goal[2]) S.zoom += (goal[2] - S.zoom) * k; ch = true; if (Math.abs(goal[0] - S.yaw) + Math.abs(goal[1] - S.pitch) < 0.002) goal = null; }
    else if (!drag && Math.abs(vx) > 0.0005) { S.yaw += vx; vx *= Math.exp(-dt * 4); ch = true; }
    if (ch) render(); }
  new ResizeObserver(render).observe(el);
  const api = {
    state: S, el, canvas: cv, render, at, points: () => [...Object.keys(points), ...Object.keys(ATTACH).filter(k => attachFits(k, S.gun))],
    set(o) { const re = ('gun' in o && o.gun !== S.gun) || ('nade' in o && o.nade !== S.nade); Object.assign(S, o); if (re) { hot = null; build(); } else { setFinish(); dress(); render(); } return api; },
    highlight(name) { hot = groups[name] || attachFits(name, S.gun) || plan?.list.some(e => slotOf(e.name) === name) ? name : null; dress(); render(); return api; }, // glows red when fitted, a red ghost when it isn't
    turnTo(yaw, pitch = 0, zoom) { goal = [yaw, pitch, zoom]; return api; },
    onDraw(f) { listeners.push(f); render(); return api; },
    push(d) { goal = null; vx = Math.max(-0.12, Math.min(0.12, vx + d * 0.035)); },
  };
  build(); requestAnimationFrame(frame); return api;
}

// a flat picture of a gun as you've built it, cut to its edges, for the inventory: done(dataURL). Each build is drawn once
let studio = null, queue = Promise.resolve(); const shots = new Map();
export function gunPicture(o, done, wanted = () => true) {
  const key = JSON.stringify(o); if (shots.has(key)) return done(shots.get(key));
  queue = queue.then(() => new Promise(r => setTimeout(r, 30))).then(() => {
    if (!wanted()) return; // the player may already have started a rematch
    if (!shots.has(key)) {
      if (shots.size >= 48) shots.delete(shots.keys().next().value);
      shots.set(key, snap(o));
    }
    done(shots.get(key));
  }).catch(e => console.warn('gun picture', e.message)); // the plain picture stays
}
function snap(o) {
  if (!studio) { const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:-2000px;top:0;width:1000px;height:420px;visibility:hidden'; document.body.append(el); studio = gunView(el, { gun: 5, rim: 0xdfe8ff }); }
  studio.set({ gun: 5, nade: null, att: [], camo: 'factory', yaw: 0, pitch: 0, zoom: 1, ...o }); studio.render();
  const c = studio.canvas, t = document.createElement('canvas'); t.width = 1000; t.height = 420; const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 1000, 420);
  const d = x.getImageData(0, 0, 1000, 420).data; let l = 1000, r = 0, u = 420, b = 0; for (let y = 0; y < 420; y++) for (let q = 0; q < 1000; q++) if (d[(y * 1000 + q) * 4 + 3] > 12) { l = Math.min(l, q); r = Math.max(r, q); u = Math.min(u, y); b = Math.max(b, y); }
  const W = r - l + 1, H = b - u + 1, k = Math.min(1, 440 / W), z = document.createElement('canvas'); if (W < 2) throw new Error('nothing drawn'); z.width = Math.round(W * k); z.height = Math.round(H * k);
  const g = z.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(t, l, u, W, H, 0, 0, z.width, z.height); return z.toDataURL('image/webp', 0.86);
}
