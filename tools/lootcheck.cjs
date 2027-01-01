// node tools/vehiclematch.cjs --loot. Three squadmates and a real local relay.
const assert = require('node:assert/strict');

module.exports = async function loot(clients, wait) {
  const [host, mate, observer] = clients;
  const all = fn => Promise.all(clients.map(fn));
  await all(page => wait(page, () => qa.net.lootMatch === qa.net.m));
  const capture = async name => {
    if (!process.env.CAPTURE_DIR) return;
    await mate.evaluate(name => {
      const target = name === 'supply' ? qa.game.SUPPLY.crate : __spud.CH.byId.get(qa.gun);
      const dx = target.x - qa.chest.x, dz = target.z - qa.chest.z;
      qa.go(target);
      qa.player.yaw = name === 'supply' ? 0 : Math.atan2(dx, dz);
      qa.player.pitch = -.58;
      qa.player.pos.x += 1.55 * Math.sin(qa.player.yaw);
      qa.player.pos.z += 1.55 * Math.cos(qa.player.yaw);
      qa.advance(8); // let the loot settle without collecting it
    }, name);
    for (const [width, height] of [[320, 568], [568, 320]]) {
      await mate.setViewportSize({ width, height });
      // With animation frozen, wait for the resized canvas and refresh the
      // camera matrix before the ping layer projects the new position.
      await wait(mate, aspect => Math.abs(qa.game.camera.aspect - aspect) < .001, width / height);
      await mate.evaluate(() => { qa.game.camera.updateMatrixWorld(); qa.game.tick(0); });
      const prompt = await mate.locator('#prompt').boundingBox();
      assert.ok(prompt && prompt.x >= 0 && prompt.x + prompt.width <= width, 'action fits phone');
      if (name === 'pickup') {
        const tag = await mate.locator('#lookTag').boundingBox();
        assert.ok(tag && tag.y + tag.height < prompt.y, 'weapon stats above action and controls');
        assert.match(await mate.textContent('#lookStats'), /[0-9]+\/[0-9]+/);
      } else {
        assert.match(await mate.textContent('#prompt'), /Open supply drop/);
        assert.equal(await mate.isVisible('.ping.supply'), false);
        if (width > height) assert.equal(await mate.isVisible('#toast'), false);
      }
      await mate.screenshot({ path: process.env.CAPTURE_DIR + '/' + name + '-' + width + '.png' });
    }
  };
  const first = await host.evaluate(() => __spud.CH.list.findIndex(c => {
    const items = __spud.chestLoot(c.i);
    return items.filter(it => it.kind === 'ammo').length === 1 &&
      !items.some(it => it.kind === 'kit') &&
      __spud.CH.list.every(b => b === c || Math.hypot(b.x - c.x, b.z - c.z) > 4);
  }));
  assert.ok(first >= 0);
  await all(page => page.evaluate(async i => {
    const { player: p, game } = qa;
    const { CH } = __spud;
    qa.ammo = (await import('/config.js')).AMMO;
    qa.go = item => {
      p.pos.set(item.x, item.y, item.z);
      p.vel.set(0, 0, 0); p.onGround = true;
      qa.send();
    };
    let clock = performance.now();
    qa.advance = n => {
      for (let i = 0; i < n; i++) game.tick(clock += 50, false);
    };
    qa.chest = CH.list[i];
    qa.gun = 'c' + i + ':0'; qa.pack = 'c' + i + ':1';
    qa.ground = () => CH.items.map(it => [it.id, it.kind, it.qty, it.type, it.w, it.r | 0, it.b | 0]).sort();
    qa.land = () => {
      const s = game.SUPPLY;
      s.at = game.now - s.dur * .6;
      game.updateSupply(30);
      return s.crate;
    };
    // Both players act before either one can see the other's messages.
    const send = WebSocket.prototype.send;
    qa.hold = () => {
      const queue = [];
      WebSocket.prototype.send = function(data) { queue.push([this, data]); };
      qa.flush = () => {
        WebSocket.prototype.send = send;
        for (const [socket, data] of queue) send.call(socket, data);
      };
    };
  }, first));
  const compete = async action => {
    const pair = fn => Promise.all([host, mate].map(fn));
    await pair(page => page.evaluate(() => qa.hold()));
    await pair(page => page.evaluate(action));
    await pair(page => page.evaluate(() => qa.flush()));
  };
  const compare = async () => {
    const [a, b, c] = await all(page => page.evaluate(() => qa.ground()));
    assert.deepEqual(a, b);
    assert.deepEqual(a, c);
  };
  await compete(() => { qa.go(qa.chest); qa.game.useKey(qa.player); });
  await all(page => wait(page, () => qa.chest.open));
  await compare();
  const spec = await host.evaluate(() => __spud.chestLoot(qa.chest.i));
  assert.equal(await host.evaluate(() => qa.ground().length), spec.length);
  await capture('pickup');
  await compete(() => { qa.go(__spud.CH.byId.get(qa.gun)); qa.game.useKey(qa.player); });
  await all(page => wait(page, () => !__spud.CH.byId.has(qa.gun)));
  const won = await all(page => page.evaluate(() => qa.player.guns.slice(1).map((g, i) => [g.id, qa.player.ammo[i + 1]])));
  assert.deepEqual(won.flat(), [[spec[0].w, spec[0].qty]], 'a contested weapon has only one owner');

  const { type, qty } = spec[1];
  const cap = await host.evaluate(type => {
    const max = qa.ammo[type].max;
    qa.player.res[type] = max - 1;
    qa.go(__spud.CH.byId.get(qa.pack));
    qa.advance(12);
    return max;
  }, type);
  await wait(host, ([t, max]) => qa.player.res[t] === max, [type, cap]);
  await all(page => wait(page, n => __spud.CH.byId.get(qa.pack)?.qty === n, qty - 1));
  await compare();
  // The former leader misses the last pickup. Its reconnect cannot refill the stack.
  await host.evaluate(() => dropRelay());
  await wait(mate, () => qa.net.host === qa.net.myPeer);
  await mate.evaluate(() => { qa.go(__spud.CH.byId.get(qa.pack)); qa.advance(12); });
  await wait(mate, ([t, n]) => qa.player.res[t] === n, [type, qty - 1]);
  await all(page => wait(page, () => qa.net.status === 'ready' && qa.net.remotes.size === 2 && !__spud.CH.byId.has(qa.pack)));
  await compare();
  assert.equal(await host.evaluate(t => qa.player.res[t], type), cap);

  const winner = clients[won.findIndex(list => list.length)];
  assert.deepEqual(await winner.evaluate(t => {
    const { player: p, game } = qa;
    p.res[t] = 1;
    const fired = game.tryFire(p);
    const after = p.ammo[p.weapon];
    game.startReload(p);
    qa.advance(100);
    return [fired, after, p.ammo[p.weapon], p.res[t]];
  }, type), [true, spec[0].qty - 1, spec[0].qty, 0], 'one reserve round reloads the contested weapon');

  // Delay the observer's supply crate until the other clients have looted it.
  await host.evaluate(() => { qa.land(); });
  await mate.evaluate(() => { qa.land(); });
  await capture('supply');
  const id = await mate.evaluate(() => {
    const c = qa.game.SUPPLY.crate;
    qa.go(c); qa.game.useKey(qa.player);
    const key = 'c' + c.i + ':0';
    qa.go(__spud.CH.byId.get(key)); qa.game.useKey(qa.player);
    return key;
  });
  await wait(host, key => qa.game.SUPPLY.crate.open && !__spud.CH.byId.has(key), id);
  await wait(observer, () => qa.game.SUPPLY.pendingOpen);
  await observer.evaluate(() => { qa.land(); });
  await compare();
  assert.equal(await observer.evaluate(key => __spud.CH.byId.has(key), id), false);
  // A full bag cannot swap the knife. If the selected gun changes in
  // transit, the award must return to the ground, available for a real swap.
  await winner.evaluate(() => qa.game.dropGun(qa.player, 1));
  await wait(observer, () => __spud.CH.items.some(it => it.kind === 'gun'));
  const before = await observer.evaluate(async () => {
    const { brGun } = await import('/brguns.js');
    const { player: p, game } = qa;
    p.guns.push(brGun(1), brGun(2), brGun(3));
    p.ammo = [0, 3, 2, 4];
    game.fixSlots(p);
    qa.groundGun = () => __spud.CH.items.find(it => it.kind === 'gun');
    qa.go(qa.groundGun());
    qa.hold();
    game.useKey(p);
    game.switchWeapon(p, 1);
    game.useKey(p);
    game.switchWeapon(p, 2);
    qa.flush();
    return qa.groundGun().id;
  });
  await wait(observer, key => qa.groundGun() && qa.groundGun().id !== key, before);
  assert.deepEqual(await observer.evaluate(() => qa.player.ammo), [0, 3, 2, 4]);
  await observer.evaluate(() => { qa.go(qa.groundGun()); qa.game.useKey(qa.player); });
  await all(page => wait(page, () => __spud.CH.items.some(it => it.kind === 'gun' && it.w === 2 && it.qty === 2)));
  assert.deepEqual(await observer.evaluate(() => qa.player.ammo), [0, 3, spec[0].qty, 4]);
  await compare();
  // Lose the winning reply after the relay commits it. Keep the socket's
  // normal reconnect path so only the journal can finish the pending pickup.
  const pickup = await host.evaluate(() => {
    const { player: p, game } = qa;
    const chest = __spud.CH.list.find(c => !c.open && !c.falling &&
      __spud.CH.list.every(b => b === c || Math.hypot(b.x - c.x, b.z - c.z) > 4));
    qa.go(chest); game.useKey(p);
    const item = __spud.CH.byId.get('c' + chest.i + ':0');
    qa.go(item);
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function(data) {
      WebSocket.prototype.send = send;
      const receive = this.onmessage;
      this.onmessage = event => {
        const msg = JSON.parse(event.data);
        if (msg.t !== 'loot' || !msg.rows.some(row => row[0] === item.id && row[2] === qa.net.myPeer))
          return receive.call(this, event);
        qa.missed = { count: p.guns.length, onGround: __spud.CH.byId.has(item.id) };
        this.close();
      };
      send.call(this, data);
    };
    const count = p.guns.length;
    game.useKey(p);
    return { id: item.id, w: item.w, qty: item.qty, count };
  });
  await wait(host, () => !!qa.missed);
  assert.deepEqual(await host.evaluate(() => qa.missed), { count: pickup.count, onGround: true });
  const restored = async () => {
    await all(page => wait(page, id => qa.net.status === 'ready' && qa.net.remotes.size === 2 && !__spud.CH.byId.has(id), pickup.id));
    assert.deepEqual(await host.evaluate(() => [qa.player.guns.length, qa.player.guns.at(-1).id, qa.player.ammo.at(-1)]),
      [pickup.count + 1, pickup.w, pickup.qty], 'one awarded gun after journal replay');
    await compare();
  };
  await restored();
  await host.evaluate(() => { qa.oldDrop = window.dropRelay; dropRelay(); });
  await wait(host, () => window.dropRelay !== qa.oldDrop);
  await restored();
  // Trade two SMGs with equal ammo but different optics and magazine sizes.
  // Delay the reply during a reload and check the resulting inventory after reconnect.
  await mate.evaluate(async () => {
    const { player: p, game } = qa, { brGun } = await import('/brguns.js');
    qa.go(qa.chest);
    p.guns.push(brGun(0, 2, 3));
    p.ammo.push(8);
    game.dropGun(p, p.guns.length - 1);
    qa.send();
  });
  const drum = () => __spud.CH.items.find(it => it.w === 0 && it.b === 3 && it.qty === 8)?.id;
  await all(page => wait(page, drum));
  const idDrum = await observer.evaluate(drum);
  const beforeTrade = await observer.evaluate(async key => {
    const { player: p, game } = qa, { brGun } = await import('/brguns.js');
    p.guns = [p.guns[0], brGun(0), brGun(0, 1, 1), brGun(3)];
    p.ammo = [0, 8, 8, 7];
    p.res.light = 11;
    game.fixSlots(p);
    game.refreshVM();
    qa.go(__spud.CH.byId.get(key));
    qa.readGun = () => {
      qa.advance(1);
      const ammo = document.querySelector('#ammo'), gun = game.vmGun(0);
      return [p.weapon, p.guns[p.weapon].slot, gun.visible, gun.userData.key.includes('holo'),
        document.querySelector('#wname').textContent, ammo.querySelector('b').textContent,
        ammo.querySelector('i').textContent, ammo.classList.contains('lo'), p.reloading];
    };
    game.switchWeapon(p, 1);
    qa.advance(8);
    game.switchWeapon(p, 2);
    qa.advance(8);
    const view = qa.readGun();
    qa.hold();
    game.startReload(p);
    game.useKey(p);
    qa.advance(5);
    const pending = p.reloading && p.guns[2].build === 1;
    qa.flush();
    return [view, pending];
  }, idDrum);
  assert.deepEqual(beforeTrade, [[2, 2, true, true, 'Marksman SMG', '8', '11', false, false], true]);
  await all(page => wait(page, key => !__spud.CH.byId.has(key), idDrum));
  const afterTrade = await observer.evaluate(() => {
    const { player: p, game } = qa;
    const view = qa.readGun();
    const ready = game.tryFire(p);
    qa.send();
    return [view, ready];
  });
  const heavy = [2, 2, true, false, 'Heavy SMG', '8', '11', true, false];
  assert.deepEqual(afterTrade, [heavy, false], 'drum warning, reload cancellation and equip delay');
  await all(page => wait(page, () => __spud.CH.items.some(it => it.w === 0 && it.b === 1 && it.r === 1 && it.qty === 8)));
  await compare();
  await observer.evaluate(() => { qa.oldDrop = dropRelay; dropRelay(); });
  await wait(observer, () => dropRelay !== qa.oldDrop && qa.net.status === 'ready' && qa.net.remotes.size === 2);
  await all(page => wait(page, () => qa.net.remotes.size === 2));
  await compare();
  assert.deepEqual(await observer.evaluate(() => {
    qa.advance(45);
    return qa.readGun();
  }), heavy, 'reconnect cannot finish the discarded gun reload');
  // A different gun leaves the bag before the trade is awarded. Use that
  // free slot, even though dropping it moved the active gun's array index.
  const returned = await observer.evaluate(() => {
    const { game, player: p } = qa;
    const gun = __spud.CH.items.find(it => it.w === 0 && it.b === 1 && it.r === 1 && it.qty === 8);
    qa.go(gun);
    qa.hold();
    game.useKey(p);
    game.dropGun(p, 1);
    qa.flush();
    return gun.id;
  });
  await all(page => wait(page, key => !__spud.CH.byId.has(key), returned));
  assert.deepEqual(await observer.evaluate(() => {
    const { game, player: p } = qa;
    const held = qa.readGun();
    game.switchWeapon(p, game.slotIdx(p, 1));
    qa.send();
    return [held, qa.readGun(), p.guns.length];
  }), [[1, ...heavy.slice(1)], [3, 1, true, true, 'Marksman SMG', '8', '11', false, false], 4]);
  await all(page => wait(page, () => __spud.CH.items.some(it => it.w === 0 && it.b === 0 && it.qty === 8)));
  await compare();
  // A kit follows the selected instance when the packed gun list shifts.
  const kit = await observer.evaluate(() => {
    const chest = __spud.CH.list.find(c => !c.open && !c.falling &&
      __spud.chestLoot(c.i).some(it => it.kind === 'kit') &&
      __spud.CH.list.every(b => b === c || Math.hypot(b.x - c.x, b.z - c.z) > 4));
    qa.go(chest);
    qa.game.useKey(qa.player);
    qa.send();
    return 'c' + chest.i + ':' + __spud.chestLoot(chest.i).findIndex(it => it.kind === 'kit');
  });
  await all(page => wait(page, key => __spud.CH.byId.has(key), kit));
  await observer.evaluate(key => {
    const { game, player: p } = qa;
    qa.go(__spud.CH.byId.get(key));
    qa.hold();
    game.useKey(p);
    game.dropGun(p, 1);
    qa.flush();
  }, kit);
  await all(page => wait(page, key => !__spud.CH.byId.has(key), kit));
  assert.deepEqual(await observer.evaluate(() => {
    const { game, player: p } = qa;
    qa.send();
    return [qa.readGun(), p.guns[p.weapon].rar, game.vmGun(0).userData.key.includes('comp')];
  }), [[2, 1, true, true, 'Marksman SMG', '8', '11', false, false], 2, true]);
  await all(page => wait(page, () => __spud.CH.items.some(it => it.w === 0 && it.b === 3 && it.qty === 8)));
  await compare();
  console.log('Contested and interrupted pickups, partial ammo, host handoff, repeat reconnect, reload, late supply, delayed trades, freed slots, parts kits and duplicate optics passed');
};
