// node tools/masterymatch.cjs --finish [--high]
const assert = require('node:assert/strict');
module.exports = async (page, tier) => {
  const shot = async name => {
    if (process.env.CAPTURE_DIR) await page.screenshot({ path: process.env.CAPTURE_DIR + '/' + tier + '-' + name + '.png' });
  };
  assert.equal(await page.evaluate(() => __spud.quality().name), tier);
  const surfaces = await page.evaluate(async () => {
    const { paintGun, lookTexture, lookSwatch } = await import('/skins.js');
    const { MeshStandardMaterial } = await import('three');
    const mat = new MeshStandardMaterial({ color: 0x2b2e33 });
    return ['woodland', 'desert', 'gold', 'factory'].map(id => {
      paintGun(mat, id);
      if (id === 'factory') return [mat.map, mat.color.getHex(), mat.metalness, mat.roughness];
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      cv.getContext('2d').drawImage(mat.map.image, 0, 0, 64, 64);
      return [mat.map === lookTexture(id), lookSwatch(id) === cv.toDataURL(), mat.metalness, mat.roughness];
    });
  });
  assert.deepEqual(surfaces, [[true,true,.1,.68], [true,true,.1,.68], [true,true,.55,.34], [null,0x2b2e33,.25,.5]]);
  await page.click('[data-f="equip_c0gold"]');
  await page.click('#tab-guns');
  await page.keyboard.press('g');
  await page.click('#tab-c1');
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.querySelector('#loading').style.display = 'none';
    __spud.step(1);
  });
  for (const id of ['woodland','desert','gold']) {
    await page.click('[data-f="c_' + id + '"]');
    assert.equal(await page.evaluate(() => __spud.prog.camo[0]), id);
    await shot('smith-' + id);
    await page.click('#tab-c0');
    // Observe the highlighted stock as it is submitted to the renderer.
    const highlight = await page.evaluate(async () => {
      const { Mesh } = await import('three'), { focus } = await import('/front.js');
      const original = Mesh.prototype.onBeforeRender;
      const seen = [];
      try {
        Mesh.prototype.onBeforeRender = function (...args) {
          if (this.userData.kind === 'camo' && this.material.emissiveIntensity === 0.55)
            seen.push(this.material.map?.name);
          original.apply(this, args);
        };
        focus('stock');
      } finally { Mesh.prototype.onBeforeRender = original; }
      return seen;
    });
    assert.ok(highlight.length && highlight.every(name => name === id), 'highlight follows ' + id + ': ' + highlight);
    await page.click('#tab-c1');
  }
  await page.keyboard.press('Escape');
  await page.click('#tab-play');
  await page.click('#playBtn');
  const stats = [];
  for (const slot of [0,1,2,0]) {
    const result = await page.evaluate(async slot => {
      const g = await import('/game.js'), v = await import('/viewmodel.js'), s = await import('/skins.js');
      const p = g.player;
      g.switchWeapon(p, slot);
      const [x,z] = __spud.SPAWNS[0]; p.pos.set(x, 0, z);
      p.yaw = Math.atan2(x, z); p.pitch = 0;
      document.querySelector('#loading').classList.remove('show');
      __spud.step(10);
      const mat = v.vmGun(slot).userData.camoM, id = g.prog.camo[slot];
      return { id, metal: mat.metalness, visible: v.vm.id, matches: mat.map === s.lookTexture(id), size: mat.map?.image.width, ...__spud.info() };
    }, slot);
    assert.equal(result.visible, slot);
    assert.equal(result.metal, slot === 0 ? 0.55 : 0.1);
    assert.equal(result.matches, true);
    assert.equal(result.size, 128);
    stats.push(result);
    if (stats.length <= 3) await shot('play-' + result.id);
  }
  console.log(tier, JSON.stringify(stats));
};
