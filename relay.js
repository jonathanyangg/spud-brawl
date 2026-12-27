// Room state stays in one process. The gateway manages admission across workers.
import { WebSocketServer } from 'ws';
import { MAPS, mapFor, botCap, maxTeams } from './public/maps.js';
import { filterPresence } from './hitcheck.js';
import { encodeRow, flush, publish, sendBounded } from './snapshots.js';

const MAX_PLAYERS = 12;
const MSG_RATE = 60, MSG_BURST = 120, BYTE_RATE = 512 * 1024, STRIKES = 200;
const GAMES = ['ffa', 'tdm', 'dom', 'br', 'zombies', 'gungame', 'moon', 'snipe', 'fest']; // aim trainer is solo, never a room
const FIXED_MAP = { fest: 'frost' }; // the event plays on its own map
const fitMap = room => { room.map = mapFor(room.game, room.map); };
const FIXED_CFG = { fest: { bots: 7, diff: 'hard' } }; // and with its own bots
const DIFFS = ['easy', 'normal', 'hard'];
const int = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export function createRelay(update) {
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true, path: '/ws', maxPayload: 16 * 1024 });
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
    }
  }, 10000);
  ping.unref();
  return (req, socket, done) => {
    socket.once('close', done);
    wss.handleUpgrade(req, socket, req.head, ws => {
      ws.on('error', () => ws.terminate());
      join(rooms, update, wss, ws, req.code, new URLSearchParams(req.url.slice(4)));
      socket.resume();
    });
  };
}

function join(rooms, update, wss, ws, code, q) {
  const id = q.get('id'), key = q.get('key');
  if (!/^[a-z0-9]{4,16}$/.test(id || '')) { ws.close(1008, 'bad id'); return; }
  // key: the player's secret, never relayed. Ids are public (every presence carries one), so only the matching key
  // can take a seat back, which stops anyone from kicking a player off their seat or playing as them (or as the leader)
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key || '')) { ws.close(1008, 'bad key'); return; }
  // whoever opens a room picks its map and game type; everyone who joins later plays those
  let room = rooms.get(code);
  // and its settings: bots (free-for-all count), bot skill, team size and score limit (team deathmatch), and whether
  // the players go on one team against bots or get split evenly; pub: listed in the server browser
  if (!room) rooms.set(code, room = {
    map: q.get('map') || 'depot', game: GAMES.includes(q.get('game')) ? q.get('game') : GAMES[0],
    cfg: { bots: 0, diff: DIFFS.includes(q.get('diff')) ? q.get('diff') : 'normal', ts: int(q.get('ts'), 1, 6, 4),
      lim: int(q.get('lim'), 5, 100, 25), side: q.get('side') === 'split' ? 'split' : 'together', sq: int(q.get('sq'), 1, 4, 1), hok: [0, 25, 50].includes(+q.get('hok')) ? +q.get('hok') : 0, fill: q.get('fill') === '0' ? 0 : 1, teams: 0 }, // sq: battle royale squad size; hok: health back per kill; fill: bots fill the players' squads; teams: how many squads (0: as many as fit)
    pub: q.get('pub') === '1', peers: new Map(), compactCount: 0,
    locked: false, inMatch: new Set(), seats: new Map(), // locked: a battle royale is on; inMatch: who was here when it started; seats: their squads
    banned: new Set(), // players the leader kicked out
    keys: new Map(), // player id -> their secret key, for everyone seated (and, while locked, everyone in the match)
  });
  function list() {
    update(code, room.pub && room.peers.size ? { code, map: room.map, game: room.game, players: room.peers.size,
      max: MAX_PLAYERS, bots: room.cfg.bots, ts: room.cfg.ts, sq: room.cfg.sq, teams: room.cfg.teams, busy: !!room.locked } : null);
  }
  if (FIXED_MAP[room.game]) room.map = FIXED_MAP[room.game];
  fitMap(room);
  if (!room.peers.size) fitRoster(room, q.get('bots'), q.get('teams'));
  if (FIXED_CFG[room.game]) Object.assign(room.cfg, FIXED_CFG[room.game]);
  if (room.banned.has(id)) { ws.send('{"t":"kicked"}'); ws.close(); return; } // the leader kicked them: not back in this room
  const peers = room.peers, known = room.keys.get(id);
  if (known !== undefined && known !== key) { ws.send('{"t":"taken"}'); ws.close(); return; } // their id, not their key
  const old = peers.get(id);
  // during a locked match only the players who were in it get back in (a dropped connection, a reload)
  if (room.locked && !old && !room.inMatch.has(id)) { ws.send('{"t":"busy"}'); ws.close(); return; }
  if (old) { ws.team = old.team; flush(room); old.terminate(); } // same player reconnecting: drop the stale socket, keep the seat
  else if (peers.size >= MAX_PLAYERS) { ws.send('{"t":"full"}'); ws.close(); return; }
  else ws.team = room.locked && room.seats.has(id) ? room.seats.get(id) : pickTeam(room);
  flush(room); // commit pending rows before catch-up or replacing a slot
  ws.playerId = id;
  ws.compact = q.get('snap') === '1' && process.env.DISABLE_SNAPSHOTS !== '1';
  ws.sentSeq = 0;
  ws.slot = old?.slot ?? 0;
  if (!old) {
    const used = new Set(Array.from(peers.values(), peer => peer.slot));
    while (used.has(ws.slot)) ws.slot++;
  }
  room.compactCount += Number(ws.compact) - Number(!!old?.compact);
  peers.set(id, ws); room.keys.set(id, key);
  if (fitSquads(room)) reseat(room, ws); // the party outgrew its squads: they grow so it stays together
  list();
  ws.send(roomMsg(room, ws));

  // catch the newcomer up on everyone already here
  for (const [k, peer] of peers) if (k !== id && peer.last) {
    try { ws.send(ws.compact ? encodeRow(peer, true) : relay(k, peer.last, peer.team)); }
    catch (e) {
      if (!(e instanceof RangeError)) throw e;
      peer.last = null; peer.terminate();
    }
  }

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
    if (isBinary || peers.get(id) !== ws) return;
    let raw = data.toString();
    let o; try { o = JSON.parse(raw); if (!o || typeof o !== 'object' || Array.isArray(o)) return; } catch { return; }
    if (o.t === 'ping') {
      if (ws.compact && Number.isFinite(o.at)) sendBounded(ws, JSON.stringify({ t: 'pong', at: o.at }));
      return;
    }
    // the room's leader (its first peer) can change the room's settings and hand the lead to someone else
    if (o.t === 'set' || o.t === 'lead' || o.t === 'lock' || o.t === 'kick') {
      if (peers.keys().next().value !== id) return;
      flush(room);
      if (o.t === 'lock') { // the leader started a battle royale (on) or it's over / they're back in the lobby (off)
        room.locked = o.on === true;
        room.inMatch = new Set(room.locked ? peers.keys() : []);
        room.seats = new Map(room.locked ? [...peers].map(([k, v]) => [k, v.team]) : []);
        if (!room.locked) for (const k of [...room.keys.keys()]) if (!peers.has(k)) room.keys.delete(k); // match over: forget who left
        list();
      } else if (o.t === 'set') {
        if (room.locked) return; // mid battle royale: re-seating would reshuffle the squads of players still in it
        setRoom(room, o); fitSquads(room);
        reseat(room);
        list();
      } else if (o.t === 'kick') { // the leader kicks someone out of the room, for as long as the room lasts
        const them = typeof o.k === 'string' && o.k !== id ? peers.get(o.k) : null;
        if (!them) return;
        room.banned.add(o.k); room.inMatch.delete(o.k); room.seats.delete(o.k); room.keys.delete(o.k);
        if (them.readyState === 1) them.send('{"t":"kicked"}');
        them.close();
      } else if (typeof o.k === 'string' && o.k !== id && peers.has(o.k)) {
        const list = [...peers], i = list.findIndex(([k]) => k === o.k), [lead] = list.splice(i, 1);
        peers.clear(); for (const [k, v] of [lead, ...list]) peers.set(k, v);
        const msg = JSON.stringify({ t: 'host', k: o.k });
        for (const peer of peers.values()) sendBounded(peer, msg);
      }
      return;
    }
    // throw out hit reports no real game could make (see hitcheck.js); the rest of the presence goes through as sent
    try {
      const host = peers.values().next().value;
      // Bound the host's roster before hit validation, catch-up and both snapshot formats.
      if (Array.isArray(o.bt)) {
        const cap = ws === host ? botCap(room.map, room.game) : 0;
        if (o.bt.length > cap) { o.bt.length = cap; raw = JSON.stringify(o); }
      }
      const out = filterPresence(o, raw, ws, k => (k === id ? null : peers.get(k)?.pres), host, now, room.game);
      ws.last = out;
      // Avoid the batching delay when the worker can cheaply relay immediately.
      publish(room, ws, out === raw ? o : JSON.parse(out), wss.clients.size > 36);
      if (room.compactCount < peers.size) {
        const msg = relay(id, out, ws.team);
        for (const peer of peers.values()) if (peer !== ws && !peer.compact) sendBounded(peer, msg);
      }
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      ws.close(1009, 'invalid presence');
    }
  });
  ws.on('close', () => {
    if (peers.get(id) !== ws) return; // replaced by a reconnect
    flush(room);
    if (ws.compact) room.compactCount--;
    const wasHost = peers.keys().next().value === id;
    peers.delete(id); list();
    if (!(room.locked && room.inMatch.has(id))) room.keys.delete(id); // a player from a locked match keeps their key to come back
    if (!peers.size) { rooms.delete(code); return; }
    const bye = JSON.stringify({ t: 'bye', k: id }), host = JSON.stringify({ t: 'host', k: peers.keys().next().value });
    for (const peer of peers.values()) { sendBounded(peer, bye); if (wasHost) sendBounded(peer, host); }
  });
}

// what a player is told about the room: its map, game, settings, their seat, and who leads
const roomMsg = (room, ws) => JSON.stringify({ t: 'room', snap: ws.compact ? 1 : undefined, map: room.map, game: room.game, cfg: room.cfg, pub: room.pub, team: ws.team, host: room.peers.keys().next().value });
// Recheck both values even if a packet only changed the map, game or squad size.
// Zero retains its existing meaning of no solo bots or automatic squad count.
function fitRoster({ cfg, game, map }, bots, teams) {
  const cap = botCap(map, game), squads = maxTeams(cfg.sq, map);
  cfg.bots = int(bots, 0, cap, Math.min(cfg.bots, cap));
  cfg.teams = int(teams, 0, squads, Math.min(cfg.teams, squads));
}
// the leader's changes, checked like a new room's
function setRoom(room, o) {
  const oldMap = room.map, oldGame = room.game;
  const c = room.cfg, has = k => o[k] !== undefined && o[k] !== null;
  if (typeof o.map === 'string' && Object.hasOwn(MAPS, o.map)) room.map = o.map;
  if (GAMES.includes(o.game)) room.game = o.game;
  if (FIXED_MAP[room.game]) room.map = FIXED_MAP[room.game];
  fitMap(room);
  if (oldMap !== room.map || oldGame !== room.game) {
    // A joiner should never receive the previous map's bots. Invalidate the
    // compact baseline too, so the next pose includes the complete roster.
    for (const peer of room.peers.values()) if (peer.state?.bt?.length) {
      peer.state.bt = []; peer.pres.bt = [];
      peer.meta = undefined;
      try { peer.last = JSON.stringify(peer.state); }
      catch (e) {
        if (!(e instanceof RangeError)) throw e;
        peer.last = null; peer.terminate();
      }
    }
  }
  if (DIFFS.includes(o.diff)) c.diff = o.diff;
  if (has('ts')) c.ts = int(o.ts, 1, 6, c.ts);
  if (has('lim')) c.lim = int(o.lim, 5, 100, c.lim);
  if (o.side === 'split' || o.side === 'together') c.side = o.side;
  if (has('sq')) c.sq = int(o.sq, 1, 4, c.sq);
  if ([0, 25, 50].includes(o.hok)) c.hok = o.hok;
  if (o.fill === 0 || o.fill === 1) c.fill = o.fill;
  fitRoster(room, o.bots, o.teams);
  if (FIXED_CFG[room.game]) Object.assign(c, FIXED_CFG[room.game]);
  if (typeof o.pub === 'boolean') room.pub = o.pub;
}
// battle royale: a party of 2 to 4 plays in one squad, so the squads are at least that big (duos can play duos, trios
// or squads, never solos). Bigger parties get split up anyway, so anything goes for them. True if it changed sq.
const minSq = n => (n >= 2 && n <= 4 ? n : 1);
function fitSquads(room) {
  if (room.game !== 'br' || room.locked || room.cfg.sq >= minSq(room.peers.size)) return false;
  room.cfg.sq = minSq(room.peers.size); fitRoster(room); return true;
}
// seat everyone again and tell them (skip: someone who's about to be told anyway)
function reseat(room, skip) {
  const seated = []; for (const peer of room.peers.values()) { peer.team = pickTeam(room, seated); seated.push(peer); }
  for (const peer of room.peers.values()) if (peer !== skip) sendBounded(peer, roomMsg(room, peer));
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
// tm: the seat the server gave them, so a squad never depends on what their own game says
const relay = (k, raw, tm) => `{"t":"p","k":"${k}","tm":${Number.isInteger(tm) ? tm : -1},"pr":${raw}}`;
