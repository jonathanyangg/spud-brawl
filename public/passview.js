// The Battle Pass on screen: the menu tab (the tier track and the week's challenges), choosing a title, emblem and card on
// the profile, the note in a match when a challenge is done, and its lines on the match-over card. The rules are in pass.js.
import * as P from './progress.js';
import { ITEMS, KINDS, PASS, challenges, claim, claimable, count, daysLeft, gotOf, itemFrom, openWeeks, opensIn, passOn, passTier, passXp, rewardAt, tierInfo, weekOpen } from './pass.js';
import { cardUrl, emblemUrl, plateHtml, wears } from './emblems.js';
import { WEAPONS } from './config.js';
import { lookSwatch } from './skins.js';
import { ic } from './icons.js';
import { $, clamp } from './util.js';
import { game, prog, saveProgress, settings, state } from './game.js';

const num = n => n.toLocaleString('en-US'), plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const toClaim = () => claimable(prog).length;
const has = id => prog.got.includes(id), kindOf = id => ITEMS[id].kind;
// camos are shown on (and go on) the first gun you carry that isn't the knife
const benchGun = () => prog.loadout.find(g => g !== 5) ?? prog.loadout[0];
const wearing = id => { const k = kindOf(id); return k === 'uniform' ? prog.uniform === id : k === 'camo' ? prog.camo[benchGun()] === id : prog[k] === id; };
function wear(id) { const k = kindOf(id); if (k === 'uniform') prog.uniform = id; else if (k === 'camo') prog.camo[benchGun()] = id; else prog[k] = id; }

// ---------- the tab ----------
// F: what front.js lends it: head, foot, row, kv, val, dot, BACK, ARROWS, draw, focus, shots, bench (a camo on your gun), changed, say
export function passScreen(F) {
  let sel = 0, selAt = 0, week = null, list = false, left = null, fresh = [];
  const info = () => { const now = Date.now(), li = tierInfo(passXp(prog.pass)); return { now, on: passOn(now), li, week: clamp(openWeeks(now) - 1, 0, PASS.weeks.length - 1), n: toClaim() }; };
  const doneIn = w => challenges().filter(c => c.week === w && (prog.pass.ch[c.id] || 0) >= c.need).length;
  const pic = id => {
    const k = kindOf(id); if (k === 'title') return `<span class="pic ti">${ITEMS[id].name}</span>`;
    return k === 'emblem' ? `<span class="pic em" style="background-image:url('${emblemUrl(id)}')"></span>` : k === 'card' ? `<span class="pic cd" style="background-image:url('${cardUrl(id)}')"></span>` : `<span class="pic ${k === 'camo' ? 'gu' : 'un'}" style="background-image:url(${lookSwatch(id)})"></span>`;
  };
  const tile = (n, li) => {
    const id = rewardAt(n), got = has(id), ready = n <= li.tier && !got, k = n <= li.tier ? 100 : n === li.tier + 1 ? 100 * li.into / li.need : 0;
    return `<button type="button" class="tier ${got ? 'got' : ready ? 'ready' : 'off'} ${n % 10 ? '' : 'big'} ${fresh.includes(id) ? 'fresh' : ''}" data-f="t_${n}" data-still aria-label="Tier ${n}: ${ITEMS[id].name}, ${KINDS[kindOf(id)]}, ${got ? 'claimed' : ready ? 'ready to claim' : 'locked'}"><u><i style="width:${k}%"></i></u>${pic(id)}<span class="nm">${kindOf(id) === 'title' ? 'Title' : ITEMS[id].name}</span><span class="st"><b>${n}</b>${got ? '<em class="ok">Claimed</em>' : ready ? '<em class="cl">Claim</em>' : ic('lock')}</span></button>`;
  };
  const season = ({ now, on, li, n, week: w }) => `<h2>${PASS.name}</h2><p>Season ${PASS.n}. ${on ? `${plural(daysLeft(now), 'day')} left` : now < PASS.start ? `Starts in ${plural(Math.ceil((PASS.start - now) / 86400000), 'day')}` : 'The season is over. Anything you reached is still yours to claim'}</p>
    <div class="tl"><b>${li.tier}</b><span>Tier ${li.tier} of ${PASS.tiers}<u class="bar"><i style="width:${li.need ? 100 * li.into / li.need : 100}%"></i></u><small>${li.need ? `${num(li.into)} / ${num(li.need)} XP` : 'Every tier reached'}</small></span></div>`;
  // the chosen reward's side panel
  const about = (id, n, li) => {
    const got = has(id), ready = n <= li.tier && !got, k = kindOf(id), on = got && wearing(id), gun = WEAPONS[benchGun()].name;
    const act = ready ? ['Claim', 'Yours to keep.'] : got && !on ? [k === 'camo' ? `Put on ${gun}` : k === 'uniform' ? 'Wear' : 'Use', ''] : null;
    return `<p class="k">${KINDS[k]}</p><h2>${ITEMS[id].name}</h2>${F.kv([['Tier', n], ['Status', on ? `<em>${k === 'camo' ? `On your ${gun}` : k === 'uniform' ? 'Wearing' : 'In use'}</em>` : got ? 'Claimed' : ready ? 'Ready to claim' : `${num((n - 1) * PASS.tierXp - passXp(prog.pass))} XP to go`], ['Shows', k === 'uniform' ? 'On your soldier' : k === 'camo' ? 'On any gun' : 'Beside your name']])}${act ? F.row('act', act[0], '', '', ready ? 'big hot' : 'big') : ''}`;
  };
  // 2D rewards, large, over the smoke
  const show = id => { const k = kindOf(id); return k === 'uniform' || k === 'camo' ? '' : (k === 'emblem' ? `<img src="${emblemUrl(id)}" alt="">` : '') + plateHtml({ title: prog.title, emblem: prog.emblem, card: prog.card, [k]: id }, settings.name, 'huge'); };
  const bar = c => { const v = prog.pass.ch[c.id] || 0, ok = v >= c.need; return `<button type="button" class="row chal ${ok ? 'done' : ''}" data-f="q_${c.id}"><span class="l"><span class="n">${c.name}</span><span class="v">${ok ? '<em>Done</em>' : `${v} / ${c.need}`}</span><b>+${num(c.xp)}</b></span><u class="bar"><i style="width:${100 * v / c.need}%"></i></u></button>`; };
  const V = {
    // the uniform to put on the soldier, or null when something else is on show
    get uniform() { const id = rewardAt(sel || 1); return !list && kindOf(id) === 'uniform' ? id : null; },
    html() {
      const I = info(); if (!sel) sel = I.li.tier; if (week === null) week = I.week;
      if (list) {
        const open = weekOpen(week, I.now), left_ = opensIn(week, I.now), W = PASS.weeks.map((_, w) => { const o = weekOpen(w, I.now); return F.row('cat_w' + w, `Week ${w + 1}`, o ? F.val(`${doneIn(w)} / ${PASS.weeks[w].length}`) : `<span class="v lockd">${ic('lock')}${plural(opensIn(w, I.now), 'day')}</span>`, '', (w === week ? 'sel ' : '') + (o ? '' : 'off')); }).join('');
        return F.head('Challenges') + `<div class="col cats">${W}</div><div class="col set chals">${open ? challenges().filter(c => c.week === week).map(bar).join('') : `<p class="soon">Week ${week + 1} opens in ${plural(left_, 'day')}.</p>`}</div><div class="desc pside">${season(I)}<p>Do these in any order, whenever you like. A week never closes before the season does, so you can start late and still finish.</p></div>`
          + F.foot([F.BACK, ['C', 'Rewards', 'c'], ...(I.n ? [['V', `Claim ${I.n}`, 'v']] : [])], 'Match XP counts toward the pass too');
      }
      return F.head('Battle Pass') + `<div class="pinf">${season(I)}${I.n ? F.row('all', 'Claim all', F.val(plural(I.n, 'reward')), '', 'big') : ''}${F.row('ch', 'Challenges', F.val(`Week ${I.week + 1}: ${doneIn(I.week)} / ${PASS.weeks[I.week].length}`))}</div><div class="pshow" id="pshow"></div><div class="opi pabout" id="pabout"></div>
        <div class="trk" id="trk">${Array.from({ length: PASS.tiers }, (_, i) => tile(i + 1, I.li)).join('')}</div>` + F.foot([F.BACK, ['Enter', 'Select', 'Enter'], [F.ARROWS, 'Tiers'], ['C', 'Challenges', 'c'], ...(I.n > 1 ? [['V', 'Claim all', 'v']] : [])], 'Every reward is free and only changes looks');
    },
    get first() { return list ? 'cat_w' + week : 't_' + (sel || 1); },
    drawn() {
      const T = $('trk'); $('front').dataset.pv = list ? '' : kindOf(rewardAt(sel)); if (!T) return;
      if (left === null) { const e = T.children[(claimable(prog).length ? PASS.free.indexOf(claimable(prog)[0]) : sel - 1)]; left = e ? e.offsetLeft - T.clientWidth / 2 + e.offsetWidth / 2 : 0; }
      T.scrollLeft = left; T.addEventListener('scroll', () => { left = T.scrollLeft; }); fresh = [];
      T.addEventListener('wheel', e => { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; T.scrollLeft += e.deltaMode ? d * 40 : d; e.preventDefault(); }, { passive: false });
      // the mouse can drag it; a finger scrolls it by itself. A drag isn't a click
      let at = null, moved = false;
      T.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { at = [e.clientX, T.scrollLeft]; moved = false; } });
      T.addEventListener('pointermove', e => { if (!at) return; if (!(e.buttons & 1)) { at = null; return; } const d = e.clientX - at[0]; if (!moved && Math.abs(d) > 6) { moved = true; T.setPointerCapture(e.pointerId); T.classList.add('drag'); } if (moved) T.scrollLeft = at[1] - d; });
      const end = () => { at = null; T.classList.remove('drag'); }; T.addEventListener('pointerup', end); T.addEventListener('pointercancel', end);
      T.addEventListener('click', e => { if (moved) { e.stopPropagation(); moved = false; } }, true);
      this.look();
    },
    look() { const id = rewardAt(sel), k = kindOf(id); $('front').dataset.pv = k; $('pshow').innerHTML = show(id); $('pabout').innerHTML = about(id, sel, info().li); if (k === 'camo') F.bench(id, benchGun()); F.shots(); },
    focus(id) {
      if (id.startsWith('cat_w')) { const w = +id.slice(5); if (w !== week) { week = w; F.draw(id); } return; }
      if (id.startsWith('t_')) { const n = +id.slice(2); if (n !== sel) { sel = n; selAt = performance.now(); this.look(); } }
    },
    turn(id, d) { if (list) { if (id.startsWith('cat_') || d > 0) return false; F.focus('cat_w' + week); return true; } if (!id.startsWith('t_')) return false; F.focus('t_' + clamp(+id.slice(2) + d, 1, PASS.tiers)); return true; },
    enter(id) {
      if (id === 'ch') return this.swap(); if (id === 'all') return this.take(claimable(prog));
      if (id !== 'act' && !id.startsWith('t_')) return; const r = rewardAt(sel);
      if (claimable(prog).includes(r)) return this.take([r]);
      if (!has(r) || wearing(r) || (id !== 'act' && performance.now() - selAt < 60)) return; // a click that only picked it out doesn't put it on
      wear(r); F.changed(); F.draw('t_' + sel);
    },
    take(ids) { ids = ids.filter(id => claim(prog, id)); if (!ids.length) return; fresh = ids; sel = PASS.free.indexOf(ids.at(-1)) + 1; F.changed(); fresh = ids; F.draw('t_' + sel); F.say(ids.length > 1 ? `Claimed ${ids.length} rewards` : `Claimed ${ITEMS[ids[0]].name}, ${KINDS[kindOf(ids[0])].toLowerCase()}`); },
    swap() { list = !list; if (list) week = info().week; F.draw(list ? 'cat_w' + week : 't_' + sel); },
    back() { if (!list) return false; this.swap(); return true; },
    key(k) { if (k === 'c') this.swap(); if (k === 'v') { const l = claimable(prog); if (l.length) { list = false; this.take(l); } } },
  };
  return V;
}
export const passUnlock = id => { const f = itemFrom(id); return f ? `Battle pass, tier ${f.tier}` : 'Battle pass'; };

// ---------- the profile: your title, emblem and card ----------
export const wornRows = (row, cyc) => `<div class="worn">${plateHtml(prog, settings.name, 'huge')}${P.WORN.map(k => { const n = gotOf(prog, k).length, v = prog[k] ? ITEMS[prog[k]].name : 'None'; return row('wt_' + k, KINDS[k], n ? cyc('wt_' + k, v) : '<span class="v">On the Battle Pass</span>'); }).join('')}</div>`;
export function turnWorn(id, d) {
  const k = id.slice(3); if (!id.startsWith('wt_') || !P.WORN.includes(k)) return false;
  const L = [null, ...gotOf(prog, k)]; if (L.length > 1) prog[k] = L[(Math.max(0, L.indexOf(prog[k])) + d + L.length) % L.length]; return true;
}

// ---------- other players ----------
// what someone wears beside their name; bots wear nothing
const wornBy = e => (e?.isPlayer ? prog : e?.remote && !e.netbot ? e.worn : null);
export const plateFor = (e, name = '', cls = '') => { const w = wornBy(e); return wears(w) ? plateHtml(w, name, cls) : ''; };
export const markFor = e => { const w = wornBy(e); return w ? { emblem: w.emblem ? emblemUrl(w.emblem) : '', title: w.title ? ITEMS[w.title].name : '' } : { emblem: '', title: '' }; };
// the killcam's card: who got you
export function killerPlate(e) { const h = e ? plateFor(e, e.name) : '', el = $('deathPlate'); el.innerHTML = h; el.hidden = !h; }

// ---------- during a match ----------
export const passRun = { from: 1, done: [] }; // this match, for the match-over card
export function resetPassRun() { passRun.from = passTier(prog); passRun.done = []; notes.length = 0; }
// something that earns no XP by itself but counts toward challenges: a chest, a wave
export function passEvent(e) {
  if (state !== 'playing') return; const was = JSON.stringify(prog.pass.ch), from = passTier(prog), done = count(prog, { game, ...e }, Date.now());
  if (JSON.stringify(prog.pass.ch) !== was) saveProgress(); passGain({ done, from, to: passTier(prog) });
}
const notes = []; let noteOn = false;
export function passGain({ done, from, to }) {
  passRun.done.push(...done); if (state !== 'playing') return; // at the end of a match, the card says it
  for (const c of done) notes.push(['Challenge complete', c.name, `+${num(c.xp)} pass XP`]);
  if (to > from) notes.push(['Battle Pass', `Tier ${to} reached`, `${ITEMS[rewardAt(to)].name} is ready to claim`]);
  if (notes.length && !noteOn) nextNote();
}
function nextNote() {
  const n = notes.shift(); let el = $('passNote'); if (!el) { if (!n) return; el = document.createElement('div'); el.id = 'passNote'; el.setAttribute('role', 'status'); $('hud').append(el); }
  if (!n) { noteOn = false; return; } noteOn = true; el.textContent = '';
  for (const [i, t] of ['small', 'b', 'span'].entries()) { const x = document.createElement(t); x.textContent = n[i]; el.append(x); }
  el.classList.add('show'); setTimeout(() => { el.classList.remove('show'); setTimeout(nextNote, 350); }, 3200);
}
// the match-over card's lines
export function passOver() {
  const el = $('overPass'), li = tierInfo(passXp(prog.pass)); el.hidden = !passOn(Date.now()); if (el.hidden) return;
  const up = []; for (let t = passRun.from + 1; t <= li.tier; t++) up.push(`Tier ${t}: ${ITEMS[rewardAt(t)].name}`);
  el.innerHTML = `<div class="xpline"><b>Battle Pass</b><span>${li.tier > passRun.from ? `Tier ${passRun.from} \u2192 ${li.tier}` : `Tier ${li.tier}`}${li.need ? `, ${num(li.into)} / ${num(li.need)} XP` : ''}</span></div><div class="bar"><div style="width:${li.need ? (100 * li.into / li.need).toFixed(1) : 100}%"></div></div>${up.length + passRun.done.length ? `<ul>${up.map(t => `<li class="up">${t}</li>`).join('')}${passRun.done.map(c => `<li>${c.name} <em>+${num(c.xp)}</em></li>`).join('')}</ul>` : ''}`;
}
