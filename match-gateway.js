// One admission point per host. Reserve a room before handing off its first
// socket, so concurrent joins always land on the same worker. No frame traffic
// crosses this process boundary after the TCP socket is transferred.
import { fork } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { createRelay } from './relay.js';

const reject = new WebSocketServer({ noServer: true, clientTracking: false });
const workerFile = new URL('./match-worker.js', import.meta.url);

export function attachMatches(server, count = Number(process.env.MATCH_WORKERS || 0)) {
  if (!Number.isInteger(count) || count < 0 || count > 32) throw Error('MATCH_WORKERS must be 0–32');
  const limit = +process.env.MAX_ROOMS || 300, perIp = +process.env.MAX_PER_IP || 16;
  const trustProxy = process.env.TRUST_PROXY ? process.env.TRUST_PROXY === '1' : !!process.env.RENDER;
  const routes = new Map(), addresses = new Map(), workers = new Set();
  let next = 0, stopped = false, cachedList;

  function release(worker, ticket) {
    const admission = worker.pending.get(ticket);
    if (!admission) return;
    worker.pending.delete(ticket);
    admission.socket?.destroy();
    const { code, ip } = admission, n = addresses.get(ip) - 1;
    if (n) addresses.set(ip, n); else addresses.delete(ip);
    if (--routes.get(code).size === 0) { routes.delete(code); cachedList = null; }
  }

  function spawn() {
    if (stopped) return;
    const worker = { pending: new Map() };
    workers.add(worker);
    function update(code, entry) {
      const route = routes.get(code);
      if (route?.worker !== worker) return;
      route.entry = entry;
      cachedList = null;
    }
    if (!count) {
      const accept = createRelay(update);
      worker.forward = (msg, socket) => accept(msg, socket, () => release(worker, msg.ticket));
      return;
    }
    function retire() {
      if (!workers.delete(worker)) return;
      for (const ticket of worker.pending.keys()) release(worker, ticket);
      if (!stopped) setTimeout(spawn, 1000).unref();
    }
    let child;
    try {
      // Relay workers need no Stripe, database, or hosting credentials.
      child = fork(workerFile, [], { execArgv: [], serialization: 'advanced',
        env: { DISABLE_SNAPSHOTS: process.env.DISABLE_SNAPSHOTS || '0' } });
    } catch (err) {
      console.error('match worker', err.code);
      return retire();
    }
    worker.child = child;
    child.on('message', msg => {
      if (msg.type === 'close') release(worker, msg.ticket);
      if (msg.type === 'list') update(msg.code, msg.entry);
    });
    child.on('error', err => {
      console.error('match worker', err.code);
      if (!child.pid) retire();
    });
    child.once('exit', retire);
    child.once('close', retire);
    worker.forward = (msg, socket) => {
      socket.pause();
      // IPC can queue sockets and drop their callbacks when a worker dies.
      const admission = worker.pending.get(msg.ticket);
      admission.socket = socket;
      try {
        child.send(msg, socket, err => {
          if (err) release(worker, msg.ticket);
          else admission.socket = null;
        });
      } catch {
        release(worker, msg.ticket);
      }
    };
  }
  for (let i = 0; i < Math.max(1, count); i++) spawn();

  function upgrade(req, socket, head) {
    socket.on('error', () => socket.destroy());
    // Parse as a path only, even when a client sends a double leading slash.
    if (req.url.split('?')[0] !== '/ws') return socket.destroy();
    const q = new URLSearchParams(req.url.slice(4));
    const code = (q.get('room') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || 'brawl';
    const ip = (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || socket.remoteAddress || '?';
    let route = routes.get(code);
    if ((addresses.get(ip) || 0) >= perIp)
      return reject.handleUpgrade(req, socket, head, ws => ws.close(1008, 'too many connections'));
    if (!route && routes.size >= limit)
      return reject.handleUpgrade(req, socket, head, ws => { ws.send('{"t":"full"}'); ws.close(); });
    if (!route) {
      let worker;
      for (const candidate of workers) {
        if (candidate.child && !candidate.child.connected) continue;
        if (!worker || candidate.pending.size < worker.pending.size) worker = candidate;
      }
      if (!worker) return socket.destroy();
      route = { worker, size: 0 };
      routes.set(code, route);
    }
    const { worker } = route;
    if (worker.child && !worker.child.connected) return socket.destroy();
    route.size++;
    addresses.set(ip, (addresses.get(ip) || 0) + 1);
    const ticket = ++next;
    worker.pending.set(ticket, { ip, code });
    const headers = {};
    for (const name of ['upgrade', 'sec-websocket-key', 'sec-websocket-version', 'sec-websocket-protocol'])
      headers[name] = req.headers[name];
    worker.forward({ ticket, code, method: req.method, headers, url: req.url, head }, socket);
  }
  server.on('upgrade', upgrade);
  server.once('close', () => {
    stopped = true;
    for (const worker of workers) worker.child?.kill();
  });
  return {
    list: () => cachedList ??= JSON.stringify(Array.from(routes.values(), r => r.entry).filter(Boolean)),
    stats: () => Array.from(workers, worker => ({ pid: worker.child?.pid, connections: worker.pending.size })),
  };
}
