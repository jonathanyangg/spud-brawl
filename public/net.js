// Connection to the relay server (server.js). Each player sends one "presence" object
// (position, aim, score, recent events); the server forwards it to everyone else in the room.
// Reconnects on its own if the link drops.
// opts: what a new room is set up with ({ map, game, bots, diff, ts, lim, side, pub }); joining an existing room ignores them
// id is public (everyone in the room sees it); key is secret and only goes to the server, which needs it to give a seat back
import { snapshotReader } from './snapshot.js';

export function joinRoom(code, id, key, opts, { onPeer, onLeave, onStatus, onRoom, onHost }) {
  let ws = null, mine = null, dead = false, retryT = null, tries = 0;
  let bytes = 0, frames = 0, measuredAt = 0, probeAt = 0;
  const stats = { rtt: null, kbps: 0, packets: 0, compact: false };
  const q = new URLSearchParams({ room: code, id, key, ...opts, snap: 1 });
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?${q}`;

  function connect() {
    if (dead) return;
    onStatus('connecting');
    bytes = frames = probeAt = 0;
    stats.compact = false; stats.rtt = null; stats.kbps = stats.packets = 0;
    measuredAt = performance.now();
    ws = new WebSocket(url);
    const read = snapshotReader(onPeer);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { onStatus('ready'); send(); };
    ws.onmessage = ({ data }) => {
      if (dead) return;
      bytes += typeof data === 'string' ? data.length : data.byteLength;
      frames++;
      if (data instanceof ArrayBuffer) {
        read(new Uint8Array(data));
        return;
      }
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      if (m.t === 'pong') {
        if (m.at === probeAt) stats.rtt = Math.round(performance.now() - probeAt);
        return;
      }
      if (m.t === 'p' && m.pr && typeof m.pr === 'object') onPeer(m.k, m.pr, m.tm);
      else if (m.t === 'bye') onLeave(m.k);
      else if (m.t === 'room') { tries = 0; stats.compact = m.snap === 1; onRoom(m); } // what the room is playing: map, game, cfg, my team, and who the host is
      else if (m.t === 'host') onHost(m.k);
      else if (m.t === 'full' || m.t === 'busy' || m.t === 'taken' || m.t === 'kicked') { dead = true; onStatus(m.t); } // busy: a battle royale is under way; taken: our id, someone else's key; kicked: by the leader
    };
    ws.onclose = () => {
      if (dead) return;
      onLeave(null); // everyone; they come back from the server's snapshot on reconnect
      onStatus('connecting');
      clearTimeout(retryT); retryT = setTimeout(connect, Math.min(5000, 500 * 2 ** tries++) * (0.7 + 0.3 * Math.random()));
    };
  }
  function send() {
    // skip a frame if the socket is backed up; the event ring in the presence carries anything missed
    if (mine && ws && ws.readyState === 1 && ws.bufferedAmount < 64000) ws.send(mine);
  }
  connect();
  return {
    diagnostics() {
      const now = performance.now(), elapsed = now - measuredAt;
      if (elapsed >= 1000) {
        stats.kbps = Math.round(bytes * 8 / elapsed);
        stats.packets = Math.round(frames * 1000 / elapsed);
        bytes = frames = 0; measuredAt = now;
      }
      if (stats.compact && ws?.readyState === 1 && (!probeAt || now - probeAt > 2000)) {
        stats.rtt = null; probeAt = now;
        ws.send(JSON.stringify({ t: 'ping', at: now }));
      }
      return stats;
    },
    presence(pr) { mine = JSON.stringify(pr); send(); },
    // a one-off message for the server itself (the leader's room settings, handing over the lead, kicking someone)
    control(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); },
    leave() { dead = true; clearTimeout(retryT); if (ws) ws.close(); },
  };
}
