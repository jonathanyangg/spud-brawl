// Exercise simultaneous downloads alongside a local relay connection.
// node tools/startburst.mjs [--identity]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { get } from 'node:http';
import WebSocket from 'ws';

const port = 28835;
const server = spawn(process.execPath, ['server.js'], { env: {PORT: String(port)} });
const version = JSON.parse(readFileSync('node_modules/three/package.json')).version;
const paths = ['/', '/style.css', '/vendor/three@' + version + '/build/three.module.js',
  ...readdirSync('public').filter(name => name.endsWith('.js')).map(name => '/' + name)];
const encoding = process.argv.includes('--identity') ? 'identity' : 'gzip';
const tags = new Map();
function download(path, repeat) {
  const headers = { 'accept-encoding': encoding };
  if (repeat) headers['if-none-match'] = tags.get(path);
  return new Promise((resolve, reject) => {
    get({host:'localhost', port, path, headers}, res => {
      let bytes = 0;
      res.on('data', buf => { bytes += buf.length; });
      res.on('error', reject);
      res.on('end', () => resolve({bytes, tag:res.headers.etag, status:res.statusCode}));
    }).on('error', reject);
  });
}

let socket, timer;
try {
  await Promise.race([once(server.stdout,'data'), once(server,'exit').then(() => { throw Error('server'); })]);
  socket = new WebSocket('ws://localhost:' + port + '/ws?room=startburst&id=probe&key=' + randomUUID());
  await once(socket,'open');
  const samples = [];
  socket.on('pong', data => samples.push(performance.now() - Number(data)));
  timer = setInterval(() => socket.ping(String(performance.now())), 5);
  for (const repeat of [false, true]) {
    const start = performance.now();
    const totals = await Promise.all(Array.from({length:6}, async () => {
      let total = 0;
      for (const path of paths) {
        const {bytes, tag, status} = await download(path, repeat);
        assert.equal(status, repeat ? 304 : 200);
        if (tags.has(path)) assert.equal(tag, tags.get(path));
        assert.ok(tag);
        tags.set(path, tag);
        total += bytes;
      }
      return total;
    }));
    assert.equal(new Set(totals).size, 1);
    if (repeat) assert.equal(totals[0], 0);
    console.log(encoding, repeat ? 'repeat' : 'cold', paths.length, 'files x6', totals[0], 'body bytes each', Math.round(performance.now()-start), 'ms');
  }
  assert.equal(socket.readyState, WebSocket.OPEN);
  assert.ok(samples.length);
  samples.sort((a,b) => a-b);
  console.log(samples.length, 'loopback pongs, p95 ms', samples[Math.floor(samples.length*0.95)].toFixed(1));
} finally {
  clearInterval(timer);
  socket?.terminate();
  server.kill();
}
