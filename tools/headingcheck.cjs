// Run by hudlayout.cjs after every resize. Inspect live canvas draws without
// depending on OS-specific antialiasing of the local font.
const assert = require('node:assert/strict');
module.exports = async page => {
  const { width } = page.viewportSize();
  const { draws, letters, compass, minimap } = await page.evaluate(async () => {
    const game = await import('/game.js'), { MM } = await import('/hud.js');
    const compass = document.getElementById('compass'), minimap = document.getElementById('minimap');
    await document.fonts.ready;
    const draws = [], letters = [];
    const proto = CanvasRenderingContext2D.prototype;
    const { fillText, drawImage } = proto;
    const yaw = game.player.yaw, turn = game.settings.mmTurn;
    game.settings.mmTurn = true;
    let current;
    proto.fillText = function (text,...args) {
      if (this.canvas === compass || this.canvas === minimap) letters.push(text);
      return fillText.call(this,text,...args);
    };
    proto.drawImage = function (image,...args) {
      if (this.canvas === compass && args.length === 8 && this.globalAlpha === 1) {
        current.label = args[0] / args[2];
        current.center = args[4] + args[6]/2 - compass.width/2;
      }
      if (this.canvas === minimap && args.length === 2 && image.width < 64) {
        current.x = (args[0] + image.width/2) / minimap.width;
        current.y = (args[1] + image.height/2) / minimap.height;
      }
      return drawImage.call(this,image,...args);
    };
    try {
      for (const degrees of [0,90,180,270,360]) {
        current = {};
        MM.at = 0;
        game.player.yaw = -degrees * Math.PI / 180;
        game.tick(clockMs += 20,false);
        draws.push(current);
      }
    } finally {
      proto.fillText = fillText;
      proto.drawImage = drawImage;
      game.player.yaw = yaw;
      game.settings.mmTurn = turn;
    }
    return { draws, letters, compass: compass.toDataURL(), minimap: minimap.toDataURL() };
  });
  assert.deepEqual(letters, [], 'text redrawn on active HUD');
  assert.deepEqual(draws.map(d => d.label),[0,6,12,18,0]);
  assert.ok(draws.every(d => Math.abs(d.center) <= .5));
  assert.ok(draws[0].y < .25 && draws[1].x < .25 && draws[2].y > .75 && draws[3].x > .75);
  if (process.env.CAPTURE_DIR) {
    for (const [name,data] of Object.entries({compass,minimap})) {
      require('node:fs').writeFileSync(require('node:path').join(process.env.CAPTURE_DIR,name+'-'+width+'.png'),
        Buffer.from(data.split(',')[1],'base64'));
    }
  }
};
