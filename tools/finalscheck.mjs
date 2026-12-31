import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { startFinals, observeFinal, advanceFinal, leaveFinal } from '../finals.js';

function room(teams = [0, 0, 0, 0, 1]) {
  return { game: 'br', cfg: { sq: 4, fill: 0, teams: 2 },
    peers: new Map(teams.map((team, i) => [i, { finals: true, team }])) };
}
const frame = (dd = 0) => ({ v: 1, m: 2, p: [0, 0, 0], ov: 0, lb: 0, dd });
function battle(teams) {
  const f = startFinals(room(teams), 2, 0);
  for (const id of f.seats.keys()) observeFinal(f, id, frame());
  return f;
}

test('only locked human squad configurations with full support qualify', () => {
  const r = room();
  for (const m of [null, '2', 0, 1.1]) assert.equal(startFinals(r, m, 0), undefined);
  r.cfg.fill = 1;
  assert.equal(startFinals(r, 2, 0), undefined);
  r.cfg.fill = 0; r.cfg.teams = 0;
  assert.equal(startFinals(r, 2, 0), undefined);
  r.cfg.teams = 2; r.peers.get(1).finals = false;
  assert.equal(startFinals(r, 2, 0), undefined);
  assert.equal(startFinals(room([0, 0, 0]), 2, 0), undefined);
});

test('no premature decision for a partial roster, stale round or forged seat', () => {
  const f = startFinals(room(), 2, 0);
  for (const p of [{ ...frame(), m: 1 }, { ...frame(), lb: 1 }, { ...frame(), ov: 1 }, frame(7)])
    assert.equal(observeFinal(f, 0, p), false);
  assert.equal(observeFinal(f, 8, frame()), false);
  observeFinal(f, 0, { ...frame(), tm: 1, win: 1 });
  assert.equal(f.seats.get(0).team, 0);
  assert.equal(advanceFinal(f, 100), 15000);
  advanceFinal(f, 15000);
  assert.deepEqual(f.result, { t: 'final', m: 2, fallback: true });
});

test('delayed mutual elimination produces one draw even after later frames', () => {
  const f = battle();
  for (let i = 0; i < 4; i++) observeFinal(f, i, frame(1));
  assert.equal(advanceFinal(f, 20), 620);
  observeFinal(f, 4, frame(1));
  assert.equal(advanceFinal(f, 400), 620);
  advanceFinal(f, 620);
  assert.equal(f.result.win, -1);
  assert.equal(observeFinal(f, 1, frame()), false);
  advanceFinal(f, 900);
  assert.equal(f.result.win, -1);
});

test('reconnecting finalist keeps a seat and prevents a false win', () => {
  const f = battle();
  leaveFinal(f, 4, 50);
  assert.equal(advanceFinal(f, 60), 5050);
  assert.equal(observeFinal(f, 4, frame()), true);
  assert.equal(advanceFinal(f, 450), undefined);
  advanceFinal(f, 6500);
  assert.equal(f.result, null);
  leaveFinal(f, 4, 7000);
  assert.equal(advanceFinal(f, 12000), 12600);
  advanceFinal(f, 12600);
  assert.deepEqual(f.result.places, [1, 2]);
});

test('dead and lobby teammates cannot revive via stale presence or delay the result', () => {
  const f = battle([0, 0, 1, 1, 2]);
  observeFinal(f, 4, frame(1));
  advanceFinal(f, 0);
  assert.equal(observeFinal(f, 4, frame()), false);
  leaveFinal(f, 4, 20);
  observeFinal(f, 0, { ...frame(1), lb: 1 });
  observeFinal(f, 1, frame(1));
  assert.equal(advanceFinal(f, 80), 680);
  advanceFinal(f, 680);
  assert.deepEqual(f.result, { t: 'final', m: 2, win: 1, places: [2, 1, 3] });
});

test('locked relay resolves a silent leader, preserves order and resets on legacy rematch', async t => {
  const port = '28873', sockets = [], keys = new Map();
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: port } });
  t.after(async () => {
    for (const ws of sockets) ws.terminate();
    if (server.exitCode !== null) return;
    const end = once(server, 'exit');
    server.kill();
    await end;
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  async function join(id, finals = 1) {
    if (!keys.has(id)) keys.set(id, crypto.randomUUID());
    const q = new URLSearchParams({ room: 'island', game: 'br', id, key: keys.get(id), loot: 1, finals, sq: 4, fill: 0, teams: 2 });
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?' + q);
    sockets.push(ws);
    const frames = [];
    ws.on('message', data => frames.push(JSON.parse(data)));
    ws.sendFrame = msg => ws.send(JSON.stringify(msg));
    ws.next = async type => {
      for (let n = 0; n < 300; n++) {
        while (frames.length) { const msg = frames.shift(); if (msg.t === type) return msg; }
        await sleep(10);
      }
      assert.fail('Missing ' + type);
    };
    await ws.next('room');
    return ws;
  }
  const owner = await join('owner');
  const side = [owner, await join('ally1'), await join('ally2'), await join('ally3')];
  const rival = await join('rival');
  const peers = [...side, rival];
  owner.sendFrame({ t: 'lock', on: true, m: 2 });
  for (const ws of peers) assert.deepEqual(await ws.next('final'), { t: 'final', m: 2 });
  // A premature unlock and a participant-supplied "result" must have no effect.
  owner.sendFrame({ t: 'lock', on: false, m: 2 });
  rival.sendFrame({ t: 'final', m: 2, win: 1 });
  for (const ws of peers) ws.sendFrame(frame());
  for (const ws of side.slice(1)) ws.sendFrame(frame(1));
  rival.sendFrame(frame(1));
  // Owner's only presence was sent at the start of play. No further
  // owner updates or confirmation are required for a common result.
  const result = { t: 'final', m: 2, win: 0, places: [1, 2] };
  for (const ws of peers) assert.deepEqual(await ws.next('final'), result);
  rival.terminate();
  await owner.next('bye');
  const back = await join('rival');
  assert.deepEqual(await back.next('final'), result);
  owner.sendFrame({ t: 'lock', on: false, m: 2 });
  owner.sendFrame({ t: 'set', teams: 2 });
  await back.next('room');
  const old = await join('legacy', 0);
  owner.sendFrame({ t: 'lock', on: true, m: 3 });
  assert.equal((await old.next('loot')).m, 3);
  owner.sendFrame({ t: 'lock', on: false, m: 3 });
  owner.sendFrame({ t: 'set', teams: 3 });
  assert.equal((await old.next('room')).cfg.teams, 3);
});
