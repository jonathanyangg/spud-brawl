// Local-only load test of the real relay. Run with Node 24, e.g. node tools/relaybench.mjs 10 12 24 10
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createHistogram, monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { snapshotReader } from '../public/snapshot.js';

if (process.argv[2] === 'server') {
  const delay = monitorEventLoopDelay({ resolution: 5 });
  delay.enable();
  let cpu, start;
  process.on('message', m => {
    if (m === 'start') {
      delay.reset(); cpu = process.cpuUsage(); start = performance.now();
      process.send('ok');
    } else {
      const used = process.cpuUsage(cpu);
      process.send({
        cpuPct: Math.round((used.user + used.system) / (10 * (performance.now() - start))),
        loopP99ms: +(delay.percentile(99) / 1e6).toFixed(2),
        rssMiB: Math.round(process.memoryUsage().rss / 1048576),
      });
    }
  });
  process.on('disconnect', () => process.exit());
  await import('../server.js');
} else {
  const [rooms = 10, size = 12, events = 24, seconds = 10] = process.argv.slice(2).map(Number);
  if (![rooms, size, events, seconds].every(Number.isInteger) || rooms < 1 || rooms > 50 ||
      size < 2 || size > 12 || events < 0 || events > 24 || seconds < 1 || seconds > 120)
    throw Error('Use 1–50 rooms, 2–12 players, 0–24 events and 1–120 seconds');
  const portProbe = createServer().listen(0);
  await once(portProbe, 'listening');
  const port = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  const players = rooms * size;
  const compact = process.env.SNAP === '1', shots = Number(process.env.SHOTS_PER_SEC || 0);
  if (!Number.isInteger(shots) || shots < 0 || shots > 30 || (shots && !events))
    throw Error('Use 0–30 shots/s with a nonempty event ring');
  const times = Array.from({ length: players }, () => [0]);
  const shotTimes = Array.from({ length: players }, () => []);
  const child = fork(import.meta.filename, ['server'], {
    silent: true, env: { PORT: String(port), MAX_PER_IP: String(players + 1), TRUST_PROXY: '0' },
  });
  child.stderr.pipe(process.stderr);
  const sockets = [];
  const timeout = setTimeout(() => { child.kill(); throw Error('relay test timed out'); }, (seconds + 30) * 1000);
  try {
    await once(child.stdout, 'data');
    const latency = createHistogram(), shotLatency = createHistogram();
    let packets = 0, shotsSent = 0, shotsReceived = 0, received = 0, bytes = 0, sent = 0, missed = 0, closed = 0;
    await Promise.all(Array.from({ length: players }, async (_, i) => {
      const q = new URLSearchParams({ id: String(i).padStart(10, '0'), room: 'bench' + Math.floor(i / size),
        key: crypto.randomUUID(), game: 'ffa', bots: 0 });
      if (compact) q.set('snap', '1');
      const socket = new WebSocket('ws://127.0.0.1:' + port + '/ws?' + q, { perMessageDeflate: false });
      sockets.push(socket);
      socket.on('close', () => closed++);
      const [welcome] = await once(socket, 'message');
      if (JSON.parse(welcome).t !== 'room') throw Error('room admission failed');
      const recent = new Map();
      let measured;
      function observe(id, pr) {
        // Use x in centimetres as an index into the sender's timestamp list.
        // Changing the name every frame would invalidate the metadata cache.
        if (pr.p[0] === 0) return;
        measured = true;
        const sentAt = times[Number(id)][Math.round(pr.p[0] * 100)];
        latency.record(Math.max(1, Math.floor((performance.now() - sentAt) * 1000)));
        received++;
        if (shots) {
          let last = recent.get(id) ?? (99 + events);
          for (const [seq] of pr.ev) if (seq > last) {
            const issued = shotTimes[Number(id)][seq - 100 - events];
            shotLatency.record(Math.max(1, Math.floor((performance.now() - issued) * 1000)));
            shotsReceived++; last = seq;
          }
          recent.set(id, last);
        }
      }
      const read = snapshotReader(observe);
      socket.on('message', (data, binary) => {
        measured = false;
        if (binary) read(data);
        else {
          const m = JSON.parse(data);
          if (m.t === 'p') observe(m.k, m.pr);
        }
        if (measured) { bytes += data.length; packets++; }
      });
    }));
    const presence = {
      v: 1, n: 'Player0001', c: '#bca123', m: 1, p: [14.82, 1.25, -22.09], yw: 3.14, pt: -0.25, w: 1,
      a: 1, dd: 0, hp: 100, k: 3, d: 1,
      ev: Array.from({ length: events }, (_, i) => [100 + i, 's', 1, 11.83, 2.21, -10.45]),
      cr: 0, sl: 0, tm: 0, dr: 0, sk: 'olive', cm: 'factory', lv: 10, su: 0, lb: 0, rd: 1, ov: 0,
    };
    // Phase players across each 33 ms interval. Count skipped slots instead of generating catch-up bursts.
    async function run(warm, duration) {
      const start = performance.now(), interval = 1000 / (players * 30);
      let slot = 0;
      while (slot < duration * players * 30) {
        const due = start + slot * interval, now = performance.now();
        if (now < due) { await sleep(Math.max(1, due - now)); continue; }
        if (now - due > 1000 / 30) { if (!warm) missed++; slot++; continue; }
        const index = slot++ % players;
        const history = times[index];
        presence.p[0] = warm ? 0 : history.length / 100;
        if (!warm) {
          if (shots) {
            const count = Math.floor(history.length * shots / 30);
            if (count > shotTimes[index].length) { shotTimes[index].push(now); shotsSent++; }
            for (let i = 0; i < events; i++) presence.ev[i][0] = 100 + count + i;
          }
          history.push(now);
        }
        sockets[index].send(JSON.stringify(presence));
        if (!warm) sent++;
      }
      await sleep(Math.max(0, start + duration * 1000 - performance.now()));
    }
    await run(true, 2);
    child.send('start'); await once(child, 'message');
    await run(false, seconds);
    child.send('stop');
    const [stats] = await once(child, 'message');
    const deadline = performance.now() + 3000;
    while (received < sent * (size - 1) && performance.now() < deadline) {
      const n = received;
      await sleep(100);
      if (compact && received === n) break; // obsolete poses can be coalesced
    }
    console.log(JSON.stringify({ compact, rooms, size, events, seconds, players, sent, missed, packets, shots, shotsSent, shotsReceived, received, expected: sent * (size - 1),
      closed, shotP95ms: shotsReceived ? shotLatency.percentile(95) / 1000 : null, bytesEach: +(bytes / received).toFixed(1), outMbps: +(8 * bytes / seconds / 1e6).toFixed(2),
      p50ms: latency.percentile(50) / 1000, p95ms: latency.percentile(95) / 1000, p99ms: latency.percentile(99) / 1000, ...stats }));
    if (closed || received !== sent * (size - 1) || shotsReceived !== shotsSent * (size - 1) || missed) process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    for (const socket of sockets) socket.terminate();
    child.kill();
  }
}
