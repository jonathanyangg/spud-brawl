import test from 'node:test';
import assert from 'node:assert/strict';
import { canEnterRound, inviteRound, countdown, readyAction, readyMessage, soloBots } from '../public/readiness.js';

const room = () => ({ status:'ready', ready:true, host:'a', myPeer:'a', remotes:new Map([['b',{ ready:true }]]) });

test('only the leader can start, after three uninterrupted seconds', () => {
  const net=room();
  const vote=countdown(net,0,true,100);
  assert.equal(vote.left,3);
  net.goAt=vote.deadline;
  assert.equal(countdown(net,0,true,3099).start,false);
  assert.equal(countdown(net,0,true,3100).start,true);
  net.host='b';
  const guest=countdown(net,0,true,3200);
  assert.equal(guest.start,false);
  assert.equal(readyMessage(guest,true,false),'Starting rematch…');
});

test('incomplete roster, pending finals and disconnected sockets cannot start', () => {
  for (const blocked of [{catchup:1},{status:'connecting'},{host:null},{finals:3},{unlockDue:true},{ready:false}]) {
    const net={...room(),goAt:500,...blocked};
    const state=countdown(net,0,true,600);
    assert.equal(state.deadline,0);
    assert.equal(state.start,false);
    assert.doesNotMatch(readyMessage(state,net.ready,true),/0 players|Starting|Everyone is ready/);
  }
  const alive=countdown(room(),1,false,100);
  assert.equal(alive.go,false);
  assert.match(readyMessage(alive,true,false),/Waiting for this match to end/);
});

test('counts include self and cancellation restarts the entire timer', () => {
  const net=room();
  net.goAt=2000;
  net.remotes.get('b').ready=false;
  const stopped=countdown(net,0,false,1999);
  assert.equal(stopped.waiting,1);
  assert.equal(stopped.deadline,0);
  assert.match(readyMessage(stopped,true,false),/You’re ready.*1 player/);
  net.goAt=stopped.deadline;
  net.remotes.get('b').ready=true;
  assert.equal(countdown(net,0,false,2000).deadline,5000);
  net.ready=false;
  assert.equal(readyMessage(countdown(net,0,true,2000),false,true),'Everyone else is ready.');
  assert.equal(readyAction(true),'Cancel ready');
  assert.equal(readyAction(false),'Ready up');
});

test('solo and full rooms give actionable instructions',()=>{
  const net=room();
  net.ready=false;
  net.remotes.clear();
  assert.match(readyMessage(countdown(net,0,true,0),false,true),/invite friends/);
  for(let i=0;i<11;i++) net.remotes.set(i,{ready:i<10});
  assert.match(readyMessage(countdown(net,0,false,0),false,false),/10 of 12 ready/);
});

test('an interrupted multiplayer vote never expires into a solo match',()=>{
  for (const lobby of [true,false]) {
    const net={...room(),partyHold:true,goAt:1000};
    net.remotes.clear();
    const held=countdown(net,0,lobby,90000);
    assert.equal(held.canSolo,true);
    assert.equal(held.deadline,0);
    assert.equal(held.start,false);
    assert.match(readyMessage(held,true,lobby),/another player/);
    net.goAt=held.deadline;
    net.remotes.set('b',{ready:false});
    assert.equal(countdown(net,0,lobby,90001).canSolo,false);
    net.remotes.get('b').ready=true;
    assert.equal(countdown(net,0,lobby,90002).deadline,93002);
  }
});

test('solo choice requires the connected leader and a completely settled room',()=>{
  const base={...room(),partyHold:true,remotes:new Map()};
  for(const patch of [{host:'b'},{host:null},{catchup:1},{finals:2},{unlockDue:true},{status:'connecting'},{ready:false}]) {
    const state=countdown({...base,...patch},0,true,5000);
    assert.equal(state.canSolo,false);
    assert.equal(state.go,false);
  }
  assert.equal(countdown(base,1,false,5000).canSolo,false);
  for(const lobby of [true,false]) {
    const solo=countdown({...base,partyHold:false},0,lobby,5000);
    assert.equal(solo.deadline,8000);
    assert.match(readyMessage(solo,true,lobby),/solo/i);
  }
});

test('private practice is limited to settled solo rooms with direct opponent counts',()=>{
  const net={...room(),remotes:new Map(),cfg:{bots:0},pub:false};
  for(const game of ['ffa','gungame','moon','snipe']) {
    assert.equal(soloBots(net,game),0);
    assert.equal(soloBots({...net,cfg:{bots:3}},game),3);
  }
  for(const game of ['br','dom','tdm','zombies','fest','aim']) assert.equal(soloBots(net,game),null);
  for(const change of [{pub:true},{pub:undefined},{cfg:null},{host:'b'},{remotes:room().remotes},
      {status:'connecting'},{catchup:1},{finals:2},{unlockDue:true}]) {
    assert.equal(soloBots({...net,...change},'ffa'),null);
  }
});

test('live invitations show the best human or bot score only for the current leader round',()=>{
  const host={m:2,kills:4};
  const net={...room(),host:'b',m:2,lobbyFrom:1,remotes:new Map([['b',host],['c',{m:1,kills:20}]]),bots:new Map([['b1',{kills:19}]])};
  assert.deepEqual(inviteRound(net,'ffa',20),{lead:19,finished:false});
  for (const change of [{catchup:1},{status:'connecting'},{host:'a'},{lobbyFrom:2},{m:3},{finals:2}])
    assert.equal(inviteRound({...net,...change},'ffa',20),null);
  for (const mode of ['br','dom','tdm','zombies']) assert.equal(inviteRound(net,mode,20),null);
  host.lobby=true;
  assert.equal(inviteRound(net,'ffa',20),null);
  host.lobby=false;
  host.over=true;
  assert.ok(inviteRound(net,'ffa',20).finished);
});

test('late vote skips the deciding presence and remains valid for a new round',()=>{
  const net={...room(),m:2,bots:new Map()};
  const enter = patch=>canEnterRound(net,'ffa',{m:2,k:19,...patch},20);
  assert.ok(enter({}));
  for (const patch of [{m:1},{ov:1},{k:20},{bt:[[1,'Bot',-1,0,0,0,0,0,0,1,20]]}]) assert.equal(enter(patch),false);
  net.remotes.set('c',{m:2,kills:20});
  assert.equal(enter({}),false);
  assert.equal(enter({m:3,k:0}),true);
  assert.ok(canEnterRound(net,'tdm',{m:3,k:20},20));
});

test('team invitations use the current simulator and ignore individual kills',()=>{
  const net={...room(),host:'b',m:2,lobbyFrom:1};
  net.remotes.set('b',{m:2,kills:30,inviteTotals:[19,6],over:false});
  net.remotes.set('c',{m:2,kills:0,inviteTotals:[149,25],over:false});
  net.wave={match:2,id:'c'};
  assert.deepEqual(inviteRound(net,'tdm',20),{totals:[19,6],finished:false});
  assert.deepEqual(inviteRound(net,'dom',150),{totals:[149,25],finished:false});
  net.remotes.get('c').inviteTotals=null;
  assert.equal(inviteRound(net,'dom',150),null);
  net.wave=null;
  net.remotes.get('b').inviteTotals=[17,20];
  assert.ok(inviteRound(net,'tdm',20).finished);
});

test('team finish blocks entry before results arrive, but not the next round',()=>{
  for (const game of ['tdm','dom']) {
    const net={m:3};
    const limit=game==='dom'?150:20;
    const scores=n=>game==='dom'?{dom:[0,0,0,-1,-1,-1,7,n],tsc:[0,0]}:{tsc:[7,n]};
    const enter=(m,n,ov=0)=>canEnterRound(net,game,{m,k:35,ov,...scores(n)},limit);
    assert.equal(enter(3,limit-1),true);
    assert.equal(enter(3,limit),false);
    assert.equal(enter(3,limit-1,1),false);
    assert.equal(enter(2,0),false);
    assert.equal(enter(4,0),true);
  }
});

test('wave invitations follow the active runner only for its assigned round',()=>{
  const net={...room(),host:'b',m:2,lobbyFrom:1};
  const wave={number:2,left:10,over:false};
  net.remotes.set('b',{m:2,inviteWave:wave});
  const invite=()=>inviteRound(net,'zombies',0);
  assert.deepEqual(invite(),{wave,finished:false});
  net.wave={match:2,id:'c'};
  assert.equal(invite(),null);
  net.remotes.set('c',{m:2,inviteWave:{number:3,left:0,over:false}});
  assert.equal(invite().wave.number,3);
  net.remotes.get('c').inviteWave.over=true;
  assert.ok(invite().finished);
  net.wave.match=1;
  assert.equal(invite().wave.number,2);
  net.catchup=1;
  assert.equal(invite(),null);
});

test('overrun and incomplete handoff frames cannot start an invite or block the next match',()=>{
  const net={m:2,wave:{match:2,id:'c'}};
  const z={w:2,n:10,l:[],o:0};
  const enter=patch=>canEnterRound(net,'zombies',{m:2,z,...patch},0);
  assert.ok(enter({}));
  for(const patch of [{m:1},{ov:1},{z:null},{z:{...z,o:1}},{z:{...z,n:-1}},{z:{...z,l:null}}])
    assert.equal(enter(patch),false);
  assert.ok(enter({m:3,z:{w:0,n:0,l:[],o:0}}));
  net.wave=null;
  assert.equal(enter({z:{...z,o:1}}),false);
});
