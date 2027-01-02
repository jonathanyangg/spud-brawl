import test from 'node:test';
import assert from 'node:assert/strict';
import { waveBest, waveGoal, finishRecord } from '../public/modes/wave-record.js';

function storage(t) {
  const data = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:key=>data.get(key), setItem:(key,value)=>data.set(key,value)
  }});
  t.after(()=>{
    if (original) Object.defineProperty(globalThis,'localStorage',original);
    else delete globalThis.localStorage;
  });
  return data;
}

test('only a new full-run best advances the target', t=>{
  storage(t);
  assert.equal(waveGoal(waveBest())[1],'Reach wave 2');
  const finish = (wave, complete=true)=>finishRecord(undefined,undefined,wave,complete);
  assert.deepEqual(finish(6),{best:6,improved:true});
  assert.deepEqual(finish(12,false),{best:6,improved:false});
  for (const wave of [6,3,-1,Infinity,NaN,1.5]) assert.equal(finish(wave).improved,false);
  assert.deepEqual(waveGoal(waveBest()),['Device best · Wave 6','Reach wave 7']);
});

test('guest and accounts stay separate across switches and shared devices',t=>{
  storage(t);
  finishRecord(undefined,undefined,3,true);
  finishRecord('a','a',9,true);
  assert.equal(finishRecord('a','b',20,true),null);
  assert.equal(finishRecord(undefined,'a',10,true),null);
  assert.deepEqual([waveBest(),waveBest('a'),waveBest('b')],[3,9,0]);
});

test('invalid data is ignored and blocked writes preserve the session best',t=>{
  const data = storage(t);
  data.set('spudbrawl-wave-user-offline','NaN');
  assert.equal(waveBest('offline'),0);
  localStorage.setItem=()=>{throw Error('quota');};
  finishRecord('offline','offline',8,true);
  assert.equal(waveBest('offline'),8);
  data.set('spudbrawl-wave-user-offline','12');
  assert.equal(waveBest('offline'),12);
});

test('first objective, previous best, skipped waves and terminal frames',async()=>{
  const {waveTargetNumber,waveStatus}=await import('../public/modes/wave-record.js');
  const {waveRun}=await import('../public/modes/wave-rewards.js');
  const run=waveRun();
  const status=(best,wave)=>waveStatus(best,wave,run.result(wave).ranked);
  assert.equal(waveTargetNumber(0),2);
  assert.equal(waveTargetNumber(4),5);
  assert.equal(status(1,0)[1],'Reach wave 2');
  run.observe(1,6,false);
  assert.equal(status(1,1)[1],'Reach wave 2');
  run.observe(2,4,true);
  assert.equal(status(1,2)[0],'Partial run');
  run.observe(2,4,false);
  assert.deepEqual(status(0,2),['Goal reached','Wave 2']);
  assert.deepEqual(status(1,2),['Best beaten','Wave 2']);
  run.observe(4,7,false);
  assert.equal(status(1,4)[0],'Partial run');
});
