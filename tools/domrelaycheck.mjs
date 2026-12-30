// Live local sockets, with the owner's game frames stopped but its connection open.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { WAVE_TIMEOUT } from '../wavelead.js';

test('two Domination substitutions move bot hits but never grant room controls', async t => {
  const port = '28781', clients = [];
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: port } });
  t.after(async () => {
    for (const c of clients) c.terminate();
    if (server.exitCode !== null) return;
    const end = once(server, 'exit');
    server.kill();
    await end;
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  async function open(id) {
    const query = new URLSearchParams({ room: 'flags', game: 'dom', id, key: crypto.randomUUID() });
    const ws = new WebSocket('ws://127.0.0.1:' + port + '/ws?' + query);
    clients.push(ws);
    ws.frames = [];
    ws.on('message', data => ws.frames.push(JSON.parse(data)));
    ws.emitFrame = obj => ws.send(JSON.stringify(obj));
    ws.waitFor = async fn => {
      for (let n = 0; n < 300; n++) {
        const msg = ws.frames.find(fn);
        if (msg) return msg;
        await sleep(10);
      }
      assert.fail('Missing frame ' + fn);
    };
    assert.equal((await ws.waitFor(m => m.t === 'room')).host, 'owner');
    return ws;
  }
  const owner = await open('owner'), second = await open('second'), third = await open('third');
  const frame = { v: 1, m: 2, p: [0, 0, 0], dh: 1, ds: 1, ev: [] };
  const shot = { ...frame, bt: [[1, 'cpu', 0, 1, 0, 0, 0, 0, 0, 1]], ev: [[1, 'h', 'third', 1, 0, 0, 'b1']] };
  owner.emitFrame({ ...frame, ds: 0 });
  await third.waitFor(m => m.k === 'owner');
  await sleep(WAVE_TIMEOUT + 100);
  second.emitFrame(frame);
  await third.waitFor(m => m.wave?.id === 'second');
  second.emitFrame({ t: 'lead', k: 'third' });
  second.emitFrame(shot);
  owner.emitFrame(shot);
  const hits = id => third.waitFor(m => m.k === id && m.pr?.bt);
  assert.deepEqual((await hits('second')).pr.ev, shot.ev);
  assert.deepEqual((await hits('owner')).pr.ev, []);
  assert.ok(!third.frames.some(m => m.t === 'host'));
  await sleep(WAVE_TIMEOUT + 100);
  third.emitFrame(frame);
  await owner.waitFor(m => m.wave?.id === 'third');
  // Older clients arriving mid-round cannot run flags. Do not roll back
  // to an owner that has not yet received a substitute's snapshot.
  const legacy = await open('older');
  await sleep(300);
  legacy.emitFrame({ v: 1, m: 2, p: [1, 0, 1], ev: [] });
  await owner.waitFor(m => m.k === 'older');
  assert.equal(owner.frames.filter(m => m.t === 'wave').at(-1).wave?.id, 'third');
  await sleep(300);
  owner.emitFrame(frame);
  await third.waitFor(m => m.t === 'wave' && m.wave === null);
  owner.emitFrame({ t: 'lead', k: 'second' });
  await third.waitFor(m => m.t === 'host' && m.k === 'second');
});
