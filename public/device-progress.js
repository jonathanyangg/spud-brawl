// Only the guest slot is loaded before authentication. Pending account saves
// are indexed by the server's verified identity, never by email or token.
import * as P from './progress.js';

export const GUEST_KEY = 'spudbrawl-progress';
const pendingKey = id => 'spudbrawl-pending-' + id;

export function readGuest() {
  let raw;
  try { raw = localStorage.getItem(GUEST_KEY); }
  catch { return P.newProgress(); }
  const guest = P.loadProgress(raw, []);
  // Older builds cached account inventory in the shared slot. Retain earned
  // progress without associating the device with an unverified identity.
  try {
    const legacy = JSON.parse(raw);
    if (Array.isArray(legacy?.owned) && legacy.owned.length && localStorage.getItem(GUEST_KEY) === raw)
      persist(guest, null);
  } catch {} // A malformed or read-only save must not block guest play.
  return guest;
}

export function persist(p, account) {
  try {
    const key = account ? pendingKey(account.id) : GUEST_KEY;
    const raw = JSON.stringify(p);
    // Do not replace a longer offline run from another tab with a stale edit.
    if (account && P.loadProgress(localStorage.getItem(key), []).xp > p.xp) return false;
    localStorage.setItem(key, raw);
    return true;
  } catch { return false; }
}

export function acknowledge(account, snapshot) {
  try {
    const key = pendingKey(account.id);
    if (localStorage.getItem(key) === snapshot) localStorage.removeItem(key);
  } catch {} // Retrying the same snapshot is safe.
}

export function signInSave(guest, profile) {
  const cloud = profile.progress;
  let pending;
  try {
    const raw = localStorage.getItem(pendingKey(profile.id));
    if (raw) pending = P.loadProgress(raw, profile.owned);
  } catch {}
  // Only an edit from this account can beat its cloud loadout on a tie.
  if (pending && pending.xp >= guest.xp && (!cloud || pending.xp >= cloud.xp))
    return { upload: pending };
  if (cloud && cloud.xp >= guest.xp) {
    // A read-only login must not submit an old loadout over a concurrent edit.
    if (guest.ev.some(id => !cloud.ev.includes(id))) return { upload: guest, guestImport: true };
    return { accepted: cloud };
  }
  const upload = P.loadProgress(JSON.stringify(guest), []);
  // Guest play can carry earned stats forward without stripping purchased gear.
  if (cloud) {
    if (profile.owned.includes(cloud.uniform)) upload.uniform = cloud.uniform;
    cloud.camo.forEach((id, i) => { if (profile.owned.includes(id)) upload.camo[i] = id; });
  }
  return { upload, guestImport: true };
}
