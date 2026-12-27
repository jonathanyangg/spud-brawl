// Serves the game from ./public and relays presence between players in the same room over /ws.
// The server keeps no game logic: clients own their own health and report their own deaths.
// Accounts, coins and payments live under /api (api.js) and stay off until their env vars are set.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachMatches } from './match-gateway.js';
import { handleApi } from './api.js';

const PORT = process.env.PORT || 3000;
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
// three.js is served from node_modules at a versioned path (the import map in index.html points at it), so it can be
// cached for good: a new version is a new path. Only its build and examples/jsm folders are reachable.
const THREE_DIR = fileURLToPath(new URL('./node_modules/three/', import.meta.url));
const THREE_VER = JSON.parse(readFileSync(join(THREE_DIR, 'package.json'), 'utf8')).version;
const VENDOR = `/vendor/three@${THREE_VER}/`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
  '.ktx2': 'image/ktx2', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
// model files carry their version in the name (soldier.v3.glb, or a content hash: soldier.1a2b3c4d.glb), so a changed
// model is a new url and these can be cached for good. Everything else (the code) is checked on every load.
const VERSIONED = /\.(v\d+|[0-9a-f]{8,})\.(glb|gltf|bin|ktx2|png|jpg|webp|woff2|mp3)$/i;
const cacheFor = file => (VERSIONED.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache');

const server = createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) return handleApi(req, res);
  if (req.url === '/rooms') { // the server browser: public rooms with someone in them
    return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(matches.list());
  }
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.startsWith(VENDOR)) {
      const rel = path.slice(VENDOR.length), file = join(THREE_DIR, rel);
      if (!/^(build|examples[\\/]jsm)[\\/]/.test(rel) || !file.startsWith(THREE_DIR)) throw new Error('not served');
      const body = await readFile(file);
      return res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' }).end(body);
    }
    if (path === '/index.html' || path === '/' || path === '\\') { // the import map names the three.js version
      const html = (await readFile(join(PUBLIC, 'index.html'), 'utf8')).replaceAll('/vendor/three@VERSION/', VENDOR);
      return res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }).end(html);
    }
    const file = join(PUBLIC, /[\\/]$/.test(path) ? path + 'index.html' : path); // normalize gives '\' on Windows
    if (!file.startsWith(PUBLIC)) throw new Error('outside public');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': cacheFor(file) }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

const matches = attachMatches(server);
server.listen(PORT, () => console.log(`Spud Brawl on http://localhost:${server.address().port}`));
