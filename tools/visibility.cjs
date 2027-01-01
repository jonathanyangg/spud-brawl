// node tools/teammatch.cjs --visibility [--high]
const assert = require('node:assert/strict');
module.exports = async (host, viewer, wait) => {
  await host.evaluate(()=>{
    qa.advance(35);
    qa.player.yaw = -Math.PI/2;
    qa.player.pitch = 0;
    setInterval(qa.send,500);
  });
  await viewer.evaluate(()=>{qa.advance(35); setInterval(qa.send,500);});
  await wait(viewer,()=>!!qa.other().mesh.userData.model);
  const tier = process.argv.includes('--high') ? 'high' : 'low';
  async function frame(name, eye, x, dz=0) {
    const z = -8.5+dz;
    await host.evaluate(([x,z])=>{
      qa.player.pos.set(x,0,z);
      qa.send();
    },[x,z]);
    await wait(viewer,([x,z])=>{
      const t = qa.other().target;
      return Math.abs(t.x-x)<.01 && Math.abs(t.z-z)<.01;
    },[x,z]);
    const row = await viewer.evaluate(([eye,compare])=>{
      const {game:g,player:p} = qa;
      p.pos.set(eye,0,-8.5);
      p.yaw = Math.PI/2+.11; p.pitch = -.055;
      qa.sync.updateRemotes(1);
      qa.advance(3);
      qa.draw();
      const e = qa.other(), u = e.mesh.userData;
      const gl = g.canvas.getContext('webgl2');
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const xy = y=>{
        const q = e.pos.clone(); q.y+=y; q.project(g.camera);
        return [(q.x+1)*w/2,(q.y+1)*h/2];
      };
      const [cx,cy] = xy(1.2), scale = xy(1)[1]-xy(0)[1];
      const width = Math.max(2,Math.round(scale*.28)), height=Math.round(scale*.44);
      const pixels = new Uint8Array(width*height*4);
      gl.readPixels(Math.round(cx-width/2),Math.round(cy-height/2),width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const values=[];
      for(let i=0;i<pixels.length;i+=4) values.push(.213*pixels[i]+.715*pixels[i+1]+.072*pixels[i+2]);
      values.sort((a,b)=>a-b);
      const calls = __spud.info().calls;
      let changed = 0;
      if (compare) {
        u.model.root.visible = false;
        qa.draw();
        const bg = new Uint8Array(pixels.length);
        gl.readPixels(Math.round(cx-width/2),Math.round(cy-height/2),width,height,gl.RGBA,gl.UNSIGNED_BYTE,bg);
        u.model.root.visible = true;
        qa.draw();
        for (let i=0;i<bg.length;i+=4)
          if (Math.abs(bg[i]-pixels[i])+Math.abs(bg[i+1]-pixels[i+1])+Math.abs(bg[i+2]-pixels[i+2])>12) changed++;
      }
      return {changed:changed/values.length,light:[.1,.5,.9].map(k=>Math.round(values[Math.floor(values.length*k)])),tag:u.tag.visible,
        depth:u.model.mats.every(m=>m.depthTest && m.depthWrite),calls};
    },[eye,name==='wall'||name==='mid']);
    if(process.env.CAPTURE_DIR) await viewer.screenshot({path:process.env.CAPTURE_DIR+'/'+tier+'-'+name+'.png'});
    console.log(name,row.light,row.calls,row.changed);
    assert.ok(!row.tag && row.depth);
    return row;
  }
  await frame('open',7,2.6);
  const door = await frame('door',6,0);
  const mid = await frame('mid',11,0);
  await frame('edge',11,0,.8);
  const wall = await frame('wall',11,0,2.1);
  assert.ok(mid.changed>.5 && wall.changed<.05,'torso visible through door and hidden behind wall');
  assert.ok(door.light[1]>=15 && mid.light[1]>=15,'shaded kit retains detail');
  assert.equal(await viewer.evaluate(()=>__spud.quality().name),tier);
  await viewer.evaluate(async ()=>{
    const THREE = await import('three');
    const {world} = await import('/kit.js');
    world.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    ray.far = .65;
    for (const z of [-21,-8.5,8.5,21]) for (const side of [-1,1]) {
      for (const offset of [-.8,0,.8,2]) {
        ray.set(new THREE.Vector3(side*2,1.02,z+offset),new THREE.Vector3(-side,0,0));
        const blocked = ray.intersectObject(world,true).some(h=>h.object.visible);
        if (blocked !== (offset===2)) throw Error('waist rail at '+[z,side,offset]);
      }
    }
  });
  const friendly = await viewer.evaluate(()=>{
    const e=qa.other(), team=e.team;
    e.team=qa.player.team;
    qa.game.poseSoldier(e,0);
    const visible=e.mesh.userData.tag.visible;
    e.team=team;
    qa.game.poseSoldier(e,0);
    return visible && !e.mesh.userData.tag.visible;
  });
  assert.ok(friendly,'only friendly nameplates');
};
