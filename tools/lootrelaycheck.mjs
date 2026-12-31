import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { startLoot, observeLoot, grantLoot } from '../lootrelay.js';
import { chestLoot } from '../public/chestroll.js';

const room = { game: 'br', peers: new Map([['owner', { loot: true }]]) };
const start = () => startLoot(room, 1, 'island');
const frame = (...ev) => ({ v: 1, m: 1, p: [0, 0, 0], ev });
const take = (id, n, prev = 0, req = 1) => ({ t: 'take', id, m: 1, n, prev, req });

test('ordering requires a BR match number and compatible peers', () => {
  assert.equal(startLoot({ ...room, game: 'dom' }, 1, 'island'), null);
  assert.equal(startLoot({ ...room, peers: new Map([...room.peers, ['older', {}]]) }, 1, 'island'), null);
  for (const m of [undefined, -1, 0, '1', 0.1]) assert.equal(startLoot(room, m, 'island'), null);
});

test('normal and supply chests enforce the seeded slot type and quantity', () => {
  const book = start();
  for (const i of [0, 1]) {
    const open = frame([1, 'c', i, i]);
    observeLoot(book, 'owner', open);
    observeLoot(book, 'ally', open);
    for (const [slot, item] of chestLoot('island:1', i, !!i).entries()) {
      const id = 'c' + i + ':' + slot, whole = item.kind === 'gun' || item.kind === 'kit';
      assert.equal(grantLoot(book, 'owner', take(id, whole ? 1 : -1)), undefined);
      assert.equal(grantLoot(book, 'owner', take(id, item.qty + 1)), undefined);
      const first = grantLoot(book, 'owner', take(id, whole ? -1 : 1));
      assert.equal(first.stale, false);
      assert.deepEqual(grantLoot(book, 'ally', take(id, whole ? -1 : 1)), { ...first, stale: true });
      if (!whole && item.qty > 1) {
        assert.equal(grantLoot(book, 'ally', take(id, item.qty - 1, 1)).row[1], item.qty);
        assert.equal(grantLoot(book, 'ally', take(id, 1, item.qty)), undefined);
      }
    }
  }
  assert.equal(book.sources.size, 2);
});

test('claims need a valid source and revision, including empty magazines and drops with several slots', () => {
  const book = start();
  observeLoot(book, 'owner', { ...frame([1, 'c', 2]), m: 2 });
  observeLoot(book, 'owner', frame([1, 'dp', 0, 0, 0, 1, 99, 5], [2, 'c', -1], [3, 'dp', 0, 0, 0, 0, 999, 1]));
  assert.equal(book.rows.length, 0);
  observeLoot(book, 'owner', frame([4, 'dp', 0, 0, 0, 0, 0, 0, 1, 0, 10]));
  const claim = take('owner:4:1', 7);
  for (const bad of [{ id: 'owner:4:01' }, { id: 'owner:4:2' }, { m: 3 }, { prev: 1 }, { n: 11 }, { n: 0 }, { req: '1' }])
    assert.equal(grantLoot(book, 'ally', { ...claim, ...bad }), undefined);
  assert.equal(grantLoot(book, 'owner', take('owner:4:0', -1)).stale, false);
  assert.equal(grantLoot(book, 'ally', claim).row[1], 7);
  assert.equal(grantLoot(book, 'ally', claim).stale, true);
  assert.equal(book.rows.length, 3);
});

test('an overfull journal retains earlier decisions without growing', () => {
  const book = start();
  for (let seq = 1; seq <= 600; seq++) observeLoot(book, 'owner', frame([seq, 'dp', 0, 0, 0, 1, 0, 180]));
  assert.equal(book.sources.size, 512);
  for (let seq = 1; seq <= 12; seq++) {
    for (let n = 0; n < 180; n++) grantLoot(book, 'ally', take('owner:' + seq + ':0', 1, n, n + 1));
  }
  assert.equal(book.rows.length, 512 + 2048);
  assert.equal(grantLoot(book, 'ally', take('owner:1:0', 1)).row[1], 180);
});

test('relay retains ordered pickups over a host change and reconnect, then clears on unlock', async t => {
  const port = '28769', sockets = [], keys = new Map();
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: port } });
  t.after(async () => {
    for (const ws of sockets) ws.terminate();
    if (server.exitCode !== null) return;
    const end = once(server, 'exit');
    server.kill();
    await end;
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  async function join(id) {
    if (!keys.has(id)) keys.set(id, crypto.randomUUID());
    const q = new URLSearchParams({ room: 'island', game: 'br', id, key: keys.get(id), loot: 1 });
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
  const owner = await join('owner'), ally = await join('ally');
  owner.sendFrame({ t: 'lock', on: true, m: 1 });
  assert.deepEqual((await owner.next('loot')).rows, []);
  await ally.next('loot');
  owner.sendFrame(frame([1, 'c', 0, 0]));
  await ally.next('p');
  owner.sendFrame(take('c0:0', -1));
  ally.sendFrame(take('c0:0', -1));
  const win = await owner.next('loot');
  assert.deepEqual(await ally.next('loot'), win);
  owner.terminate();
  await ally.next('host');
  ally.sendFrame({ t: 'lock', on: true, m: 1 });
  ally.sendFrame(take('c0:1', 1, 0, 2));
  await ally.next('loot');
  const retry = await join('owner');
  assert.deepEqual((await retry.next('loot')).rows, [['c', 0], ...win.rows, ['c0:1', 1, 'ally', 2]]);
  ally.sendFrame({ t: 'lock', on: false });
  ally.sendFrame({ t: 'lock', on: true, m: 2 });
  assert.deepEqual(await retry.next('loot'), { t: 'loot', m: 2, rows: [] });
});
