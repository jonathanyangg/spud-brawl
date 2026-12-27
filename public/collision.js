// Static map geometry never moves. Keep the original collision order within
// each neighbourhood. Vehicles are appended afterwards and use the live list.
const cell = 8, margin = 2;
const index = x => Math.floor(x / cell);
const key = (x, z) => x + 1024 * z;

export function indexBoxes(boxes) {
  const count = boxes.length, cells = new Map();
  for (const b of boxes) {
    for (let x = index(b.min.x - margin); x <= index(b.max.x + margin); x++)
      for (let z = index(b.min.z - margin); z <= index(b.max.z + margin); z++) {
        const id = key(x, z);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(b);
      }
  }
  const tree = count ? split(boxes.slice()) : null;
  const empty = [];
  return {
    nearby(p) {
      if (boxes.length !== count) return boxes;
      return cells.get(key(index(p.x), index(p.z))) || empty;
    },
    ray(o, d, limit) {
      let best = tree ? trace(tree, o, d, limit) : limit;
      for (let i = count; i < boxes.length; i++) best = entry(boxes[i], o, d, best);
      return best;
    },
  };
}

// Median split along the widest axis. A missed parent skips an entire block
// of the map for line-of-sight, floor probes and weapon traces.
function split(list) {
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  let axis = 'x';
  for (const a of ['x','y','z']) {
    for (const b of list) {
      min[a] = Math.min(min[a], b.min[a]);
      max[a] = Math.max(max[a], b.max[a]);
    }
    if (max[a] - min[a] > max[axis] - min[axis]) axis = a;
  }
  if (list.length <= 6) return { min, max, list };
  list.sort((a, b) => a.min[axis] + a.max[axis] - b.min[axis] - b.max[axis]);
  const mid = list.length >> 1;
  return { min, max, left: split(list.slice(0, mid)), right: split(list.slice(mid)) };
}
function trace(node, o, d, best) {
  if (entry(node, o, d, best) >= best) return best;
  if (!node.list) return trace(node.right, o, d, trace(node.left, o, d, best));
  for (const b of node.list) best = entry(b, o, d, best);
  return best;
}
function entry({ min, max }, o, d, limit) {
  let near = 0, far = limit;
  for (const a of axes) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < min[a] || o[a] > max[a]) return limit;
    } else {
      const t1 = (min[a] - o[a]) / d[a], t2 = (max[a] - o[a]) / d[a];
      near = Math.max(near, Math.min(t1,t2));
      far = Math.min(far, Math.max(t1,t2));
      if (near > far) return limit;
    }
  }
  return near;
}
const axes = ['x', 'y', 'z'];
