import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { attachMatches } from '../match-gateway.js';
import { encodeRow, sendBounded, publish, flush } from '../snapshots.js';
import { snapshotReader } from '../public/snapshot.js';

const pose = { v: 1, p: [-130.23, 1.51, 83.21], yw: -891.45, pt: 0.42, cr: 0.1, sl: 0,
  n: '雪', sk: 'tide', hp: 100, a: 1, m: 1, ev: [] };
const send = (socket, p) => socket.send(JSON.stringify(p));
async function until(fn) {
  for (let i = 0; i < 300; i++) {
    if (fn()) return;
    await sleep(10);
  }
  assert.fail('timed out waiting for ' + fn);
}

test('snapshots preserve optional fields, remove expired data and reset baselines after a fallback', () => {
  const peer = { playerId: 'demo', team: 3, slot: 1, sentSeq: 0 };
  const output = [];
  const read = snapshotReader((id, pr, team) => output.push({ id, pr, team }));
  const push = state => {
    peer.last = JSON.stringify(state);
    peer.state = state;
    const b = encodeRow(peer);
    read(b);
    return b.length;
  };
  const extra = { ...pose, z: [[12, 3]], bt: [[1, '🧊']], iv: [2, 3], vh: [4, 5], ev: [[1, 's', 1]] };
  push(extra);
  assert.deepEqual(output[0], { id: 'demo', pr: extra, team: 3 });
  assert.equal(push({ ...extra, p: [7, -2, 0] }), 18);
  assert.deepEqual(output[1].pr.ev, []);
  assert.deepEqual(output[1].pr.bt, extra.bt);
  push(pose);
  assert.deepEqual(output[2].pr, pose);
  const outside = { ...pose, p: [500, -500, 333] };
  push(outside);
  assert.deepEqual(output[3].pr, outside);
  push(pose);
  assert.deepEqual(output[4].pr, pose);
  let closed = false;
  sendBounded({ readyState: 1, bufferedAmount: 300000, terminate() { closed = true; } }, 'test');
  assert.ok(closed);
});

test('coalescing replaces stale poses and never postpones a new event', () => {
  const packets = [], records = [];
  const receiver = { compact: true, readyState: 1, send: b => packets.push(b) };
  const make = slot => ({ playerId: 'demo' + slot, team: 0, slot, sentSeq: 0 });
  const a = make(1), b = make(2);
  const room = { compactCount: 1, peers: new Map([[1, a], [2, b], [3, receiver], [4, make(4)]]) };
  const read = snapshotReader((id, pr) => records.push([id, pr]));
  publish(room, a, pose); publish(room, b, pose);
  publish(room, a, { ...pose, yw: 1 }); publish(room, a, { ...pose, yw: 2 });
  publish(room, b, { ...pose, yw: 3 });
  assert.equal(packets.length, 2);
  flush(room);
  assert.equal(packets.length, 3);
  assert.equal(packets[2].length, 36);
  for (let seq = 1; seq <= 30; seq++) publish(room, a, { ...pose, ev: [[seq, 's', 1]] });
  const botFrame = shot => ({ ...pose, bt: [[...Array(12).fill(0), shot]] });
  publish(room, a, botFrame(1));
  assert.equal(packets.length, 34);
  publish(room, a, botFrame(0));
  flush(room);
  for (const packet of packets) read(packet);
  assert.deepEqual(records.slice(-2).map(([, p]) => p.bt[0][12]), [1, 0]);
  assert.deepEqual(records.slice(2, 4).map(([, p]) => p.yw), [2, 3]);
  assert.deepEqual(records.slice(4, 34).map(([, p]) => p.ev[0][0]), Array.from({ length: 30 }, (_, i) => i + 1));
});

async function start(t, count) {
  const server = createServer(async (req, res) => {
    if (req.url === '/net.js' || req.url === '/snapshot.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(await readFile(new URL('../public' + req.url, import.meta.url)));
    } else res.writeHead(200, { 'content-type': 'text/html' }).end('<title>Network test</title>');
  });
  const gateway = attachMatches(server, count);
  const sockets = [];
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    await new Promise(resolve => server.close(resolve));
  });
  async function open(room, id, snap = true, key = 'test-key-12345678', settings = {}) {
    const query = new URLSearchParams({ ...settings, room, id, key, pub: 1, snap: Number(snap) });
    const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + '/ws?' + query);
    sockets.push(ws);
    ws.messages = [];
    ws.binary = 0;
    const read = snapshotReader((k, pr, tm) => ws.messages.push({ t: 'p', k, pr, tm }));
    ws.on('message', (data, binary) => {
      if (binary) { ws.binary++; read(data); }
      else ws.messages.push(JSON.parse(data));
    });
    await once(ws, 'message');
    return ws;
  }
  return { open, gateway, url: 'http://127.0.0.1:' + server.address().port, list: () => JSON.parse(gateway.list()) };
}

test('Alcatraz bot limits survive party changes, both transports, late joins and a switch to a smaller map', async t => {
  const { open, list } = await start(t, 0);
  const host = await open('rockbots', 'leader', true, undefined, { map: 'rock', game: 'br', bots: 99, teams: 99, sq: 2 });
  assert.equal(host.messages[0].cfg.bots, 50);
  assert.equal(host.messages[0].cfg.teams, 25);
  assert.equal(list()[0].max, 12, 'bot seats do not expand the human connection limit');
  const snap = await open('rockbots', 'snap1');
  const legacy = await open('rockbots', 'plain1', false);
  await until(() => host.messages.at(-1).cfg.sq === 3);
  assert.equal(host.messages.at(-1).cfg.teams, 17);
  const bots = Array.from({ length: 50 }, (_, i) =>
    [i, 'Bot number ' + i, i % 17, -72.42, 12.81, -57.14, 3.14, 0.81, 3, 1, 3, 0, 1, 0.84, 100, 0, 1.54, 80, 1, 0.22, 'friend', 0.18, 1]);
  const state = { ...pose, bt: bots, ev: Array.from({ length: 24 }, (_, i) => [i+1, 's', 1, 2, 3, 4]) };
  assert.ok(Buffer.byteLength(JSON.stringify(state)) < 16 * 1024);
  send(host, state);
  const latest = ws => ws.messages.filter(m => m.t === 'p').at(-1)?.pr;
  await until(() => latest(snap) && latest(legacy));
  assert.deepEqual(latest(snap).bt, bots);
  assert.deepEqual(latest(legacy).bt, bots);
  assert.equal(snap.binary, 1);
  assert.equal(legacy.binary, 0);
  const late = await open('rockbots', 'late1');
  await until(() => latest(late));
  assert.deepEqual(latest(late).bt, bots);
  assert.equal(late.messages[0].cfg.teams, 12);
  send(host, { ...pose, k: 1, bt: [...bots, [100, 'Extra']] });
  await until(() => latest(snap)?.k === 1 && latest(legacy)?.k === 1);
  assert.equal(latest(snap).bt.length, 50);
  assert.equal(latest(legacy).bt.length, 50);
  send(host, { t: 'set', map: 'island' });
  await until(() => host.messages.at(-1).map === 'island');
  assert.equal(host.messages.at(-1).cfg.bots, 11);
  assert.equal(host.messages.at(-1).cfg.teams, 3);
  assert.equal(list()[0].bots, 11);
  const after = await open('rockbots', 'after1', false);
  send(host, { ...pose, k: 2, bt: bots });
  await until(() => latest(after)?.k === 2 && latest(snap)?.k === 2);
  assert.equal(latest(snap).bt.length, 11);
  assert.ok(after.messages.every(m => !m.pr?.bt || m.pr.bt.length <= 11), 'no stale large roster at catch-up');
  send(host, { t: 'set', map: 'rock', bots: 50, sq: 2, teams: 25 });
  await until(() => host.messages.at(-1).map === 'rock');
  assert.equal(host.messages.at(-1).cfg.bots, 50);
  assert.equal(host.messages.at(-1).cfg.teams, 25);
  send(host, { t: 'lead', k: 'snap1' });
  await until(() => snap.messages.at(-1).t === 'host' && snap.messages.at(-1).k === 'snap1');
  send(host, { ...pose, k: 3, bt: bots });
  await until(() => latest(legacy)?.k === 3);
  assert.equal(latest(legacy).bt.length, 0, 'previous host cannot publish bots');
  send(snap, { ...pose, k: 4, bt: bots });
  await until(() => latest(legacy)?.k === 4);
  assert.deepEqual(latest(legacy).bt, bots);
  send(snap, { t: 'set', game: 'ffa' });
  await until(() => host.messages.at(-1).game === 'ffa');
  assert.equal(host.messages.at(-1).map, 'depot');
  assert.equal(host.messages.at(-1).cfg.bots, 11);
});

for (const workers of [0, 2]) test('mixed versions, catch-up, filtering, reconnect and team isolation, workers=' + workers, async t => {
  const { open, list, gateway } = await start(t, workers);
  const [a, b] = await Promise.all([open('Friends', 'user1'), open('friends', 'user2')]);
  const host = a.messages[0].host;
  assert.equal(b.messages[0].host, host);
  const other = await open('other', 'remote');
  if (workers) assert.deepEqual(gateway.stats().map(s => s.connections), [2, 1]);
  const shot = [1, 's', 1, 2, 3, 4], invalid = [2, 'h', 'user2', 5000, 0, 0];
  const state = { ...pose, ev: [shot, invalid] };
  send(a, state);
  await until(() => b.messages.length === 2);
  assert.equal(b.binary, 1);
  assert.deepEqual(b.messages[1].pr.ev, [shot]);
  const c = await open('friends', 'user3');
  const legacy = await open('friends', 'old1', false);
  await until(() => c.messages.length === 2 && legacy.messages.length === 2);
  assert.deepEqual(c.messages[1], legacy.messages[1]);
  assert.deepEqual(c.messages[1].pr.ev, [shot]);
  send(a, { ...state, yw: 9 });
  await until(() => c.messages.length === 3 && legacy.messages.length === 3);
  assert.deepEqual(c.messages[2].pr.ev, []);
  assert.deepEqual(legacy.messages[2].pr.ev, [shot]);
  assert.equal(legacy.binary, 0);
  assert.equal(c.messages[2].pr.yw, 9);
  send(b, { t: 'ping', at: 3 });
  await until(() => b.messages.at(-1).t === 'pong');
  assert.equal(b.messages.at(-1).at, 3);
  assert.equal(a.messages.length, 1);
  assert.equal(other.messages.length, 1);
  const denied = await open('friends', 'user1', true, 'other-key-12345678');
  assert.equal(denied.messages[0].t, 'taken');
  const a2 = await open('friends', 'user1');
  send(a2, { ...pose, sk: 'olive', ev: [[3, 's', 2]] });
  await until(() => c.messages.at(-1).pr?.sk === 'olive');
  assert.equal(c.messages.some(m => m.t === 'bye'), false);
  const leader = host === 'user1' ? a2 : b;
  send(leader, { t: 'lock', on: true });
  await until(() => list().find(r => r.code === 'friends')?.busy);
  send(leader, { t: 'lock', on: false });
  send(leader, { t: 'set', pub: false });
  await until(() => list().length === 1 && list()[0].code === 'other');
  a2.close(); await until(() => c.messages.some(m => m.t === 'bye'));
  const d = await open('friends', 'new1');
  send(d, { ...pose, n: 'new', sk: 'blue' });
  await until(() => c.messages.at(-1).k === 'new1');
  assert.equal(c.messages.at(-1).pr.n, 'new');
});

test('a lost worker frees its reservations, leaves other rooms intact and gets replaced', async t => {
  const { gateway, open, list } = await start(t, 2);
  const a = await open('first', 'peer1');
  const b = await open('second', 'peer2');
  const pid = gateway.stats()[0].pid;
  const closed = once(a, 'close');
  process.kill(pid, 'SIGTERM');
  await closed;
  await until(() => list().length === 1 && list()[0].code === 'second');
  assert.equal(b.readyState, 1);
  await until(() => gateway.stats().length === 2 && gateway.stats().every(s => s.pid !== pid));
  const c = await open('first', 'peer3');
  assert.equal(c.messages[0].host, 'peer3');
  assert.deepEqual(gateway.stats().map(s => s.connections), [1, 1]);
});

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}
test('Chrome joins a real two-worker server, decodes updates and measures round trips', { skip: !chromium }, async t => {
  const { open, url } = await start(t, 2);
  const source = await open('real', 'source');
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.evaluate(async () => {
    const { joinRoom } = await import('/net.js');
    window.rows = [];
    window.room = joinRoom('real', 'browser', 'test-seat-key-123456', {}, {
      onPeer(id, p) { rows.push([id, p]); },
      onHost() {}, onStatus() {}, onRoom() {}, onLeave() {},
    });
  });
  await page.waitForFunction(() => room.diagnostics().rtt !== null);
  send(source, pose);
  send(source, { ...pose, p: [1, 2, 3], ev: [[1, 's', 1]] });
  await page.waitForFunction(() => rows.length >= 2);
  const result = await page.evaluate(() => {
    const metrics = room.diagnostics();
    room.leave();
    return { rows, metrics };
  });
  assert.equal(result.metrics.compact, true);
  assert.ok(result.metrics.rtt >= 0);
  assert.deepEqual(result.rows, [['source', pose], ['source', { ...pose, p: [1, 2, 3], ev: [[1, 's', 1]] }]]);
  assert.deepEqual(errors, []);
});
