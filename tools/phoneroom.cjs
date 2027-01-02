// node tools/teammatch.cjs --invite --phoneroom
const assert = require('node:assert/strict');
module.exports = async ({host,phone,draw,wait,url,code,shot,both}) => {
  const tap = id => phone.tap('[data-f="'+id+'"]');
  const resize = async (width,height) => {
    await phone.setViewportSize({width,height});
    await phone.evaluate(() => window.dispatchEvent(new Event('resize')));
  };
  await phone.goto(url,{timeout:120000});
  await phone.waitForLoadState('networkidle');
  await tap('new');
  await shot('create');
  const fits = async () => {
    assert.ok(await phone.evaluate(() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      const card = rect('#card'), action = rect('#makeBtn'), settings = rect('.roomOptions');
      return card.width>0 && rect('#hd').bottom<=card.top && card.bottom<=action.top &&
        action.bottom<=settings.top && settings.bottom<=rect('#ft').top+1 &&
        document.elementFromPoint(action.x+10,action.y+10)?.closest('#makeBtn');
    }),'Map, Create and settings fit the screen');
  };
  await fits();
  await tap('mode');
  await tap('m_tdm');
  await tap('card');
  await shot('maps');
  await tap('p_dunes');
  assert.equal(await phone.textContent('#card .ov'),'Dunes');
  assert.match(await phone.textContent('#makeBtn'),/Team Deathmatch/);
  await tap('o_pub');
  assert.equal(await phone.evaluate(()=>__spud.settings.pub),true);
  assert.match(await phone.textContent('#makeBtn'),/Public/);
  await resize(390,844);
  await shot('public');
  await fits();
  await tap('o_pub');
  assert.match(await phone.textContent('#makeBtn'),/Code only/);
  await phone.fill('#roomIn','bad code');
  await tap('make');
  assert.equal(await phone.$eval('#roomIn',e=>e.validity.valid),false);
  await phone.fill('#roomIn',code.toUpperCase());
  await tap('inv');
  await wait(phone,()=>!!window.copied);
  assert.equal(await phone.evaluate(()=>window.copied),url+'#room='+code);
  await shot('copied');
  await phone.focus('#roomIn');
  await phone.evaluate(()=>document.querySelector('#roomIn').setSelectionRange(3,6));
  await resize(844,390);
  await resize(320,568);
  await wait(phone,()=>!document.querySelector('[data-f=inv]').textContent.includes('Copied'));
  await shot('aftercopy');
  assert.deepEqual(await phone.evaluate(()=>[document.activeElement.id,document.activeElement.selectionStart,document.activeElement.selectionEnd]),['roomIn',3,6]);

  await fits();
  await tap('make');
  await wait(phone,()=>__spud.state==='lobby' && __spud.net.status==='ready');
  await host.goto(await phone.evaluate(()=>window.copied),{timeout:120000});
  await both(pg=>wait(pg,()=>__spud.state==='lobby' && __spud.net.remotes.size===1));
  await both(draw);
  await shot('joined');
  for (const pg of [phone,host]) {
    assert.deepEqual(await pg.evaluate(()=>[__spud.game,__spud.net.map,__spud.net.pub,__spud.settings.room]),['tdm','dunes',false,code]);
  }
  console.log('Touch host, preview, privacy, code selection, rotation and invite join passed');
};
