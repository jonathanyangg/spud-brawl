import test from 'node:test';
import assert from 'node:assert/strict';
import { waveRun } from '../public/modes/wave-rewards.js';

test('full squad runs retain all wave bonuses and leaderboard eligibility',()=>{
  const run=waveRun();
  for (let w=1;w<=12;w++) {
    run.observe(w,10,false);
    run.observe(w,1,false);
    run.observe(w,0,false);
  }
  assert.deepEqual(run.result(12),{first:1,played:12,bonus:720,ranked:true});
});
test('late wave entry, reconnect and handoff count a live wave once',()=>{
  const run=waveRun();
  run.observe(12,5,false);
  run.observe(12,5,false);
  run.observe(11,4,false);
  run.observe(12,2,true);
  assert.deepEqual(run.result(12),{first:12,played:1,bonus:60,ranked:false});
});
test('lull and overrun snapshots alone have no participation value',()=>{
  const run=waveRun();
  run.observe(0,0,false);
  run.observe(12,0,false);
  run.observe(13,20,true);
  assert.deepEqual(run.result(13),{first:0,played:0,bonus:0,ranked:false});
});
test('a missed wave prevents a leaderboard submission even for a wave one starter',()=>{
  const run=waveRun();
  run.observe(1,7,false);
  run.observe(3,5,false);
  assert.deepEqual(run.result(3),{first:1,played:2,bonus:120,ranked:false});
  assert.equal(waveRun().result(0).ranked,false);
});
