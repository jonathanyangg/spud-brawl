// Conservative visibility for the main camera. The CPU tracks a small depth
// grid. A cell only counts when ONE opaque face covers the entire cell, and
// its stored depth is the farthest possible point on that face. Openings,
// near-plane crossings and uncertain bounds therefore keep geometry visible.
import { Box3, Matrix4, Vector3, Frustum, DynamicDrawUsage } from 'three';

let W = 96, H = 54, inset = 0;
let grid = new Float32Array(W * H);
const matrix = new Matrix4();
const walls = [];
let near, far;

// Collect the actual render boxes before batching. Physics boxes can be
// invisible, or represent curved props with gaps around their silhouettes.
export function collectWalls(world, boxGeo) {
  walls.length = 0;
  for (const o of world.children) {
    if (!o.visible || !o.layers.isEnabled(0) || o.isInstancedMesh || o.geometry !== boxGeo || o.rotation.x || o.rotation.y || o.rotation.z) continue;
    const m = o.material;
    if (!m.visible || m.transparent || m.alphaTest || m.alphaHash || !m.depthWrite || m.side !== 0 ||
        m.isShaderMaterial || m.clippingPlanes?.length || m.displacementMap || m.wireframe) continue;
    const { x, y, z } = o.scale;
    if (Math.min(x,y,z) <= 0 || Math.max(x*y, x*z, y*z) < 0.75) continue;
    walls.push(new Box3().setFromObject(o));
  }
}

// Project an AABB. Positive w across the box makes the projected corners
// sufficient to bound it. Return -1 for offscreen, 0 for a near crossing.
let left, bottom, right, top;
function project(x0, y0, z0, x1, y1, z1) {
  const m = matrix.elements;
  left = bottom = Infinity;
  right = top = -Infinity;
  let d = Infinity;
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? x1 : x0, y = i & 2 ? y1 : y0, z = i & 4 ? z1 : z0;
    const w = m[3]*x + m[7]*y + m[11]*z + m[15];
    if (w < near) return 0;
    d = Math.min(d, w);
    const u = (1 + (m[0]*x + m[4]*y + m[8]*z + m[12]) / w) * (W/2);
    const v = (1 + (m[1]*x + m[5]*y + m[9]*z + m[13]) / w) * (H/2);
    left = Math.min(left, u); right = Math.max(right, u);
    bottom = Math.min(bottom, v); top = Math.max(top, v);
  }
  return right < -0.01 || left > W + 0.01 || top < -0.01 || bottom > H + 0.01 ? -1 : d;
}

// Direction of the camera ray through pixel (u,v) is X*u + Y*v + Z,
// scaled so the distance parameter is camera-space depth. Intersect with
// the visible box faces. Inverse depth on a plane is linear across the
// screen, including for floors that extend behind the camera.
const X = new Float64Array(3), Y = new Float64Array(3), Z = new Float64Array(3);
const A = new Float64Array(6), B = new Float64Array(6), C = new Float64Array(6);
function edge(i, a, b, c) {
  A[i] = a;
  B[i] = b;
  // Evaluate the edge at the least favourable point in the cell.
  C[i] = c + (a+b)*0.5 - (0.501-inset)*(Math.abs(a)+Math.abs(b));
}
function raster(axis, offset, u0, u1, v0, v1, start, end) {
  if (Math.abs(offset) < 1e-6) return;
  const a = X[axis]/offset, b = Y[axis]/offset, c = Z[axis]/offset;
  const u = (axis+1)%3, v = (axis+2)%3;
  // Clip to the face's four sides and the near and far depth limits.
  edge(0, X[u]-a*u0, Y[u]-b*u0, Z[u]-c*u0);
  edge(1, a*u1-X[u], b*u1-Y[u], c*u1-Z[u]);
  edge(2, X[v]-a*v0, Y[v]-b*v0, Z[v]-c*v0);
  edge(3, a*v1-X[v], b*v1-Y[v], c*v1-Z[v]);
  edge(4, a, b, c - 1/far);
  edge(5, -a, -b, 1/near - c);
  for (let y = start; y < end; y++) {
    let x0 = 0, x1 = W-1;
    for (let i = 0; i < 6 && x0 <= x1; i++) {
      const intercept = B[i]*y + C[i];
      if (A[i] > 0) x0 = Math.max(x0, Math.ceil(-intercept / A[i]));
      else if (A[i] < 0) x1 = Math.min(x1, Math.floor(-intercept / A[i]));
      else if (intercept < 0) x1 = -1;
    }
    let inv = a*x0 + b*y + C[4] + 1/far;
    for (let j = W*y + x0; j <= W*y + x1; j++, inv += a) grid[j] = Math.max(grid[j], inv);
  }
}

export function prepareVisibility(camera, width = 0, height = 0) {
  // Without MSAA there is one sample at the centre of each pixel. At
  // larger resolutions use coarse tiles and require full tile coverage.
  const exact = width > 0 && height > 0 && width * height <= 480000;
  W = exact ? width : 96;
  H = exact ? height : 54;
  inset = exact ? 0.49 : 0;
  if (grid.length < W*H) grid = new Float32Array(W*H);
  camera.updateMatrixWorld();
  matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  near = camera.near + 0.01;
  far = camera.far - 0.01;
  grid.fill(0, 0, W*H);
  frustum.setFromProjectionMatrix(matrix);
  const p = camera.position, m = camera.matrixWorld.elements, proj = camera.projectionMatrix.elements;
  for (let i = 0; i < 3; i++) {
    X[i] = m[i] * 2 / (proj[0]*W);
    Y[i] = m[4+i] * 2 / (proj[5]*H);
    Z[i] = -m[8+i] - X[i]*W/2 - Y[i]*H/2;
  }
  for (const wall of walls) {
    if (!frustum.intersectsBox(wall)) continue;
    const {min:a, max:b} = wall;
    const d = project(a.x,a.y,a.z,b.x,b.y,b.z);
    if (d < 0 || (d > 0 && (right-left < 1 || top-bottom < 1))) continue;
    const y0 = d ? Math.max(0,Math.floor(bottom)) : 0, y1 = d ? Math.min(H,Math.ceil(top)) : H;
    const x = p.x < a.x ? a.x-p.x : p.x > b.x ? b.x-p.x : 0;
    const y = p.y < a.y ? a.y-p.y : p.y > b.y ? b.y-p.y : 0;
    const z = p.z < a.z ? a.z-p.z : p.z > b.z ? b.z-p.z : 0;
    if (x) raster(0, x, a.y-p.y,b.y-p.y,a.z-p.z,b.z-p.z, y0,y1);
    if (y) raster(1, y, a.z-p.z,b.z-p.z,a.x-p.x,b.x-p.x, y0,y1);
    if (z) raster(2, z, a.x-p.x,b.x-p.x,a.y-p.y,b.y-p.y, y0,y1);
  }
}

export function hidden(x0, y0, z0, x1, y1, z1) {
  const d = project(x0, y0, z0, x1, y1, z1);
  if (d <= 0) return d < 0;
  const x = Math.max(0, Math.floor(left - 0.01)), end = Math.min(W, Math.ceil(right + 0.01));
  const yEnd = Math.min(H, Math.ceil(top + 0.01)), maxInv = 1 / Math.max(0.001, d - 0.02);
  for (let y = Math.max(0, Math.floor(bottom - 0.01)); y < yEnd; y++) {
    for (let i = y*W + x; i < y*W + end; i++) if (grid[i] <= maxInv) return false;
  }
  return true;
}

const skipped = [];
function check(mesh, radius, low, high) {
  if (!mesh?.visible) return;
  const {x,y,z} = mesh.position;
  if (hidden(x-radius,y+low,z-radius,x+radius,y+high,z+radius)) {
    mesh.visible = false;
    skipped.push(mesh);
  }
}
export function cullMatch(ents, loot) {
  for (const e of ents) {
    if (e.drop || e.seated || e.mesh?.userData.tag?.visible) continue;
    check(e.mesh, 2.1, -1, 2.9);
  }
  for (const c of loot.list) if (!c.falling) check(c.mesh, 1, -0.1, c.open ? 1.5 : 6.7);
  for (const it of loot.items) check(it.mesh, 1.4, -0.5, it.kind === 'gun' ? 4 : 1);
}
export function restoreMatch() {
  for (const mesh of skipped) mesh.visible = true;
  skipped.length = 0;
}

// The island, switchback and distant bluffs span hundreds of metres in
// single meshes. Partition their triangles once without splitting the draw.
// Change only the index buffer when visible sectors actually change.
const batches = [];
const frustum = new Frustum();
export function collectBatches(world) {
  batches.length = 0;
  world.updateMatrixWorld(true);
  const used = new Set(), shared = new Set();
  for (const mesh of world.children) {
    if (used.has(mesh.geometry)) shared.add(mesh.geometry);
    used.add(mesh.geometry);
  }
  for (const mesh of world.children) {
    const g = mesh.geometry;
    if (!mesh.isMesh || !mesh.visible || mesh.children.length || mesh.material.transparent ||
        mesh.material.isShaderMaterial || mesh.isInstancedMesh || mesh.isSkinnedMesh) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const bounds = g.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
    const batch = { mesh, bounds, sectors: null };
    batches.push(batch);
    if (!g.index || shared.has(g) || g.index.count < 900 || g.groups.length || g.drawRange.count !== Infinity) continue;
    const p = g.attributes.position, index = g.index.array, cells = new Map();
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let i = 0; i < index.length; i += 3) {
      a.fromBufferAttribute(p,index[i]).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(p,index[i+1]).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(p,index[i+2]).applyMatrix4(mesh.matrixWorld);
      const key = [Math.floor((a.x+b.x+c.x)/24), Math.floor((a.y+b.y+c.y)/12), Math.floor((a.z+b.z+c.z)/24)].join();
      if (!cells.has(key)) cells.set(key, { bounds: new Box3(), indices: [], visible: true });
      const cell = cells.get(key);
      cell.bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      cell.indices.push(index[i],index[i+1],index[i+2]);
    }
    if (cells.size < 2) continue;
    batch.sectors = Array.from(cells.values());
    batch.original = index.slice();
    for (const cell of batch.sectors) cell.indices = new index.constructor(cell.indices);
    g.index.setUsage(DynamicDrawUsage);
  }
}

function culled(bounds) {
  const {min:a, max:b} = bounds;
  return !frustum.intersectsBox(bounds) || hidden(a.x,a.y,a.z,b.x,b.y,b.z);
}
export function cullWorld() {
  frustum.setFromProjectionMatrix(matrix);
  for (const batch of batches) {
    const {mesh, bounds, sectors} = batch;
    if (!mesh.visible) continue;
    if (culled(bounds)) {
      mesh.visible = false;
      skipped.push(mesh);
      continue;
    }
    if (!sectors) continue;
    let changed = false;
    for (const cell of sectors) {
      const visible = !culled(cell.bounds);
      if (visible !== cell.visible) { cell.visible = visible; changed = true; }
    }
    if (!changed) continue;
    const g = mesh.geometry;
    let n = 0;
    for (const cell of sectors) if (cell.visible) {
      g.index.array.set(cell.indices,n);
      n += cell.indices.length;
    }
    g.setDrawRange(0,n);
    g.index.needsUpdate = true;
  }
}
// A higher tier draws the full map into a second camera's shadow pass.
export function resetBatches() {
  for (const {mesh, sectors, original} of batches) {
    if (!sectors || mesh.geometry.drawRange.count === Infinity) continue;
    const g = mesh.geometry;
    g.index.array.set(original);
    g.index.needsUpdate = true;
    g.setDrawRange(0,Infinity);
    for (const cell of sectors) cell.visible = true;
  }
}
