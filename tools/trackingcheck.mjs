import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newProgress } from '../public/progress.js';
import { islandGoalHint, ladderGoalHint, goalRestriction, trackedTarget, matchProgress } from '../public/mastery.js';
import { readTrack, saveTrack } from '../public/tracking.js';

const gold = { wi:0, camo:'gold' };
const desert = { wi:1, camo:'desert' };

test('tracking follows the weapon across slot changes and compatible modes', () => {
  const p = newProgress();
  p.loadout = [1,2,0];
  for (const mode of ['ffa','tdm','dom','zombies','br','gungame']) {
    assert.deepEqual(trackedTarget(p, mode, 1, gold), {...gold,goals:[['Kills',0,250],['Headshots',0,50]]});
  }
  for (const mode of ['aim','snipe','moon']) assert.equal(trackedTarget(p,mode,undefined,gold),null);
  p.loadout = [1,2];
  assert.equal(trackedTarget(p,'ffa',1,gold),null);
  assert.equal(trackedTarget(p,'br',1,gold).wi,0);
  for (const camo of ['factory','nebula','unknown']) assert.equal(trackedTarget(p,'br',1,{wi:0,camo}),null);
});

test('a different weapon scoring never advances the pin, completed goals revert to automatic', () => {
  const p = newProgress();
  p.wk[0] = 250; p.wh[0] = 49;
  const kills = [0,4,0,0,0,0], heads = kills.map(()=>0);
  const report = matchProgress(p,'ffa',kills,heads,[],1,gold);
  assert.equal(report.summary,'No SMG kills this match');
  assert.equal(report.rows[1].previous,49);
  assert.equal(report.rows[1].text,'1 headshot left');
  p.wh[0]++;
  assert.equal(matchProgress(p,'ffa',kills,heads,[],1,gold).target.wi,1);
  assert.equal(matchProgress(p,'aim',kills,heads,[],1,gold),null);
});

test('guest, signed-in users and unavailable storage stay separate without changing progression', () => {
  const p = newProgress(), before = JSON.stringify(p), data = new Map();
  globalThis.localStorage = {
    getItem:k=>data.get(k) ?? null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)
  };
  saveTrack(null,gold);
  saveTrack('a',desert);
  assert.equal(readTrack('b',p),null);
  assert.deepEqual(readTrack('a',p),desert);
  assert.deepEqual(readTrack(undefined,p),gold);
  localStorage.setItem = () => {throw Error('quota');};
  assert.equal(saveTrack('a',gold),false);
  assert.deepEqual(readTrack('a',p),gold);
  assert.equal(JSON.stringify(p),before);
  p.wk[0]=250; p.wh[0]=50;
  assert.equal(readTrack(null,p),null);
  assert.equal(readTrack(null,newProgress()),null);
  for (const value of ['bad','null','{"wi":99,"camo":"gold"}','{"wi":0,"camo":"invalid"}']) {
    data.set('spudbrawl-track-guest',value);
    assert.equal(readTrack(null,p),null);
  }
  delete globalThis.localStorage;
});

test('only a finish earned this round keeps a completed pin in focus after mixed kills', () => {
  const p = newProgress();
  p.wk[0] = 10; p.wk[1] = 3;
  const kills = [1,3,0,0,0,0], heads = kills.map(() => 0);
  const report = key => matchProgress(p,'ffa',kills,heads,[{key}],1,{wi:0,camo:'woodland'});
  const next = report('c0woodland');
  assert.equal(next.heading,'Next camo');
  assert.equal(next.target.wi,0);
  assert.equal(next.target.camo,'desert');
  assert.deepEqual(next.rows,[{count:10,total:25,previous:9,text:'15 kills left'}]);
  assert.equal(report('c1woodland').target.wi,1);
  assert.equal(report('c0desert').target.wi,1);
});

test('the paused goal explanation agrees with mode, loadout and held weapon eligibility', () => {
  const p = newProgress();
  p.loadout = [1,2,3];
  for (const [mode, held, reason] of [
    ['aim',0,'Practice gives no camo progress'], ['snipe',2,'Sniper only'],
    ['moon',5,'Knife only'], ['ffa',1,'Add SMG to your loadout'],
    ['ffa',0,''], ['br',2,''], ['gungame',3,'']
  ]) {
    assert.equal(goalRestriction(p,mode,held,0),reason);
    assert.equal(!!trackedTarget(p,mode,held,gold),!reason);
  }
  assert.equal(goalRestriction(p,'snipe',undefined,2),'');
  assert.equal(goalRestriction(p,'moon',undefined,5),'');
});

test('Island hints use the live weapon identity across reorders and same-slot trades', () => {
  assert.equal(islandGoalHint(5,undefined), 'Starting weapon');
  assert.equal(islandGoalHint(0,undefined), 'Loot on Island');
  const guns = [{id:5},{id:2},{id:0}];
  assert.equal(islandGoalHint(0,0,guns), 'In hand');
  assert.equal(islandGoalHint(5,2,guns), 'Holding Sniper · Switch to Knife');
  guns.reverse();
  assert.equal(islandGoalHint(0,2,guns), 'Holding Sniper · Switch to SMG');
  guns[0] = {id:1};
  assert.equal(islandGoalHint(0,2,guns), 'Holding Sniper · Loot SMG');
});

test('Gun Game distinguishes future, active, passed and final tracked stages', () => {
  assert.equal(ladderGoalHint(2,3,1),'Holding AR · 5 kills to Sniper');
  assert.equal(ladderGoalHint(0,0,3),'1 kill to Shotgun');
  assert.equal(ladderGoalHint(0,2,6),'Holding Sniper · Tracked stage passed');
  assert.equal(ladderGoalHint(5,5,10),'1 kill to win');
});
