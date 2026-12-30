// Real JSON relay, current browser connection code and an older viewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { joinRoom } from '../public/net.js';

async function until(fn) {
  for (let i = 0; i < 500; i++) {
    if (fn()) return;
    await wait(10);
  }
  assert.fail('Timed out waiting for ' + fn);
}

test('TDM history references preserve changing poses, filtered hits, baselines and late promotions', async t => {
  const port = '28779', clients = [], sockets = [];
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: port } });
  const original = ['location', 'WebSocket'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(async () => {
    for (const c of clients) c.room.leave();
    if (server.exitCode === null) {
      const done = once(server, 'exit');
      server.kill();
      await done;
    }
    for (const [k, v] of original) {
      if (v) Object.defineProperty(globalThis, k, v);
      else delete globalThis[k];
    }
  });
  await once(server.stdout, 'data', { signal: AbortSignal.timeout(5000) });
  globalThis.location = new URL('http://127.0.0.1:' + port);
  globalThis.WebSocket = class extends WebSocket {
    constructor(url) {
      super(url);
      sockets.push(this);
      this.frames = [];
      this.on('message', data => {
        const msg = JSON.parse(data);
        if (msg.t === 'p') this.frames.push({ ...msg, bytes: data.length });
      });
    }
  };
  async function open(id, hist = 1) {
    const c = { seen: [] };
    clients.push(c);
    c.room = joinRoom('team', id, crypto.randomUUID(), { game: 'tdm', hist }, {
      onStatus() {}, onRoom(m) { c.host = m.host; }, onHost(k) { c.host = k; }, onLeave() {},
      onPeer(k, pr) { if (k === 'host1') c.seen.push(pr); }
    });
    c.socket = sockets.at(-1);
    await until(() => c.host);
    return c;
  }
  const host = await open('host1'), old = await open('old11', 0), modern = await open('guest1');
  const rows = Array.from({ length: 12 }, (_, i) => [String(i).padStart(10, '0'), 1, 0]);
  const pose = { v: 1, m: 1, th: rows, tsc: [12, 0], p: [0, 1, 0], ev: [] };
  for (let i = 0; i < 30; i++) host.room.presence({ ...pose, p: [i, 1, 0] });
  await until(() => modern.seen.length === 30 && old.seen.length === 30);
  assert.deepEqual(modern.seen, old.seen);
  assert.equal(modern.socket.frames.filter(f => f.rh === 1).length, 29);
  assert.ok(old.socket.frames.every(f => f.pr.th && !f.rh));
  const bytes = c => c.socket.frames.reduce((n, f) => n + f.bytes, 0);
  console.log('30 updates, 12 departed scorers, legacy and current payload bytes', bytes(old), bytes(modern));
  assert.ok(bytes(modern) < bytes(old) / 2);
  const late = await open('late1');
  await until(() => late.seen.length === 1);
  assert.deepEqual(late.seen[0], old.seen.at(-1));
  host.room.presence({ ...pose, ev: [[1, 'h', 'guest1', 5000, 0, 0]] });
  await until(() => late.seen.length === 2);
  assert.deepEqual(late.seen[1], pose);
  assert.equal(late.socket.frames[1].rh, 1);
  for (const frame of [{ ...pose, th: rows.slice(1) }, { ...pose, th: undefined }, pose, { ...pose, m: 2 }]) {
    const n = late.seen.length;
    host.room.presence(frame);
    await until(() => late.seen.length === n + 1);
    assert.deepEqual(late.seen[n], JSON.parse(JSON.stringify(frame)));
    assert.equal(late.socket.frames[n].rh, undefined);
  }
  // Lose an upstream change under backpressure. The next accepted update
  // must still carry the complete new baseline, including on reconnect.
  const changed = { ...pose, m: 2, th: rows.slice(2) };
  Object.defineProperty(host.socket, 'bufferedAmount', { value: 70000, configurable: true });
  host.room.presence(changed);
  delete host.socket.bufferedAmount;
  host.room.presence(changed);
  await until(() => late.seen.at(-1).th.length === 10);
  assert.equal(late.socket.frames.at(-1).rh, undefined);
  modern.socket.terminate();
  await until(() => sockets.length === 5 && sockets.at(-1).frames.length);
  assert.deepEqual(modern.seen.at(-1), changed);
  assert.equal(sockets.at(-1).frames[0].rh, undefined);
  host.room.presence(changed);
  host.room.control({ t: 'lead', k: 'late1' });
  await until(() => late.host === 'late1');
  assert.equal(late.socket.frames.at(-1).rh, 1);
  assert.deepEqual(late.seen.at(-1).th, changed.th);
});
