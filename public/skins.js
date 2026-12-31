// Camo patterns drawn on a canvas, used as three.js textures (uniforms, guns) and as swatches in the menus.
import * as THREE from 'three';
import { LOOKS } from './progress.js';

function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2147483646, 7) + 1;

// Draw each patch through the tile edges. Control points are in tile
// units so the swatch and the receiver get the same cuts at both sizes.
function fieldPaint(g, colors, r, S) {
  g.save();
  g.scale(S, S);
  for (let layer = 0; layer < 2; layer++) {
    for (let k = 1; k < colors.length; k++) {
      g.fillStyle = colors[k];
      for (let i = 0; i < (layer ? 26 : 21); i++) {
        const x = r(), y = r(), angle = r() * 1.4 - 0.7;
        const w = (0.08 + r() * 0.13) * (layer ? 0.25 : 1), h = w * (0.33 + r() * 0.32);
        const patch = new Path2D();
        const points = Array.from({ length: 20 }, (_, j) => {
          const a = Math.PI * j / 10, radius = 0.45 + r() * 0.75;
          return [w * Math.cos(a) * radius, h * Math.sin(a) * radius];
        });
        for (let j = 0; j <= points.length; j++) {
          const [a,b] = points[j % points.length], [c,d] = points[(j + 1) % points.length];
          if (!j) patch.moveTo((a+c)/2, (b+d)/2);
          else patch.quadraticCurveTo(a, b, (a+c)/2, (b+d)/2);
        }
        patch.closePath();
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
          if (x+u < -0.3 || x+u > 1.3 || y+v < -0.3 || y+v > 1.3) continue;
          g.save(); g.translate(x+u, y+v); g.rotate(angle); g.fill(patch); g.restore();
        }
      }
    }
  }
  g.restore();
}

// Fine lengthwise brushing, with a periodic diagonal roll in the gold.
// Keep the strong highlights in the lighting so they move with the weapon.
function brushedGold(g, colors, r, S) {
  const grad = g.createLinearGradient(0, 0, S, S);
  for (let i = 0; i <= 4; i++) grad.addColorStop(i / 4, colors[i % 2]);
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) {
    g.fillStyle = r() < 0.5 ? 'rgba(255,245,200,.11)' : 'rgba(97,51,9,.10)';
    const x = r() * S, width = S * (0.18 + 0.65 * r());
    g.fillRect(x, y, width, 1); g.fillRect(x - S, y, width, 1);
  }
}

function draw(g, id, S) {
  const L = LOOKS[id], c = L.colors, r = rng(hash(id));
  g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
  if (id === 'woodland' || id === 'desert') fieldPaint(g, c, r, S);
  else if (id === 'gold') brushedGold(g, c, r, S);
  else if (L.pattern === 'blotch') {
    for (let k = 1; k < c.length; k++) for (let i = 0; i < 12; i++) {
      g.fillStyle = c[k]; g.beginPath();
      g.ellipse(r() * S, r() * S, S * (0.06 + r() * 0.12), S * (0.03 + r() * 0.07), r() * Math.PI, 0, Math.PI * 2); g.fill();
    }
  } else if (L.pattern === 'digital') {
    const cell = S / 16;
    for (let i = 0; i < 90; i++) {
      g.fillStyle = c[1 + ((r() * (c.length - 1)) | 0)];
      g.fillRect(((r() * 16) | 0) * cell, ((r() * 16) | 0) * cell, cell * (1 + ((r() * 3) | 0)), cell * (1 + ((r() * 2) | 0)));
    }
  } else if (L.pattern === 'tiger') {
    g.fillStyle = c[1];
    for (let i = 0; i < 9; i++) {
      const y = (i / 9) * S * 1.4 - S * 0.2, w = S * (0.02 + r() * 0.04);
      g.beginPath(); g.moveTo(-5, y);
      g.quadraticCurveTo(S * 0.3, y + (r() - 0.5) * S * 0.3, S * 0.6, y + S * 0.12);
      g.quadraticCurveTo(S * 0.8, y + S * 0.2, S + 5, y + S * 0.1);
      g.lineTo(S + 5, y + S * 0.1 + w); g.quadraticCurveTo(S * 0.5, y + S * 0.15 + w * 2, -5, y + w * 2); g.fill();
    }
  } else if (L.pattern === 'metal') {
    const gr = g.createLinearGradient(0, 0, S, S);
    [c[0], c[1], c[0], c[1], c[0]].forEach((col, i) => gr.addColorStop(i / 4, col));
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(255,255,240,.35)'; g.lineWidth = S / 40;
    for (let i = 0; i < 6; i++) { const x = r() * S; g.beginPath(); g.moveTo(x, 0); g.lineTo(x - S * 0.4, S); g.stroke(); }
  } else if (L.pattern === 'nebula') {
    for (let k = 1; k < c.length; k++) for (let i = 0; i < 4; i++) {
      const x = r() * S, y = r() * S, rad = S * (0.2 + r() * 0.3), gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, c[k] + 'aa'); gr.addColorStop(1, c[k] + '00'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
    }
    g.fillStyle = '#fff';
    for (let i = 0; i < 50; i++) g.fillRect(r() * S, r() * S, S / 90, S / 90);
  }
}

const texCache = new Map(), urlCache = new Map();
function canvasFor(id, S) { const cv = document.createElement('canvas'); cv.width = cv.height = S; draw(cv.getContext('2d'), id, S); return cv; }
export function lookTexture(id) {
  if (!texCache.has(id)) { const t = new THREE.CanvasTexture(canvasFor(id, 128)); t.name = id; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; texCache.set(id, t); }
  return texCache.get(id);
}
export function lookSwatch(id) {
  if (id === 'factory') return '';
  if (!urlCache.has(id) && !['woodland', 'desert', 'gold'].includes(id)) urlCache.set(id, canvasFor(id, 64).toDataURL());
  if (!urlCache.has(id)) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    cv.getContext('2d').drawImage(lookTexture(id).image, 0, 0, 64, 64);
    urlCache.set(id, cv.toDataURL());
  }
  return urlCache.get(id);
}
// Paint a material with a look; 'factory' (or an unknown id) restores its original color.
export function applyLook(mat, id) {
  if (mat.userData.base === undefined) mat.userData.base = mat.color.getHex();
  const L = LOOKS[id], had = !!mat.map;
  if (!L || L.pattern === 'none') { mat.map = null; mat.color.setHex(mat.userData.base); }
  else { mat.map = lookTexture(id); mat.color.setHex(0xffffff); }
  if (had !== !!mat.map) mat.needsUpdate = true; // switching texture on/off recompiles the shader
}

// Match the finish in Gunsmith, first person and on a soldier. Low has
// no sky reflections outdoors, so keep some diffuse response on Gold.
export function finishSurface(mat) {
  const id = mat.map?.name, gold = id === 'gold', paint = id === 'woodland' || id === 'desert';
  mat.metalness = gold ? 0.55 : paint ? 0.1 : 0.25;
  mat.roughness = gold ? 0.34 : paint ? 0.68 : 0.5;
}
export function paintGun(mat, id) {
  applyLook(mat, id);
  finishSurface(mat);
}
