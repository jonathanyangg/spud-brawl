// Connection to the relay server (server.js). Each player sends one "presence" object
// (position, aim, score, recent events); the server forwards it to everyone else in the room.
// Reconnects on its own if the link drops.
// opts: what a new room is set up with ({ map, game, bots, diff, ts, lim, side, pub }); joining an existing room ignores them
// id is public (everyone in the room sees it); key is secret and only goes to the server, which needs it to give a seat back
export function joinRoom(code, id, key, opts, { onPeer, onLeave, onStatus, onRoom, onHost, onWave, onLoot, onFinal }) {
  let admitted = false, ws = null, mine = null, dead = false, retryT = null, tries = 0;
  const q = new URLSearchParams({ room: code, id, key, hist: 1, loot: 1, finals: 1, bf: 1, ...opts });
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?${q}`;

  function connect() {
    if (dead) return;
    onStatus('connecting');
    ws = new WebSocket(url);
    // Socket-local baselines. The relay always sends a full catch-up on join.
    const histories = new Map();
    ws.onmessage = ({ data }) => {
      if (dead) return;
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      if (m.t === 'p' && m.pr && typeof m.pr === 'object') {
        const p = m.pr;
        if (m.rh === 1) {
          const old = histories.get(m.k);
          if (old && old.match === p.m) p.th = old.rows;
        } else if (Array.isArray(p.th)) histories.set(m.k, { match: p.m, rows: p.th });
        else histories.delete(m.k);
        onPeer(m.k, p, m.tm);
      } else if (m.t === 'bye') { histories.delete(m.k); onLeave(m.k); }
      else if (m.t === 'room') {
        // The WebSocket can open even for a full or locked room. Only the
        // first room message admits us. Later ones are settings updates.
        if (!admitted) {
          admitted = true;
          tries = 0;
          onStatus('ready');
          send();
        }
        onRoom(m);
      }
      else if (m.t === 'final') onFinal?.(m);
      else if (m.t === 'loot') onLoot?.(m);
      else if (m.t === 'wave') onWave?.(m.wave);
      else if (m.t === 'host') onHost(m.k);
      else if (m.t === 'full' || m.t === 'busy' || m.t === 'taken' || m.t === 'kicked') { dead = true; onStatus(m.t); } // busy: a battle royale is under way; taken: our id, someone else's key; kicked: by the leader
    };
    ws.onclose = () => {
      if (dead) return;
      // The relay sends room before peers. A failed handshake has no
      // peers to remove and must not clear the previous recovery snapshot.
      if (admitted) {
        admitted = false;
        onLeave(null);
      }
      onStatus('connecting');
      // Spread out reconnects after a server restart.
      const backoff = Math.min(5000, 500 * 2 ** tries++);
      clearTimeout(retryT);
      retryT = setTimeout(connect, backoff * (0.7 + 0.3 * Math.random()));
    };
  }
  function send() {
    // skip a frame if the socket is backed up; the event ring in the presence carries anything missed
    if (!dead && admitted && mine && ws && ws.readyState === 1 && ws.bufferedAmount < 64000) ws.send(mine);
  }
  connect();
  return {
    presence(pr) { mine = JSON.stringify(pr); send(); },
    // a one-off message for the server itself (the leader's room settings, handing over the lead, kicking someone)
    control(msg) { if (!dead && admitted && ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); },
    leave() { dead = true; clearTimeout(retryT); if (ws) ws.close(); },
  };
}
