// Exercise the real browser connection state machine without network timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { joinRoom } from '../public/net.js';

function harness(t) {
  const sockets = [], states = [], timers = new Map(), rooms = [], leaves = [];
  const originals = ['location','WebSocket','setTimeout','clearTimeout'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis,k)]);
  t.after(() => {
    for (const [k, prev] of originals) {
      if (prev) Object.defineProperty(globalThis, k, prev);
      else delete globalThis[k];
    }
  });
  globalThis.location = new URL('http://localhost/');
  globalThis.WebSocket = class {
    constructor() { sockets.push(this); this.readyState = 0; this.sent = []; this.bufferedAmount = 0; }
    open() { this.readyState = 1; this.onopen?.(); }
    receive(t) { this.onmessage({ data: JSON.stringify({ t }) }); }
    close() { this.readyState = 3; this.onclose(); }
    send(data) { this.sent.push(JSON.parse(data)); }
  };
  globalThis.setTimeout = (fn, ms) => { timers.set(fn, ms); return fn; };
  globalThis.clearTimeout = fn => timers.delete(fn);
  const room = joinRoom('demo', 'test1', crypto.randomUUID(), {}, {
    onPeer() {}, onLeave: id => leaves.push(id), onHost() {}, onRoom: m => rooms.push(m), onStatus: s => states.push(s)
  });
  function retry(max) {
    assert.equal(timers.size, 1);
    const [[fn, delay]] = timers;
    assert.ok(delay >= max * .7 && delay <= max, 'unexpected retry delay ' + delay);
    timers.delete(fn); fn();
  }
  return { sockets, room, states, rooms, timers, retry, leaves };
}

test('wait for room admission before reporting ready and preserve backoff through half-open joins', t => {
  const { sockets, room, states, rooms, retry, timers } = harness(t);
  room.presence({ m: 1 });
  for (const max of [500, 1000, 2000, 4000, 5000, 5000]) {
    const ws = sockets.at(-1);
    ws.open();
    assert.equal(states.at(-1), 'connecting');
    assert.equal(ws.sent.length, 0);
    ws.close(); retry(max);
  }
  const ws = sockets.at(-1);
  ws.open();
  room.presence({ m: 2 });
  ws.receive('room');
  assert.equal(states.at(-1), 'ready');
  assert.deepEqual(ws.sent, [{ m: 2 }]);
  ws.receive('room');
  assert.equal(rooms.length, 2);
  assert.equal(states.filter(s => s === 'ready').length, 1);
  ws.close(); retry(500);
  sockets.at(-1).open();
  sockets.at(-1).close();
  room.leave();
  assert.equal(timers.size, 0);
});

test('a rejected join never becomes playable or retries', t => {
  const { sockets, states, timers } = harness(t);
  const ws = sockets[0];
  ws.open(); ws.receive('busy'); ws.close();
  assert.deepEqual(states, ['connecting', 'busy']);
  assert.equal(timers.size, 0);
});

test('a failed retry cannot replace the disconnected room with an empty peer list', t => {
  const { sockets, leaves, retry, room } = harness(t);
  sockets[0].close();
  assert.deepEqual(leaves, []);
  retry(500);
  sockets[1].open();
  sockets[1].receive('room');
  sockets[1].close();
  assert.deepEqual(leaves, [null]);
  retry(500);
  sockets[2].open();
  sockets[2].close();
  assert.deepEqual(leaves, [null]);
  retry(1000);
  sockets[3].open();
  sockets[3].receive('room');
  sockets[3].close();
  assert.deepEqual(leaves, [null, null]);
  room.leave();
});
