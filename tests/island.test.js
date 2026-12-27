import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { Scene } from 'three';
import WebSocket from 'ws';
import { GAMES, KNIFE } from '../public/config.js';
import { MAPS, mapFor } from '../public/maps.js';

let server, origin;
before(async () => {
  // Let the OS pick an unused port and isolate the game from account and payment credentials.
  server = spawn(process.execPath, ['server.js'], {
    cwd: new URL('../', import.meta.url), env: { PORT: '0' }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [ready] = await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) });
  origin = String(ready).match(/http:\/\/localhost:\d+/)?.[0];
  assert.ok(origin && !origin.endsWith(':0'), 'server reported its listening port');
});
after(() => server?.kill());

const rockCard = '/ui/map-rock.v1.webp';
test('the server serves the Alcatraz map card as WebP', async () => {
  const response = await fetch(origin + rockCard);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  assert.match(bytes.toString('latin1', 8, 16), /^WEBPVP8[ LX]$/);
});

test('both islands remain exclusive to Battle Royale', () => {
  assert.notEqual(MAPS.rock, MAPS.island);
  for (const map of ['island', 'rock']) {
    for (const game of Object.keys(GAMES)) assert.equal(mapFor(game, map), game === 'br' ? map : 'depot');
  }
  assert.equal(mapFor('br', 'depot'), 'depot');
  assert.equal(mapFor('br', 'unknown'), 'depot');
});

test('public rooms keep the leader’s island through joins and switch both players together', async t => {
  async function enter(id, map) {
    const params = new URLSearchParams({ id, room: 'maptest', key: crypto.randomUUID(), map, game: 'br', pub: 1, sq: 2 });
    const socket = new WebSocket(origin.replace('http:', 'ws:') + '/ws?' + params);
    t.after(() => socket.terminate());
    const welcome = await roomState(socket);
    assert.equal(welcome.map, 'rock');
    return socket;
  }
  async function roomState(ws) {
    const [data] = await once(ws, 'message', { signal: AbortSignal.timeout(5000) });
    const message = JSON.parse(data);
    assert.equal(message.t, 'room');
    return message;
  }
  const host = await enter('host1', 'rock'), guest = await enter('guest2', 'island');
  for (const [settings, map] of [[{ map: 'island' }, 'island'], [{ map: 'rock' }, 'rock'], [{ game: 'ffa' }, 'depot']]) {
    const update = Promise.all([roomState(host), roomState(guest)]);
    host.send(JSON.stringify({ t: 'set', ...settings }));
    for (const state of await update) assert.equal(state.map, map);
    const list = await (await fetch(origin + '/rooms')).json();
    assert.deepEqual(list.map(r => [r.code, r.map, r.players]), [['maptest', map, 2]]);
  }
});

test('rebuilding Alcatraz after Spud Island preserves spawn, collision and loot order', async t => {
  // Match tools/mapcheck.mjs's headless canvas for procedural surface textures.
  const ctx = new Proxy({}, { get: () => () => ctx, set: () => true });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const world = await import('../public/world.js');
  const scene = new Scene();
  function build(id) {
    assert.equal(world.loadMap(scene, id), id);
    assert.ok(world.SPAWNS.length >= 12);
    assert.ok(world.CHESTS.length >= 12);
    assert.ok(world.HALF > 0 && world.HALF <= world.LIMIT);
    return { spawns: [...world.SPAWNS], loot: [...world.CHESTS], vehicles: [...world.VEHICLES],
      solids: world.boxes.map(b => [...b.min.toArray(), ...b.max.toArray()]) };
  }
  const rock = build('rock');
  assert.equal(new Set(rock.loot.map(p => p.join(','))).size, rock.loot.length, 'unique chest positions');
  for (const [x, z, y] of rock.loot) {
    const at = `chest at ${x}, ${z}, height ${y}`;
    assert.ok(Math.max(Math.abs(x), Math.abs(z)) < world.LIMIT && y >= 0, at + ' in bounds');
    const column = world.boxes.filter(({ min, max }) => x >= min.x && x <= max.x && z >= min.z && z <= max.z);
    assert.ok(y === 0 || column.some(b => Math.abs(b.max.y - y) < 0.01), at + ' has a floor');
    assert.ok(!column.some(b => b.min.y < y + 0.72 && b.max.y > y + 0.01), at + ' clear of walls');
  }
  assert.notDeepEqual(build('island').loot, rock.loot);
  assert.deepEqual(build('rock'), rock);
});

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}
test('a player can pick Alcatraz from the BR menu and start a real drop', { skip: !chromium }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1024, height: 650 } });
  if (!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
    return t.skip('WebGL 2 unavailable in this browser');
  }
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('spudbrawl', JSON.stringify({
    game: 'ffa', map: 'depot', mode: 'bots', quality: 'performance', bots: 3, sq: 1,
  })));
  await page.goto(origin);
  await page.waitForFunction(() => window.__spud?.state === 'menu');
  await page.click('[data-f="map"]');
  assert.equal(await page.locator('[data-f="p_rock"], [data-f="p_island"]').count(), 0);
  await page.click('[data-f="p_depot"]');
  await page.click('[data-f="mode"]');
  await page.click('[data-f="m_br"]');
  await page.click('[data-f="map"]');
  assert.equal(await page.locator('[data-f="p_island"]').count(), 1);
  await page.click('[data-f="p_rock"]');
  assert.equal(await page.textContent('#card .ov'), MAPS.rock);
  const preview = await page.locator('#card .ph').evaluate(async el => {
    const image = new Image();
    image.src = getComputedStyle(el).backgroundImage.slice(5, -2); // url("…")
    await image.decode();
    return new URL(image.src).pathname;
  });
  assert.equal(preview, rockCard);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl')).map), 'rock');
  await page.click('#playBtn');
  const state = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    const { currentMap, CHESTS } = await import('/world.js');
    const { FLIGHT, CH, player, storm, game } = window.__spud;
    return { currentMap, game, storm: storm.on, drop: FLIGHT.on && FLIGHT.inStart < FLIGHT.inEnd,
      loot: CH.list.length === CHESTS.length && CH.list.length > 0, guns: player.guns.map(g => g.id) };
  });
  assert.deepEqual(state, { currentMap: 'rock', game: 'br', storm: true, drop: true, loot: true, guns: [KNIFE] });
  // A low graphics tier must keep the skinned model, including at aerial distance.
  await page.waitForFunction(() => {
    const bots = window.__spud.ents.filter(e => e.ai);
    return bots.length && bots.every(e => e.mesh?.userData.model?.root?.isObject3D);
  });
  const smallWidth = await page.locator('#minimap').evaluate(el => el.width);
  await page.keyboard.press('m');
  await page.waitForFunction(width => {
    const map = document.querySelector('#hud.mapOpen #minimap.big');
    return map && map.width > width && map.width === map.height;
  }, smallWidth);
  await page.keyboard.press('m');
  await page.locator('#hud:not(.mapOpen) #minimap:not(.big)').waitFor();
  assert.deepEqual(errors, []);
});
