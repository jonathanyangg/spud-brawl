// Local-only load test of the real relay. Run with Node 24, e.g. node tools/relaybench.mjs 10 12 24 10
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { createHistogram, monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';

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
  const child = fork(import.meta.filename, ['server'], {
    silent: true, env: { PORT: String(port), MAX_PER_IP: String(players + 1), TRUST_PROXY: '0' },
  });
  child.stderr.pipe(process.stderr);
  const sockets = [];
  const timeout = setTimeout(() => { child.kill(); throw Error('relay test timed out'); }, (seconds + 30) * 1000);
  try {
    await once(child.stdout, 'data');
    const latency = createHistogram();
    let received = 0, bytes = 0, sent = 0, missed = 0, closed = 0;
    await Promise.all(Array.from({ length: players }, async (_, i) => {
      const q = new URLSearchParams({ id: String(i).padStart(10, '0'), room: 'bench' + Math.floor(i / size),
        key: crypto.randomUUID(), game: 'ffa', bots: 0 });
      const socket = new WebSocket('ws://127.0.0.1:' + port + '/ws?' + q, { perMessageDeflate: false });
      sockets.push(socket);
      socket.on('close', () => closed++);
      const [welcome] = await once(socket, 'message');
      if (JSON.parse(welcome).t !== 'room') throw Error('room admission failed');
      socket.on('message', data => {
        const m = JSON.parse(data);
        if (m.t !== 'p' || m.pr.n[0] !== 'T') return;
        // The synthetic player's name holds the monotonic send timestamp in microseconds.
        latency.record(Math.max(1, Math.floor(performance.now() * 1000) - Number(m.pr.n.slice(1))));
        bytes += data.length;
        received++;
      });
    }));
    const presence = {
      v: 1, n: '', c: '#bca123', m: 1, p: [14.82, 1.25, -22.09], yw: 3.14, pt: -0.25, w: 1,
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
        presence.n = (warm ? 'W' : 'T') + String(Math.floor(now * 1000)).padStart(9, '0');
        sockets[slot++ % players].send(JSON.stringify(presence));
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
    while (received < sent * (size - 1) && performance.now() < deadline) await sleep(10);
    console.log(JSON.stringify({ rooms, size, events, seconds, players, sent, missed, received, expected: sent * (size - 1),
      closed, bytesEach: +(bytes / received).toFixed(1), outMbps: +(8 * bytes / seconds / 1e6).toFixed(2),
      p50ms: latency.percentile(50) / 1000, p95ms: latency.percentile(95) / 1000, p99ms: latency.percentile(99) / 1000, ...stats }));
    if (closed || received !== sent * (size - 1) || missed) process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    for (const socket of sockets) socket.terminate();
    child.kill();
  }
}
