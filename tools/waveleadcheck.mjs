import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseRunner, updateRunner, WAVE_TIMEOUT } from '../wavelead.js';

function fixture() {
  const peers = new Map();
  for (const id of ['leader', 'second', 'third']) peers.set(id, {
    readyState: 1, waveFrame: 0, pres: { zr: 1, wh: 1, m: 2, lb: 0, ov: 0 },
    messages: [], send(raw) { this.messages.push(JSON.parse(raw)); }
  });
  const room = { peers, game: 'zombies' };
  const [leader, second, third] = peers.values();
  second.waveFrame = third.waveFrame = WAVE_TIMEOUT - 100;
  return { room, leader, second, third };
}

test('only inactive wave runners move, with no change in room authority or repeated broadcasts', () => {
  const { room, leader, second, third } = fixture();
  assert.equal(chooseRunner(room, WAVE_TIMEOUT - 1), null);
  updateRunner(room, WAVE_TIMEOUT);
  assert.deepEqual(room.wave, { id: 'second', match: 2 });
  leader.waveFrame = WAVE_TIMEOUT + 100;
  updateRunner(room, WAVE_TIMEOUT + 500);
  for (const p of room.peers.values()) assert.deepEqual(p.messages, [{ t: 'wave', wave: room.wave }]);
  third.waveFrame = WAVE_TIMEOUT * 2 + 100;
  updateRunner(room, third.waveFrame);
  assert.deepEqual(room.wave, { id: 'third', match: 2 });
  assert.deepEqual([...room.peers.keys()], ['leader', 'second', 'third']);
  second.waveFrame = third.waveFrame;
  room.peers.delete('third');
  updateRunner(room, third.waveFrame + 500);
  assert.equal(room.wave.id, 'second');
});

test('skip closed, waiting, finished, stale and wrong-match candidates', () => {
  for (const patch of [{ readyState: 3 }, { waveFrame: 0 }, { pres: { lb: 1 } }, { pres: { ov: 1 } }, { pres: { m: 1 } }]) {
    const { room, second } = fixture();
    if (patch.pres) Object.assign(second.pres, patch.pres);
    else Object.assign(second, patch);
    assert.equal(chooseRunner(room, WAVE_TIMEOUT).id, 'third');
  }
});

test('no volunteers, mixed client capabilities and non-Zombies rooms retain previous rules', () => {
  const { room, second, third } = fixture();
  room.game = 'tdm';
  updateRunner(room, WAVE_TIMEOUT);
  assert.equal(room.wave, undefined);
  room.game = 'zombies';
  second.pres.wh = 0;
  assert.equal(chooseRunner(room, WAVE_TIMEOUT), null);
  second.pres.wh = 1;
  second.waveFrame = third.waveFrame = 0;
  assert.equal(chooseRunner(room, WAVE_TIMEOUT), null);
});

test('keep the final score authoritative and discard expired assignments on rematch', () => {
  const { room, second } = fixture();
  updateRunner(room, WAVE_TIMEOUT);
  second.pres.ov = 1;
  updateRunner(room, WAVE_TIMEOUT + 500);
  assert.equal(room.wave.id, 'second');
  second.pres.m++;
  second.pres.ov = 0;
  updateRunner(room, WAVE_TIMEOUT + 1000);
  assert.equal(room.wave, null);
  assert.deepEqual(second.messages.at(-1), { t: 'wave', wave: null });
});
