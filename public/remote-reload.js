// Presence carries duration, not a reload event. Keep the first observation's
// clock through repeated snapshots, even after the visible pose has ended.
import { AMMO, KNIFE, MAX_SLOTS } from './config.js';
import { brGun, unpackGun } from './brguns.js';

function heldBuild(r) {
  const kit = r.kit;
  if (kit) {
    const gun = kit.guns[kit.weapon];
    return gun.rar + 10 * gun.build;
  }
  const v = r.iv;
  if (!v || !Number.isInteger(v[0]) || v[0] < 0 || v[0] >= MAX_SLOTS) return null;
  const i = 6 + v[0] * 3;
  if (v.length < i + 3 || v[i] !== r.weapon || !Number.isInteger(v[i + 1])) return null;
  const build = v[i + 1];
  return unpackGun(r.weapon + 10 * build) ? build : null;
}

function shellCount(r, build) {
  // Older hosts and modes without a shared inventory retain the old cadence.
  if (r.weapon !== 1 || build === null) return 4;
  const k = r.kit;
  const gun = k ? k.guns[k.weapon] : brGun(1, build % 10, Math.floor(build / 10));
  const loaded = k ? k.ammo[k.weapon] : r.iv[1];
  const spare = k ? k.res.shells : r.iv[2];
  if (!Number.isInteger(loaded) || loaded < 0 || loaded >= gun.mag ||
      !Number.isInteger(spare) || spare < 1 || spare > AMMO.shells.max) return 4;
  return Math.min(gun.mag - loaded, spare);
}

// A bot host handoff still needs the active clock to restore its magazine.
export function silenceRemoteReload(r) {
  r.stopReloadSound?.();
  r.stopReloadSound = null;
}

export function stopRemoteReload(r) {
  silenceRemoteReload(r);
  r.rlOn = false;
}

export function updateRemoteReload(r, duration, now, play) {
  if (!r.alive || r.knock || r.drop || r.healT || r.revId || r.weapon === KNIFE ||
      !Number.isFinite(duration) || duration <= 0) {
    if (r.rlOn) stopRemoteReload(r);
    return;
  }
  const length = Math.min(6, Math.max(0.3, duration));
  const build = heldBuild(r);
  if (r.rlOn && r.rlWeapon === r.weapon && r.rlBuild === build && r.rlLen === length) return;
  if (r.rlOn) stopRemoteReload(r);
  r.rlOn = true;
  r.rlWeapon = r.weapon;
  r.rlBuild = build;
  r.rlAt = now;
  r.rlLen = length;
  r.stopReloadSound = play(r, length, shellCount(r, build));
}

export function remoteReloadPose(r, now) {
  if (!r.rlOn || now >= r.rlAt + r.rlLen) return 0;
  return Math.max(0, (now - r.rlAt) / r.rlLen);
}
