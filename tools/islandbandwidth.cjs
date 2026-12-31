// node tools/islandbandwidth.cjs (Playwright). Outgoing JSON bytes on a real
// local WebSocket, normalized to 30 sends/s. No renderer, TLS or relay fanout.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');

async function main() {
  // Fail if the relay's limits change rather than silently using obsolete values.
  const source = readFileSync('server.js', 'utf8');
  const cap = Number(source.match(/BYTE_RATE = (\d+) \* 1024/)[1]) * 1024;
  const max = Number(source.match(/maxPayload: (\d+) \* 1024/)[1]) * 1024;
  const rate = Number(source.match(/MSG_RATE = (\d+)/)[1]);
  const port = 28869;
  const relay = spawn(process.execPath, ['server.js'], { env: { PORT: String(port) } });
  let browser;
  try {
    await Promise.race([once(relay.stdout, 'data'), once(relay, 'exit').then(() => { throw Error('Local relay unavailable'); })]);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.name));
    await page.addInitScript(() => {
      localStorage.spudbrawl = JSON.stringify({ quality: 'low', map: 'island', game: 'br' });
      window.requestAnimationFrame = () => 0;
      const encoder = new TextEncoder();
      window.WebSocket = class extends WebSocket {
        send(data) {
          super.send(data);
          if (!window.framesOut) return;
          const p = JSON.parse(data);
          if (p.v !== 1) return;
          // Bot kit lives in the optional tail of each packed bot row.
          const kit = p.bt.reduce((n, row) => n + (row[23] ? 1 + JSON.stringify(row[23]).length : 0), 0);
          framesOut.push({ bytes: encoder.encode(data).length, bots: p.bt.length, kit, events: p.ev.length });
        }
      };
    });
    await page.goto('http://localhost:' + port, { timeout: 120000 });
    await page.evaluate(() => {
      Object.assign(__spud.settings, { mode: 'online', game: 'br', map: 'island', room: 'islandbench', sq: 1, bots: 11, pub: false });
      __spud.startGame();
    });
    await page.waitForFunction(() => __spud.net.status === 'ready', null, { polling: 80 });
    const samples = await page.evaluate(async () => {
      const { beginMatch, now } = await import('/game.js');
      const { updateRoster } = await import('/bots.js');
      const { netSend, netEvent, botHost } = await import('/netsync.js');
      const { brGun } = await import('/brguns.js');
      const { net, player, ents } = __spud;
      beginMatch(net.m + 1, false);
      updateRoster();
      const bots = ents.filter(e => e.ai);
      if (!botHost() || bots.length !== 11) throw Error('Expected a solo host with 11 bots');
      const sample = async (shots = false) => {
        window.framesOut = [];
        // Force one normal send per interval. The shot events themselves
        // force a presence, so substitute them for every third normal send.
        for (let i = 0; i < 30; i++) {
          if (shots && i % 3 === 0) {
            player.ammo[player.weapon]--;
            netEvent('s', 0, 32.14 + i, 1.24, -42.87);
          } else netSend(true);
          await new Promise(resolve => setTimeout(resolve, 34));
        }
        const rows = framesOut;
        window.framesOut = null;
        return rows;
      };
      const flight = await sample();
      for (const [i, e] of [player, ...bots].entries()) {
        e.drop = null; e.landedAt = now - 40;
        e.pos.set(-78.37 + i * 12, 0, 54.66 - i * 9);
        e.yaw = i / 3; e.pitch = -0.13;
        e.guns.push(brGun(0, 2, 1), brGun(3, 3, 2), brGun(2, 1, 0));
        e.ammo.push(30, 19, 3); e.weapon = i % 3 + 1;
        Object.assign(e.res, { light: 120, shells: 8, heavy: 14, rockets: 2 });
        Object.assign(e.heals, { bandage: 4, medkit: 1 }); e.frags = 2;
      }
      const loaded = await sample();
      // Seed the rolling 24-event history with recent SMG tracer reports.
      for (let i = 0; i < 24; i++) net.ev.push([++net.seq, 's', 0, 28.43 + i, 1.64, -41.26]);
      const combat = await sample(true);
      return { flight, loaded, combat, connected: net.status === 'ready' };
    });
    assert.deepEqual(errors, []);
    assert.ok(samples.connected);
    console.log('JSON bytes at 30 Hz. Relay limits:', { bytesPerSecond: cap, frameBytes: max, sendsPerSecond: rate });
    for (const phase of ['flight', 'loaded', 'combat']) {
      const frames = samples[phase];
      assert.equal(frames.length, 30);
      assert.ok(frames.every(f => f.bots === 11 && f.kit > 0 && f.events === (phase === 'combat' ? 24 : 0)));
      const peak = Math.max(...frames.map(f => f.bytes));
      const total = frames.reduce((n, f) => n + f.bytes, 0);
      const kits = frames.reduce((n, f) => n + f.kit, 0);
      console.log(phase, { peak, bytesPerSecond: total, kitBytesPerSecond: kits, percentOfCap: +(total * 100 / cap).toFixed(1) });
      assert.ok(peak <= max && total <= cap && frames.length <= rate);
    }
  } finally {
    await browser?.close();
    relay.kill();
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
