// Index static solids in horizontal cells padded by the player's radius.
// Vehicles can move between frames, so keep their live boxes in every cell.
import { R } from './config.js';

const cell = v => Math.floor(v / 4);
export function movementGrid(boxes) {
  const rows = new Map(), vehicles = [];
  for (const b of boxes) {
    if (b.dyn) { vehicles.push(b); continue; }
    for (let x = cell(b.min.x - R); x <= cell(b.max.x + R); x++) {
      if (!rows.has(x)) rows.set(x, new Map());
      const row = rows.get(x);
      for (let z = cell(b.min.z - R); z <= cell(b.max.z + R); z++) {
        if (!row.has(z)) row.set(z, []);
        row.get(z).push(b);
      }
    }
  }
  // resetVehicles appends moving solids after map construction.
  for (const row of rows.values()) for (const list of row.values()) list.push(...vehicles);
  const at = p => rows.get(cell(p.x))?.get(cell(p.z)) || vehicles;

  // Horizontal resolution can push the player into another cell mid-pass.
  // Finish in original map order from the next solid in that rare case.
  function* resolving(p) {
    const x = cell(p.x), z = cell(p.z);
    for (const b of at(p)) {
      yield b;
      if (cell(p.x) !== x || cell(p.z) !== z) {
        for (let i = boxes.indexOf(b) + 1; i < boxes.length; i++) yield boxes[i];
        return;
      }
    }
  }
  return { at, resolving };
}
