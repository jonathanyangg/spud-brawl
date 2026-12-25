// Renders the gun models (public/guns.js) to pictures, to look them over.
//   PORT=4331 node server.js &   then   node tools/gunview.mjs <view> [out.png] [ids, e.g. 0,3] [detail] [plain|camo|parts] [WxH]
//   views: side, left, quarter, rear, hip, ads, top; one cell per gun. Also prints triangle counts and build times ("stats").
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = createRequire('/opt/node-tools/')('playwright'); }
const [view = 'stats', out = 'gunview.png', ids = '0,1,2,3,4,5', detail = '1', skin = 'plain', size = '1000x600'] = process.argv.slice(2);
const URL0 = process.env.URL || 'http://localhost:4331', [W, H] = size.split('x').map(Number);
const HTML = `<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three@0.170.0/build/three.module.js","three/addons/":"/vendor/three@0.170.0/examples/jsm/"}}</script><body style="margin:0">`;
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  p.on('pageerror', e => console.log('PAGE ERROR', e.message)); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.text()));
  await p.route('**/gunview.html', r => r.fulfill({ contentType: 'text/html', body: HTML }));
  await p.goto(URL0 + '/gunview.html');
  const res = await p.evaluate(async ({ view, ids, detail, skin, W, H }) => {
    const THREE = await import('three'), { gunModel } = await import('/guns.js');
    const tris = g => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
    if (view === 'stats') {
      const o = [];
      for (const d of [0, 1]) {
        const t = performance.now(); for (const id of [0, 1, 2, 3, 4, 5]) gunModel(id, d); o.push(`detail ${d}: all six built in ${(performance.now() - t).toFixed(1)} ms`);
        for (const id of [0, 1, 2, 3, 4, 5]) {
          const m = gunModel(id, d), c = Object.fromEntries(['camo', 'dark', 'glass', 'mag', 'pump'].map(k => [k, tris(m[k])])), a = Object.fromEntries(Object.entries(m.parts).map(([k, v]) => [k, v ? tris(v.dark) + tris(v.glass) : 0]));
          let bad = 0; for (const g of [m.camo, m.dark, m.glass, m.mag, m.pump, ...Object.values(m.parts).flatMap(v => v ? [v.dark, v.glass] : [])]) if (g) for (const k in g.attributes) for (const v of g.attributes[k].array) if (!Number.isFinite(v)) bad++;
          // anything solid on the line of sight?
          let hit = ''; if (m.reticle) { const mat = new THREE.MeshBasicMaterial({ side: 2 }), from = m.sight.clone(); from.z += 0.15; for (const k of ['camo', 'dark', 'mag', 'pump']) if (m[k]) { const h = new THREE.Raycaster(from, new THREE.Vector3(0, 0, -1)).intersectObject(new THREE.Mesh(m[k], mat)); if (h.length) hit += ` BLOCKED by ${k} at z ${h[0].point.z.toFixed(3)}`; } }
          const s = m.dark.boundingBox.clone().union(m.camo.boundingBox).getSize(new THREE.Vector3());
          o.push(`  ${id}: gun ${Object.values(c).reduce((x, y) => x + y)} + attachments ${Object.values(a).reduce((x, y) => x + y)}  ${JSON.stringify(c)} ${JSON.stringify(a)} size ${s.toArray().map(v => v.toFixed(3))}${bad ? ' NaN!' + bad : ''}${hit}`);
        }
      }
      return o.join('\n');
    }
    const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
    const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H); document.body.append(R.domElement); R.toneMapping = THREE.ACESFilmicToneMapping; R.setScissorTest(true);
    const scene = new THREE.Scene(); scene.background = new THREE.Color(view === 'hip' || view === 'ads' ? 0x8d9aa3 : 0x9aa2a8); scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.7;
    const sun = new THREE.DirectionalLight(0xfff2dd, 2.6); sun.position.set(-1.2, 2.4, 1.4); scene.add(sun); const s2 = new THREE.DirectionalLight(0xbfd4ff, 0.7); s2.position.set(2, 1, -1); scene.add(s2);
    const camo = new THREE.MeshStandardMaterial({ color: 0x59604f, metalness: 0.25, roughness: 0.6 }), dark = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.45 }), glass = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.18, depthWrite: false });
    if (skin === 'camo') { const { lookTexture } = await import('/skins.js'), { LOOKS } = await import('/progress.js'); camo.map = lookTexture(Object.keys(LOOKS).find(k => LOOKS[k].pattern === 'digital') || Object.keys(LOOKS)[1]); camo.color.set(0xffffff); }
    const list = ids.split(',').map(Number), n = list.length, cols = n > 4 ? (view === 'side' || view === 'left' ? 2 : 3) : n > 1 ? 2 : 1, rows = Math.ceil(n / cols), w = W / cols, h = H / rows;
    list.forEach((id, i) => {
      const m = gunModel(id, +detail), G = new THREE.Group(), add = (g, mat) => g && G.add(new THREE.Mesh(g, mat));
      add(m.camo, camo); add(m.dark, dark); add(m.glass, glass); add(m.mag, dark); add(m.pump, dark);
      if (skin === 'parts') for (const a of Object.values(m.parts)) if (a) { add(a.dark, dark); add(a.glass, glass); }
      const box = new THREE.Box3().setFromObject(G), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()); scene.add(G);
      let cam = new THREE.PerspectiveCamera(24, w / h, 0.01, 20); const L = Math.max(s.z, s.y * w / h * 0.9), dist = L * 0.56 / Math.tan(12 * Math.PI / 180) / (w / h);
      const look = (x, y, z, k = 1) => { cam.position.copy(c).add(new THREE.Vector3(x, y, z).normalize().multiplyScalar(dist * k + 0.05)); cam.lookAt(c); };
      if (view === 'side') look(1, 0.06, 0); else if (view === 'left') look(-1, 0.06, 0); else if (view === 'quarter') look(1, 0.45, -1.1, 0.9); else if (view === 'rear') look(-0.8, 0.7, 1.1, 0.9); else if (view === 'top') look(-0.15, 1, 0.1);
      else { cam = new THREE.PerspectiveCamera(view === 'ads' ? 45 : 60, w / h, 0.01, 50); if (view === 'hip') { if (id === 5) { G.rotation.set(0.75, 0.5, -0.5); G.updateMatrixWorld(); } cam.position.set(-0.11, id === 5 ? 0.13 : 0.235, id === 5 ? 0.42 : 0.2); cam.rotation.set(-0.16, id === 5 ? 0 : 0.0, 0); } else { cam.position.copy(m.sight); cam.position.z += 0.14; }
        if (view === 'ads' && m.reticle) { const r = new THREE.Mesh(new THREE.CircleGeometry(m.reticle.kind === 'dot' ? m.reticle.size / 2 : 0.0004, 16), new THREE.MeshBasicMaterial({ color: 0xff2010, depthTest: false })); r.position.copy(m.sight); G.add(r); } }
      R.setViewport((i % cols) * w, H - (Math.floor(i / cols) + 1) * h, w, h); R.setScissor((i % cols) * w, H - (Math.floor(i / cols) + 1) * h, w, h); R.render(scene, cam); scene.remove(G);
    });
    return R.domElement.toDataURL('image/png');
  }, { view, ids, detail, skin, W, H });
  if (view === 'stats') console.log(res); else writeFileSync(out, Buffer.from(res.split(',')[1], 'base64'));
} finally { await b.close(); }
