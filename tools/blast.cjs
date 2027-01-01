// CAPTURE_DIR=/tmp/blast node tools/teammatch.cjs --blast [--high]
// Run identical local frag detonations in two connected clients. Lock the
// view and effect clock to isolate cover from relay and grenade travel.
const assert = require('node:assert/strict');
const fs = require('node:fs');
module.exports = async (...pages) => {
  const rows = await Promise.all(pages.map((page,index) => page.evaluate(async ({inside,capture}) => {
    const { game:g } = qa;
    const fx = await import('/effects.js');
    const { renderer:r, camera:c, scene } = g;
    const V = c.position.constructor;
    const gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const shots = {}, samples = [], angled = [];
    qa.advance(36);
    const z = -11.5;
    c.position.set(inside ? -.25 : 6,1.45,z);
    c.lookAt(1.6,1.1,z);
    c.fov = inside ? 42 : 57;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const read = name => {
      r.clear();
      r.render(scene,c);
      const data = new Uint8Array(w*h*4);
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if (capture && name) shots[name] = g.canvas.toDataURL().split(',')[1];
      return data;
    };
    const count = (pixels,base) => {
      let n = 0;
      for (let j=0;j<pixels.length;j+=4)
        if (Math.abs(pixels[j]-base[j])>5 || Math.abs(pixels[j+1]-base[j+1])>5 || Math.abs(pixels[j+2]-base[j+2])>5) n++;
      return n;
    };
    read();
    r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    const base = read('quiet');
    const original = c.clone();
    function oblique() {
      c.position.set(.35,1.25,z+.85);
      c.lookAt(1.6,1.1,z);
      c.fov = 27;
      c.updateProjectionMatrix();
    }
    oblique();
    const side = read();
    c.copy(original);
    let seed = 159;
    const random = Math.random;
    Math.random = () => (seed = seed*16807%2147483647)/2147483647;
    g.detonate({type:'frag',pos:new V(2.02,.18,z),owner:qa.player});
    Math.random = random;
    for (let i=1;i<=130;i++) {
      fx.updateEffects(1/60,i/60,c);
      g.updateParts(1/60);
      if (![1,6,15,30,60,90,130].includes(i)) continue;
      g.packParts();
      const pixels = read([6,30,90].includes(i) ? i : null);
      samples.push(count(pixels,base));
      if (inside) {
        oblique();
        angled.push(count(read(i===6 ? 'angle' : null),side));
        c.copy(original);
      }
    }
    // Positive control through the open door, three metres along the car.
    let doorway = 0;
    if (inside) {
      c.position.set(-.25,1.45,-8.5);
      c.lookAt(1.6,1.1,-8.5);
      const open = read();
      g.detonate({type:'frag',pos:new V(2.02,.18,-8.5),owner:qa.player});
      fx.updateEffects(.05,3,c);
      g.updateParts(.05);
      g.packParts();
      doorway = count(read('doorway'),open);
    }
    // Look through the office window and across the east yard barrier.
    // Count the effect on the opaque sill separately from the opening.
    const partial = [];
    for (const [name,x,z] of [['window',17,-19],['barrier',6,-14]]) {
      fx.clearEffects();
      g.updateParts(2);
      g.packParts();
      c.position.set(x+(inside ? .55 : -.55),1.46,z-2.2);
      c.lookAt(x,1.28,z);
      c.fov = 52;
      c.updateProjectionMatrix();
      const still = read(name+'-quiet');
      seed = 159;
      Math.random = () => (seed = seed*16807%2147483647)/2147483647;
      g.detonate({type:'frag',pos:new V(x,inside ? .82 : .18,z+.48),owner:qa.player});
      Math.random = random;
      const values = [];
      for (let i=1;i<=130;i++) {
        fx.updateEffects(1/60,i/60,c);
        g.updateParts(1/60);
        if (![12,42,130].includes(i)) continue;
        g.packParts();
        const pixels = read(name+'-'+i);
        values.push([count(pixels,still),count(pixels.subarray(0,4*w*50),still)]);
      }
      partial.push(values);
    }
    return {shots,samples,angled,doorway,partial,w,h,error:gl.getError()};
  },{inside:index===1,capture:!!process.env.CAPTURE_DIR})));
  for (const [i,{shots,...row}] of rows.entries()) {
    const name = i ? 'inside' : 'outside';
    console.log(name,JSON.stringify(row));
    if (process.env.CAPTURE_DIR) {
      fs.mkdirSync(process.env.CAPTURE_DIR,{recursive:true});
      for (const [id,data] of Object.entries(shots))
        fs.writeFileSync(process.env.CAPTURE_DIR+'/'+name+'-'+id+'.png',Buffer.from(data,'base64'));
    }
    assert.equal(row.error,0);
  }
  for (const row of rows) {
    for (const [burst,smoke,settled] of row.partial) {
      assert.ok(burst[0]>5000 && smoke[0]>5000,'opening lost the blast');
      assert.ok(settled[0]<1000,'view did not clear');
    }
  }
  // The ground blast is below the sill. The higher charge can legitimately
  // send smoke through the window, so only gate the low shot here.
  for (const samples of rows[0].partial) assert.ok(samples.every(([,bottom])=>bottom===0));
  assert.ok(rows[0].samples[1]>5000);
  assert.ok(rows[1].doorway > 5000);
  assert.ok(rows[0].samples.at(-1)<rows[0].samples[1]/4);
  assert.equal(Math.max(...rows[1].samples,...rows[1].angled),0);
};
