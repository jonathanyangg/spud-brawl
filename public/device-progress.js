// Only the guest slot is loaded before authentication. Pending account saves
// are indexed by the server's verified identity, never by email or token.
import * as P from './progress.js';

export const GUEST_KEY = 'spudbrawl-progress';
const pendingKey = id => 'spudbrawl-pending-' + id;

export const COPIES = 'spudbrawl-local-copies';
export const localCopy = p => P.loadProgress(JSON.stringify(p), []);
export function preserveLocal(p, previous) {
  const copies = JSON.parse(localStorage.getItem(COPIES) || '[]');
  const copy = localCopy(p);
  const snapshot = JSON.stringify(copy);
  if (!copies.some(c => JSON.stringify(c) === snapshot)) {
    const index = previous ? copies.findIndex(c => JSON.stringify(c) === previous) : -1;
    copies[index < 0 ? copies.length : index] = copy;
    localStorage.setItem(COPIES, JSON.stringify(copies));
  }
  return snapshot;
}

// A full local store can still leave room in this tab's session store.
// Keep only sanitized guest data here, never a signed-in save or inventory.
const RETRY = 'spudbrawl-guest-retry';
let pendingGuest, activeBackup, guestState = 'device';
export const guestSaveState = () => guestState;
function baseline(raw) {
  return raw === null ? null : JSON.stringify(P.loadProgress(raw, []));
}
function recoverTab() {
  try {
    const record = JSON.parse(sessionStorage.getItem(RETRY));
    if (record?.progress && Number.isSafeInteger(record.progress.xp) && record.progress.xp >= 0 &&
        (record.base == null || typeof record.base === 'string'))
      pendingGuest = { base: record.base, progress: localCopy(record.progress) };
    if (pendingGuest && typeof record.previous === 'string') pendingGuest.previous = record.previous;
    if (pendingGuest) guestState = 'tab';
  } catch {} // Missing, disabled or malformed session storage.
}
export function discardGuestRetry() {
  activeBackup = undefined;
  guestState = 'device';
  pendingGuest = null;
  try { sessionStorage.removeItem(RETRY); } catch {}
}
function cacheGuest() {
  try {
    sessionStorage.setItem(RETRY, JSON.stringify(pendingGuest));
    guestState = 'tab';
  } catch { guestState = 'memory'; }
}
export function retryGuest() {
  if (!pendingGuest) return;
  try {
    const { base, progress } = pendingGuest;
    const latest = baseline(localStorage.getItem(GUEST_KEY));
    if (pendingGuest.previous || (latest !== null && latest !== base && latest !== JSON.stringify(progress))) {
      // Another tab advanced during the outage. Keep both, never add totals.
      const snapshot = preserveLocal(progress, pendingGuest.previous);
      discardGuestRetry();
      activeBackup = snapshot;
      guestState = 'backup';
      return;
    }
    if (latest === JSON.stringify(progress) || persist(progress, null)) {
      discardGuestRetry();
      return;
    }
  } catch {} // Device storage is still unavailable.
  if (guestState !== 'tab') cacheGuest();
}
export function saveGuest(p) {
  // Keep playing the independent run without replacing the primary on the next kill.
  if (activeBackup && !pendingGuest) pendingGuest = { previous: activeBackup };
  if (!pendingGuest) {
    if (persist(p, null)) { guestState = 'device'; return; }
    let base;
    try { base = baseline(localStorage.getItem(GUEST_KEY)); } catch {}
    pendingGuest = { base, progress: localCopy(p) };
    cacheGuest();
  } else {
    pendingGuest.progress = localCopy(p);
    // The old tab copy no longer covers this edit.
    guestState = 'memory';
    retryGuest();
  }
}

export function readGuest() {
  if (pendingGuest === undefined) {
    pendingGuest = null;
    recoverTab();
  }
  retryGuest();
  if (pendingGuest) return localCopy(pendingGuest.progress);
  // Reload and sign-out select the primary again.
  activeBackup = undefined;
  guestState = 'device';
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
  if (account) return saveAccount(p, account) === 'device';
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(p));
    return true;
  } catch { return false; }
}

// The key comes only from /api/me. Store progress, never the account
// object. The cloud baseline distinguishes an offline loadout edit from
// a stale tab trying to undo a later equal-XP edit on another device.
const normalized = (p, account) => JSON.stringify(P.loadProgress(JSON.stringify(p), account.owned));
function tabSave(account) {
  try {
    const item = JSON.parse(sessionStorage.getItem(pendingKey(account.id)));
    if (typeof item?.snapshot === 'string' && typeof item.base === 'string' &&
        Number.isSafeInteger(JSON.parse(item.snapshot)?.xp)) return item;
  } catch {}
}

function clearTabSave(account) {
  try { sessionStorage.removeItem(pendingKey(account.id)); } catch {}
}
export function saveAccount(p, account) {
  const key = pendingKey(account.id);
  const tab = tabSave(account);
  if (tab && JSON.parse(tab.snapshot).xp > p.xp) return 'newer';
  let previous;
  try {
    const raw = localStorage.getItem(key);
    const disk = raw && P.loadProgress(raw, account.owned);
    if (disk && disk.xp > p.xp) return 'newer';
    previous = disk ? JSON.stringify(disk) : null;
    localStorage.setItem(key, JSON.stringify(p));
    if (tab) clearTabSave(account);
    return 'device';
  } catch {
    try {
      const snapshot = normalized(p, account), base = normalized(account.progress, account);
      sessionStorage.setItem(key, JSON.stringify({ snapshot, base, previous }));
      return 'tab';
    } catch { return 'memory'; }
  }
}

// Remove the superseded device save only if another tab has not edited it.
function retireTab(account, tab) {
  try {
    const key = pendingKey(account.id), raw = localStorage.getItem(key);
    if (raw && tab.previous === JSON.stringify(P.loadProgress(raw, account.owned)))
      localStorage.removeItem(key);
  } catch {}
  clearTabSave(account);
}

export function acknowledge(account, snapshot) {
  const tab = tabSave(account);
  if (tab && normalized(JSON.parse(tab.snapshot), account) === normalized(JSON.parse(snapshot), account))
    retireTab(account, tab);
  try {
    const key = pendingKey(account.id);
    if (localStorage.getItem(key) === snapshot) localStorage.removeItem(key);
  } catch {} // Retrying the same snapshot is safe.
}

function pendingAccount(profile) {
  const cloud = profile.progress;
  let disk;
  try {
    const raw = localStorage.getItem(pendingKey(profile.id));
    if (raw) disk = P.loadProgress(raw, profile.owned);
  } catch {}
  const tab = tabSave(profile);
  if (!tab) return disk;
  const edit = P.loadProgress(tab.snapshot, profile.owned);
  const predecessor = disk && JSON.stringify(disk) === tab.previous;
  const remote = normalized(cloud, profile);
  // A lost POST response can look like an unsaved edit on the next login.
  if (cloud && (edit.xp < cloud.xp || (edit.xp === cloud.xp &&
      (tab.base !== remote || JSON.stringify(edit) === remote)))) {
    retireTab(profile, tab);
    return predecessor ? undefined : disk;
  }
  if (!disk || edit.xp > disk.xp || (edit.xp === disk.xp && predecessor)) return edit;
  // The shared edit won. Don't resurrect the losing tab after the
  // winning save has been acknowledged and removed from the device.
  clearTabSave(profile);
  return disk;
}

// A reconnect is not a new user edit. Recheck both storage and the cloud
// before retrying, without writing the old tab's snapshot back to disk.
export function canRetry(p, account, fresh) {
  if (account.id !== fresh.id) return false;
  const disk = pendingAccount(fresh), cloud = fresh.progress;
  if (disk && (disk.xp > p.xp || (disk.xp === p.xp && JSON.stringify(disk) !== normalized(p, fresh)))) return false;
  if (!cloud || cloud.xp < p.xp) return true;
  return cloud.xp === p.xp && normalized(cloud, fresh) === normalized(account.progress, fresh);
}

export function signInSave(guest, profile) {
  const cloud = profile.progress;
  const pending = pendingAccount(profile);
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
