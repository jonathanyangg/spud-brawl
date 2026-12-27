// A soft patch under the body and a tighter one at each boot, all in one transparent draw.
import * as THREE from 'three';
import { LIMIT } from './kit.js';
import { collisions, groundAt } from './world.js';
import { R } from './config.js';

const capacity = 3 * 64; // includes the 20 simultaneous zombies
const attribute = () => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
const rect = attribute(), center = attribute(), axes = attribute();
const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
g.setAttribute('position', quad.attributes.position).setIndex(quad.index);
g.setAttribute('aRect', rect).setAttribute('aCenter', center).setAttribute('aAxes', axes);
const batch = new THREE.Mesh(g, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -1,
  vertexShader: `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute vec4 aRect, aCenter, aAxes;
    varying vec2 vOffset;
    varying float vOpacity;
    void main() {
      vec2 p = mix(aRect.xy, aRect.zw, vec2(position.x, -position.y) + 0.5);
      vec2 d = p - aCenter.xz;
      vOffset = vec2(dot(d, aAxes.xy), dot(d, aAxes.zw));
      vOpacity = aCenter.w * (1.0 - smoothstep(20.0, 42.0, distance(cameraPosition, aCenter.xyz)));
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x, aCenter.y, p.y, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `
    #include <logdepthbuf_pars_fragment>
    varying vec2 vOffset;
    varying float vOpacity;
    void main() {
      #include <logdepthbuf_fragment>
      float k = max(0.0, 1.0 - dot(vOffset, vOffset));
      gl_FragColor = vec4(0.0, 0.0, 0.0, vOpacity * k * k * k);
    }`,
}));
batch.name = 'Contact shadows';
batch.frustumCulled = false;
batch.renderOrder = -1; // before smoke, glass and particles

// The physics footprint can overhang a step by R. Clip to the nearest matching top
// and stop at walls so no part of the shadow emerges on the other side.
let x0, x1, z0, z1, floorY;
function support(pos) {
  const { x, y, z } = pos;
  x0 = z0 = -LIMIT; x1 = z1 = LIMIT;
  let top = null, best = Infinity;
  for (const b of collisions.nearby(pos)) {
    const { min, max } = b;
    if (max.y < y - 0.035 || min.y > y + 0.035 || min.x > x + 1.6 || max.x < x - 1.6 || min.z > z + 1.6 || max.z < z - 1.6) continue;
    const dx = Math.max(min.x - x, x - max.x), dz = Math.max(min.z - z, z - max.z);
    if (max.y <= y + 0.035) {
      const d = Math.max(dx, dz);
      if (!b.dyn && d <= R && d < best) { best = d; top = b; }
    } else if (dx > dz) {
      if (min.x > x) x1 = Math.min(x1, min.x); else x0 = Math.max(x0, max.x);
    } else {
      if (min.z > z) z1 = Math.min(z1, min.z); else z0 = Math.max(z0, max.z);
    }
  }
  if (top) {
    x0 = Math.max(x0, top.min.x); x1 = Math.min(x1, top.max.x);
    z0 = Math.max(z0, top.min.z); z1 = Math.min(z1, top.max.z);
  }
  floorY = top ? top.max.y : groundAt(x, z);
  return Math.abs(y - floorY) <= 0.035; // remote positions are rounded and interpolated
}

// Trim the quad, keeping the ellipse anchored to the boot. kit.js grows each
// rendered slab a few millimetres beyond its collision box to separate shared faces.
function patch(x, z, fx, fz, w, h, opacity) {
  const left = Math.max(x0, x - h), right = Math.min(x1, x + h), back = Math.max(z0, z - h), front = Math.min(z1, z + h);
  if (left >= right || back >= front || opacity < 0.01) return;
  const i = g.instanceCount++;
  rect.setXYZW(i, left, back, right, front);
  center.setXYZW(i, x, floorY + 0.021, z, opacity);
  axes.setXYZW(i, -fz / w, fx / w, fx / h, fz / h);
}

const ankle = new THREE.Vector3(), toe = new THREE.Vector3();
function boot(tip) {
  tip.getWorldPosition(toe); // updates the ankle (its parent) as well
  ankle.setFromMatrixPosition(tip.parent.matrixWorld);
  // In the resting model the ankle is 139 mm above the floor and the toe joint 22 mm.
  const lift = Math.max(0, Math.min(ankle.y - 0.139, toe.y - 0.022) - floorY);
  const dx = toe.x - ankle.x, dz = toe.z - ankle.z, len = Math.hypot(dx, dz);
  if (lift > 0.24 || len < 0.01) return;
  patch(ankle.x + dx * 0.45, ankle.z + dz * 0.45, dx / len, dz / len, 0.18 + lift * 0.4, 0.31 + lift * 0.3, 0.43 * (1 - lift / 0.24));
}

export function updateContacts(scene, ents, player) {
  if (batch.parent !== scene) scene.add(batch);
  g.instanceCount = 0;
  for (const e of ents) {
    if (g.instanceCount + 3 > capacity) break;
    if (e === player || !e.alive || !e.mesh?.visible || e.drop || e.seated || e.vehicle || (!e.remote && !e.onGround)) continue;
    if (!support(e.pos)) continue;
    const { model, legs } = e.mesh.userData, s = model?.s;
    const down = s?.kn ?? +!!e.knock, slide = s?.sl ?? e.slideK, crouch = s?.c ?? e.crouch;
    const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw), offset = 0.26 * down;
    patch(e.pos.x - fx * offset, e.pos.z - fz * offset, fx, fz, 0.49, 0.53 + 0.12 * crouch + 0.21 * slide + 0.55 * down,
      0.14 + 0.08 * crouch + 0.13 * slide + 0.18 * down);
    if (model) {
      boot(model.bones.LeftToeBase); boot(model.bones.RightToeBase);
    } else if (legs) { // box soldier while the model loads
      for (const { knee } of legs) {
        knee.localToWorld(ankle.set(0, -0.42, -0.04));
        patch(ankle.x, ankle.z, fx, fz, 0.21, 0.31, 0.38 * (1 - Math.max(0, ankle.y - floorY - 0.05) / 0.24));
      }
    }
  }
  batch.visible = g.instanceCount > 0;
  if (batch.visible) rect.needsUpdate = center.needsUpdate = axes.needsUpdate = true;
}
