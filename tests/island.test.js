import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { Scene } from 'three';
import WebSocket from 'ws';
import { groundHit, inland, stayInland, terrainY } from '../public/maps/ridge.js';
import { GAMES, KNIFE } from '../public/config.js';
import { MAPS, mapFor, botCap, botOptions, recommendedBots, suggestedTeams, maxTeams } from '../public/maps.js';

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

const rockCard = '/ui/map-rock.v2.webp';
test('the server serves the Alcatraz map card as WebP', async () => {
  const response = await fetch(origin + rockCard);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  assert.match(bytes.toString('latin1', 8, 16), /^WEBPVP8[ LX]$/);
});

test('the ridge blocks fire, supports drops and constrains the irregular coast', () => {
  assert.deepEqual([-48, 0, 31, 44].map(x => terrainY(x, 0)), [5, 9, 5.25, 0]);
  assert.equal(groundHit({ x: 0, y: 60, z: 0 }, { x: 0, y: -1, z: 0 }, 100), 51);
  const shot = y => groundHit({ x: 45, y, z: 0 }, { x: -1, y: 0, z: 0 }, 100);
  assert.ok(Math.abs(shot(3) - 11) < 0.11);
  assert.equal(shot(10), 100);
  assert.ok(!inland(65, 60) && inland(-20, 85));
  for (let z = -115; z < 116; z++) for (const x of [-100, 100]) {
    const p = stayInland({ x, z });
    assert.ok(inland(p.x, p.z, 1.4));
  }
});

test('each map has a playable preset and only Alcatraz can go up to 50 bots', () => {
  for (const map of Object.keys(MAPS)) {
    const g = mapFor('ffa', map) === map ? 'ffa' : 'br';
    const rec = recommendedBots(map, g);
    assert.ok(botOptions(map, g).includes(rec) && rec > 0);
    assert.equal(botOptions(map, g, true)[0], 0);
    assert.ok(botOptions(map, g).every(n => n <= botCap(map, g)));
    assert.equal(botCap(map, g), map === 'rock' ? 50 : 11);
    for (const sq of [2,3,4]) {
      assert.ok(maxTeams(sq, map) * sq <= botCap(map, 'br') + 1);
      assert.ok(suggestedTeams(sq, map) <= maxTeams(sq, map));
    }
  }
  assert.equal(botCap('rock', 'ffa'), 11);
  assert.equal(botOptions('rock', 'br').at(-1), 50);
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

test('baked sunlight fits the current Alcatraz and Drydock surfaces', async t => {
  const ctx = new Proxy({}, { get: () => () => ctx, set: () => true });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const { clearMap, separateFaces } = await import('../public/kit.js');
  const { layout } = await import('../public/lightmap.js');
  const scene = new Scene();
  for (const name of ['rock', 'drydock']) {
    clearMap(scene);
    (await import('../public/maps/' + name + '.js')).default();
    separateFaces();
    const { width, height, faces } = layout(name);
    const png = readFileSync(new URL('../public/textures/baked-' + name + '.png', import.meta.url));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height], 'Rebake ' + name);
    assert.equal(faces.filter(f => f.ridge).length, name === 'rock' ? 1 : 0);
  }
  clearMap(scene);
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
  assert.equal(rock.loot.length, 45);
  for (const [x, z] of [...rock.spawns, ...rock.loot]) assert.ok(inland(x, z, 1.45), 'reachable land at ' + [x, z]);
  for (const [x, z, y] of rock.loot) {
    const at = `chest at ${x}, ${z}, height ${y}`;
    assert.ok(Math.max(Math.abs(x), Math.abs(z)) < world.LIMIT && y >= 0, at + ' in bounds');
    const column = world.boxes.filter(({ min, max }) => x >= min.x && x <= max.x && z >= min.z && z <= max.z);
    assert.ok(y === world.groundAt(x,z) || column.some(b => Math.abs(b.max.y - y) < 0.01), at + ' has a floor');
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
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS|WebGLProgram:/.test(msg.text())) errors.push(msg.text().slice(0,1000)); });
  await page.addInitScript(() => localStorage.setItem('spudbrawl', JSON.stringify({
    game: 'ffa', map: 'depot', mode: 'bots', quality: 'performance', bots: 3, sq: 1,
  })));
  await page.goto(origin);
  await page.waitForFunction(() => window.__spud?.state === 'menu');
  await page.click('[data-f="map"]');
  const island = page.locator('[data-f="p_rock"]');
  assert.match(await island.innerText(), /Battle Royale/);
  await island.hover();
  assert.equal(await page.textContent('#card .cp span'), GAMES.br);
  await island.click();
  assert.equal(await page.textContent('[data-f="mode"] .v'), GAMES.br);
  assert.equal(await page.textContent('#card .ov'), MAPS.rock);
  await page.click('[data-f="map"]');
  assert.equal(await page.locator('[data-f="p_island"]').count(), 1);
  assert.match(await page.locator('[data-f="p_rock"] .v').innerText(), /19 bots/);
  await page.click('[data-f="p_rock"]');
  assert.equal(await page.textContent('#card .ov'), MAPS.rock);
  const count = () => page.evaluate(() => window.__spud.settings.bots);
  assert.equal(await count(), recommendedBots('rock', 'br'));
  assert.match(await page.textContent('[data-f="o_bots"]'), /50 max/);
  const options = botOptions('rock','br');
  for (let i = options.indexOf(await count()); i < options.length - 1; i++)
    await page.click('[data-f="o_bots"]');
  assert.equal(await count(), 50);
  await page.click('[data-f="map"]');
  await page.click('[data-f="p_island"]');
  assert.equal(await count(), recommendedBots('island','br'));
  await page.click('[data-f="map"]');
  await page.click('[data-f="p_rock"]');
  assert.equal(await count(), 50, 'restore the manual Alcatraz choice');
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
  const roster = await page.evaluate(() => window.__spud.ents.filter(e => e.ai).map(e => e.name));
  assert.equal(roster.length, 50);
  assert.equal(new Set(roster).size, 50);
  await page.keyboard.press('F3');
  await page.waitForFunction(() => /WebGL.*update .* ms/.test(document.querySelector('#dbg').textContent));
  assert.match(await page.locator('#dbg').textContent(), /Frame p95 .* ms · \d+ frames/);
  await page.keyboard.press('F3');
  await page.keyboard.down('l');
  const scores = page.locator('#board .scoreList');
  await scores.waitFor();
  assert.equal(await scores.locator('tr').count(), 52);
  const before = await scores.evaluate(el => el.scrollTop);
  await page.keyboard.press('PageDown');
  if (before === await scores.evaluate(el => el.scrollTop)) await page.keyboard.press('PageUp');
  assert.notEqual(await scores.evaluate(el => el.scrollTop), before);
  await page.keyboard.up('l');
  const smallWidth = await page.locator('#minimap').evaluate(el => el.width);
  await page.keyboard.press('m');
  await page.waitForFunction(width => {
    const map = document.querySelector('#hud.mapOpen #minimap.big');
    return map && map.width > width && map.width === map.height;
  }, smallWidth);
  await page.keyboard.press('m');
  await page.locator('#hud:not(.mapOpen) #minimap:not(.big)').waitFor();
  // Early in BR, a visible opponent 5% closer than the human must win the scan.
  const play = await page.evaluate(async () => {
    const { updateBot } = await import('/bots.js');
    const { moveEntity } = await import('/game.js');
    const { player, ents } = window.__spud;
    const [a,b] = ents.filter(e => e.ai);
    for (const [actor, x] of [[a,-49],[b,-45.2],[player,-45]]) {
      actor.pos.set(x, 5, 0); actor.drop = null; actor.alive = true;
      actor.vel.set(0,0,0); actor.knock = false; actor.onGround = true;
    }
    a.ai.nextScan = 0;
    updateBot(a, 1/60);
    const botFirst = a.ai.visible && a.ai.target === b;
    player.pos.set(40, 0, 0);
    player.vel.set(-6, 0, 0);
    for (let i = 0; i < 150; i++) moveEntity(player, 1/60);
    const uphill = player.pos.y;
    player.vel.set(6, 0, 0);
    for (let i = 0; i < 150; i++) moveEntity(player, 1/60);
    return { botFirst, uphill, downhill: player.pos.y, grounded: player.onGround };
  });
  assert.deepEqual(play, { botFirst: true, uphill: 9, downhill: 0, grounded: true });
  assert.deepEqual(errors, []);
});

test('the shared Alcatraz link prepares a playable solo match even after an online session', { skip: !chromium }, async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 800, height: 500 } });
  if (!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')))
    return t.skip('WebGL 2 unavailable in this browser');
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS|WebGLProgram:/.test(msg.text())) errors.push(msg.text().slice(0,1000)); });
  await page.addInitScript(() => localStorage.setItem('spudbrawl', JSON.stringify({
    mode: 'online', game: 'tdm', map: 'yard', bots: 0, sq: 4, quality: 'performance', music: false,
  })));
  await page.goto(origin + '/?map=alcatraz&keep=1');
  await page.waitForSelector('#playBtn');
  assert.equal(new URL(page.url()).search, '?keep=1');
  assert.match(await page.textContent('#playBtn'), /Battle Royale on Alcatraz/);
  await page.click('#playBtn');
  const landed = await page.evaluate(async () => {
    const s = window.__spud;
    const { currentMap } = await import('/world.js');
    const bots = s.ents.filter(e => e.ai).length;
    const start = [currentMap, s.game, s.settings.mode, s.settings.sq, bots, s.state, s.player.drop?.stage];
    // Advance the real match through automatic ejection and descent.
    for (let n = 0; n < 100 && s.player.drop; n++) s.step(10, false);
    return [start, !s.player.drop, Number.isFinite(s.player.pos.y)];
  });
  assert.deepEqual(landed, [['rock', 'br', 'bots', 1, 19, 'playing', 'ride'], true, true]);
  assert.deepEqual(errors, []);
});
