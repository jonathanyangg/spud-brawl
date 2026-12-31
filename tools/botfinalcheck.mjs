import test from 'node:test';
import assert from 'node:assert/strict';
import { startFinals, observeFinal, observeBots, advanceFinal } from '../finals.js';
import { chooseRunner } from '../wavelead.js';

const frame = (bt, dd = 0) => ({ v: 1, m: 4, p: [1, 0, 1], lb: 0, ov: 0, dd, bt });
const bot = (id, alive = 1, team = 1) =>
  [id, 'Bot', team, 0, 0, 0, 0, 0, 0, alive, 0, 1 - alive, 0, 0, alive * 100, 0, 0, 0, 0, 0, '', 0, 0];
function room() {
  const peers = new Map(['host', 'ally'].map(id => [id, { team: 0, finals: true, botFinals: true,
    readyState: 1, waveFrame: 0, pres: frame() }]));
  return { game: 'br', peers, inMatch: new Set(peers.keys()), cfg: { sq: 2, teams: 2, fill: 0 } };
}
function start(r = room()) {
  const f = r.final = startFinals(r, 4, 0);
  for (const id of r.peers.keys()) observeFinal(f, id, frame());
  return f;
}
const report = (f, rows) => observeBots(f, 'host', 'host', frame(rows));

test('derive bot seats from lock and preserve legacy behavior for older peers', () => {
  const r = room();
  r.peers.get('ally').botFinals = false;
  assert.equal(startFinals(r, 4, 0), undefined);
  r.peers.delete('ally');
  r.cfg.fill = 1;
  assert.deepEqual(start(r).botTeams, [0, 1, 1]);
  r.cfg.teams = 0;
  assert.equal(start(r).botTeams.length, 11);
});

test('incomplete or invalid initial roster cannot grant a walkover', () => {
  const f = start();
  for (const rows of [null, [], [bot(2)], [bot(1), bot(1)], [bot(3), bot(4, 1, 0)],
    [bot(1), bot(2, 0)], [bot(-1), bot(2)], [bot(2), [3, 'Bot', 1]]])
    assert.equal(report(f, rows), false);
  assert.equal(advanceFinal(f, 50), 15000);
  advanceFinal(f, 15000);
  assert.equal(f.result.fallback, true);
});

test('only complete, matching rows from the current simulator eliminate bots', () => {
  const f = start();
  assert.ok(report(f, [bot(1), bot(2)]));
  const dead = [bot(1, 0), bot(2, 0)];
  assert.equal(observeBots(f, 'host', 'ally', frame(dead)), false);
  assert.equal(observeBots(f, 'ally', 'ally', { ...frame(dead), m: 3 }), false);
  for (const rows of [[bot(1, 0)], [bot(1, 0), bot(3)], [bot(1, 0), bot(2, 0, 0)]])
    assert.equal(report(f, rows), false);
  assert.equal(f.bots.get(1).out, false);
  assert.ok(report(f, [bot(2), bot(1, 0)]));
  assert.equal(advanceFinal(f, 20), undefined);
  assert.ok(observeBots(f, 'ally', 'ally', frame([bot(1), bot(2, 0)])));
  assert.equal(advanceFinal(f, 500), 1100);
  advanceFinal(f, 1100);
  assert.deepEqual(f.result.places, [1, 2]);
});

test('last bot standing beats a wiped duo but a late trade can still draw', () => {
  for (const trade of [false, true]) {
    const f = start();
    report(f, [bot(3), bot(4)]);
    observeFinal(f, 'host', frame([], 1));
    observeFinal(f, 'ally', frame([], 1));
    assert.equal(advanceFinal(f, 0), 600);
    if (trade) report(f, [bot(3, 0), bot(4, 0)]);
    advanceFinal(f, 600);
    assert.equal(f.result.win, trade ? -1 : 1);
  }
});

test('only a fresh synchronized peer can take the simulation, without room permissions', () => {
  const r = room(), f = start(r);
  report(f, [bot(3), bot(4)]);
  const ally = r.peers.get('ally');
  ally.waveFrame = 5100;
  for (const bs of [[], [3], [3, 3], [3, 9]]) {
    ally.pres.bs = bs;
    assert.equal(chooseRunner(r, 5100), null);
  }
  ally.pres.bs = [4, 3];
  ally.pres.lb = 1;
  assert.equal(chooseRunner(r, 5100), null);
  ally.pres.lb = 0;
  r.wave = chooseRunner(r, 5100);
  assert.deepEqual(r.wave, { id: 'ally', match: 4 });
  r.peers.get('host').waveFrame = 5200;
  assert.equal(chooseRunner(r, 5200).id, 'ally');
  assert.equal(r.peers.keys().next().value, 'host');
});

test('two surviving bot teams cannot lock an abandoned lobby indefinitely', () => {
  const r = room();
  r.cfg.teams = 3;
  const f = start(r);
  report(f, [bot(1), bot(2), bot(3, 1, 2), bot(4, 1, 2)]);
  for (const id of r.peers.keys()) observeFinal(f, id, frame([], 1));
  advanceFinal(f, 10);
  assert.equal(f.result, null);
  for (const id of r.peers.keys()) observeFinal(f, id, { ...frame([], 1), lb: 1 });
  advanceFinal(f, 100);
  assert.deepEqual(f.result, { t: 'final', m: 4, fallback: true });
});
