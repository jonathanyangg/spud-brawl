// Draws the inventory's gun pictures: every battle royale gun with its real parts on, plus the plain knife and RPG, the
// throwables and the heals. Add a word to draw only the pictures whose names have it: node tools/gunpics.mjs 0,1 medkit
// Run it again when a gun or part model changes, and bump the version in the file names.
//   PORT=4331 node server.js &   then   node tools/gunpics.mjs [first,step]   (0,3  1,3  2,3 in three shells is quicker)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { partsOf } from '../public/brguns.js';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/node-tools/')('playwright'); }
const [first, step] = (process.argv[2] || '0,1').split(',').map(Number), jobs = [0, 1, 2, 3, 4, 5].map(gun => ({ gun, name: 'inv' + gun })).concat(['stun', 'flash'].map(nade => ({ nade, name: 'inv-' + nade })), [{ nade: 'bandage', yaw: 2.45, pitch: 0.55, zoom: 1.24, name: 'inv-bandage', v: 2 }, { nade: 'medkit', yaw: 2.25, pitch: 0.8, zoom: 1.02, name: 'inv-medkit', v: 2 }]);
for (let gun = 0; gun < 4; gun++) for (let b = 0; b < 4; b++) for (let r = 0; r < 5; r++) jobs.push({ gun, att: partsOf(gun, r, b), name: `inv${gun}-${b}${r}` });
const HTML = '<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three@0.170.0/build/three.module.js","three/addons/":"/vendor/three@0.170.0/examples/jsm/"}}</script><body>';
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1000, height: 420 } });
p.on('pageerror', e => console.log('PAGE ERROR', e.message)); await p.route('**/gunpics.html', r => r.fulfill({ contentType: 'text/html', body: HTML })); await p.goto((process.env.URL || 'http://localhost:4331') + '/gunpics.html');
for (const [i, j] of jobs.entries()) if (i % step === first && j.name.includes(process.argv[3] || '')) {
  const url = await p.evaluate(async ({ name, v, ...o }) => { const { gunPicture } = await import('/gun3d.js'); return new Promise(r => gunPicture(o, r)); }, j);
  writeFileSync(new URL(`../public/ui/${j.name}.v${j.v || 1}.webp`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
}
await b.close();
