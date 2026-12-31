// Match-local ordering for Battle Royale pickups. The room owns this journal
// so a new bot host or a returning socket sees the same ground items.
// Clients still simulate placement, proximity and capacity.
import { chestLoot } from './public/chestroll.js';
import { unpackGun } from './public/brguns.js';
import { AMMO, FRAGS, HEALS } from './public/config.js';

const ammo = Object.values(AMMO), heals = Object.values(HEALS);
const valid = (x, lo, hi) => Number.isSafeInteger(x) && x >= lo && x <= hi;
const positive = n => valid(n, 1, Number.MAX_SAFE_INTEGER);
const MAX_SOURCES = 512, MAX_GRANTS = 2048;

export function startLoot(room, m, code) {
  if (room.game !== 'br' || !positive(m) || ![...room.peers.values()].every(ws => ws.loot)) return null;
  return { m, seed: code + ':' + m, rows: [], sources: new Map(), taken: new Map() };
}

function dropLimits(e) {
  const limits = [];
  if (e.length < 8 || e.length > 41 || (e.length - 5) % 3) return;
  for (let i = 2; i < 5; i++) if (!Number.isFinite(e[i]) || Math.abs(e[i]) > 256) return;
  for (let i = 5; i < e.length; i += 3) {
    const k = e[i], type = e[i + 1], n = e[i + 2];
    if (!valid(k, 0, 4) || !valid(type, 0, 999)) return;
    if (k === 0) {
      if (!unpackGun(type) || !valid(n, 0, 999)) return;
      limits.push(-1);
    } else {
      const max = k === 1 ? ammo[type]?.max : k === 2 ? heals[type]?.max : type !== 0 ? 0 : k === 3 ? FRAGS.max : 1;
      if (!valid(n, 1, max)) return;
      limits.push(k === 4 ? -1 : n);
    }
  }
  return limits;
}

// Record the first occurrence only. A presence repeats up to 24 events,
// including the same drops after their contents have already been consumed.
export function observeLoot(book, peer, frame) {
  if (frame.m !== book.m || frame.v !== 1 || !Array.isArray(frame.ev)) return;
  for (const e of frame.ev.slice(-24)) {
    if (book.sources.size >= MAX_SOURCES) return;
    if (!Array.isArray(e) || !positive(e[0])) continue;
    let key, row, limits;
    if (e[1] === 'c' && valid(e[2], 0, 255) && (e.length === 3 || e[3] === 0 || e[3] === 1)) {
      key = 'c' + e[2];
      if (book.sources.has(key)) continue;
      limits = chestLoot(book.seed, e[2], e[3] === 1).map(it => it.kind === 'gun' || it.kind === 'kit' ? -1 : it.qty);
      row = ['c', e[2]];
    } else if (e[1] === 'dp') {
      key = peer + ':' + e[0];
      if (book.sources.has(key)) continue;
      limits = dropLimits(e);
      if (!limits) continue;
      row = ['dp', key, ...e.slice(2)];
    } else continue;
    book.sources.set(key, limits);
    book.rows.push(row);
  }
}

// Compare the quantity already collected with the client's view. If two
// people saw the same pile, the second must refresh before taking the rest.
export function grantLoot(book, peer, { m, id, prev, n, req }) {
  if (m !== book.m || typeof id !== 'string' || id.length > 36 || !positive(req) ||
      !valid(prev, 0, 999) || !(n === -1 || valid(n, 1, 999))) return;
  const at = id.lastIndexOf(':'), slot = Number(id.slice(at + 1));
  if (at < 1 || !valid(slot, 0, 11) || String(slot) !== id.slice(at + 1)) return;
  const limit = book.sources.get(id.slice(0, at))?.[slot];
  if (limit === undefined) return;
  const old = book.taken.get(id);
  if (old && (old[1] === -1 || old[1] !== prev)) return { row: old, stale: true };
  if ((!old && prev) || (limit === -1 ? n !== -1 : n === -1 || prev + n > limit)) return;
  if (book.rows.length - book.sources.size >= MAX_GRANTS) return;
  const row = [id, n === -1 ? -1 : prev + n, peer, req];
  book.taken.set(id, row);
  book.rows.push(row);
  return { row, stale: false };
}
