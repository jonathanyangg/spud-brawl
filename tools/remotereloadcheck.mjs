import test from 'node:test';
import assert from 'node:assert/strict';
import { brGun } from '../public/brguns.js';
import { restoreBotKit } from '../public/botkit.js';
import { updateRemoteReload, remoteReloadPose, silenceRemoteReload, stopRemoteReload } from '../public/remote-reload.js';

function listener(extra = {}) {
  const r = { alive: true, weapon: 1, ...extra }, history = [];
  const play = (actor, duration, shells) => {
    history.push([actor.weapon, duration, shells]);
    return () => history.push('stop');
  };
  return { r, history, send: (time, duration = 2) => updateRemoteReload(r, duration, time, play) };
}

test('pose expires without replaying held presence, next reload has a fresh clock', () => {
  const { r, send, history } = listener();
  send(10);
  send(11);
  assert.equal(remoteReloadPose(r, 11), 0.5);
  send(13);
  assert.equal(remoteReloadPose(r, 13), 0);
  assert.deepEqual(history, [[1, 2, 4]]);
  send(14, 0);
  send(15);
  assert.equal(remoteReloadPose(r, 15.5), 0.25);
  stopRemoteReload(r);
  stopRemoteReload(r);
  assert.deepEqual(history, [[1, 2, 4], 'stop', [1, 2, 4], 'stop']);
});

test('shell count follows magazine, reserve and build, with safe legacy fallback', () => {
  for (const [loaded, spare, build, expected] of [
    [5, 18, 0, 1], [1, 2, 0, 2], [5, 12, 23, brGun(1, 3, 2).mag - 5],
    [2.5, 2, 0, 4], [-1, 1, 0, 4], [1, 999, 0, 4], [1, 1, 99, 4]
  ]) {
    const { send, history } = listener({ iv: [1, loaded, spare, 0, 0, 0, 5, 0, 0, 1, build, 1] });
    send(0);
    assert.equal(history[0][2], expected);
  }
});

test('interrupted or invalid actions immediately silence and release the pose', () => {
  for (const change of [{ alive: false }, { knock: {} }, { drop: {} }, { healT: 'medkit' }, { revId: 'mate' }, { weapon: 5 }]) {
    const { r, send, history } = listener();
    send(1);
    Object.assign(r, change);
    send(2);
    send(3);
    assert.deepEqual(history, [[1, 2, 4], 'stop']);
    assert.equal(remoteReloadPose(r, 2), 0);
  }
  const { send, history } = listener();
  for (const bad of [NaN, Infinity, -1, '2', null]) send(0, bad);
  assert.deepEqual(history, []);
});

test('bot promotion silences the old source and retains the remaining reload time', () => {
  const kit = { weapon: 1, guns: [brGun(5), brGun(1)], ammo: [1, 1], res: { shells: 2 }, heals: {}, age: 4 };
  const { r, send, history } = listener({ kit });
  send(20);
  silenceRemoteReload(r);
  silenceRemoteReload(r);
  const promoted = {};
  restoreBotKit(promoted, r, 21, () => null);
  assert.deepEqual(history, [[1, 2, 2], 'stop']);
  assert.equal(promoted.reloadEnd, 22);
  assert.equal(promoted.reloading, true);
  assert.equal(promoted.ammo[1], 1);
});
