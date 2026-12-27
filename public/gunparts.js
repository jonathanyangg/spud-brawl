// The attachments' shapes: one builder per part, each fitted to the four guns that take them (ids are attachments.js's).
// Written like guns.js: millimetres in (f, y, x). Everything is our own design. guns.js gunBuild puts them on a gun.
// A builder returns what the part changes: muzzle, sight, relief (how far the eye is behind the sight), reticle, stock,
// hold (which hand position in grips.js), beam, scope. front: the part sits on the barrel's end and moves with it.
import {
  GUN, POLY, BLACK, RUBBER, STEEL, WORN, BRASS, RED, OLIVE, TAPE, YELLOW, WHITE, hi,
  side, cross, plan, box, turn, cyl, pipe, collar, xcyl, ycyl, loft, band, pill, move, both, at, rail, handguard, row, screw, pin, boxMag, foot, laserBox, lens, shell, tube,
} from './guns.js';

const SAND = [0.125, 0.099, 0.064], CLOTH = [0.115, 0.104, 0.07], ORANGE = [0.75, 0.16, 0.012], BLUE = [0.02, 0.13, 0.46], GREEN = [0.02, 0.5, 0.09], LENS = [0.012, 0.022, 0.04];
const SMG = 0, SHOTGUN = 1, SNIPER = 2, AR = 3;
// per gun: B the bore's height; seat: where a muzzle device screws on; r: its size; sup: the suppressor's back and front;
// under: the fore-end's underside; hold: how far forward a foregrip sits; top: the rail; opt: the middle of a sight on it
const M = [
  { B: 74, seat: 284, r: 12.5, sup: [283, 432], under: 55, hold: 212, top: 102, opt: 44 },
  { B: 78, seat: 618, r: 15.5, sup: [604, 790], under: 24, hold: 335, top: 108, opt: 88 },
  { B: 82, seat: 792, r: 17, sup: [788, 1010], under: 34, hold: 0, top: 107, opt: 0 },
  { B: 85, seat: 536, r: 13, sup: [533, 705], under: 61.5, hold: 326, top: 118, opt: 62 },
];
// how far a barrel moves whatever is on its end
const MOVE = { long: [92, 95, 115, 95], short: [-27, -72, -150, -54], heavy: [16, 0, 0, 0] };

// ---------- how parts get on with each other ----------
const SLOT = { sup: 'muzzle', comp: 'muzzle', brake: 'muzzle', mono: 'muzzle', choke: 'muzzle', long: 'barrel', short: 'barrel', heavy: 'barrel', iron: 'optic', holo: 'optic', x3: 'optic', x10: 'optic', vert: 'grip', angled: 'grip', stubby: 'grip', bipod: 'grip', drum: 'mag', light: 'stock', padded: 'stock', nostock: 'stock' };
// the gun's own pieces that make way for a part
export function hides(id, a) {
  const o = SLOT[a] ? ['_' + SLOT[a]] : [];
  if (a === 'iron') o.push(id === SHOTGUN ? '_front' : '_bus');
  if (id === SHOTGUN) { if (a === 'short') o.push('_tube'); if (a === 'heavy') o.push('_shield'); if (a === 'hv') o.push('_ammo'); }
  return o;
}
export function moves(id, att) { const a = att.find(k => MOVE[k]); return a ? MOVE[a][id] ?? 0 : 0; }
export function variant(id, a, att) {
  const has = k => att.includes(k);
  if (id === SHOTGUN && a === 'fast') return (has('nostock') || has('light') ? 'side' : '') + (has('hv') ? 'hv' : ''); // the spare shells need a solid stock to hang on
  if (id === SHOTGUN && a === 'ext') return has('short') ? 'short' : '';
  if (id === SHOTGUN && a === 'iron') return `${moves(id, att)}`; // its bead rides on the end of the barrel
  if (a === 'hv' || a === 'subs') return has('drum') ? 'drum' : has('fast') ? 'fast' : 'mag';
  return '';
}
// g is null for the parts made with the gun itself (sup, laser, ext, fast): only their measurements are wanted
export function buildPart(g, id, a, kind) { return !g && BARE[a] ? BARE[a](id) : (!g ? {} : PART[a]?.(g, id, kind)); }
const BARE = { sup: id => ({ front: true, muzzle: at(M[id].sup[1], M[id].B) }), laser: id => { const [f, y, x] = [[214, 78, -31], [470, 78, -30], [410, 62, -36], [412, 100, -37]][id]; return { beam: { at: at(f + 38, y + 1.5, x - 3), color: 0xff2020 } }; } };

// ---------- muzzle ----------
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 360));
function knurl(g, paint, f, l, r, y, n = 14) { if (hi) g.dark.add(paint, ring(n, a => move(box(f, y + r, 0, l, 1.4, 2.4, 0.4), { roll: a, y }))); }
// eight flat sides with ports cut in some of them
function portTube(g, f0, f1, y, r, faces) { const no = { 0: [], 45: [], 90: [], 135: [], 180: [], 225: [], '-90': [], '-45': [] }; g.dark.add(GUN, handguard(f0, f1, y, r, { ...no, ...faces })); }
function crown(g, f, r, bore, y, paint = GUN) { // the front end: a turned cap with a dark bore
  g.dark.add(paint, turn(hi ? [[f - 6, bore], [f, bore + 1], [f, r - 3], [f - 2.5, r], [f - 7, r], [f - 7, bore]] : [[f, bore], [f, r], [f - 7, r]], y, 0, { seg: hi ? 16 : 6 })); g.dark.add(BLACK, lens(f - 5.5, bore + 0.2, y));
}
const BORE = [4.6, 9.6, 5.2, 4.6];
const PART = {
  comp(g, id) { // slim and eight-sided, with every port on top, so the gas pushes the muzzle down
    const { B, seat: s, r } = M[id], L = [54, 0, 92, 64][id], n = [3, 0, 5, 4][id], e = s + L, holes = Array.from({ length: n }, (_, i) => [s + 25 + i * (L - 35) / n, (L - 35) / n - 4, r * 0.42]);
    g.dark.add(GUN, cyl(s + 14, s - 3, r - 0.6, B, 0, 1, { seg: hi ? 14 : 6 })); knurl(g, WORN, s + 5, 9, r - 1, B);
    portTube(g, s + 13, e - 6, B, r - 0.6, { 90: holes, 45: holes, 135: holes });
    if (hi) { g.dark.add(BLACK, both([0, 1].map(i => box(s + 24 + i * 8, B - 1, r - 0.7, 3, r * 0.55, 0.5, 0)))); g.dark.add(WORN, collar(s + 16.5, s + 14, r + 0.4, r - 3, B)); }
    crown(g, e, r + 0.2, BORE[id], B); return { front: true, muzzle: at(e, B) };
  },
  brake(g, id) { // big square chambers that throw the blast out to the sides
    const { B, seat: s } = M[id], [L, h, w, n] = [[56, 13, 30, 2], [78, 17, 40, 3], [112, 19, 46, 4], [70, 14, 32, 3]][id], e = s + L, step = (L - 22) / n;
    const port = i => { const f = s + 17 + i * step, k = step * 0.62; return [[f - 5, B - h * 0.62, 2], [f - 5 + k, B - h * 0.62, 2], [f + 3 + k, B + h * 0.62, 2], [f + 3, B + h * 0.62, 2]]; };
    g.dark.add(GUN, cyl(s + 12, s - 3, h * 0.86, B, 0, 1, { seg: hi ? 14 : 6 }), side([[s + 8, B - h * 0.8, 3], [s + 14, B - h, 2], [e - 5, B - h, 3], [e, B - h * 0.7, 2], [e, B + h * 0.7, 2], [e - 5, B + h, 3], [s + 14, B + h, 2], [s + 8, B + h * 0.8, 3]], w, { b: 2, keep: true, holes: Array.from({ length: n }, (_, i) => port(i)) }));
    g.dark.add(WORN, turn([[e - 3, BORE[id] + 2.4], [s + 10, BORE[id] + 2.4]], B, 0, { seg: hi ? 12 : 5 }));
    if (hi) { knurl(g, WORN, s + 3, 8, h * 0.86, B); for (let i = 0; i < n; i++) g.dark.add(BLACK, [-1, 1].map(x => plan(pill(s + 22 + i * step, x * w * 0.2, step * 0.42, 3.4), B + h, B + h + 0.25, { b: 0 }))); g.dark.add(WORN, both(screw(s + 12.5, B - h * 0.45, w / 2 - 0.3, 1.8))); }
    g.dark.add(BLACK, lens(e + 0.3, BORE[id], B)); return { front: true, muzzle: at(e, B) };
  },
  choke(g) { // a long steel tube screwed into the barrel, knurled to turn by hand, ported at the tip
    const { B, seat: s } = M[SHOTGUN], e = s + 74;
    g.dark.add(WORN, turn(hi ? [[s + 30, 10], [s + 30, 13], [s + 27, 14.4], [s + 2, 14.4], [s - 1, 12.6], [s - 1, 9]] : [[s + 30, 10], [s + 30, 14.4], [s - 1, 14.4], [s - 1, 9]], B)); knurl(g, STEEL, s + 14, 19, 14.2, B, 18);
    const h = row(s + 40, s + 60, 10, 6.4, 5.4); g.dark.add(WORN, handguard(s + 29, e - 8, B, 13.2, { 0: h, 45: h, 90: h, 135: h, 180: h, 225: h, '-90': h, '-45': h }));
    crown(g, e, 14.6, 10.4, B, WORN); if (hi) g.dark.add(ORANGE, collar(s + 33.5, s + 31, 14, 11, B)); return { front: true, muzzle: at(e, B) };
  },
  mono(g, id) { // one solid can: cooling fins at the back, a heat wrap strapped round it
    const { B, r } = { ...M[id], r: [21.5, 28, 27, 23][id] }, f0 = M[id].sup[0], f1 = M[id].sup[1] + [22, 0, 20, 22][id], S = hi ? 22 : 8;
    const fins = []; for (let i = 0; i < 6; i++) fins.push([f0 + 46 - i * 6.4, r], [f0 + 42.6 - i * 6.4, r], [f0 + 42.2 - i * 6.4, r - 4], [f0 + 40 - i * 6.4, r - 4]);
    g.dark.add(GUN, turn(hi ? [[f1 - 10, BORE[id] + 1], [f1, BORE[id] + 2], [f1, r - 6], [f1 - 5, r], [f1 - 24, r], [f1 - 24, r - 2], [f0 + 48, r - 2], ...fins, [f0 + 4, r - 1], [f0, r - 5], [f0, 0]] : [[f1, BORE[id]], [f1, r], [f0, r], [f0, 0]], B, 0, { seg: S }));
    g.dark.add(BLACK, lens(f1 - 9, BORE[id] + 1.2, B)); const w0 = f0 + 52, w1 = f1 - 27, W = [[w1, r - 2], [w1, r + 0.6], [w1 - 3, r + 2]]; if (hi) for (let f = w1 - 16; f > w0 + 8; f -= 13) W.push([f, r + 1.5 + (Math.round(f) % 3) * 0.4]); W.push([w0 + 3, r + 2], [w0, r + 0.6], [w0, r - 2]);
    g.dark.add(CLOTH, turn(W, B, 0, { seg: S }));
    for (const k of [0.16, 0.5, 0.84]) { const f = w0 + (w1 - w0) * k; g.dark.add(POLY, collar(f + 5, f - 5, r + 3, r, B, 0, { seg: S })); if (hi) g.dark.add(GUN, move(box(f, B + r + 3, 0, 13, 2.6, 11, 0.8), { roll: 62, y: B })); }
    if (hi) g.dark.add(BLACK, ring(8, a => move(box(f1 - 14, B + r, 0, 9, 0.5, 3.4, 0), { roll: a, y: B })), ring(8, a => { const c = a * Math.PI / 180; return turn([[f1 + 0.15, 0], [f1 + 0.15, 1.7]], B + Math.sin(c) * (r - 9), Math.cos(c) * (r - 9), { seg: 7 }); }));
    return { front: true, muzzle: at(f1, B) };
  },

  // ---------- barrel ----------
  long(g, id) { barrel(g, id, MOVE.long[id], 'long'); },
  short(g, id) { barrel(g, id, MOVE.short[id], 'short'); if (id === SHOTGUN) tube(g, MOVE.short[id]); },
  heavy(g, id) { barrel(g, id, MOVE.heavy[id], 'heavy'); },

  // ---------- optic ----------
  iron(g, id, kind) {
    if (id === SHOTGUN) { // a wide V at the back and one fat glowing bead: quick to find
      const W = 117;
      g.dark.add(GUN, side([[-24, 97], [16, 100], [12, 107, 3], [-20, 107, 3]], 24, { b: 1.4 }), cross([[-14, 104], [14, 104], [14, 120, 3], [10, 121, 1], [2.4, 113.6], [-2.4, 113.6], [-10, 121, 1], [-14, 120, 3]], -12, -6, { b: 0.6 }));
      if (hi) g.dark.add(WHITE, box(-12.2, 109.4, 0, 0.5, 6, 1.6, 0)); if (hi) g.dark.add(WORN, both(screw(2, 103, 11.8, 2.6)));
      const e = 616 + +kind; g.dark.add(GUN, side([[e - 44, 88], [e, 88], [e - 4, 101, 2], [e - 40, 101, 2]], 13, { b: 1.2 }), both(side([[e - 42, 99], [e - 4, 99], [e - 8, 112, 2], [e - 38, 112, 2]], 2.4, { x: 5.2, b: 0.6, holes: [pill(e - 23, 107, 24, 4)] })), side([[e - 38, 100], [e - 8, 100], [e - 8, W - 7.4], [e - 38, W - 7.4]], 3, { b: 0.4 }));
      g.dark.add(ORANGE, cyl(e - 4, e - 42, 4, W - 4, 0, 0.6, { seg: hi ? 12 : 5 }), move(lens(e - 42.2, 3.4, W - 4), { yaw: 180, f: e - 42.2, y: W - 4 }));
      return { sight: at(-9, W), relief: 0.15, reticle: { kind: 'iron', size: 0.012 } };
    }
    const top = M[id].top, W = top + 25, [r, f] = id === AR ? [-24, 446] : [-42, 232], leaf = (a, b) => cross([[-9, top + 3], [9, top + 3], [9, W - 6, 2], [6, W - 6], [7.4, W, 2], [6, W + 7, 3], [0, W + 9, 4], [-6, W + 7, 3], [-7.4, W, 2], [-6, W - 6], [-9, W - 6, 2]], a, b, { b: 0.7, keep: true, holes: [Array.from({ length: hi ? 16 : 8 }, (_, i, n = hi ? 16 : 8) => [4 * Math.cos(i / n * 6.2832), W + 4 * Math.sin(i / n * 6.2832)])] });
    g.dark.add(POLY, box(r, top + 3, 0, 34, 7, 25, 1.4)); g.dark.add(GUN, leaf(r - 3, r + 2), both(side([[r - 12, top + 5], [r + 12, top + 5], [r + 7, W - 3, 4], [r - 6, W - 3, 4]], 2.8, { x: 11, b: 0.8 }))); 
    g.dark.add(POLY, box(f, top + 3, 0, 30, 7, 25, 1.4)); g.dark.add(GUN, both(side([[f - 13, top + 5], [f + 13, top + 5], [f + 8, W + 4, 4], [f - 5, W + 4, 4]], 2.8, { x: 10.5, b: 0.8, holes: [pill(f + 1, top + 16, 9, 7)] })), ycyl(f, 0, top + 6, W - 9, 3.4, 0.6), ycyl(f, 0, W - 9, W, 1.3, 0));
    if (hi) { g.dark.add(GREEN, box(f - 1.4, W - 1.6, 0, 0.6, 2, 1.5, 0)); g.dark.add(WORN, both([pin(r + 11, top + 3, 12.4, 3), pin(f - 9, top + 3, 12.4, 3)]), xcyl(r + 2, W - 10, 9, 15, 4.4, 0.6)); }
    return { sight: at(r - 3, W), relief: 0.105, reticle: { kind: 'iron', size: 0.012 } };
  },
  holo(g, id) { // a big open window over a flat body, with a ring and dot in it
    const { top: t, opt: c } = M[id], W = t + 38;
    g.dark.add(SAND, side([[c - 50, t], [c + 50, t], [c + 50, t + 11, 3], [c + 40, t + 15, 3], [c - 46, t + 15, 4], [c - 50, t + 10, 2]], 31, { b: 2, bs: 2 }));
    g.dark.add(SAND, cross([[-30, t + 12], [30, t + 12], [30, W + 17, 8], [22, W + 24, 5], [-22, W + 24, 5], [-30, W + 17, 8]], c - 4, c + 36, { b: 1.4, keep: true, holes: [[[-26.5, t + 16, 3], [26.5, t + 16, 3], [26.5, W + 15, 6], [20, W + 20.5, 4], [-20, W + 20.5, 4], [-26.5, W + 15, 6]]] }));
    g.glass.add(...[[c + 28, 0], [c + 2, 1]].map(([f, back]) => cross([[-26.8, t + 15.8, 3], [26.8, t + 15.8, 3], [26.8, W + 15.2, 6], [20.2, W + 20.8, 4], [-20.2, W + 20.8, 4], [-26.8, W + 15.2, 6]], f, f + 0.01, { b: 0, lo: !!back, hi: !back })));
    if (hi) {
      g.dark.add(SAND, both(side([[c - 22, t + 13], [c + 42, t + 13], [c + 34, W + 15, 8], [c + 2, W + 15, 8]], 2.6, { x: 31, b: 0.9, holes: [[[c + 2, t + 21, 2], [c + 27, t + 21, 2], [c + 24, W + 6, 3], [c + 10, W + 6, 3]]] })));
      g.dark.add(POLY, xcyl(c + 43, t + 9, -19, 21, 8, 1.4), xcyl(c + 43, t + 9, 20, 25, 6.4, 1), box(c - 30, t + 15.4, 0, 26, 2, 21, 0.8), box(c + 4, t + 4, -19, 46, 8, 7, 1.6)); g.dark.add(WORN, box(c + 43, t + 9, 25, 9, 1.8, 1, 0.3), both(screw(c - 34, t + 7, 15.3, 3.4)));
      g.dark.add(RUBBER, [-7.4, 7.4].map(x => box(c - 50.5, t + 6, x, 3, 6, 9.4, 1.2))); g.dark.add(BLACK, both(box(c - 4, t + 8, 15.6, 34, 1.6, 0.7, 0)), move(box(c + 4, t + 4, -23, 34, 5, 3, 0.8), { pitch: 5, f: c + 4, y: t + 4 }));
    }
    return { sight: at(c + 2, W), relief: 0.15, reticle: { kind: 'ring', size: 0.0044 } };
  },
  x3(g, id) { // a short prism scope, thick through the middle
    const { top: t, opt } = M[id], c = opt + 4, W = t + 38, S = hi ? 24 : 8, b = c - 58;
    g.dark.add(GUN, turn(hi ? [[c + 62, 17.6], [c + 62, 20.4], [c + 60, 21.4], [c + 40, 21.4], [c + 30, 17], [c - 26, 17], [c - 34, 19], [b + 6, 19.4], [b + 5, 16.2]] : [[c + 62, 17], [c + 62, 21.4], [c + 40, 21.4], [c + 30, 17], [c - 30, 17], [b + 5, 19.4]], W, 0, { seg: S }));
    g.dark.add(RUBBER, turn(hi ? [[b + 9, 19.4], [b + 9, 21], [b + 1, 21.4], [b, 20.6], [b, 16.6], [b + 4, 16.2]] : [[b + 8, 21], [b, 21], [b, 16.4]], W, 0, { seg: S })); // the soft eyecup
    g.dark.add(LENS, lens(c + 58, 17.8, W), lens(b + 3, 16.6, W, 0, true)); g.glass.add(lens(c + 59, 17.6, W));
    g.dark.add(GUN, side([[c - 22, W - 18], [c + 26, W - 18], [c + 26, W + 15, 5], [c + 18, W + 21, 4], [c - 14, W + 21, 4], [c - 22, W + 15, 5]], 35, { b: 3, bs: 2 }), side([[c - 30, t], [c + 34, t], [c + 30, t + 10, 3], [c + 24, W - 15], [c - 20, W - 15], [c - 26, t + 10, 3]], 26, { b: 1.4 }), box(c + 2, t + 5, 0, 66, 11, 34, 1.6));
    g.dark.add(POLY, ycyl(c + 2, 0, W + 20, W + 30, 9, 1.4), xcyl(c + 2, W, 16, 28, 9, 1.4));
    if (hi) {
      knurl(g, WORN, c - 38, 5, 18.8, W, 20); g.dark.add(WORN, both(screw(c + 18, t + 5, 16.8, 4)), box(c + 2, W + 30.2, 0, 11, 0.8, 1.6, 0), xcyl(c - 18, t + 5, 16.6, 23, 6, 0.8)); g.dark.add(POLY, move(xcyl(c + 2, W, 16, 25, 11, 1.4), { yaw: 180, f: c + 2, y: W }), box(c + 2, W + 21, 0, 40, 2, 22, 0.6));
      g.dark.add(ORANGE, turn([[c + 38, 20.9], [c + 36, 20.1]].map(p => [p[0], p[1] + 0.6]), W, 0, { seg: S })); g.dark.add(WHITE, box(c + 2, W + 8, 25.4, 1, 3.4, 0.4, 0), box(c + 9, W + 21.9, 0, 4, 0.4, 1, 0)); g.dark.add(BLACK, both(box(c + 2, W - 10, 17.4, 30, 1.6, 0.5, 0)));
    }
    return { sight: at(b, W), relief: 0.058, reticle: { kind: 'x3', size: 0.012 }, scope: { r: 0.0168 } };
  },
  x10(g) { // the long one: a bigger front glass with a sunshade, tall turrets, a level on the ring
    const W = 153, S = hi ? 24 : 7;
    g.dark.add(SAND, turn(hi ? [[402, 31], [402, 34], [400, 35], [352, 35], [351, 34], [350, 34], [349, 35.4], [262, 35.4], [250, 33], [212, 20], [202, 18.6], [152, 18.6], [151, 21], [92, 21], [91, 18.6], [30, 18.6], [16, 23], [-6, 23], [-8, 24.6], [-44, 25.4], [-46, 20], [230, 17.4], [340, 31], [402, 31]] : [[402, 30], [402, 35], [262, 35.4], [205, 18.6], [30, 18.6], [16, 24], [-46, 25], [-46, 20], [402, 30]], W, 0, { seg: S }));
    g.glass.add(lens(336, 31, W), lens(-36, 19.6, W, 0, true)); g.dark.add(RUBBER, turn([[-42, 25.8], [-50, 25.4], [-52, 24], [-52, 20]], W, 0, { seg: S }));
    g.dark.add(POLY, ycyl(122, 0, W + 18, W + 27, 17, 1, { seg: hi ? 18 : 6 }), ycyl(122, 0, W + 28, W + 52, 15.4, 1.6, { seg: hi ? 18 : 6 }), xcyl(122, W, 18, 44, 14.6, 1.6, { seg: hi ? 16 : 5 }), move(xcyl(122, W, 18, 30, 17, 1.6, { seg: hi ? 18 : 5 }), { yaw: 180, f: 122, y: W }));
    for (const f of [52, 186]) { g.dark.add(GUN, hi && turn([[f + 13, 18.4], [f + 13, 23.6], [f - 13, 23.6], [f - 13, 18.4]], W, 0, { seg: 18 }), box(f, 123, 0, 26, 28, 26, 0), box(f, 108, 0, 26, 11, 33, 1.4)); if (hi) g.dark.add(GUN, both(box(f, W, 24.6, 26, 11, 5, 0.8))); if (hi) g.dark.add(WORN, both([-8, 8].map(d => screw(f + d, W + 1, 27, 2.6))), xcyl(f, 108, 16.4, 22, 5.4, 0.8)); }
    if (hi) {
      for (let i = 0; i < 14; i++) { const a = i * 360 / 14; g.dark.add(WORN, move(box(122, W + 41, 15.6, 2.4, 18, 1.4, 0), { yaw: a, f: 122 })); g.dark.add(SAND, move(box(5, W + 23.4, 0, 16, 1.6, 3.4, 0), { roll: a, y: W })); }
      g.dark.add(WHITE, box(122 - 17.2, W + 22.5, 0, 0.4, 6, 1, 0)); for (let i = -5; i < 6; i++) if (i) g.dark.add(WHITE, move(box(122 - 17.2, W + 21.6, 0, 0.4, i % 5 ? 2.6 : 4.4, 0.7, 0), { yaw: i * 13, f: 122 }));
      g.dark.add(GUN, box(186, W + 26, 0, 24, 7, 30, 1.6), move(box(5, W + 30, 0, 9, 15, 5.4, 1.4), { roll: 40, y: W })); g.dark.add([0.35, 0.6, 0.03], box(173.6, W + 26.6, 0, 0.8, 3.6, 17, 0)); g.dark.add(BLACK, box(173.1, W + 26.6, 0, 0.4, 3.8, 1, 0));
      g.dark.add(ORANGE, turn([[263.5, 35.7], [260, 35.7]], W, 0, { seg: S })); g.dark.add(WORN, both(box(122, W, 44.2, 9, 1.4, 0.8, 0)));
    }
    return { sight: at(-38, W), relief: 0.1, reticle: { kind: 'scope', size: 0.038 } };
  },

  // ---------- laser ----------
  laser(g, id) { laserBox(g, ...[[214, 78, -31, 1], [470, 78, -30, 1], [410, 62, -36, 1], [412, 100, -37, 1]][id]); }, // made with the gun: see BARE
  tac(g, id) { // a weapon light with a green laser on its back, and a pad on a wire to work them
    const [f, y, x] = [[236, 79, -34], [470, 76, -36], [404, 60, -40], [404, 88, -42]][id], T = y + 1;
    g.dark.add(SAND, turn(hi ? [[f + 52, 12.6], [f + 52, 15.4], [f + 50, 16.4], [f + 32, 16.4], [f + 24, 12.4], [f - 26, 12.4], [f - 27, 13.4], [f - 42, 13.4], [f - 44, 12], [f - 44, 0]] : [[f + 52, 12], [f + 52, 16.4], [f + 30, 16], [f + 24, 12.4], [f - 44, 12.4], [f - 44, 0]], T, x, { seg: hi ? 18 : 6 }));
    g.dark.add([0.62, 0.62, 0.56], turn([[f + 40, 0], [f + 42, 6], [f + 49, 12.6]], T, x, { seg: hi ? 18 : 6 })); g.glass.add(lens(f + 50.5, 12.8, T, x));
    g.dark.add(SAND, box(f - 1, T + 18, x + 1, 50, 14, 19, 2)); g.dark.add(POLY, pipe(f + 30, f + 22, 5.6, 3.6, T + 18, x + 1, 0.6)); g.dark.add([0.01, 0.6, 0.06], turn([[f + 25.5, 0], [f + 25.5, 3.7]], T + 18, x + 1, { seg: hi ? 12 : 5 }));
    const inner = [-17, -13, -22, -24][id]; g.dark.add(GUN, box(f - 2, T + 4, (x + 12 + inner) / 2, 32, 15, Math.abs(inner - x - 12) + 8, 1.4));
    if (hi) {
      g.dark.add(RUBBER, turn([[f - 41, 11], [f - 50, 10], [f - 51, 8.6], [f - 51, 0]], T, x), box(f - 8, T + 25.4, x + 1, 16, 2, 10, 0.8)); for (let i = 0; i < 8; i++) g.dark.add(SAND, move(box(f + 41, T + 16.2, x, 12, 1.6, 4, 0.4), { roll: i * 45 + 22, y: T, x }));
      for (let i = 0; i < 4; i++) g.dark.add(GUN, collar(f - 3 - i * 6, f - 6 - i * 6, 13, 12, T, x)); g.dark.add(WORN, ycyl(f + 14, x + 1, T + 25, T + 27, 3.6), move(screw(f - 2, T + 4, 0, 3), { yaw: 180, f: f - 2, dx: x - 12.2 })); g.dark.add(YELLOW, box(f - 1, T + 18, x - 8.6, 15, 6, 0.4, 0));
      const w = [[f - 46, T + 3], [f - 62, T + 6, 8], [f - 74, T + 2, 8], [f - 92, T + 4]]; g.dark.add(BLACK, band(w, 3, 3, { x: x + 6, b: 0.6 }));
    }
    return { beam: { at: at(f + 31, T + 18, x + 1), color: 0x2cff5a } };
  },

  // ---------- underbarrel ----------
  vert(g, id) { // a straight peg, ribbed, long enough for the whole hand
    const { under: u, hold: f } = M[id], k = id === SHOTGUN ? g.pump : g.dark;
    k.add(GUN, box(f, u - 4, 0, 50, 12, 24, 1.6)); const R = [[f, u - 6, 17, 13], [f, u - 14, 16, 13.4]]; if (hi) for (let i = 0; i < 7; i++) R.push([f, u - 19 - i * 9, 17.6, 14.8], [f, u - 23.5 - i * 9, 15.8, 13.2]); R.push([f, u - 86, 18.4, 15.4], [f, u - 92, 18.4, 15.4], [f, u - 95, 15, 12.4]);
    k.add(POLY, loft(hi ? R : [R[0], R.at(-2)], 16, 0.85)); if (hi) { k.add(GUN, xcyl(f + 12, u - 5, 12, 16, 5, 0.8), box(f, u - 89, 0, 38, 3, 32, 1)); k.add(WORN, both(screw(f - 13, u - 5, 11.8, 3))); }
    return { left: at(f, u - 50), hold: 'vert' };
  },
  stubby(g, id) { // half as long and fatter, waisted, with a flared foot
    const { under: u, hold: f } = M[id], k = id === SHOTGUN ? g.pump : g.dark;
    k.add(GUN, box(f, u - 4, 0, 56, 12, 26, 1.6)); k.add(SAND, loft(hi ? [[f, u - 6, 21, 15], [f, u - 14, 18.6, 15], [f, u - 27, 17.4, 14.6], [f, u - 43, 18, 15], [f, u - 51, 20.4, 16.6], [f, u - 56, 20.6, 16.8], [f, u - 59, 18.4, 14.6]] : [[f, u - 6, 21, 15], [f, u - 27, 17.4, 14.6], [f, u - 59, 20, 16.6]], 16, 0.86));
    if (hi) { for (let i = 0; i < 3; i++) k.add(RUBBER, loft([[f, u - 19 - i * 7, 17.6, 14.4], [f, u - 20.4 - i * 7, 19.6, 16.6], [f, u - 23.4 - i * 7, 19.6, 16.6], [f, u - 24.8 - i * 7, 17.6, 14.4]], 16, 0.86, false)); k.add(WORN, both(screw(f + 17, u - 4, 12.8, 3.4))); k.add(BLACK, loft([[f, u - 59, 9, 6], [f, u - 59.4, 9, 6]], 12, 0.9)); }
    return { left: at(f, u - 34), hold: 'stubby' };
  },
  angled(g, id) { // a long wedge: the palm rests on the slope and the thumb lies along the side
    const { under: u } = M[id], f = [206, 0, 0, 330][id] || 335, k = id === SHOTGUN ? g.pump : g.dark, s = id === SMG ? 0.8 : 1, P = (d, y, r) => [f + d * s, u + 2 + y, r];
    k.add(POLY, side([P(66, 0), P(66, -8, 3), P(44, -14, 14), P(-8, -40, 12), P(-22, -45, 7), P(-34, -38, 6), P(-38, -18, 14), P(-50, -8, 6), P(-52, 0)], 27, { b: 5, bs: 3 }), box(f, u - 1, 0, 100 * s, 7, 30, 1.6));
    if (hi) {
      for (let i = 0; i < 6; i++) { const t = i / 5, d = 34 - 44 * t, y = -19 - 21.5 * t; k.add(RUBBER, move(box(f + d * s, u + 2 + y, 0, 4.4, 3.6, 19, 1), { pitch: 26, f: f + d * s, y: u + 2 + y })); }
      k.add(RUBBER, both(side([P(30, -9), P(-32, -9), P(-30, -32, 5), P(-14, -36, 5), P(28, -15, 3)], 1.6, { x: 13.4, b: 0.6 }))); k.add(WORN, both([screw(f + 40 * s, u - 1, 14.8, 3), screw(f - 42 * s, u - 1, 14.8, 3)]));
      for (let i = 0; i < 4; i++) k.add(BLACK, both(move(box(f + (18 - i * 12) * s, u - 14 - i * 3, 14.4, 2.6, 13, 0.4, 0), { pitch: 24, f: f + (18 - i * 12) * s, y: u - 14 - i * 3 })));
    }
    return { left: at(f - 4, u - 34), hold: 'angled' };
  },
  bipod(g) { // heavy square legs with notches to set their height, folded forward, on a swivelling head
    const y = 33, x = 25;
    g.dark.add(SAND, box(430, 33, 0, 46, 12, 42, 2), box(456, 29, 0, 26, 20, 62, 3)); g.dark.add(SAND, both(move(side([[448, y - 8, 3], [562, y - 6, 2], [562, y + 6, 2], [448, y + 8, 3]], 15, { x, b: 1.6, holes: [0, 1, 2].map(i => pill(486 + i * 27, y, 17, 5)) }), { pitch: 1.6, f: 452, y })));
    g.dark.add(WORN, both(move(side([[560, y - 4.6], [624, y - 4.6], [624, y + 4.6], [560, y + 4.6]], 9, { x, b: 0.8 }), { pitch: 1.6, f: 452, y })));
    g.dark.add(RUBBER, both(move(side([[620, y - 9, 3], [640, y - 11, 4], [652, y - 4, 4], [650, y + 7, 4], [620, y + 8, 3]], 21, { x, b: 2.4 }), { pitch: 1.6, f: 452, y })));
    if (hi) {
      g.dark.add(GUN, both(move([box(564, y, x, 13, 16, 18, 1.6), ...[0, 1, 2, 3].map(i => box(582 + i * 10, y + 4.8, x, 3, 1, 9.4, 0))], { pitch: 1.6, f: 452, y })), both(screw(456, 29, 30.8, 6)), ycyl(430, 0, 23, 28, 11, 1), ycyl(430, 0, 17, 24, 6, 1)); g.dark.add(WORN, both(move(turn([[570, 0], [570, 2.4], [474, 2.4], [474, 0]], y - 10.4, x, { seg: 6 }), { pitch: 1.6, f: 452, y })));
      g.dark.add(BLACK, both(move(box(640, y - 10.6, x, 14, 1, 15, 0), { pitch: 1.6, f: 452, y })));
    }
  },

  // ---------- magazine ----------
  ext(g) { if (g) { tubeExt(g, MOVE.short[SHOTGUN]); } }, // the usual one is made with the gun; this is the short barrel's
  fast(g, id, kind) { // spare shells for the shotgun: on the stock, or on the receiver when there's no stock to hold them
    const hull = kind.endsWith('hv') ? HV : RED, aside = kind.startsWith('side'), x = aside ? 30 : 28, y = aside ? 48 : 22, f0 = aside ? 26 : -146;
    if (aside) g.dark.add(POLY, box(-10, 72, 19.4, 100, 40, 4, 1)); else g.dark.add(RUBBER, side([[-128, 86], [-236, 88], [-236, -20], [-128, 24]], 40, { b: 3 }));
    for (let i = 0; i < 4; i++) for (const [c, q] of shell(f0 - i * 24, x, y, y + 62, 10, hull)) g.dark.add(c, q);
    g.dark.add(RUBBER, aside ? box(-10, 74, 28.5, 100, 16, 18, 3) : box(-182, 52, 26, 100, 16, 18, 3));
  },
  drum(g, id) {
    const D = [{ f0: 82, f1: 126, y: -61, R: 55 }, { f0: 100, f1: 170, y: -52, R: 60 }, null, { f0: 90, f1: 164, y: -58, R: 62 }][id], { f0, f1, y, R } = D, S = hi ? 28 : 10, P = id === AR || id === SHOTGUN ? POLY : GUN;
    if (id === SMG) g.mag.add(GUN, boxMag(hi ? [[103, 50], [104, 10], [104, -20]] : [[103, 50], [104, -20]], 34, 22, { grooves: [] }).parts); else if (id === AR) g.mag.add(POLY, boxMag(hi ? [[126.5, 62], [126.5, 20], [127, -10]] : [[126.5, 62], [127, -10]], 60, 23.5, { grooves: [] }).parts);
    else { g.dark.add(GUN, side([[96, 36], [170, 36], [168, 14, 4], [98, 14, 4]], 34, { b: 2 })); g.mag.add(POLY, box(135, 10, 0, 62, 34, 26, 2)); } // the shotgun gets a magazine well first
    // a round body, cartridges lying along the gun: rim, raised hub, winding key at the back
    g.mag.add(P, turn(hi ? [[f1, 0], [f1, 17], [f1 - 3, 19], [f1 - 3, R - 11], [f1, R - 9], [f1, R - 4], [f1 - 4, R], [f0 + 4, R], [f0, R - 4], [f0, R - 9], [f0 + 3, R - 11], [f0 + 3, 19], [f0, 17], [f0, 0]] : [[f1, 0], [f1, R], [f0, R], [f0, 0]], y, 0, { seg: S }));
    if (hi) {
      g.mag.add(P, ring(14, a => a === 90 ? null : move(box((f0 + f1) / 2, y + R, 0, f1 - f0 - 14, 3.4, 9, 1.4), { roll: a + 12, y })).filter(Boolean)); g.mag.add(WORN, ycylF(f0 - 5, f0, 8, y), move(box(f0 - 6, y, 0, 4, 6, 36, 1.4), { roll: 28, y }), collar((f0 + f1) / 2 + 1, (f0 + f1) / 2 - 1, R + 0.4, R - 3, y, 0, { seg: S }));
      g.mag.add(BLACK, ring(6, a => move(move(box(f0 + 2.8, y + R - 24, 0, 0.5, 14, 5.4, 0), { roll: 0 }), { roll: a + 30, y }))); g.mag.add(BRASS, ring(6, a => move([0, 1].map(i => { const q = turn([[f0 + 2.4, 0], [f0 + 2.4, 2.4]], y + R - 20.5 - i * 6.6, 0, { seg: 7 }); return move(q, { yaw: 180, f: f0 + 2.4 }); }), { roll: a + 30, y })));
      g.mag.add(WHITE, move(box(f0 - 0.2, y + R - 6.5, 0, 0.4, 3, 1.2, 0), { roll: 0, y })); for (const a of [70, 110, 250, 290, 0, 180]) g.mag.add(WORN, move(turn([[f0 - 1, 0], [f0 - 1, 1.6], [f0, 2.4]], y + R - 6.5, 0, { seg: 7 }), { roll: a - 90, y }));
    }
    return { magHold: { at: at((f0 + f1) / 2, y - R * 0.62, -R * 0.62), r: R } };
  },

  // ---------- stock ----------
  light(g, id) { // two bent rods and a thin plate
    const [f0, f1, y, lo, x] = [[-64, -232, 76, -6, 12], [-58, -300, 66, -26, 13], [-60, -306, 62, -34, 13], [-46, -262, 84, -18, 14]][id], r = 7.6;
    g.dark.add(GUN, id === AR ? cyl(f0 + 2, f0 - 26, 17, y, 0, 1.6) : box(f0 - 9, y, 0, 22, 30, 34, 3), both(turn([[f0, r / 2 + 0.6], [f1 + 14, r / 2 + 0.6]], y, x, { seg: hi ? 10 : 5 }), band([[f1 + 15, y], [f1 + 4, y, 6], [f1, y - 14, 5], [f1, lo + 12, 5], [f1 + 6, lo]], r, r, { x, b: 1.4 })));
    g.dark.add(RUBBER, side([[f1 + 2, y + 8, 4], [f1 - 9, y + 6, 4], [f1 - 10, (y + lo) / 2], [f1 - 9, lo - 4, 4], [f1 + 2, lo - 6, 3]], x * 2 + 9, { b: 2.4 }));
    g.dark.add(GUN, box(f1 + 60, y, 0, 13, 6, x * 2, 1)); if (id !== SMG) g.camo.add(cross([[-x - 7, y - 3, 3], [x + 7, y - 3, 3], [x + 5, y + 10, 6], [-x - 5, y + 10, 6]], f1 + 24, f0 - 52 - (id === SMG ? 0 : 20), { b: 2, bs: 2 }));
    if (hi) { for (let i = 0; i < 8; i++) g.dark.add(RUBBER, box(f1 - 10, y - 4 - i * (y - lo - 8) / 7.4, 0, 2.4, 3.6, x * 2 + 2, 0.8)); g.dark.add(WORN, both(screw(f0 - 14, y, id === AR ? 16.4 : 16.8, 3.6))); for (let i = 0; i < 5; i++) g.dark.add(BLACK, both(box(f0 - 32 - i * 7, y - r / 2 - 0.4, x, 2.4, 1, 5, 0))); g.dark.add(GUN, xcyl(f0 - 12, y - 14, -9, 9, 5, 0.8)); }
    return { stock: at(f1 - 10, (y + lo) / 2 + 10) };
  },
  padded(g, id) { // a deep, solid stock with a cheek pad strapped on and a thick soft butt
    const [f0, f1, top, lo, w, y0, y1] = [[-68, -224, 88, -18, 30, 88, 52], [-52, -286, 88, -40, 37, 92, 40], [-60, -288, 76, -42, 38, 76, 42], [-118, -262, 106, -34, 38, 106, 54]][id], L = f0 - f1, cy = top - 6, ch = [12, 12, 28, 10][id];
    if (id === AR) g.dark.add(GUN, cyl(-44, -200, 14.6, 84), hi && turn([[-46, 13], [-46, 19], [-51, 19], [-51, 13]], 84), hi && turn([[-52, 14], [-52, 18.4], [-60, 18.4], [-60, 14]], 84, 0, { seg: 10, flat: true }));
    if (id === SMG) g.dark.add(GUN, box(-70, 72, 0, 16, 34, 32, 2));
    if (id === SHOTGUN) g.camo.add(side([[-52, 92, 12], [-104, 86, 20], [f1, 88, 5], [f1 - 4, 84], [f1 - 4, -36, 4], [f1 + 4, -42, 6], [-196, -4, 30], [-100, 34, 30], [-52, 40]], 37, { b: 9, bs: 3 }));
    else g.camo.add(side([[f0, y0, 6], [f1, top, 4], [f1, lo + 4, 6], [f1 + 16, lo, 8], [f1 + 36, lo + 6, 12], [f1 + L * 0.52, 18, 26], [f0, y1, 8]], w, { b: 5, bs: 3 }));
    // the cheek pad: padded cloth over the comb, two straps under
    const c0 = f1 + L * 0.2, c1 = f1 + L * 0.8, h = w / 2 + 3.5, under = cy - 28, pad = [[-h, under, 3], [-h + 1, cy + 2, 9], [-h * 0.62, cy + ch, 9], [h * 0.62, cy + ch, 9], [h - 1, cy + 2, 9], [h, under, 3], [h - 5, under], [h - 5, cy - 2], [-h + 5, cy - 2], [-h + 5, under]]; g.dark.add(OLIVE, cross(pad, c0, c1, { b: 3, bs: 2 }));
    for (const k of [0.2, 0.8]) { const f = c0 + (c1 - c0) * k; g.dark.add(POLY, cross(pad.slice(0, 6).map(p => [p[0] * 1.03, p[1] + (p[1] > cy ? 1.2 : -4), p[2]]), f - 6, f + 6, { b: 0.6 })); if (hi) g.dark.add(GUN, both(box(f, cy - 14, h + 1, 16, 10, 2.6, 0.9))); }
    if (hi) for (let i = 1; i < 5; i++) g.dark.add([0.055, 0.064, 0.03], both(box(c0 + (c1 - c0) * i / 5, cy - 13, h - 0.4, 1.4, 24, 1, 0)));
    // the butt: a plate, then two soft layers with air between their ribs
    const e = f1 - 2; g.dark.add(GUN, side([[f1 + 2, top + 1, 3], [e - 4, top + 1, 2], [e - 4, lo - 1, 2], [f1 + 2, lo - 1, 3]], w + 1, { b: 1.2 })); g.dark.add(RUBBER, side([[e - 3, top + 2, 4], [e - 26, top - 1, 9], [e - 31, (top + lo) / 2 + 6], [e - 29, lo + 2, 9], [e - 3, lo - 3, 4]], w + 3, { b: 5, bs: 3, holes: hi ? [0, 1, 2, 3, 4].map(i => { const y = lo + 12 + i * (top - lo - 22) / 5; return [[e - 9, y, 3], [e - 20, y, 3], [e - 20, y + (top - lo) / 7.5, 3], [e - 9, y + (top - lo) / 7.5, 3]]; }) : [] }));
    if (hi) { g.dark.add(ORANGE, side([[e - 3.6, top + 1.6, 3], [e - 5.4, top + 1.6, 2], [e - 5.4, lo - 2.6, 2], [e - 3.6, lo - 2.6, 3]], w + 3.4, { b: 0 })); g.dark.add(WORN, both(screw(f1 + 12, lo + 14, w / 2 - 0.4, 3.6))); }
    return { stock: at(e - 30, (top + lo) / 2) };
  },
  nostock(g, id) { // a plain end plate and a sling loop
    const [f, y, h, w] = [[-64, 72, 32, 30], [-58, 66, 44, 34], null, [-46, 84, 0, 0]][id];
    if (id === AR) { g.dark.add(GUN, turn(hi ? [[f + 2, 14], [f, 18.4], [f - 7, 18.4], [f - 8, 15.4], [f - 24, 15.4], [f - 27, 12.6], [f - 27, 0]] : [[f + 2, 14], [f - 7, 18], [f - 25, 15], [f - 25, 0]], y)); if (hi) { g.dark.add(BLACK, lens(f - 27.2, 5, y, 0, true)); knurl(g, WORN, f - 4, 5, 18, y, 12); } }
    else { g.dark.add(GUN, box(f - 4, y, 0, 13, h, w, 3)); g.dark.add(RUBBER, box(f - 11, y, 0, 5, h - 8, w - 8, 1.6)); if (hi) g.dark.add(WORN, both(screw(f - 4, y + h * 0.28, w / 2 - 0.4, 2.8))); }
    const l = f - (id === AR ? 6 : 9), b = y - (id === AR ? 18 : h / 2); if (hi) g.dark.add(WORN, band([[l + 9, b + 4], [l + 8, b - 7, 4], [l - 8, b - 7, 4], [l - 9, b + 4]], 3.4, 5, { b: 0.8 }));
    return { stock: at(f - 14, y - 6) };
  },

  // ---------- ammo: a mark on the magazine you can tell apart without its colour ----------
  hv(g, id, kind) { mark(g, id, kind, ORANGE, true); },
  subs(g, id, kind) { mark(g, id, kind, BLUE, false); },
};
const HV = [0.03, 0.035, 0.04]; // black hulls
const ycylF = (f1, f0, r, y) => cyl(f0, f1, r, y, 0, 1);
function tubeExt(g, d) { const T = 47, m = p => [p[0] + d, p[1]]; g.dark.add(GUN, turn((hi ? [[640, 0], [640, 11], [637, 14.4], [628, 14.8], [627, 13.8], [566, 13.8], [566, 15.4], [552, 15.4], [552, 0]] : [[640, 0], [638, 14], [552, 14.6], [552, 0]]).map(m), T)); if (hi) knurl(g, WORN, 559 + d, 11, T + 15.4 - T, T, 12); }

function barrel(g, id, D, kind) {
  const { B, seat } = M[id], e = seat + D, heavy = kind === 'heavy', S = hi ? 14 : 6;
  // a fluted length of barrel: six grooves cut along it
  const fluted = (f0, f1, r, n = 6) => { if (!hi) return cyl(f1, f0, r * 0.95, B, 0, 0, { seg: 7 }); const p = []; for (let i = 0; i < n; i++) for (const k of [-0.27, 0, 0.27, 0.36, 0.64]) { const t = (i + k) / n * 6.2832, q = k > 0.3 ? r * 0.78 : r; p.push([q * Math.cos(t), B + q * Math.sin(t)]); } return cross(p, f0, f1, { b: 0 }); };
  if (id === AR) {
    const r = heavy ? 13.4 : 8.6; g.dark.add(GUN, cyl(e, e - 9, 10.6, B, 0, 1, { seg: S }));
    if (heavy) g.dark.add(GUN, fluted(450, 516, r), turn([[529, 9.5], [522, r], [514, r]], B, 0, { seg: S })); else g.dark.add(GUN, turn([[e - 2, r - 0.4], [440, r - 0.4]], B, 0, { seg: S }));
    if (kind === 'long') g.dark.add(GUN, turn([[508, 8.4], [504, 11.4], [440, 11.4]], B, 0, { seg: S }), cyl(596, 574, 11, B, 0, 1, { seg: S }), box(585, B + 12, 0, 15, 8, 10, 1.6)); if (hi) g.dark.add(WORN, collar(kind === 'short' ? 470 : 512, kind === 'short' ? 466 : 509, heavy ? r + 0.5 : 11.6, 8, B));
  } else if (id === SMG) {
    if (heavy) { g.dark.add(GUN, cyl(e, 126, 9.5, B, 0, 0.6)); const p = [[e - 6, 10], [e - 6, 12.4]]; if (hi) for (let f = e - 6; f > 250; f -= 7) p.push([f, 14.4], [f - 3.6, 14.4], [f - 3.8, 11], [f - 6.8, 11]); p.push([246, 14.4], [246, 9]); g.dark.add(GUN, turn(p, B, 0, { seg: S + 4 })); }
    else { g.dark.add(GUN, cyl(e, 126, 8, B, 0, 0.6), kind === 'long' ? cyl(e, e - 10, 10.4, B, 0, 1) : collar(258, 250, 13, 7, B)); if (kind === 'long') g.dark.add(GUN, turn([[330, 8], [322, 11], [250, 11.6]], B), hi && collar(336, 333, 10, 7, B)); if (hi && kind === 'long') g.dark.add(BLACK, ring(6, a => move(box(286, B + 11.2, 0, 44, 0.6, 2.8, 0), { roll: a, y: B }))); }
  } else if (id === SNIPER) {
    if (heavy) { g.dark.add(GUN, turn(hi ? [[744, 12.6], [738, 17.6], [700, 17.8], [699, 16.6], [695, 16.6], [694, 17.8], [686, 17.8], [685, 16.6], [681, 16.6], [680, 17.8], [345, 18.6], [343, 13]] : [[744, 12], [738, 18], [345, 18]], B, 0, { seg: S + 4 }), cyl(792, 742, 12.6, B, 0, 1.6, { seg: S })); if (hi) g.dark.add(BLACK, ring(6, a => move(box(560, B + 18, 0, 170, 0.7, 4, 0), { roll: a + 30, y: B }))); }
    else { g.dark.add(GUN, fluted(350, e - 48, 13), cyl(e, e - 50, 12.6, B, 0, 1.6, { seg: S })); if (kind === 'long' && hi) g.dark.add(WORN, collar(e - 51, e - 54, 13.8, 10, B), collar(746, 742, 13.8, 10, B)); if (kind === 'short' && hi) g.dark.add(WORN, collar(e - 48, e - 52, 13.8, 10, B)); }
  } else {
    const m = 622 + D; g.dark.add(BLACK, lens(m - 9, 9.4, B));
    if (heavy) { const p = [[612, 9.2], [622, 9.2], [622, 11.8], [604, 12], [598, 15.4], [440, 15.4]]; g.dark.add(GUN, turn(p, B), fluted(196, 440, 17, 8), turn([[200, 17.4], [158, 17.4]], B)); if (hi) g.dark.add(GUN, collar(446, 436, 18.4, 12, B), collar(206, 192, 18.4, 12, B), [560, 572, 584].map(f => collar(f + 4, f, 17.2, 14, B))); }
    else g.dark.add(GUN, turn(hi ? [[m - 10, 9.2], [m, 9.2], [m, 10.6], [m - 1, 11.6], [240, 12], [200, 14.5], [158, 14.5]] : [[m, 9], [m, 11.6], [158, 13]], B)); if (kind === 'long') g.dark.add(GUN, collar(578, 570, 14.4, 11, B), side([[560, 88], [690, 88], [690, 93], [560, 93]], 7, { b: 0.6 }));
  }
}
function mark(g, id, kind, paint, two) {
  if (id === SHOTGUN) { for (let i = 0; i < 6; i++) for (const [c, q] of shell(16 + i * 24, -31, 33, 98, 10.2, HV)) g.dark.add(c, q); for (let i = 0; i < 6; i++) g.dark.add(ORANGE, turn([[88, 10.1], [81, 10.1]], 0, -31, { axis: 'y', f: 16 + i * 24, seg: hi ? 9 : 5 })); if (kind === 'drum') drumMark(g, 100, 170, -52, 60, paint, two); return; }
  if (kind === 'drum') return drumMark(g, ...(id === SMG ? [82, 126, -61, 55] : [90, 164, -58, 62]), paint, two);
  const [f, y, df, w, tilt, dx, dy] = [[104.6, -13, 36, 24.4, 1, 25, -12], null, [131, 9, 76, 28, 0, 29, -17], [128.6, -13, 62.6, 26, 4, 27, -14]][id];
  const tape = (ox, oy) => (two ? [[3.6, 4.4], [-3.6, 4.4]] : [[0, 9]]).map(([o, h]) => move(box(f + (oy ? 1 : 0), y + oy + o, ox, df, h, w, 0.6), { pitch: tilt, f, y }));
  g.mag.add(paint, tape(0, 0)); if (kind === 'fast') g.mag.add(paint, tape(dx, dy));
}
function drumMark(g, f0, f1, y, R, paint, two) { // the same bands round the rim, and on the face you see
  const c = (f0 + f1) / 2, S = hi ? 28 : 10; for (const [o, h] of two ? [[8, 5], [-8, 5]] : [[0, 11]]) g.mag.add(paint, collar(c + o + h / 2, c + o - h / 2, R + 2.2, R - 2, y, 0, { seg: S })); if (hi) g.mag.add(paint, collar(f0 + 2.4, f0 - 0.4, 17.4, two ? 14 : 11, y, 0, { seg: 20 }));
}
