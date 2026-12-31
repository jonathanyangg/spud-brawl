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

// Import a new client module to model a same-tab reload without losing the
// browser's storage partitions. Other tests intentionally have no tab store.
function tab(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  const values = new Map();
  const session = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  Object.defineProperty(globalThis, 'sessionStorage', { value: session, configurable: true });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'sessionStorage', old);
    else delete globalThis.sessionStorage;
  });
  const write = storage.setItem;
  storage.setItem = () => { throw Error('quota'); };
  return { session, values, restore() { storage.setItem = write; } };
}
let client = 0;
const reload = () => import('../public/device-progress.js?tab=' + ++client);

test('temporary guest save survives reload, strips inventory and flushes exactly once', async t => {
  const { values, restore } = tab(t);
  const first = await reload();
  first.readGuest();
  const run = profile().progress;
  run.wk[1] = 40;
  run.camo[1] = 'woodland';
  first.saveGuest(run);
  run.xp += 300;
  first.saveGuest(run);
  assert.equal(values.size, 1);
  assert.doesNotMatch([...values.values()][0], /hazard|cherry/);
  const second = await reload();
  const guest = second.readGuest();
  assert.deepEqual([guest.xp, guest.wk[1], guest.camo[1], guest.owned], [1300, 40, 'woodland', []]);
  guest.wk[1] = 0; // installing another profile cannot mutate the pending copy
  restore();
  const write = storage.setItem;
  let writes = 0;
  storage.setItem = (...args) => { writes++; write(...args); };
  second.retryGuest();
  second.retryGuest();
  assert.equal(writes, 1);
  assert.equal(values.size, 0);
  assert.equal((await reload()).readGuest().wk[1], 40);
});

test('another tab advancing during reload retains both independent runs', async t => {
  const base = P.newProgress();
  persist(base, null);
  const { values, restore } = tab(t);
  const first = await reload();
  const run = first.readGuest();
  run.xp = 700; run.wk[0] = 12; run.camo[0] = 'woodland';
  first.saveGuest(run);
  restore();
  base.xp = 900; base.wk[1] = 14;
  persist(base, null);
  const second = await reload();
  assert.deepEqual(second.readGuest(), base);
  assert.deepEqual(JSON.parse(storage.getItem(second.COPIES)), [run]);
  assert.equal(values.size, 0);
});

test('when both stores reject writes a tab can still recover without another kill', async t => {
  const { session, restore } = tab(t);
  session.setItem = () => { throw Error('blocked'); };
  const device = await reload();
  const run = device.readGuest();
  run.xp = 700;
  device.saveGuest(run);
  assert.deepEqual(device.readGuest(), run);
  restore();
  device.retryGuest();
  assert.deepEqual((await reload()).readGuest(), run);
});

test('a corrupt temporary record cannot replace an existing device run', async t => {
  const run = P.newProgress();
  run.xp = 1900;
  persist(run, null);
  const { values, restore } = tab(t);
  const device = await reload();
  device.saveGuest({ ...run, xp: 2100 });
  const [key] = values.keys();
  restore();
  for (const invalid of ['{', '{}', '{"progress":{"xp":-1}}']) {
    values.set(key, invalid);
    assert.deepEqual((await reload()).readGuest(), run);
    assert.deepEqual(JSON.parse(storage.getItem(GUEST_KEY)), run);
  }
});

test('a pending guest loadout survives an equal XP account login without changing the account', async t => {
  const { restore } = tab(t);
  const account = profile(), guest = P.newProgress();
  guest.xp = account.progress.xp;
  guest.wk[0] = 20;
  guest.camo[0] = 'woodland';
  const device = await reload();
  device.saveGuest(guest);
  const second = await reload();
  assert.deepEqual(second.signInSave(second.readGuest(), account), { accepted: account.progress });
  restore();
  second.retryGuest();
  assert.deepEqual((await reload()).readGuest(), guest);
  assert.equal(account.progress.camo[0], 'cherry');
});

test('quota fallback is scoped to the verified account and rechecks inventory', async t => {
  const { values } = tab(t);
  const a = profile(), b = profile('b');
  const device = await reload();
  const run = { ...a.progress, xp: 1900 };
  assert.equal(device.saveAccount(run, a), 'tab');
  assert.equal(values.size, 1);
  const next = await reload();
  assert.equal(next.readGuest().xp, 0);
  assert.deepEqual(next.signInSave(next.readGuest(), b), { accepted: b.progress });
  const restricted = { ...a, owned: [] };
  const { upload } = next.signInSave(next.readGuest(), restricted);
  assert.deepEqual([upload.xp, upload.uniform, upload.camo[0], upload.owned], [1900, 'olive', 'factory', []]);
  next.acknowledge(restricted, JSON.stringify(upload));
  assert.equal(values.size, 0);
});

test('a delayed acknowledgement cannot erase a later account retry or a longer shared run', async t => {
  const { values, restore } = tab(t);
  const device = await reload(), a = profile();
  const run = { ...a.progress, xp: 1800 };
  device.saveAccount(run, a);
  const next = { ...run, xp: 2100 };
  device.saveAccount(next, a);
  device.acknowledge(a, JSON.stringify(run));
  assert.equal(values.size, 1);
  assert.equal(device.saveAccount(run, a), 'newer');
  restore();
  const shared = { ...run, xp: 3000 };
  persist(shared, a);
  assert.equal(device.saveAccount(next, a), 'newer');
  assert.deepEqual(device.signInSave(device.readGuest(), a).upload, shared);
  device.acknowledge(a, JSON.stringify(next));
  assert.deepEqual(device.signInSave(device.readGuest(), a).upload, shared);
});

test('a tab-only loadout wins a tie only if the cloud still matches its baseline', async t => {
  const { values } = tab(t);
  const device = await reload(), a = profile();
  const edit = { ...a.progress, uniform: 'olive' };
  device.saveAccount(edit, a);
  const guest = device.readGuest();
  assert.deepEqual(device.signInSave(guest, a), { upload: edit });
  const changed = structuredClone(a);
  changed.progress.camo[0] = 'factory';
  assert.deepEqual(device.signInSave(guest, changed), { accepted: changed.progress });
  assert.equal(values.size, 0);
});

test('a lost POST response does not replay accepted XP or override newer cloud progress', async t => {
  const { values } = tab(t);
  const device = await reload(), a = profile(), guest = device.readGuest();
  const run = { ...a.progress, xp: 1800 };
  for (const xp of [1800, 1900]) {
    device.saveAccount(run, a);
    const progress = { ...run, xp };
    assert.deepEqual(device.signInSave(guest, { ...a, progress }), { accepted: progress });
    assert.equal(values.size, 0);
  }
});

test('denial of both storage areas leaves no account data in the guest slot', async t => {
  const { session, restore } = tab(t);
  session.setItem = () => { throw Error('blocked'); };
  const device = await reload(), a = profile();
  assert.equal(device.saveAccount(a.progress, a), 'memory');
  assert.deepEqual(device.readGuest(), P.newProgress());
  restore();
  assert.equal(device.saveAccount(a.progress, a), 'device');
  assert.deepEqual(device.signInSave(device.readGuest(), a), { upload: a.progress });
});

test('a tab edit supersedes its unchanged device predecessor without resurrecting it', async t => {
  const a = profile(), guest = P.newProgress();
  const disk = { ...a.progress, xp: 4000, uniform: 'olive' };
  persist(disk, a);
  const { values } = tab(t);
  const device = await reload(), edit = { ...disk, uniform: 'hazard' };
  assert.equal(device.saveAccount(edit, a), 'tab');
  assert.deepEqual(device.signInSave(guest, a), { upload: edit });
  device.acknowledge(a, JSON.stringify(edit));
  assert.equal(values.size, 0);
  assert.deepEqual(device.signInSave(guest, { ...a, progress: edit }), { accepted: edit });
});

test('an equally advanced edit from another tab survives an older retry and its delayed reply', async t => {
  const a = profile(), guest = P.newProgress();
  const disk = { ...a.progress, xp: 4000, uniform: 'olive' };
  persist(disk, a);
  const { restore } = tab(t);
  const device = await reload(), edit = { ...disk, uniform: 'hazard' };
  device.saveAccount(edit, a);
  restore();
  const competing = structuredClone(disk);
  competing.camo[0] = 'factory';
  storage.setItem('spudbrawl-pending-a', JSON.stringify(competing));
  assert.deepEqual(device.signInSave(guest, a), { upload: competing });
  device.acknowledge(a, JSON.stringify(edit));
  assert.deepEqual(device.signInSave(guest, a), { upload: competing });
});

test('reconnect checks fresh cloud and device edits before sending an older loadout', async t => {
  const a = profile(), guest = P.newProgress();
  const { restore } = tab(t);
  const device = await reload();
  const edit = { ...a.progress, uniform: 'olive' };
  device.saveAccount(edit, a);
  assert.equal(device.canRetry(edit, a, profile('b')), false);
  assert.equal(device.canRetry(edit, a, a), true);
  const changed = structuredClone(a);
  changed.progress.camo[0] = 'factory';
  assert.equal(device.canRetry(edit, a, changed), false);
  device.saveAccount(edit, a);
  restore();
  storage.setItem('spudbrawl-pending-a', JSON.stringify(changed.progress));
  assert.equal(device.canRetry(edit, a, a), false);
  device.acknowledge(a, JSON.stringify(changed.progress));
  assert.deepEqual(device.signInSave(guest, changed), { accepted: changed.progress });
});

test('quota fallback retains only the server-approved inventory and the capped remainder', async t => {
  const a = profile();
  tab(t);
  const device = await reload();
  const run = { ...a.progress, xp: 35000, wk: [100, 0, 0, 0, 0, 0] };
  const capped = P.capGain(run, a.progress, undefined, Date.now(), a.owned);
  assert.equal(capped.capped, true);
  const remaining = P.restoreCapped(run, capped.save, a.owned);
  const fresh = { ...a, progress: capped.save };
  device.saveAccount(remaining, fresh);
  const got = (await reload()).signInSave(P.newProgress(), fresh).upload;
  assert.equal(got.xp, run.xp);
  assert.equal(got.wk[0], 100);
  assert.ok(capped.save.xp < got.xp);
});

test('guest warning tracks the most recent edit across repeated quota changes', async t => {
  const { session, restore, values } = tab(t);
  const write = session.setItem;
  const deny = () => { throw Error('blocked'); };
  session.setItem = deny;
  const device = await reload(), run = device.readGuest();
  run.xp = 700;
  device.saveGuest(run);
  assert.equal(device.guestSaveState(), 'memory');
  session.setItem = write;
  device.retryGuest();
  assert.equal(device.guestSaveState(), 'tab');
  session.setItem = deny;
  run.xp = 800;
  device.saveGuest(run);
  assert.equal(device.guestSaveState(), 'memory');
  restore();
  device.retryGuest();
  assert.equal(device.guestSaveState(), 'device');
  assert.equal(values.size, 0);
  assert.deepEqual((await reload()).readGuest(), run);
});

test('playing on after a conflict updates one independent backup even across another outage', async t => {
  const { restore } = tab(t);
  const device = await reload(), run = device.readGuest();
  run.xp = 700;
  device.saveGuest(run);
  restore();
  const other = { ...P.newProgress(), xp: 900 };
  persist(other, null);
  device.retryGuest();
  assert.equal(device.guestSaveState(), 'backup');
  run.xp = 800;
  device.saveGuest(run);
  assert.deepEqual(JSON.parse(storage.getItem(device.COPIES)), [run]);
  assert.deepEqual(JSON.parse(storage.getItem(device.GUEST_KEY)), other);
  const blocked = tab(t);
  run.wk[0]++;
  device.saveGuest(run);
  assert.equal(device.guestSaveState(), 'tab');
  blocked.restore();
  const fresh = await reload();
  assert.deepEqual(fresh.readGuest(), other);
  assert.equal(fresh.guestSaveState(), 'device');
  assert.deepEqual(JSON.parse(storage.getItem(device.COPIES)), [run]);
});
