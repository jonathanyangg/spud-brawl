// Run from the repo root with Playwright and Chromium installed.
// Pass --delay for 120 ms outgoing latency or --legacy for a pre-update sender.
// Pass --suspend to hold the leader and then its successor open without sending frames.
// Add --miss to drop a sniper confirmation. With --suspend this also changes runners.
// Add --retry to lose the next admission and the following peer snapshot.
// --partial tests a second dropout between the owner and the active runner.
// Add --last-alive to disconnect the sole surviving teammate before defeat.
// On a snapshot integration branch use --compact or --mixed to verify wire formats.
// Uses only an isolated local relay. No accounts, public rooms or paid services.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { chromium } = require('playwright');

async function main() {
  const P = await import('../public/progress.js');
  const delay = process.argv.includes('--delay') ? 120 : 0;
  const partial = process.argv.includes('--partial');
  const suspend = partial || process.argv.includes('--suspend');
  const legacy = process.argv.includes('--legacy');
  const mixed = process.argv.includes('--mixed');
  const compact = mixed || process.argv.includes('--compact');
  const cue = process.argv.includes('--cue');
  const port = cue ? 28796 : legacy ? 28794 : process.argv.includes('--rewards') ? 28795 : 28793;
  let server, browser;
  async function startRelay() {
    server = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => { throw Error('Local wave relay could not start'); })
    ]);
  }
  try {
    await startRelay();
    browser = await chromium.launch();
    const errors = [];
    const clients = [];
    const rewards = process.argv.includes('--rewards');
    const invite = rewards || process.argv.includes('--invite');
    async function connect(id) {
      const page = await browser.newPage(invite && id ? {hasTouch:true,viewport:{width:320,height:568}} : {viewport:{width:640,height:360}});
      if (cue && id===0) {
        await page.setViewportSize({width:960,height:540});
        await page.addInitScript(()=>localStorage.setItem('spudbrawl-wave-guest','1'));
      }
      // Exercise the real leaderboard UI without an account or external requests.
      if (rewards) await page.route('**/modes/runs.js',async route=>{
        const response=await route.fetch();
        const body=(await response.text()).replace("import { boards, postScore, startRun } from '../account.js';", `
          window.posts=[]; window.starts=0;
          const boards={on:true,signedIn:true};
          const startRun=async()=>++window.starts;
          const postScore=async(board,score,extra,name,run)=>{
            window.posts.push([board,score,extra,run]);
            return {newBest:true,rank:1};
          };`);
        await route.fulfill({response,body});
      });
      // Exercise an actual pre-handoff sender without rewriting the checkout.
      if (legacy && id === 0) {
        // Keep the old module graph together. Current game.js expects new
        // exports that the old network module alone cannot provide.
        const files = execFileSync('git', ['ls-tree', '-r', '--name-only', '7f28ce2', 'public'],
          { encoding: 'utf8' }).split('\n');
        for (const file of files.filter(f => f.endsWith('.js'))) {
          await page.route('**/' + file.slice('public/'.length), route => route.fulfill({
            body: execFileSync('git', ['show', '7f28ce2:' + file], { maxBuffer: 8000000 }),
            contentType: 'text/javascript'
          }));
        }
      }
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(({ ms, jsonOnly, retry }) => {
        window.delayMs = ms;
        localStorage.spudbrawl = JSON.stringify({ quality: 'low', map: 'depot' });
        // Simulate losing the host connection without calling leaveRoom.
        window.WebSocket = class extends WebSocket {
          send(data) {
            if (!window.delayMs) return super.send(data);
            setTimeout(() => { if (this.readyState === 1) super.send(data); }, window.delayMs);
          }
          constructor(url) {
            const address = new URL(url);
            if (jsonOnly) address.searchParams.delete('snap');
            super(address);
            this.addEventListener('message', e => {
              if (typeof e.data !== 'string') { window.binarySeen = true; return; }
              const msg = JSON.parse(e.data);
              if (window.dropRunner && msg.t === 'p' && msg.k === 'wavesquad3') {
                window.returned = [...qa.net.remotes.keys()];
                window.dropRunner = false;
              } else if (window.breakAt?.[0] === msg.t) {
                window.breakAt.shift();
              } else if (window.missWave && msg.pr?.ev?.some(a => a[1] === 'zx' && a[5] === window.missWave)) {
                if (retry) window.breakAt = ['room', 'p'];
                if (window.partial) window.dropRunner = true;
                window.missWave = 0;
              } else return;
              e.stopImmediatePropagation();
              this.close();
            });
            window.disconnectRelay = () => this.close();
          }
        };
        window.requestAnimationFrame = () => 0;
      }, { ms: delay, jsonOnly: id === 1 && mixed, retry: process.argv.includes('--retry') });
      await page.goto(`http://localhost:${port}/`, { timeout: 120000 });
      await page.evaluate(async id => {
        const game = await import('/game.js'), sync = await import('/netsync.js');
        const { net, player, settings } = __spud;
        net.myPeer = 'wavesquad' + (id + 1);
        let clock = performance.now() + 500;
        window.qa = {
          net, player, sync, game, peer: () => net.remotes.values().next().value,
          advance(count) { for (let i = 0; i < count; i++) game.tick(clock += 50, false); }
        };
        document.querySelector('#nameIn').value = 'QA' + id;
        Object.assign(settings, { mode: 'online', room: 'wavecheck', game: 'zombies', bots: 0, pub: false, map: 'depot' });
        __spud.startGame();
      }, id);
      await page.waitForFunction(() => qa.net.status === 'ready', null, { polling: 100 });
      await page.evaluate(n => { window.expectedPeers = n; }, suspend ? 2 : 1);
      clients.push(page);
      return page;
    }
    const both = fn => Promise.all(clients.map(fn));
    const wait = (page, fn, arg) => page.waitForFunction(fn, arg, { polling: 100, timeout: 30000 }).catch(e => { throw Error(fn.toString() + " " + e.message); });
    if (invite) {
      if (rewards) await require('./waverewards.cjs')({connect,wait,both});
      else await require('./waveinvite.cjs')({connect,wait,both});
      assert.deepEqual(errors,[]);
      return;
    }
    for (const id of suspend ? [0, 1, 2] : [0, 1]) await connect(id);
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === window.expectedPeers && qa.net.map === 'depot'));
    await both(pg => pg.evaluate(() => {
      qa.net.ready = true;
      qa.sync.netSend(true);
      __spud.renderLobbyUI();
    }));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'lobby') __spud.renderLobbyUI();
      return __spud.state === 'playing' && qa.peer().alive;
    }));
    const host = (await both(pg => pg.evaluate(() => qa.net.host === qa.net.myPeer))).indexOf(true);
    const leader = clients[host], partner = clients[1 - host];
    await leader.evaluate(() => {
      qa.advance(110);
      qa.sync.netSend(true);
    });
    await wait(partner, () => __spud.Z.list.length > 0);
    if (cue) {
      assert.equal(host,0);
      await require('./wavecue.cjs')({leader,partner,wait,both});
      assert.deepEqual(errors,[]);
      return;
    }
    const counts = pg => pg.evaluate(() => {
      const z = __spud.Z;
      return [z.wave, z.list.length, z.toSpawn, z.nextId];
    });
    if (compact) assert.deepEqual(await both(pg => pg.evaluate(() => !!window.binarySeen)), [true, !mixed]);
    const before = await counts(leader);
    const miss = process.argv.includes('--miss');
    if (suspend) {
      assert.equal(host, 0);
      assert.equal(before[1] + before[2], 14);
      const [, next, last] = clients;
      await wait(last, count => __spud.Z.list.length === count, before[1]);
      // Each tab keeps its WebSocket open. Stop only game frames, as when
      // requestAnimationFrame is suspended in the background.
      const run = pg => pg.evaluate(() => {
        window.pulse = setInterval(() => qa.sync.netSend(true), 150);
      });
      const stop = pg => pg.evaluate(() => clearInterval(window.pulse));
      const assertRunner = async index => {
        const until = Date.now() + 9000;
        let owners;
        do {
          owners = await both(pg => pg.evaluate(() => qa.game.zHost()));
          if (owners.every((v, i) => v === (i === index))) break;
          await new Promise(resolve => setTimeout(resolve, 200));
        } while (Date.now() < until);
        assert.deepEqual(owners, clients.map((_, i) => i === index), 'one active wave runner');
        for (const pg of clients) assert.deepEqual(await pg.evaluate(() =>
          [qa.net.host, qa.net.remotes.size, qa.net.status]), ['wavesquad1', 2, 'ready']);
      };
      await run(next); await run(last);
      await assertRunner(1);
      assert.deepEqual(await counts(next), before);
      await next.evaluate(() => { qa.advance(35); qa.sync.netSend(true); });
      const moved = await counts(next);
      assert.ok(moved[2] < before[2]);
      await wait(last, n => __spud.Z.toSpawn === n, moved[2]);
      await stop(next);
      await assertRunner(2);
      assert.deepEqual(await counts(last), moved);
      await last.evaluate(() => { qa.advance(35); qa.sync.netSend(true); });
      const advanced = await counts(last);
      assert.ok(advanced[2] < moved[2]);
      await run(leader); await run(next);
      await both(pg => wait(pg, n => __spud.Z.toSpawn === n, advanced[2]));
      await assertRunner(2);
      for (const pg of clients) assert.deepEqual(await counts(pg), advanced);
      if (partial) {
        // The owner returns first. Lose the runner's confirmation twice,
        // with the runner still active and the target already gone.
        await next.evaluate(() => {
          window.partial = true;
          window.missWave = __spud.Z.list[0].zid;
          qa.sync.netEvent('h', 'z' + window.missWave, 75, 0, 2);
        });
        await wait(next, () => window.returned && qa.net.remotes.size === 0);
        assert.deepEqual(await next.evaluate(() => window.returned), ['wavesquad1']);
        await wait(next, () => qa.net.remotes.size === 2 && !__spud.Z.byId.has(1));
        await both(pg => wait(pg, () => qa.net.remotes.size === 2));
        await assertRunner(2);
        const stats = () => next.evaluate(() => [qa.player.kills, __spud.prog.wk[2], __spud.prog.xp]);
        const earned = await stats();
        assert.deepEqual(earned.slice(0, 2), [1, 1], 'preserve missed wave credit');
        await next.evaluate(() => disconnectRelay());
        await wait(leader, () => !qa.net.remotes.has('wavesquad2'));
        await wait(next, () => qa.net.remotes.size === 2);
        await both(pg => wait(pg, () => qa.net.remotes.size === 2));
        await assertRunner(2);
        assert.deepEqual(await stats(), earned, 'no repeat XP from the same wave');
        await both(stop);
        assert.deepEqual(errors, []);
        console.log('Partial co-op reconnect passed with one owner, one runner and one sniper credit');
        return;
      }
      // Dropping the owner also moves simulation from last to next.
      if (miss) await leader.evaluate(() => { window.missWave = __spud.Z.list[0].zid; });
      await leader.evaluate(() => qa.sync.netEvent('h', 'z' + __spud.Z.list[0].zid, 75, 0, 2));
      if (miss) {
        await wait(next, () => qa.net.host === qa.net.myPeer && qa.game.zHost());
        await wait(leader, () => qa.net.remotes.size === 2 && qa.game.hostPeer() === 'wavesquad2' && !__spud.Z.byId.has(1));
        assert.equal(await leader.evaluate(() => qa.player.kills), 1, 'successor confirms missed sniper credit');
      }
      await wait(leader, () => qa.player.kills === 1);
      if (miss) {
        const relay = await next.evaluate(() => qa.game.zombieState().credits);
        assert.deepEqual(relay, [['wavesquad1', 2, 0, 1]]);
        await next.evaluate(() => { qa.sync.netSend(true); qa.sync.netSend(true); });
        await wait(next, () => qa.net.remotes.get('wavesquad1')?.kills === 1);
      }
      await both(stop);
      const runner = miss ? next : last;
      await leader.evaluate(() => __spud.kill(qa.player, qa.player));
      await (miss ? last : next).evaluate(() => __spud.kill(qa.player, qa.player));
      await wait(runner, () => [...qa.net.remotes.values()].every(r => r.dead));
      await runner.evaluate(() => {
        __spud.kill(qa.player, qa.player);
        qa.advance(45);
      });
      // Force a fresh election check before delivery of the final score.
      await new Promise(resolve => setTimeout(resolve, 350));
      await runner.evaluate(() => { qa.sync.netSend(true); qa.sync.netSend(true); });
      await both(pg => wait(pg, () => __spud.state === 'over'));
      assert.deepEqual(await both(pg => pg.evaluate(() =>
        [__spud.prog.wk[2], __spud.prog.xp, __spud.prog.matches])),
        [[1, 300, 1], [0, 260, 1], [0, 260, 1]]);
      assert.deepEqual(errors, []);
      console.log('Three clients, two stalled runners, synchronized return. Owner reconnected', miss, before, moved, advanced);
      return;
    }
    assert.equal(before[0], 1);
    assert.equal(before[1] + before[2], 11);
    assert.ok(before[2] > 0);
    await wait(partner, n => __spud.Z.list.length === n, before[1]);
    if (legacy) {
      assert.equal(host, 0);
      await partner.evaluate(() => qa.sync.netEvent('h', 'z' + __spud.Z.list[0].zid, 75, 0, 2));
      await wait(partner, () => qa.player.kills === 1);
      assert.equal(await partner.evaluate(() => __spud.prog.wk[2]), 1);
      const remaining = await counts(partner);
      await leader.close();
      await wait(partner, () => qa.net.host === qa.net.myPeer);
      assert.deepEqual(await counts(partner), remaining);
      await partner.evaluate(() => qa.advance(35));
      assert.ok((await counts(partner))[2] < before[2]);
      assert.deepEqual(errors, []);
      console.log('Legacy wave handoff ok');
      return;
    }
    await partner.evaluate(() => qa.sync.netEvent('zx', qa.peer().peer, 0, 0));
    await wait(leader, () => qa.net.lastSeq.get(qa.peer().peer) >= 1);
    const unearned = await leader.evaluate(() => __spud.prog.xp);
    await leader.evaluate(() => disconnectRelay());
    await wait(partner, () => qa.net.host === qa.net.myPeer);
    const after = await counts(partner);
    console.log('Wave/visible/queued/next ID before and after transfer', before, after, 'non-host XP', unearned);
    assert.deepEqual(after, before);
    assert.equal(unearned, 0);
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
    await wait(leader, () => qa.net.host === qa.peer().peer);
    await partner.evaluate(() => qa.sync.netSend(true));
    await both(pg => wait(pg, () => qa.game.hostPeer() === qa.net.host));
    await partner.evaluate(() => { qa.advance(1); qa.sync.netSend(true); });
    // A sniper hit from the rejoining client travels through the relay.
    if (miss) await leader.evaluate(() => { window.missWave = __spud.Z.list[0].zid; });
    await leader.evaluate(() => qa.sync.netEvent('h', 'z' + __spud.Z.list[0].zid, 75, 0, 2));
    if (miss) {
      await wait(partner, () => qa.net.remotes.size === 0);
      await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
      await wait(leader, () => !__spud.Z.byId.has(1));
      if (process.argv.includes('--retry')) assert.deepEqual(await leader.evaluate(() => window.breakAt), []);
      assert.equal(await leader.evaluate(() => qa.player.kills), 1, 'recover a missed wave confirmation');
    }
    await wait(leader, () => qa.player.kills === 1);
    const original = await leader.evaluate(() => [qa.player.kills, __spud.prog.xp, __spud.prog.wk[2]]);
    const repeated = await partner.evaluate(() => {
      const credit = qa.net.ev.findLast(e => e[1] === 'zx');
      qa.sync.netSend(true);
      qa.sync.netEvent(...credit.slice(1)); // same zombie, fresh envelope
      return qa.net.seq;
    });
    await wait(leader, seq => qa.net.lastSeq.get(qa.peer().peer) >= seq, repeated);
    assert.deepEqual(await leader.evaluate(() => [qa.player.kills, __spud.prog.xp, __spud.prog.wk[2]]),
      original, 'one kill and XP award per zombie after takeover');
    await leader.evaluate(() => __spud.kill(qa.player, qa.player));
    await wait(partner, () => qa.peer().dead);
    assert.deepEqual(await leader.evaluate(() => [__spud.prog.xp, __spud.prog.wk[2], qa.player.alive]), [40, 1, false]);
    // Finish every queued spawn. Keep the simulation deterministic by killing
    // each target on spawn and advancing the real fixed-step game clock.
    const cleared = await partner.evaluate(() => {
      const ids = [];
      for (let step = 0; step < 500 && qa.game.zLeft(); step++) {
        qa.advance(1);
        for (const z of [...__spud.Z.list]) {
          ids.push(z.zid);
          qa.game.damage(z, 75, qa.player, 'Sniper', false);
        }
      }
      qa.advance(1); qa.sync.netSend(true);
      return ids;
    });
    assert.equal(cleared.length, 10);
    assert.equal(new Set(cleared).size, 10);
    assert.ok(!cleared.includes(1));
    await wait(leader, () => __spud.Z.left === 0 && __spud.Z.breakUntil > 0);
    assert.equal(await leader.evaluate(() => qa.player.alive), false);
    const mid = await both(pg => pg.evaluate(() => __spud.prog));
    await partner.evaluate(() => { qa.advance(125); qa.sync.netSend(true); });
    await wait(leader, () => __spud.Z.wave === 2 && qa.player.alive);
    assert.equal(await leader.evaluate(() => qa.player.hp), 100);
    await leader.evaluate(() => qa.sync.netSend(true));
    await wait(partner, () => qa.peer().alive);
    // Restart the entire relay. Neither client should advance a private
    // wave while disconnected, and either client can become the new leader.
    const second = await counts(partner);
    assert.equal(second[0], 2);
    assert.equal(second[1] + second[2], 15);
    assert.deepEqual(await counts(leader), second);
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
    await both(pg => wait(pg, () => qa.net.status === 'connecting'));
    await both(pg => pg.evaluate(() => qa.advance(60)));
    for (const pg of clients) assert.deepEqual(await counts(pg), second);
    await startRelay();
    await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1 && qa.peer().alive));
    await both(pg => pg.evaluate(() => qa.sync.netSend(true)));
    const owners = await both(pg => pg.evaluate(() => qa.game.zHost()));
    assert.equal(owners.filter(Boolean).length, 1);
    let survivor = clients[owners.indexOf(true)], teammate = clients[owners.indexOf(false)];
    for (const pg of clients) assert.deepEqual(await counts(pg), second);
    console.log('Reconnected to empty relay with one wave leader and', second[1] + second[2], 'remaining');
    await teammate.evaluate(() => __spud.kill(qa.player, qa.player));
    await wait(survivor, () => qa.peer().dead);
    if (process.argv.includes('--last-alive')) {
      // The only living teammate drops while the other player is down.
      await survivor.evaluate(() => disconnectRelay());
      await wait(teammate, () => qa.net.host === qa.net.myPeer && !qa.net.remotes.size);
      await teammate.evaluate(() => qa.advance(10));
      assert.equal(await teammate.evaluate(() => __spud.Z.over), false, 'a short disconnect is not an elimination');
      await both(pg => wait(pg, () => qa.net.status === 'ready' && qa.net.remotes.size === 1));
      await wait(teammate, () => qa.peer().alive);
      await teammate.evaluate(() => { qa.advance(1); qa.sync.netSend(true); });
      await survivor.evaluate(() => __spud.kill(qa.player, qa.player));
      await wait(teammate, () => qa.peer().dead);
      [survivor, teammate] = [teammate, survivor];
    }
    await survivor.evaluate(() => {
      if (qa.player.alive) __spud.kill(qa.player, qa.player);
      qa.advance(45); qa.sync.netSend(true); qa.sync.netSend(true);
    });
    await both(pg => wait(pg, () => __spud.state === 'over'));
    const results = await both(pg => pg.evaluate(() => {
      const p = __spud.prog;
      return [p.xp, p.wk[2], p.matches, JSON.parse(localStorage['spudbrawl-progress']).xp];
    }));
    assert.deepEqual(results[host], [360, 1, 1, 360]);
    assert.deepEqual(results[1 - host], [1420, 10, 1, 1420]);
    await partner.getByRole('button', { name: 'Equip Woodland on Sniper' }).evaluate(b => b.click());
    const final = await both(pg => pg.evaluate(() => __spud.prog));
    for (const i of [0, 1]) {
      // Feed the actual match snapshots to the production cloud budget.
      const first = P.capGain(mid[i], null, undefined, 1000000, []);
      const end = P.capGain(final[i], first.save, first.at, 1001000, [], first.deferred);
      assert.equal(end.capped, false);
      assert.equal(end.deferred, undefined);
      assert.equal(end.save.wk[2], final[i].wk[2]);
      assert.equal(end.save.matches, 1);
      assert.equal(P.camoUnlocked(end.save, 2, 'woodland'), i !== host);
      assert.equal(end.save.camo[2], i === host ? 'factory' : 'woodland');
      assert.deepEqual(P.capGain(final[i], end.save, end.at, 1001000, []).save, end.save);
    }
    console.log('Overrun after revive, XP, sniper kills, matches and persisted XP', results);
    assert.deepEqual(errors, []);
    const first = await leader.evaluate(() => qa.net.m);
    await both(pg => pg.evaluate(() => document.querySelector('#againBtn').click()));
    await both(pg => wait(pg, () => {
      if (__spud.state === 'over') qa.advance(1);
      return __spud.state === 'playing';
    }));
    await both(pg => wait(pg, m => qa.net.m === m && qa.peer().m === m, first + 1));
    await survivor.evaluate(() => { qa.advance(80); qa.sync.netSend(true); });
    await wait(teammate, () => __spud.Z.wave === 1);
    for (const pg of clients) {
      assert.deepEqual(await pg.evaluate(() => [qa.player.kills, __spud.Z.list[0].zid, __spud.prog.matches,
        qa.net.ev.some(e => e[1] === 'zx' || e[1] === 'h')]), [0, 1, 1, false]);
    }
    // Zombie #1 can pay again after the match changes, even on the same device.
    const prior = await teammate.evaluate(() => __spud.prog.wk[2]);
    await teammate.evaluate(() => qa.sync.netEvent('h', 'z1', 75, 0, 2));
    await wait(teammate, () => qa.player.kills === 1);
    assert.equal(await teammate.evaluate(() => __spud.prog.wk[2]), prior + 1);
    // Measure the extra handoff fields at the 20-enemy cap using the
    // real serializer. Leave production match rules and limits untouched.
    const bytes = await survivor.evaluate(() => {
      const z = __spud.Z;
      qa.player.protectUntil = Infinity;
      z.wave = 30; z.toSpawn = 20 - z.list.length;
      for (let i = 0; i < 250 && z.list.length < 20; i++) qa.advance(1);
      const { id, spawn, rest, ...old } = qa.game.zombieState();
      const full = JSON.stringify(qa.game.zombieState()).length;
      old.l = old.l.map(row => row.slice(0, 6));
      return [z.list.length, full, full - JSON.stringify(old).length];
    });
    assert.equal(bytes[0], 20);
    assert.ok(bytes[1] < 2048 && bytes[2] < 200);
    console.log('20 enemies, wave bytes and added bytes', bytes.slice(1));
    if (process.argv.includes('--last-alive')) {
      // A player who closes the tab permanently must not hang the match.
      await survivor.evaluate(() => __spud.kill(qa.player, qa.player));
      await teammate.close();
      await wait(survivor, () => qa.net.remotes.size === 0);
      const grace = await survivor.evaluate(() => {
        qa.advance(40);
        const waiting = !__spud.Z.over && __spud.state === 'playing';
        qa.advance(70);
        return [waiting, __spud.state, __spud.prog.matches];
      });
      assert.deepEqual(grace, [true, 'over', 2]);
      console.log('Last teammate reconnect and permanent departure ok');
    } else {
      const stats = pg => pg.evaluate(() => {
        const { xp, wk, wh, camo, matches } = __spud.prog;
        return [xp, wk, wh, camo, matches];
      });
      const replay = await both(stats);
      await both(pg => pg.goto('http://localhost:' + port + '/', { timeout: 120000 }));
      assert.deepEqual(await both(stats), replay);
      assert.equal((await stats(partner))[3][2], 'woodland');
      assert.equal((await stats(leader))[3][2], 'factory');
      console.log('Separate co-op loadouts and progress survived reload');
    }
    assert.deepEqual(errors, []);
    console.log('Wave recovery, save budget and clean rematch ok, outgoing delay', delay, 'ms');
  } finally {
    await browser?.close();
    server?.kill();
  }
}
main().catch(e => { console.error(e.message.split('?')[0]); process.exitCode = 1; });
