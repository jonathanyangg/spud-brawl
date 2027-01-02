// --credit checks a remote camo unlock and staggered replay. Add --miss
// to lose the first kill confirmation during a real socket reconnect.
// Add --retry to interrupt recovery before admission and before the first peer.
// --partial drops again after one of two other players has returned.
// Two clients by default, three for --late, --pair or --dom --succession. Use --jitter with
// --late or --dom --stall to vary delivery delay without reordering frames.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const map = process.argv.includes('--stack') ? 'stack' : process.argv.includes('--dunes') ? 'dunes' : 'depot';
  const clearance = process.argv.includes('--clearance');
  const combat = clearance || process.argv.includes('--combat');
  const mode = clearance && process.argv.includes('--ffa') ? 'ffa' : combat || process.argv.includes('--dom') ? 'dom' : 'tdm';
  const mixed = process.argv.includes('--mixed');
  const views = mixed && process.argv.includes('--views');
  const recoverRig = views && process.argv.includes('--recover-rig');
  let previews = 0, details = 0;
  let releaseRig;
  const rigReady = new Promise(resolve => { releaseRig = resolve; });
  const double = mixed && process.argv.includes('--double');
  const touchSight = process.argv.includes('--visibility') && process.argv.includes('--touch');
  const port = touchSight ? 28797 : 28798;
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  let browser;
  try {
    await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Local relay unavailable'); })]);
    browser = await chromium.launch();
    const errors = [], clients = [];
    const wait = (pg, fn, arg) => pg.waitForFunction(fn, arg, { polling: 80, timeout: 30000 }).catch(e => { throw Error(fn.toString() + " " + e.message); });
    if (process.argv.includes('--invite') || process.argv.includes('--crowd')) {
      await require('./invitecheck.cjs')(browser, port, wait);
      return;
    }
    async function connect(peer) {
      const page = await browser.newPage(touchSight && peer === 'driver02'
        ? { isMobile:true, hasTouch:true, viewport:{width:844,height:390} }
        : (combat && peer === 'driver02') || (double && peer === 'driver01')
        ? { isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 } }
        : { viewport: { width: 640, height: 360 } });
      page.on('pageerror', e => errors.push(e.name));
      page.on('console', msg => {
        if (msg.type() === 'error' && msg.text().includes('Shader Error')) errors.push('Shader Error');
      });
      await page.addInitScript(({ jitter, retry, quality, map }) => {
        localStorage.spudbrawl = JSON.stringify({ quality, map, game: 'tdm' });
        window.requestAnimationFrame = () => 0;
        window.WebSocket = class extends WebSocket {
          constructor(url) { super(url); window.dropRelay = () => this.close(); }
          set onmessage(fn) {
            const receive = e => {
              if (this.readyState !== 1) return;
              const msg = JSON.parse(e.data);
              if (window.skipRound && msg.pr?.m === window.skipRound) {
                window.skipRound = null;
                return;
              }
              if (window.partialRetries > 0 && msg.k === 'driver02' && msg.t === 'p') {
                window.returned.push([...qa.net.remotes.keys()]);
                window.partialRetries--;
                this.close();
                return;
              }
              if (window.breakAt?.[0] === msg.t) {
                window.breakAt.shift();
                this.close();
                return;
              }
              if ((window.missDeath || window.missBot) && msg.pr?.ev?.some(a =>
                a[1] === (window.missBot ? 'bx' : 'x') && a[0] > (window.missedSeq || 0))) {
                window.missedSeq = msg.pr.ev.at(-1)[0];
                if (window.partial) window.partialRetries = 2;
                if (retry) window.breakAt = ['room', 'p'];
                window.missBot = false;
                window.missDeath = false;
                this.close();
                return;
              }
              fn(e);
            };
            if (!jitter) { super.onmessage = receive; return; }
            // Timer callbacks can run out of order under load. WebSocket frames cannot.
            const queue = [];
            let i = 0, due = 0;
            super.onmessage = e => {
              const now = performance.now();
              due = Math.max(due + 2, now + [150, 20, 90, 40][i++ % 4]);
              const frame = { e, ready: false };
              queue.push(frame);
              setTimeout(() => {
                frame.ready = true;
                while (queue[0]?.ready && this.readyState === 1) {
                  const next = queue.shift().e;
                  if (JSON.parse(next.data).rh === 1) window.refs = (window.refs || 0) + 1;
                  receive(next);
                }
              }, Math.ceil(due - now));
            };
          }
        };
      }, { map, quality: process.argv.includes('--high') ? 'high' : 'low', jitter: process.argv.includes('--jitter'), retry: process.argv.includes('--retry') });
      // Observe the receiver's sample choices without replacing audio playback.
      if (process.argv.includes('--turn')) await page.route('**/samples.js', async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace('export function play(', 'function recordedPlay(') + `
          export function play(name, opts) {
            if (opts?.from?.remote) window.qa?.sounds?.push(name);
            return recordedPlay(name,opts);
          }`;
        await route.fulfill({ response, body });
      });
      if (recoverRig && peer === 'driver02') await page.addInitScript(() => {
        Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
      });
      if (views && peer === 'driver02') await page.route('**/models/{soldier,operator}.v1.glb', async route => {
        if (recoverRig) {
          const preview = route.request().url().endsWith('operator.v1.glb');
          if (!preview) { details++; return route.abort(); }
          if (++previews === 1) return route.abort();
        }
        if (process.argv.includes('--no-rig')) return route.abort();
        await rigReady;
        await route.continue().catch(() => {});
      });
      if (views || ['--blast','--stride','--stairs'].some(flag => process.argv.includes(flag))) await page.route('**/game.js', async route => {
        const response = await route.fetch();
        const body = await response.text() + '\nexport { renderer, detonate, updateParts, packParts, updateView };';
        await route.fulfill({ response, body });
      });
      if (mixed && peer === 'driver01') await page.addInitScript(start => {
        localStorage.setItem('spudbrawl-progress',JSON.stringify({wk:[9,start]}));
        localStorage.setItem('spudbrawl-track-guest',JSON.stringify({wi:0,camo:'woodland'}));
      }, double ? 8 : 0);
      await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
      await page.evaluate(async ({ id, mode, combat, map }) => {
        const { net, settings, player } = __spud;
        const game = await import('/game.js'), sync = await import('/netsync.js'), cod = await import('/modes/cod.js');
        let clock = performance.now() + 500;
        net.myPeer = id;
        window.qa = { net, game, sync, cod, player, other: () => net.remotes.values().next().value,
          frame: (draw = false) => game.tick(clock += 1000/60, draw),
          draw: () => game.tick(clock += 50, true),
          send: () => sync.netSend(true), advance: n => { for (let i = 0; i < n; i++) game.tick(clock += 50, false); } };
        document.querySelector('#nameIn').value = combat && id === 'driver01' ? 'WWWWWWWWWWWWWW01' : id;
        Object.assign(settings, { mode: 'online', room: 'teamqa', game: mode, map, bots: 0, ts: 1, lim: 20, side: 'split', pub: false });
        __spud.startGame();
      }, { id: peer, mode, combat, map });
      await wait(page, () => qa.net.status === 'ready');
      clients.push(page);
      return page;
    }
    await connect('driver01');
    if (process.argv.includes('--team-invite')) {
      await require('./teaminvite.cjs')({host:clients[0],connect,wait,mode});
      assert.deepEqual(errors, []);
      return;
    }
    await connect('driver02');
    const both = fn => Promise.all(clients.map(fn)), [host, guest] = clients;
    await both(pg => wait(pg, id => qa.net.remotes.size === 1 && qa.net.map === id, map));
    await both(pg => pg.evaluate(() => { qa.net.ready = true; qa.send(); __spud.renderLobbyUI(); }));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing' && qa.other().alive;
    }));
    if (process.argv.includes('--spawnwalk')) {
      await require('./spawnwalk.cjs')(host, guest, wait, map);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--blast')) {
      await require('./blast.cjs')(host, guest);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--turn')) {
      await require('./turn.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--reentry')) {
      await require('./reentry.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--firepose')) {
      await require('./firepose.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--stairs')) {
      await require('./staircheck.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--stride')) {
      await require('./distantstride.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--visibility')) {
      await require('./visibility.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    if (combat) {
      await require(clearance ? './clearance.cjs' : './combatcheck.cjs')(host, guest, wait);
      assert.deepEqual(errors, []);
      return;
    }
    const scores = pg => pg.evaluate(() => qa.game.teamScore());
    const reconnect = async (pg, other) => {
      await pg.evaluate(() => dropRelay());
      await wait(other, () => qa.net.remotes.size === 0);
      const during = await scores(other);
      await both(p => wait(p, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
      await both(p => p.evaluate(() => qa.send()));
      return during;
    };
    if (mixed) {
      await require('./mixedcamo.cjs')({host,guest,both,wait,reconnect,double,views,releaseRig});
      if (recoverRig) assert.deepEqual([previews,details],[2,1]);
      assert.deepEqual(errors,[]);
      return;
    }
    if (process.argv.includes('--inventory')) {
      await require('./inventorycheck.cjs')(host, guest, reconnect);
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--partial')) {
      const shooter = await connect('driver03');
      const m = await host.evaluate(() => qa.net.m);
      await shooter.evaluate(m => { if (__spud.state === 'lobby') qa.game.beginMatch(m, false); }, m);
      await both(pg => pg.evaluate(() => qa.send()));
      await both(pg => wait(pg, () => qa.net.remotes.size === 2 && __spud.state === 'playing'));
      const stats = () => shooter.evaluate(() => [qa.player.kills, __spud.prog.wk[2], __spud.prog.wh[2]]);
      const start = await stats();
      const checkScores = async () => {
        await shooter.evaluate(() => qa.send());
        for (const pg of [host, guest]) await wait(pg, () => qa.net.remotes.get('driver03')?.kills === 1);
        await host.evaluate(() => qa.send());
        await both(pg => wait(pg, () => qa.game.teamScore()[0] === 1));
        for (const pg of clients) assert.deepEqual(await scores(pg), [1, 0]);
      };
      const shoot = async () => {
        await guest.evaluate(() => {
          if (!qa.player.alive) qa.game.respawn(qa.player);
          qa.player.protectUntil = 0;
          qa.player.armor = 0;
          qa.send();
        });
        await wait(shooter, () => qa.net.remotes.get('driver02')?.alive);
        await shooter.evaluate(() => {
          window.partial = window.missDeath = true;
          window.returned = [];
          qa.sync.netEvent('h', 'driver02', 150, 1, 2);
        });
        await wait(shooter, () => window.returned.length === 2 && qa.net.remotes.size === 0);
        assert.deepEqual(await shooter.evaluate(() => window.returned), [['driver01'], ['driver01']]);
      };
      const back = async () => {
        await wait(shooter, () => qa.net.status === 'ready' && qa.net.remotes.get('driver02')?.dead);
        await both(pg => wait(pg, () => qa.net.remotes.size === 2));
      };
      await shoot();
      await back();
      const earned = start.map(n => n + 1);
      assert.deepEqual(await stats(), earned, 'recover the missing peer exactly once');
      await checkScores();
      await guest.evaluate(() => { qa.send(); qa.send(); });
      await shooter.evaluate(() => dropRelay());
      await wait(host, () => !qa.net.remotes.has('driver03'));
      await back();
      assert.deepEqual(await stats(), earned, 'repeated history cannot award a second kill');
      await checkScores();
      await shoot();
      await shooter.evaluate(() => { qa.sync.leaveRoom(); qa.sync.startOnline('teamqa'); });
      await back();
      assert.deepEqual(await stats(), earned, 'voluntary leave discards interrupted credit');
      await shoot();
      await shooter.evaluate(() => qa.sync.setMatch(qa.net.m + 1));
      await back();
      assert.deepEqual(await stats(), earned, 'previous match cannot pay a new round');
      assert.deepEqual(errors, []);
      console.log('Partial recovery, duplicate history, voluntary leave and stale match passed');
      return;
    }
    if (process.argv.includes('--bot-credit')) {
      // The host runs the bot. Lose the lethal hit confirmation and let
      // the same bot respawn while the shooter is disconnected.
      const bid = await host.evaluate(async () => {
        const { makeBot } = await import('/bots.js');
        const b = makeBot(qa.player.team, 'normal');
        b.protectUntil = 0; b.armor = 0;
        qa.send();
        return 'b' + b.bid;
      });
      await wait(guest, id => qa.net.bots.get(id)?.alive, bid);
      await guest.evaluate(id => {
        __spud.prog.xp = 900; __spud.prog.wk[2] = 9;
        window.missBot = true;
        qa.sync.netEvent('h', id, 150, 1, 2);
      }, bid);
      await wait(host, () => qa.net.remotes.size === 0);
      await host.evaluate(async id => {
        const b = (await import('/bots.js')).myBot(id);
        qa.game.respawn(b); b.protectUntil = 0; b.armor = 0;
        qa.send();
      }, bid);
      await wait(guest, id => qa.net.status === 'ready' && qa.net.bots.get(id)?.deaths === 1 &&
        qa.net.bots.get(id).alive, bid);
      if (process.argv.includes('--retry')) assert.deepEqual(await guest.evaluate(() => window.breakAt), []);
      const stats = () => guest.evaluate(() => [qa.player.kills, __spud.prog.wk[2], __spud.prog.wh[2]]);
      assert.deepEqual(await stats(), [1, 10, 1], 'recover one bot kill without killing its respawn');
      await reconnect(guest, host);
      assert.deepEqual(await stats(), [1, 10, 1]);
      await guest.evaluate(() => { qa.player.kills = qa.game.scoreLimit() - 1; qa.send(); });
      await wait(host, () => qa.other().kills === qa.game.scoreLimit() - 1);
      await guest.evaluate(id => {
        window.missBot = true;
        qa.sync.netEvent('h', id, 150, 1, 2);
      }, bid);
      await wait(host, () => qa.net.remotes.size === 0);
      await both(pg => wait(pg, () => __spud.state === 'over' && qa.net.status === 'ready'));
      assert.deepEqual(await stats(), [20, 11, 2]);
      assert.deepEqual(await both(pg => pg.evaluate(() => [__spud.prog.matches, __spud.prog.wins])), [[1, 0], [1, 1]]);
      assert.deepEqual(errors, []);
      console.log('Respawned bot, repeated reconnect and missed final team point passed');
      return;
    }
    if (process.argv.includes('--credit')) {
      assert.equal(mode, 'tdm');
      const stats = pg => pg.evaluate(() => {
        const { xp, wk, wh, camo, matches } = __spud.prog;
        return [xp, wk[2], wh[2], camo[2], matches];
      });
      await host.evaluate(() => {
        const p = __spud.prog;
        p.xp = 40000; p.wk[2] = 149; p.wh[2] = 24;
      });
      const shoot = async () => {
        await guest.evaluate(() => { qa.player.protectUntil = 0; qa.player.armor = 0; qa.send(); });
        await host.evaluate(() => qa.sync.netEvent('h', qa.other().peer, 150, 1, 2));
      };
      if (process.argv.includes('--miss')) {
        // Drop the shooter's socket immediately before the first death
        // confirmation. The victim still has it in their event history.
        await host.evaluate(() => { window.missDeath = true; });
        await shoot();
        await wait(guest, () => qa.net.remotes.size === 0);
        await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
        await guest.evaluate(() => qa.send());
        await wait(host, () => qa.other().dead);
        if (process.argv.includes('--retry')) assert.deepEqual(await host.evaluate(() => window.breakAt), []);
        assert.equal(await host.evaluate(() => qa.player.kills), 1, 'missed confirmation recovered');
      } else await shoot();
      await wait(host, () => qa.player.kills === 1);
      const earned = await stats(host);
      assert.deepEqual(earned.slice(1), [150, 25, 'factory', 0]);
      await guest.evaluate(() => { qa.send(); qa.send(); });
      await reconnect(host, guest);
      assert.deepEqual(await stats(host), earned, 'repeated snapshots and reconnect');
      assert.deepEqual(await stats(guest), [0, 0, 0, 'factory', 0]);
      // Arrange the last point, then send a real second hit via the relay.
      await guest.evaluate(() => { qa.game.respawn(qa.player); qa.send(); });
      await host.evaluate(() => { qa.player.kills = qa.game.scoreLimit() - 1; qa.send(); });
      await wait(guest, () => qa.other().kills === qa.game.scoreLimit() - 1);
      await shoot();
      await both(pg => wait(pg, () => __spud.state === 'over'));
      await host.getByRole('button', { name: 'Equip Crimson on Sniper' }).evaluate(b => b.click());
      const final = await both(stats);
      assert.deepEqual(final[0].slice(1), [151, 26, 'crimson', 1]);
      assert.deepEqual(final[1].slice(1), [0, 0, 'factory', 1]);
      const m = await host.evaluate(() => qa.net.m);
      if (process.argv.includes('--miss')) await guest.evaluate(n => { window.skipRound = n; }, m + 1);
      await host.evaluate(() => qa.game.playAgain());
      // An old-round death arrives while only the shooter has restarted.
      await guest.evaluate(() => qa.sync.netEvent('x', qa.other().peer, 2, 1));
      const seq = await guest.evaluate(() => qa.net.seq);
      await wait(host, n => qa.net.lastSeq.get('driver02') >= n, seq);
      assert.deepEqual(await stats(host), final[0], 'stale death cannot enter replay');
      if (process.argv.includes('--miss')) {
        await wait(guest, () => window.skipRound === null);
        assert.equal(await guest.evaluate(() => qa.other().m), m, 'missed first rematch frame');
      }
      await guest.evaluate(() => qa.game.playAgain());
      // The harness disables animation frames. Resume ordinary, rate-limited
      // presence updates while waiting for both views of the new round.
      await both(pg => pg.evaluate(() => { window.framesTimer = setInterval(() => qa.sync.netSend(false), 50); }));
      try {
        await both(pg => wait(pg, n => qa.net.m === n && qa.other().m === n, m + 1));
      } catch (error) {
        console.error('Replay expected', m + 1, await both(pg => pg.evaluate(() =>
          [__spud.state, qa.net.status, qa.net.m, qa.other()?.m, qa.player.kills, qa.player.deaths])));
        throw error;
      } finally {
        await both(pg => pg.evaluate(() => clearInterval(window.framesTimer)));
      }
      for (const pg of clients) {
        assert.deepEqual(await scores(pg), [0, 0]);
        assert.equal(await pg.evaluate(() => qa.net.ev.some(e => ['x','bx','h'].includes(e[1]))), false);
      }
      await shoot();
      await wait(host, () => qa.player.kills === 1);
      const replay = await both(stats);
      assert.deepEqual(replay[0].slice(1), [152, 27, 'crimson', 1]);
      assert.deepEqual(replay[1], final[1]);
      await both(pg => pg.goto('http://localhost:' + port + '/', { timeout: 120000 }));
      assert.deepEqual(await both(stats), replay);
      assert.deepEqual(errors, []);
      console.log('Team sniper headshots, reconnect, camo equip, staggered replay and reload passed');
      return;
    }
    if (process.argv.includes('--pings')) {
      const ally = await connect('driver03');
      const match = await host.evaluate(() => qa.net.m);
      await ally.evaluate(m => { if (__spud.state === 'lobby') qa.game.beginMatch(m, false); }, match);
      await both(pg => pg.evaluate(() => qa.send()));
      await both(pg => wait(pg, () => qa.net.remotes.size === 2 && __spud.state === 'playing'));
      const teams = await both(pg => pg.evaluate(() => qa.player.team));
      assert.equal(teams[0], teams[2]);
      assert.notEqual(teams[0], teams[1]);
      for (const enemy of [0, 1]) {
        const seq = await host.evaluate(flag => {
          qa.sync.netEvent('pg', 5, 2, -6, flag);
          return qa.net.seq;
        }, enemy);
        // Wait for both recipients to process the same event before asserting
        // that the opposing client filtered it.
        for (const pg of [guest, ally]) {
          await wait(pg, n => qa.net.lastSeq.get('driver01') >= n, seq);
          const label = await pg.evaluate(() => {
            qa.advance(1);
            return document.querySelector('#pings .ping b')?.textContent || '';
          });
          if (pg === guest) assert.equal(label, '');
          else assert.match(label, enemy ? /^Enemy · [0-9]+ m$/ : /^driver01 · [0-9]+ m$/);
        }
      }
      assert.ok(await ally.evaluate(() => {
        qa.advance(185);
        return !document.querySelector('#pings .ping');
      }));
      assert.deepEqual(errors, []);
      console.log(mode, 'teammate marker, enemy replacement, opposing filter and expiry passed');
      return;
    }
    if (process.argv.includes('--pair')) {
      const survivor = await connect('driver03');
      const m = await host.evaluate(() => qa.net.m);
      await survivor.evaluate(m => { if (__spud.state === 'lobby') qa.game.beginMatch(m, false); qa.send(); }, m);
      await host.evaluate(() => { qa.player.kills = 3; qa.send(); });
      await guest.evaluate(() => { qa.player.kills = 2; qa.send(); });
      await wait(host, () => qa.net.remotes.get('driver02')?.kills === 2);
      await host.evaluate(() => qa.send());
      await wait(survivor, () => qa.net.tscore?.[1] === 2 && qa.net.remotes.get('driver01')?.kills === 3);
      await Promise.all([host, guest].map(pg => pg.evaluate(() => qa.net.room.leave())));
      await wait(survivor, () => !qa.net.remotes.size && qa.net.host === qa.net.myPeer);
      assert.deepEqual(await scores(survivor), [3, 2]);
      for (const pg of [guest, host]) {
        await pg.evaluate(() => qa.sync.startOnline('teamqa'));
        await wait(pg, () => qa.net.status === 'ready');
        await pg.evaluate(() => qa.send());
      }
      await wait(survivor, () => qa.net.remotes.size === 2);
      await survivor.evaluate(() => qa.send());
      await both(pg => wait(pg, () => qa.net.host === 'driver03' && (qa.net.myPeer === 'driver03' || qa.net.tscore?.[1] === 2)));
      for (const pg of clients) assert.deepEqual(await scores(pg), [3, 2]);
      assert.deepEqual(errors, []);
      console.log('Two simultaneous departures and reverse rejoin ok');
      return;
    }
    if (process.argv.includes('--late')) {
      await guest.evaluate(() => { qa.player.kills = 3; qa.send(); });
      await wait(host, () => qa.other().kills === 3);
      await guest.evaluate(() => qa.net.room.leave());
      await wait(host, () => !qa.net.remotes.size);
      await host.evaluate(() => qa.send());
      const late = await connect('driver03');
      const m = await host.evaluate(() => qa.net.m);
      await late.evaluate(m => { if (__spud.state === 'lobby') qa.game.beginMatch(m, false); qa.send(); }, m);
      await host.evaluate(() => qa.send());
      await wait(late, () => qa.net.tscore?.[1] === 3);
      await host.evaluate(() => qa.net.room.control({ t: 'lead', k: 'driver03' }));
      await wait(late, () => qa.net.host === qa.net.myPeer);
      assert.deepEqual(await scores(late), [0, 3]);
      if (process.argv.includes('--jitter')) assert.ok(await late.evaluate(() => window.refs > 0));
      await guest.evaluate(() => qa.sync.startOnline('teamqa'));
      await wait(late, () => qa.net.remotes.get('driver02')?.kills === 3);
      console.log('Team score after returning scorer joins a new leader', await scores(late));
      assert.deepEqual(await scores(late), [0, 3]);
      if (process.argv.includes('--jitter')) assert.ok(await late.evaluate(() => window.refs > 0));
      await guest.evaluate(() => { qa.player.kills++; qa.send(); });
      await wait(late, () => qa.net.remotes.get('driver02')?.kills === 4);
      assert.deepEqual(await scores(late), [1, 3], 'one new kill for the new seat');
      assert.deepEqual(errors, []);
      return;
    }
    if (process.argv.includes('--bots')) {
      await host.evaluate(async () => {
        const { makeBot } = await import('/bots.js');
        makeBot(0, 'normal').kills = 2;
        makeBot(1, 'normal').kills = 3;
        qa.send();
      });
      await wait(guest, () => qa.net.bots.size === 2);
      await reconnect(host, guest);
      await wait(host, () => qa.net.bots.size === 2);
      const roster = () => qa.game.ents.filter(e => e.ai || e.netbot).map(e => e.bid);
      const rows = await both(pg => pg.evaluate(roster));
      console.log('Bot IDs after host transfer', rows);
      for (const row of rows) assert.equal(row.length, 2);
      await guest.evaluate(() => qa.net.room.control({ t: 'lead', k: qa.other().peer }));
      await wait(host, () => qa.net.host === qa.net.myPeer);
      await host.evaluate(() => qa.send());
      await wait(guest, () => qa.net.bots.size === 2);
      for (const pg of clients) {
        assert.equal((await pg.evaluate(roster)).length, 2);
        assert.deepEqual(await scores(pg), [2, 3]);
      }
    } else if (mode === 'tdm') {
      await guest.evaluate(() => { qa.player.kills = 2; qa.send(); });
      await wait(host, () => qa.other().kills === 2);
      await host.evaluate(() => { qa.player.kills = 3; qa.send(); });
      await wait(guest, () => qa.net.tscore?.[0] === 3);
      const before = await scores(host);
      assert.deepEqual(before, [3, 2]);
      const withoutGuest = await reconnect(guest, host);
      const restored = await scores(host);
      const withoutHost = await reconnect(host, guest);
      await wait(guest, () => qa.net.host === qa.net.myPeer && qa.other().kills === 3);
      console.log('TDM before, guest away, returned, host away, returned', before, withoutGuest, restored, withoutHost, await scores(guest));
      for (const score of [withoutGuest, restored, withoutHost, await scores(guest)]) assert.deepEqual(score, before);
      await host.evaluate(() => { qa.player.kills++; qa.send(); qa.send(); });
      await wait(guest, () => qa.other().kills === 4);
      assert.deepEqual(await scores(guest), [4, 2]);
    } else if (process.argv.includes('--succession')) {
      await host.evaluate(() => {
        qa.advance(1);
        const d = qa.cod.DOM;
        d.flags[0].v = -1; d.flags[0].own = 0;
        d.score = [147, 5]; d.tickAt = qa.game.now + .35; qa.send();
      });
      await wait(guest, () => qa.cod.DOM.score[0] === 147);
      async function takeOver(pg) {
        await pg.waitForTimeout(5350);
        await pg.evaluate(() => qa.send());
        await wait(pg, () => qa.sync.botHost());
        await pg.evaluate(() => { qa.advance(10); qa.send(); });
      }
      await takeOver(guest);
      await wait(host, () => qa.cod.DOM.score[0] === 148);
      const late = await connect('driver03');
      await wait(late, () => qa.net.remotes.size === 2);
      await late.evaluate(() => __spud.renderLobbyUI());
      assert.equal(await late.textContent('#lobbyReady .n'), 'Join match');
      assert.match(await late.textContent('#lobbyMsg'), /Blue 148 · Red 5/);
      await late.click('#lobbyReady');
      await guest.evaluate(() => qa.send());
      await wait(late, () => __spud.state === 'playing');
      assert.deepEqual(await scores(late), [148, 5]);
      await guest.evaluate(() => { qa.cod.DOM.tickAt = qa.game.now + .35; qa.send(); });
      await wait(late, () => qa.cod.DOM.pendingTick === .35);
      await takeOver(late);
      await both(pg => wait(pg, () => qa.cod.DOM.score[0] === 149));
      await late.evaluate(async () => {
        __spud.settings.map = 'yard'; qa.player.hp = 63;
        const { makeBot } = await import('/bots.js');
        window.heldBot = makeBot(0, 'normal');
      });
      await host.evaluate(() => qa.net.room.leave());
      await wait(late, () => qa.net.host === 'driver02');
      assert.equal(await late.evaluate(() => __spud.ents.includes(window.heldBot)), true, 'retain the same bot');
      assert.equal(await late.evaluate(() => qa.player.hp), 63, 'ownership updates do not respawn players');
      assert.equal(await late.evaluate(() => qa.sync.botHost()), true, 'owner exit retains the active substitute');
      await host.evaluate(() => qa.sync.startOnline('teamqa'));
      await wait(host, () => qa.net.status === 'ready' && qa.net.host === 'driver02');
      await late.evaluate(() => { qa.advance(40); qa.send(); });
      await both(pg => wait(pg, () => __spud.state === 'over'));
      for (const pg of clients) assert.deepEqual(await scores(pg), [150, 5]);
      const match = await guest.evaluate(() => qa.net.m);
      await both(pg => pg.evaluate(() => { qa.net.ready = true; qa.send(); }));
      await both(pg => wait(pg, m => {
        if (__spud.state === 'over') __spud.renderLobbyUI();
        return __spud.state === 'playing' && qa.net.m === m + 1;
      }, match));
      for (const pg of clients) {
        assert.deepEqual(await scores(pg), [0, 0]);
        assert.equal(await pg.evaluate(() => qa.sync.botHost()), pg === guest);
      }
      assert.deepEqual(errors, []);
      console.log('Late join, second takeover, owner exit, 150–5 finish and rematch ok');
      return;
    } else if (process.argv.includes('--silent')) {
      // Rendering is controlled. Both sockets stay connected and answer pings.
      await host.evaluate(async () => {
        qa.advance(1);
        const d = qa.cod.DOM;
        d.flags[0].v = -1; d.flags[0].own = 0;
        d.score = [7, 5]; d.tickAt = qa.game.now + 1.4;
        const { makeBot } = await import('/bots.js');
        makeBot(0, 'normal');
        qa.send();
      });
      await wait(guest, () => qa.cod.DOM.score[0] === 7 && qa.net.bots.size === 1);
      const transfer = async (active, silent, points) => {
        await active.waitForTimeout(5300);
        await active.evaluate(() => qa.send());
        await wait(active, () => qa.sync.botHost());
        await wait(silent, () => !qa.sync.botHost());
        for (const pg of clients) {
          assert.equal(await pg.evaluate(() => qa.net.host), 'driver01');
          assert.equal(await pg.evaluate(() => qa.net.status), 'ready');
        }
        assert.equal(await silent.evaluate(() => __spud.ents.filter(e => e.ai).length), 0);
        const before = await active.evaluate(() => {
          const bots = __spud.ents.filter(e => e.ai).length;
          qa.net.rosterAt = qa.game.now + .95;
          qa.advance(10);
          return [bots, qa.cod.DOM.score[0]];
        });
        assert.deepEqual(before, [1, points]);
        await active.evaluate(() => {
          qa.net.rosterAt = qa.game.now + .95;
          qa.advance(14);
          qa.net.rosterAt = qa.game.now + .95;
          qa.advance(18);
          qa.send();
        });
        await wait(silent, n => qa.cod.DOM.score[0] === n && qa.net.bots.size === 1, points + 1);
        for (const pg of clients) assert.deepEqual(await scores(pg), [points + 1, 5]);
      };
      await transfer(guest, host, 7);
      await host.evaluate(() => qa.send());
      await transfer(host, guest, 8);
      console.log('Two connected stalls, bot ownership and room authority ok');
    } else {
      await host.evaluate(() => {
        qa.advance(1);
        const d = qa.cod.DOM;
        d.flags[0].v = -1; d.flags[0].own = 0; d.flags[1].v = .41;
        d.score = [7, 5]; d.tickAt = qa.game.now + 1.4;
        qa.send();
      });
      await wait(guest, () => qa.net.tscore?.[0] === 7);
      const first = await scores(guest);
      if (process.argv.includes('--scores')) {
        await guest.keyboard.down('KeyL');
        assert.equal(await guest.textContent('#boardMode'), 'Domination');
        assert.match(await guest.textContent('#boardSummary'), /Blue.*7.*First to 150.*Red.*5/);
      }
      await guest.evaluate(() => qa.advance(50));
      await host.evaluate(() => { qa.cod.DOM.flags[1].v = .45; qa.send(); });
      await wait(guest, () => qa.cod.DOM.flags[1]?.v === .45);
      // No new host snapshots during a long render stall. The viewer's
      // private clock must not run down the frozen match interval.
      if (process.argv.includes('--stall')) {
        await guest.evaluate(() => qa.advance(120));
        assert.deepEqual(await scores(guest), [7, 5], 'no unsanctioned points while host stays connected');
        assert.equal(await guest.evaluate(() => qa.net.host), 'driver01');
      }
      await host.evaluate(() => dropRelay());
      await wait(guest, () => qa.net.host === qa.net.myPeer);
      const checkpoint = await guest.evaluate(() => {
        const d = qa.cod.DOM, remaining = d.tickAt - qa.game.now;
        qa.advance(10);
        const early = d.score.slice();
        qa.advance(20);
        return { remaining, early, next: d.score, owner: d.flags[0].own };
      });
      console.log('DOM initial, transfer and next tick', first, checkpoint);
      assert.deepEqual(first, [7, 5]);
      assert.ok(Math.abs(checkpoint.remaining - 1.4) < .02);
      assert.deepEqual(checkpoint.early, [7, 5]);
      assert.deepEqual(checkpoint.next, [8, 5]);
      assert.equal(checkpoint.owner, 0);
      if (process.argv.includes('--scores')) {
        // The open board must follow objective ticks after the leader changes.
        await wait(guest, () => {
          qa.game.tick(performance.now(), false);
          return /Blue.*8.*First to 150.*Red.*5/.test(document.querySelector('#boardSummary').textContent);
        });
        await guest.keyboard.up('KeyL');
        assert.equal(await guest.isVisible('#board'), false);
      }
    }
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
    const next = (await host.evaluate(() => qa.net.m)) + 1;
    await both(pg => pg.evaluate(m => qa.game.beginMatch(m, false), next));
    await both(pg => pg.evaluate(() => qa.send()));
    await both(pg => wait(pg, m => qa.other().m === m, next));
    for (const pg of clients) assert.deepEqual(await scores(pg), [0, 0], 'rematch resets team score');
    assert.deepEqual(errors, []);
    console.log(mode, 'continuity ok');
  } finally { releaseRig(); await browser?.close(); server.kill(); }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
