// A gun (or a throwable) you can turn: the Guns and Gunsmith screens. It draws the game's own models with its own small
// renderer. Every attachment and perk is something you can see on the gun, and highlight() lights one up.
import * as THREE from 'three';
import { gunModel } from './guns.js';
import { applyLook } from './skins.js';
import { nadeProp } from './loot.js';
const PARTS = ['ext', 'sup', 'laser', 'fast'], EXTRAS = ['quick', 'thick', 'ghost', 'rush', 'steady', 'legs'];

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
  const ghostM = new THREE.MeshBasicMaterial({ color: S.accent, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const plain = (color, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  let g = null, groups = {}, points = {}, size = 1, span = 1, hot = null, listeners = [];

  const mesh = (geo, mat, to) => { const m = new THREE.Mesh(geo, mat); m.userData.mat = mat; to.add(m); return m; };
  const boxOf = o => new THREE.Box3().setFromObject(o);
  function build() {
    if (g) pivot.remove(g); pivot.rotation.set(0, 0, 0); pivot.updateMatrixWorld(true); // measured unturned
    if (S.nade) { // a throwable: scaled up to fill the view
      g = new THREE.Group(); groups = {}; points = {}; const o = nadeProp(S.nade).clone(); g.add(o); const b = boxOf(o), d = b.getSize(new THREE.Vector3()), k = 0.4 / Math.max(d.x, d.y, d.z);
      o.position.sub(b.getCenter(new THREE.Vector3())); g.scale.setScalar(k); pivot.add(g); size = span = 0.4; render(); return;
    }
    const G = gunModel(S.gun, 1); g = new THREE.Group(); groups = {}; points = {}; pivot.add(g);
    const body = groups.body = new THREE.Group(); g.add(body); const cam0 = mesh(G.camo, camoM, body), dk = mesh(G.dark, darkM, body); if (G.glass) mesh(G.glass, glassM, body);
    const mag = groups.mag = new THREE.Group(); g.add(mag); if (G.mag) mesh(G.mag, darkM, mag); if (G.pump) mesh(G.pump, darkM, body);
    for (const k of PARTS) { const P = G.parts[k]; if (!P) continue; const h = groups[k] = new THREE.Group(); g.add(h);
      if (P.isBufferGeometry) mesh(P, darkM, h); else { if (P.camo) mesh(P.camo, camoM, h); if (P.dark) mesh(P.dark, darkM, h); if (P.glass) mesh(P.glass, glassM, h); } }
    g.updateMatrixWorld(true);
    const B = boxOf(body), mb = G.mag ? boxOf(mag) : B, F = B.clone().union(mb); if (groups.sup) F.union(boxOf(groups.sup)); size = B.max.z - B.min.z; span = F.max.z - F.min.z;
    g.position.set(0, 0, 0); const c = F.getCenter(new THREE.Vector3()); g.position.copy(c).negate();
    // rays against the bare gun find where things can sit
    const ray = new THREE.Raycaster(), solid = [cam0, dk], hit = (o, d) => { ray.set(new THREE.Vector3(...o), new THREE.Vector3(...d)); g.position.set(0, 0, 0); g.updateMatrixWorld(true); const saved = pivot.rotation.clone(); pivot.rotation.set(0, 0, 0); pivot.updateMatrixWorld(true); const h = ray.intersectObjects(solid)[0]; pivot.rotation.copy(saved); g.position.copy(c).negate(); return h?.point; };
    const mz = G.muzzle, at = v => v.clone(), mid = b => b.getCenter(new THREE.Vector3());
    points = { muzzle: at(mz), optic: at(G.sight), grip: at(G.right).add(new THREE.Vector3(0, -0.02, 0)), stock: at(G.stock), mag: G.mag ? mid(mb) : at(G.right), barrel: new THREE.Vector3(mz.x, mz.y, mz.z + size * 0.12) };
    if (G.left) points.fore = at(G.left);
    for (const k of PARTS) if (groups[k]) points[k] = mid(boxOf(groups[k]));
    if (S.gun !== 5) extras(G, B, mb, hit);
    g.position.copy(c).negate(); pivot.updateMatrixWorld(true);
    for (const k of EXTRAS) if (groups[k]) points[k] = mid(boxOf(groups[k]).translate(c));
    applyLook(camoM, S.camo); dress(); render();
  }
  // each perk is a thing you can see on the gun
  function extras(G, B, mb, hit) {
    const add = k => { const h = groups[k] = new THREE.Group(); g.add(h); return h; }, put = (m, x, y, z) => { m.position.set(x, y, z); return m; };
    const mz = G.muzzle, L = size;
    { // Quick Peel: a cord pull loop on the magazine
      const h = add('quick'), x = (mb.min.x + mb.max.x) / 2, z = mb.max.z - (mb.max.z - mb.min.z) * 0.35, low = hit([x, mb.min.y - 0.2, z], [0, 1, 0])?.y; const y = G.mag && S.gun !== 4 ? mb.min.y : (low ?? mb.min.y);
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
      const h = add('rush'), z = G.right.z - L * 0.2, y = hit([0, -0.4, z], [0, 1, 0])?.y ?? 0, x = 0.012, br = plain(0xc79a3c, 0.3, 0.9);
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
      const h = add('legs'), a = G.stock.clone(), b = (G.left || G.muzzle).clone(); a.z -= L * 0.05; b.z -= L * 0.06; a.y = (hit([0, -0.5, a.z], [0, 1, 0])?.y ?? a.y - 0.04); b.y = (hit([0, -0.5, b.z], [0, 1, 0])?.y ?? b.y - 0.03);
      const m = a.clone().lerp(b, 0.5); m.y = Math.min(a.y, b.y) - L * 0.2; m.x = 0.05; const c = new THREE.CatmullRomCurve3([a, a.clone().lerp(m, 0.45).add(new THREE.Vector3(0.012, -L * 0.07, 0)), m, b.clone().lerp(m, 0.45).add(new THREE.Vector3(0.012, -L * 0.07, 0)), b]), n = 60, w = 0.013, pos = [], idx = [];
      for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n), tw = 0.55 + 0.35 * Math.sin(i / n * Math.PI); pos.push(p.x - w * Math.cos(tw), p.y - w * Math.sin(tw), p.z, p.x + w * Math.cos(tw), p.y + w * Math.sin(tw), p.z); if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const M = plain(0x6a7050, 1); M.side = THREE.DoubleSide; mesh(geo, M, h);
      for (const q of [a, b]) mesh(new THREE.TorusGeometry(0.012, 0.002, 6, 16), plain(0x8b8d88, 0.4, 0.8), h).position.copy(q);
    }
  }
  const worn = k => k === 'body' || k === 'mag' || (PARTS.includes(k) ? S.att.includes(k) : S.perks.includes(k));
  function dress() {
    for (const k in groups) { const on = worn(k), h = groups[k], hl = hot === k; h.visible = !!(on || hl);
      h.traverse(m => { if (m.isMesh) m.material = !hl ? m.userData.mat : on ? (m.userData.lit ||= lit(m.userData.mat)) : ghostM; }); }
  }
  const v3 = new THREE.Vector3();
  function render() {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    const pr = r.getPixelRatio(); if (cv.width !== Math.floor(w * pr) || cv.height !== Math.floor(h * pr)) r.setSize(w, h, false);
    cam.aspect = w / h; const t = Math.tan(cam.fov * Math.PI / 360), fit = Math.max(span * 0.55 / (t * cam.aspect), 0.24 / t); cam.position.set(0, 0, fit / S.zoom); cam.updateProjectionMatrix();
    pivot.rotation.set(S.pitch, S.yaw + Math.PI / 2 * -1, 0, 'XYZ'); r.render(scene, cam); for (const f of listeners) f(api);
  }
  // the picture position of a named point: { x, y } in CSS pixels inside el, back: true when it's on the far side
  function at(name) { const p = points[name]; if (!p || !g) return null; v3.copy(p).add(g.position); pivot.updateMatrixWorld(true); v3.applyMatrix4(pivot.matrixWorld); const back = v3.z < -0.02; v3.project(cam); return { x: (v3.x + 1) / 2 * el.clientWidth, y: (1 - v3.y) / 2 * el.clientHeight, back }; }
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
    state: S, el, canvas: cv, render, at, points: () => Object.keys(points),
    set(o) { const re = ('gun' in o && o.gun !== S.gun) || ('nade' in o && o.nade !== S.nade); Object.assign(S, o); if (re) { hot = null; build(); } else { applyLook(camoM, S.camo); dress(); render(); } return api; },
    highlight(name) { hot = groups[name] ? name : null; dress(); render(); return api; }, // glows red when fitted, a red ghost when it isn't
    turnTo(yaw, pitch = 0, zoom) { goal = [yaw, pitch, zoom]; return api; },
    onDraw(f) { listeners.push(f); render(); return api; },
    push(d) { goal = null; vx = Math.max(-0.12, Math.min(0.12, vx + d * 0.035)); },
  };
  build(); requestAnimationFrame(frame); return api;
}
