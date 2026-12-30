// Only the guest slot is loaded before authentication. Pending account saves
// are indexed by the server's verified identity, never by email or token.
import * as P from './progress.js';

export const GUEST_KEY = 'spudbrawl-progress';
const pendingKey = id => 'spudbrawl-pending-' + id;

export const COPIES = 'spudbrawl-local-copies';
export const localCopy = p => P.loadProgress(JSON.stringify(p), []);
export function preserveLocal(p) {
  const copies = JSON.parse(localStorage.getItem(COPIES) || '[]');
  const copy = localCopy(p);
  if (!copies.some(c => JSON.stringify(c) === JSON.stringify(copy)))
    localStorage.setItem(COPIES, JSON.stringify([...copies, copy]));
}

// A full local store can still leave room in this tab's session store.
// Keep only sanitized guest data here, never a signed-in save or inventory.
const RETRY = 'spudbrawl-guest-retry';
let pendingGuest;
function baseline(raw) {
  return raw === null ? null : JSON.stringify(P.loadProgress(raw, []));
}
function recoverTab() {
  try {
    const record = JSON.parse(sessionStorage.getItem(RETRY));
    if (record?.progress && Number.isSafeInteger(record.progress.xp) && record.progress.xp >= 0 &&
        (record.base == null || typeof record.base === 'string'))
      pendingGuest = { base: record.base, progress: localCopy(record.progress) };
  } catch {} // Missing, disabled or malformed session storage.
}
export function discardGuestRetry() {
  pendingGuest = null;
  try { sessionStorage.removeItem(RETRY); } catch {}
}
export function retryGuest() {
  if (!pendingGuest) return;
  try {
    const { base, progress } = pendingGuest;
    const latest = baseline(localStorage.getItem(GUEST_KEY));
    if (latest !== null && latest !== base) {
      // Another tab advanced during the outage. Keep both, never add totals.
      if (latest !== JSON.stringify(progress)) preserveLocal(progress);
    } else if (!persist(progress, null)) return;
    discardGuestRetry();
  } catch {} // Keep the in-memory copy even when both stores are disabled.
}
export function saveGuest(p) {
  if (!pendingGuest) {
    if (persist(p, null)) return;
    let base;
    try { base = baseline(localStorage.getItem(GUEST_KEY)); } catch {}
    pendingGuest = { base, progress: localCopy(p) };
  } else {
    pendingGuest.progress = localCopy(p);
    retryGuest();
  }
  if (pendingGuest) {
    try { sessionStorage.setItem(RETRY, JSON.stringify(pendingGuest)); } catch {}
  }
}

export function readGuest() {
  if (pendingGuest === undefined) {
    pendingGuest = null;
    recoverTab();
  }
  retryGuest();
  if (pendingGuest) return localCopy(pendingGuest.progress);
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
