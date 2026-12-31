// Serves the game from ./public and relays presence between players in the same room over /ws.
// Clients own their health and report deaths. Locked BR rooms can order pickups at the relay.
// Accounts, coins and payments live under /api (api.js) and stay off until their env vars are set.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { handleApi } from './api.js';
import { updateRunner } from './wavelead.js';
import { filterPresence } from './hitcheck.js';
import { startFinals, observeFinal, observeBots, leaveFinal, advanceFinal } from './finals.js';
import { startLoot, observeLoot, grantLoot } from './lootrelay.js';

const PORT = process.env.PORT || 3000;
const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
// three.js is served from node_modules at a versioned path (the import map in index.html points at it), so it can be
// cached for good: a new version is a new path. Only its build and examples/jsm folders are reachable.
const THREE_DIR = fileURLToPath(new URL('./node_modules/three/', import.meta.url));
const THREE_VER = JSON.parse(readFileSync(join(THREE_DIR, 'package.json'), 'utf8')).version;
const VENDOR = `/vendor/three@${THREE_VER}/`;
const MAX_PLAYERS = 12;
// flood limits: rooms on the server, sockets from one address, and each socket's messages and bytes a second
// (a game sends about 30 presences a second; the bot host's are the biggest). Over the rate: dropped; far over: closed.
const MAX_ROOMS = +process.env.MAX_ROOMS || 300, PER_IP = +process.env.MAX_PER_IP || 16;
const MSG_RATE = 60, MSG_BURST = 120, BYTE_RATE = 512 * 1024, STRIKES = 200;
const MAPS = ['depot', 'yard', 'dunes', 'frost', 'stack', 'highrise', 'island'];
const GAMES = ['ffa', 'tdm', 'dom', 'br', 'zombies', 'gungame', 'moon', 'snipe', 'fest']; // aim trainer is solo, never a room
const FIXED_MAP = { fest: 'frost' }; // the event plays on its own map
const BR_ONLY = ['island']; // Spud Island is for battle royale only
const fitMap = room => { if (BR_ONLY.includes(room.map) && room.game !== 'br') room.map = MAPS[0]; };
const FIXED_CFG = { fest: { bots: 7, diff: 'hard' } }; // and with its own bots
const DIFFS = ['easy', 'normal', 'hard'];
const int = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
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
    const list = [...rooms].filter(([, r]) => r.pub && r.peers.size).map(([code, r]) => ({ code, map: r.map, game: r.game, players: r.peers.size, max: MAX_PLAYERS, bots: r.cfg.bots, ts: r.cfg.ts, sq: r.cfg.sq, teams: r.cfg.teams, busy: !!r.locked }));
    return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(list));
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

// room code -> { map, game, cfg, pub, peers: Map(player id -> socket) }. Peers keep join order, so the first one is the
// host: the player whose game runs the bots (and hands them on when they leave).
const rooms = new Map();
const perIp = new Map(); // address -> open sockets
// behind a host's proxy every socket comes from the proxy, so use the address it saw (the last x-forwarded-for entry).
// Only then: with no proxy in front, anyone could send that header and dodge the per-address cap. TRUST_PROXY=1 or 0
// says which; unset, it's on for Render (which sets RENDER) and off everywhere else.
const TRUST_PROXY = process.env.TRUST_PROXY ? process.env.TRUST_PROXY === '1' : !!process.env.RENDER;
const addrOf = req => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress || '?';
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

function scheduleFinal(room) {
  const f = room.final;
  if (!f || f.result) return;
  clearTimeout(f.timer);
  const next = advanceFinal(f, Date.now());
  if (f.result) {
    const msg = JSON.stringify(f.result);
    for (const peer of room.peers.values()) if (peer.readyState === 1) peer.send(msg);
  } else if (next !== undefined) {
    f.timer = setTimeout(() => scheduleFinal(room), Math.max(0, next - Date.now()));
  }
}

wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const code = String(q.get('room') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20) || 'brawl';
  const id = q.get('id'), key = q.get('key');
  if (!/^[a-z0-9]{4,16}$/.test(id || '')) { ws.close(1008, 'bad id'); return; }
  // key: the player's secret, never relayed. Ids are public (every presence carries one), so only the matching key
  // can take a seat back, which stops anyone from kicking a player off their seat or playing as them (or as the leader)
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key || '')) { ws.close(1008, 'bad key'); return; }
  const ip = addrOf(req);
  if ((perIp.get(ip) || 0) >= PER_IP) { ws.close(1008, 'too many connections'); return; }
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  ws.once('close', () => { const n = perIp.get(ip) - 1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); });

  // whoever opens a room picks its map and game type; everyone who joins later plays those
  let room = rooms.get(code);
  if (!room && rooms.size >= MAX_ROOMS) { ws.send('{"t":"full"}'); ws.close(); return; } // the server is full, not just this room
  // and its settings: bots (free-for-all count), bot skill, team size and score limit (team deathmatch), and whether
  // the players go on one team against bots or get split evenly; pub: listed in the server browser
  if (!room) rooms.set(code, room = {
    map: MAPS.includes(q.get('map')) ? q.get('map') : MAPS[0], game: GAMES.includes(q.get('game')) ? q.get('game') : GAMES[0],
    cfg: { bots: int(q.get('bots'), 0, 11, 0), diff: DIFFS.includes(q.get('diff')) ? q.get('diff') : 'normal', ts: int(q.get('ts'), 1, 6, 4),
      lim: int(q.get('lim'), 5, 100, 25), side: q.get('side') === 'split' ? 'split' : 'together', sq: int(q.get('sq'), 1, 4, 1), hok: [0, 25, 50].includes(+q.get('hok')) ? +q.get('hok') : 0, fill: q.get('fill') === '0' ? 0 : 1, teams: int(q.get('teams'), 0, 6, 0) }, // sq: battle royale squad size; hok: health back per kill; fill: bots fill the players' squads; teams: how many squads (0: as many as fit)
    pub: q.get('pub') === '1', peers: new Map(),
    locked: false, inMatch: new Set(), seats: new Map(), // locked: a battle royale is on; inMatch: who was here when it started; seats: their squads
    banned: new Set(), // players the leader kicked out
    keys: new Map(), // player id -> their secret key, for everyone seated (and, while locked, everyone in the match)
  });
  if (FIXED_MAP[room.game]) room.map = FIXED_MAP[room.game];
  fitMap(room);
  if (FIXED_CFG[room.game]) Object.assign(room.cfg, FIXED_CFG[room.game]);
  if (room.banned.has(id)) { ws.send('{"t":"kicked"}'); ws.close(); return; } // the leader kicked them: not back in this room
  const peers = room.peers, known = room.keys.get(id);
  if (known !== undefined && known !== key) { ws.send('{"t":"taken"}'); ws.close(); return; } // their id, not their key
  const old = peers.get(id);
  // during a locked match only the players who were in it get back in (a dropped connection, a reload)
  if (room.locked && !old && !room.inMatch.has(id)) { ws.send('{"t":"busy"}'); ws.close(); return; }
  if (old) { ws.team = old.team; old.terminate(); } // same player reconnecting: drop the stale socket, keep the seat
  else if (peers.size >= MAX_PLAYERS) { ws.send('{"t":"full"}'); ws.close(); return; }
  else ws.team = room.locked && room.seats.has(id) ? room.seats.get(id) : pickTeam(room);
  ws.botFinals = q.get('bf') === '1';
  ws.finals = q.get('finals') === '1';
  ws.loot = q.get('loot') === '1';
  ws.historyRefs = q.get('hist') === '1';
  peers.set(id, ws); room.keys.set(id, key);
  if (fitSquads(room)) reseat(room, ws); // the party outgrew its squads: they grow so it stays together
  // The client must see every cached presence before deciding whether a
  // squad is wiped. Count exactly the ordered frames sent after admission.
  const catchup = room.locked && room.game === 'br'
    ? [...peers.values()].filter(peer => peer !== ws && peer.last).length : undefined;
  ws.send(roomMsg(room, ws, catchup));
  if (room.loot && ws.loot) ws.send(JSON.stringify({ t: 'loot', m: room.loot.m, rows: room.loot.rows }));

  // catch the newcomer up on everyone already here
  for (const [k, peer] of peers) if (k !== id && peer.last) ws.send(relay(k, peer.last, peer.team));

  if (room.final?.result) ws.send(JSON.stringify(room.final.result));
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  // token buckets: MSG_RATE messages and BYTE_RATE bytes a second, with some burst; every dropped message is a strike
  let msgs = MSG_BURST, bytes = BYTE_RATE, strikes = 0, at = Date.now();
  ws.on('message', (data, isBinary) => {
    const now = Date.now(), dt = (now - at) / 1000; at = now;
    msgs = Math.min(MSG_BURST, msgs + dt * MSG_RATE); bytes = Math.min(BYTE_RATE, bytes + dt * BYTE_RATE);
    strikes = Math.max(0, strikes - dt * MSG_RATE / 4);
    if (msgs < 1 || bytes < data.length) { if (++strikes > STRIKES) ws.close(1008, 'too many messages'); return; }
    msgs--; bytes -= data.length;
    if (isBinary) return;
    const raw = data.toString();
    let o; try { o = JSON.parse(raw); if (!o || typeof o !== 'object' || Array.isArray(o)) return; } catch { return; }
    if (o.t === 'take') {
      if (!room.loot || !ws.loot || peers.get(id) !== ws || !room.inMatch.has(id)) return;
      const result = grantLoot(room.loot, id, o);
      if (!result) return;
      const msg = JSON.stringify({ t: 'loot', m: room.loot.m, rows: [result.row] });
      if (result.stale) ws.send(msg);
      else for (const peer of peers.values()) if (peer.readyState === 1) peer.send(msg);
      return;
    }
    // the room's leader (its first peer) can change the room's settings and hand the lead to someone else
    if (o.t === 'set' || o.t === 'lead' || o.t === 'lock' || o.t === 'kick') {
      if (peers.keys().next().value !== id) return;
      if (o.t === 'lock') { // the leader started a battle royale (on) or it's over / they're back in the lobby (off)
        if (room.game === 'br' && room.locked && o.on === true) return; // preserve seats and claims through a handoff
        if (room.final && (!room.final.result || o.m !== room.final.m)) return;
        if (room.game === 'br') { room.wave = null; room.nextWaveCheck = 0; }
        clearTimeout(room.final?.timer);
        room.locked = o.on === true;
        room.final = room.locked ? startFinals(room, o.m, now) : undefined;
        if (room.final) {
          const msg = JSON.stringify({ t: 'final', m: o.m, botTeams: room.final.botTeams.length ? room.final.botTeams : undefined });
          for (const peer of peers.values()) if (peer.readyState === 1) peer.send(msg);
          scheduleFinal(room);
        }
        room.loot = room.locked ? startLoot(room, o.m, code) : null;
        if (room.loot) {
          const msg = JSON.stringify({ t: 'loot', m: room.loot.m, rows: [] });
          for (const peer of peers.values()) if (peer.readyState === 1) peer.send(msg);
        }
        room.inMatch = new Set(room.locked ? peers.keys() : []);
        room.seats = new Map(room.locked ? [...peers].map(([k, v]) => [k, v.team]) : []);
        if (!room.locked) for (const k of [...room.keys.keys()]) if (!peers.has(k)) room.keys.delete(k); // match over: forget who left
      } else if (o.t === 'set') {
        if (room.locked) return; // mid battle royale: re-seating would reshuffle the squads of players still in it
        setRoom(room, o); fitSquads(room);
        reseat(room);
      } else if (o.t === 'kick') { // the leader kicks someone out of the room, for as long as the room lasts
        const them = typeof o.k === 'string' && o.k !== id ? peers.get(o.k) : null;
        if (!them) return;
        room.banned.add(o.k); room.inMatch.delete(o.k); room.seats.delete(o.k); room.keys.delete(o.k);
        if (them.readyState === 1) them.send('{"t":"kicked"}');
        them.close();
      } else if (typeof o.k === 'string' && o.k !== id && peers.has(o.k)) {
        const list = [...peers], i = list.findIndex(([k]) => k === o.k), [lead] = list.splice(i, 1);
        peers.clear(); for (const [k, v] of [lead, ...list]) peers.set(k, v);
        room.wave = null;
        const msg = JSON.stringify({ t: 'host', k: o.k });
        for (const peer of peers.values()) if (peer.readyState === 1) peer.send(msg);
      }
      return;
    }
    // throw out hit reports no real game could make (see hitcheck.js); the rest of the presence goes through as sent
    const runner = (room.game === 'dom' || room.game === 'br') && room.wave ? peers.get(room.wave.id) : null;
    const out = filterPresence(o, raw, ws, k => (k === id ? null : peers.get(k)?.pres), runner || peers.values().next().value, now, room.game);
    if ((room.game === 'zombies' || room.game === 'dom') && o.v === 1 && Array.isArray(o.p)) {
      ws.waveFrame = now;
      updateRunner(room, now);
    }
    if (room.loot && ws.loot && peers.get(id) === ws && room.inMatch.has(id)) observeLoot(room.loot, id, o);
    if (room.final && !room.final.result && peers.get(id) === ws && room.inMatch.has(id)) {
      const changed = observeFinal(room.final, id, o);
      const bots = observeBots(room.final, id, room.wave?.id ?? peers.keys().next().value, o);
      if (changed || bots) scheduleFinal(room);
      if (room.final.bots && o.v === 1 && o.m === room.final.m && Array.isArray(o.p)) {
        ws.waveFrame = now;
        updateRunner(room, now);
      }
    }
    ws.last = out;
    // Compare only accepted updates. WebSockets are ordered, and ws.last
    // remains complete even when all existing viewers receive a reference.
    const repeat = repeatHistory(ws, o, room.game);
    let full, short;
    for (const [k, peer] of peers) if (k !== id && peer.readyState === 1) {
      if (repeat && peer.historyRefs) {
        if (!short) {
          try {
            const state = out === raw ? o : JSON.parse(out);
            short = relay(id, JSON.stringify({ ...state, th: undefined }), ws.team, true);
          } catch (e) {
            if (!(e instanceof RangeError)) throw e;
            short = relay(id, out, ws.team);
          }
        }
        peer.send(short);
      } else peer.send(full ??= relay(id, out, ws.team));
    }
  });
  ws.on('close', () => {
    if (peers.get(id) !== ws) return; // replaced by a reconnect
    const wasHost = peers.keys().next().value === id;
    peers.delete(id);
    if (!(room.locked && room.inMatch.has(id))) room.keys.delete(id); // a player from a locked match keeps their key to come back
    if (!peers.size) { clearTimeout(room.final?.timer); rooms.delete(code); return; }
    if (room.final) { leaveFinal(room.final, id, Date.now()); scheduleFinal(room); }
    // A Domination substitute can still be running when the owner leaves.
    // Transfer room controls without moving the simulation to a sleeping peer.
    const successor = peers.keys().next().value;
    if (wasHost) {
      if (room.wave?.id === successor || !peers.has(room.wave?.id) ||
          !(room.game === 'dom' && peers.get(successor).pres?.dh === 1 || room.final?.bots)) room.wave = null;
    } else if (room.wave?.id === id) {
      room.nextWaveCheck = 0;
      if (room.final?.bots) {
        room.wave = null;
        for (const peer of peers.values()) if (peer.readyState === 1) peer.send('{"t":"wave","wave":null}');
      } else updateRunner(room, Date.now());
    }
    const bye = JSON.stringify({ t: 'bye', k: id }), host = JSON.stringify({ t: 'host', k: successor });
    for (const peer of peers.values()) if (peer.readyState === 1) {
      peer.send(bye);
      // Send both roles atomically. Separate updates would briefly demote
      // the simulator and discard its live bots on existing clients.
      if (wasHost) peer.send(room.wave ? roomMsg(room, peer) : host);
    }
  });
});

// what a player is told about the room: its map, game, settings, their seat, and who leads
const roomMsg = (room, ws, catchup) => JSON.stringify({ t: 'room', catchup, finals: room.final?.m, botTeams: room.final?.botTeams, loot: room.loot?.m, wave: room.wave, map: room.map, game: room.game, cfg: room.cfg, pub: room.pub, team: ws.team, host: room.peers.keys().next().value });
// the leader's changes, checked like a new room's
function setRoom(room, o) {
  room.wave = null;
  const c = room.cfg, has = k => o[k] !== undefined && o[k] !== null;
  if (MAPS.includes(o.map)) room.map = o.map;
  if (GAMES.includes(o.game)) room.game = o.game;
  if (FIXED_MAP[room.game]) room.map = FIXED_MAP[room.game];
  fitMap(room);
  if (has('bots')) c.bots = int(o.bots, 0, 11, c.bots);
  if (DIFFS.includes(o.diff)) c.diff = o.diff;
  if (has('ts')) c.ts = int(o.ts, 1, 6, c.ts);
  if (has('lim')) c.lim = int(o.lim, 5, 100, c.lim);
  if (o.side === 'split' || o.side === 'together') c.side = o.side;
  if (has('sq')) c.sq = int(o.sq, 1, 4, c.sq);
  if ([0, 25, 50].includes(o.hok)) c.hok = o.hok;
  if (o.fill === 0 || o.fill === 1) c.fill = o.fill;
  if (has('teams')) c.teams = int(o.teams, 0, 6, c.teams);
  if (FIXED_CFG[room.game]) Object.assign(c, FIXED_CFG[room.game]);
  if (typeof o.pub === 'boolean') room.pub = o.pub;
}
// battle royale: a party of 2 to 4 plays in one squad, so the squads are at least that big (duos can play duos, trios
// or squads, never solos). Bigger parties get split up anyway, so anything goes for them. True if it changed sq.
const minSq = n => (n >= 2 && n <= 4 ? n : 1);
function fitSquads(room) {
  if (room.game !== 'br' || room.locked || room.cfg.sq >= minSq(room.peers.size)) return false;
  room.cfg.sq = minSq(room.peers.size); return true;
}
// seat everyone again and tell them (skip: someone who's about to be told anyway)
function reseat(room, skip) {
  const seated = []; for (const peer of room.peers.values()) { peer.team = pickTeam(room, seated); seated.push(peer); }
  for (const peer of room.peers.values()) if (peer !== skip && peer.readyState === 1) peer.send(roomMsg(room, peer));
}
// team deathmatch seats: 'together' fills the first team with players (bots make up the rest), 'split' evens them out
// battle royale squads: players fill squad 0 first, then squad 1, and so on, sq to a squad (solos: nobody shares)
// seated: the players already placed (all of the room's by default)
function pickTeam(room, seated = [...room.peers.values()]) {
  if (room.game === 'br') {
    const sq = room.cfg.sq || 1, n = new Map(); if (sq <= 1) return 0;
    for (const ws of seated) n.set(ws.team | 0, (n.get(ws.team | 0) || 0) + 1);
    let t = 0; while ((n.get(t) || 0) >= sq) t++;
    return t;
  }
  const n = [0, 0]; for (const ws of seated) n[ws.team | 0]++;
  if (room.cfg.side === 'together') return n[0] < room.cfg.ts ? 0 : n[1] < room.cfg.ts ? 1 : n[0] <= n[1] ? 0 : 1;
  return n[0] <= n[1] ? 0 : 1;
}
function repeatHistory(ws, state, game) {
  const rows = state.th;
  if (game !== 'tdm' || !Array.isArray(rows) || !rows.length || rows.length > 199 ||
      !Number.isSafeInteger(state.m) || !rows.every(r => Array.isArray(r) && r.length === 3 &&
        typeof r[0] === 'string' && Number.isSafeInteger(r[1]) && Number.isSafeInteger(r[2]))) {
    ws.history = undefined;
    return false;
  }
  const history = JSON.stringify(rows);
  const same = ws.history === history && ws.historyMatch === state.m;
  ws.history = history;
  ws.historyMatch = state.m;
  return same;
}

// tm: the seat the server gave them, so a squad never depends on what their own game says
const relay = (k, raw, tm, repeat = false) => `{"t":"p",${repeat ? '"rh":1,' : ''}"k":"${k}","tm":${Number.isInteger(tm) ? tm : -1},"pr":${raw}}`;

// drop sockets that stopped answering (closed laptop, lost wifi)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 10000);

server.listen(PORT, () => console.log(`Spud Brawl on http://localhost:${PORT}`));
