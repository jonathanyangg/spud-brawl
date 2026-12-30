import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/progress.js';
import { readGuest, persist, acknowledge, signInSave, GUEST_KEY } from '../public/device-progress.js';

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
let storage;
beforeEach(() => {
  const values = new Map();
  storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else delete globalThis.localStorage;
});
function profile(id = 'a') {
  const progress = P.newProgress();
  progress.xp = 1000;
  progress.owned = ['hazard', 'cherry'];
  progress.uniform = 'hazard';
  progress.camo[0] = 'cherry';
  return { id, owned: progress.owned, progress };
}

test('guest startup strips legacy inventory and an equal-XP login leaves the account untouched', () => {
  const a = profile();
  storage.setItem(GUEST_KEY, JSON.stringify(a.progress));
  const guest = readGuest();
  assert.deepEqual(guest.owned, []);
  assert.equal(guest.uniform, 'olive');
  assert.equal(guest.camo[0], 'factory');
  assert.deepEqual(signInSave(guest, a), { accepted: a.progress });
});

test('more guest XP preserves purchased gear, without granting inventory to guests', () => {
  const a = profile(), guest = P.newProgress();
  guest.xp = 2000;
  persist(guest, null);
  const { upload, guestImport } = signInSave(guest, a);
  assert.equal(guestImport, true);
  assert.equal(upload.uniform, 'hazard');
  assert.equal(upload.camo[0], 'cherry');
  assert.deepEqual(upload.owned, []);
  assert.deepEqual(readGuest(), guest);
  assert.equal(a.progress.xp, 1000);
});

test('unsent edits follow one identity only and are validated against current ownership', () => {
  const a = profile(), b = profile('b');
  const edit = structuredClone(a.progress);
  edit.uniform = 'olive';
  persist(edit, a);
  assert.equal(signInSave(readGuest(), a).upload.uniform, 'olive');
  assert.equal(signInSave(readGuest(), b).accepted.uniform, 'hazard');
  assert.equal(signInSave(readGuest(), { ...a, owned: [] }).upload.camo[0], 'factory');
  assert.equal(readGuest().xp, 0);
});

test('a stale tab cannot clear a newer pending save or displace a longer run', () => {
  const a = profile(), next = structuredClone(a.progress);
  persist(a.progress, a);
  next.xp += 100;
  persist(next, a);
  acknowledge(a, JSON.stringify(a.progress));
  assert.equal(persist(a.progress, a), false);
  assert.deepEqual(signInSave(readGuest(), a).upload, next);
  acknowledge(a, JSON.stringify(next));
  assert.equal(signInSave(readGuest(), a).accepted.xp, 1000);
});

test('storage denial leaves the old guest save intact and allows a cloud read', () => {
  const a = profile(), guest = P.newProgress();
  guest.xp = 500;
  persist(guest, null);
  storage.setItem = () => { throw new Error('full'); };
  assert.equal(persist(a.progress, a), false);
  assert.equal(persist(P.newProgress(), null), false);
  assert.deepEqual(readGuest(), guest);
  storage.getItem = () => { throw new Error('blocked'); };
  assert.deepEqual(readGuest(), P.newProgress());
  assert.equal(signInSave(readGuest(), a).accepted, a.progress);
});

test('a shared save keeps earned camos through migration and a failed rewrite', () => {
  const old = profile().progress;
  old.wk[1] = 25;
  old.wh[1] = 3;
  old.camo[1] = 'woodland';
  old.matches = 2;
  const raw = JSON.stringify(old);
  storage.setItem(GUEST_KEY, raw);
  const write = storage.setItem;
  storage.setItem = () => { throw new Error('quota'); };
  const guest = readGuest();
  assert.equal(storage.getItem(GUEST_KEY), raw);
  assert.deepEqual([guest.wk[1], guest.wh[1], guest.camo[1], guest.matches], [25, 3, 'woodland', 2]);
  storage.setItem = write;
  assert.deepEqual(readGuest(), guest);
  assert.deepEqual(JSON.parse(storage.getItem(GUEST_KEY)), guest);
  assert.deepEqual(guest.owned, []);
  assert.equal(guest.camo[0], 'factory');
  assert.equal(guest.uniform, 'olive');
  let writes = 0;
  storage.setItem = () => { writes++; };
  assert.deepEqual(readGuest(), guest);
  assert.equal(writes, 0);
});
