// The HUD: text and toasts, the kill feed and scoreboard, XP and unlock banners, the battle royale minimap and squad list.
import * as THREE from 'three';
import { brGun, gunTitle, nextPart, partNames, styleName, unpackGun } from './brguns.js';
import { ATTACH } from './attachments.js';
import { AMMO, AMMO_OF, FRAGS, GAMES, HEALS, KNIFE, MAX_SLOTS, TEAM_COLORS, TEAM_NAMES, THROWABLES, WEAPONS, WNAMES, keyName } from './config.js';
import { LIMIT, currentMap } from './world.js';
import { drawMap } from './mapart.js';
import { NADE_ICON, ic, sil } from './icons.js';
import { XHAIR, profileChanged } from './front.js';
import { touchUI } from './touch.js';
import { sfx } from './audio.js';
import * as P from './progress.js';
import { trackOwner } from './account.js';
import { readTrack, saveTrack } from './tracking.js';
import { matchProgress, rewardLabels, trackedTarget } from './mastery.js';
import { gunPicture } from './gun3d.js';
import { lookSwatch } from './skins.js';
import { $, V3, clamp } from './util.js';
import {
  AIM, CH, alliesOn, FLIGHT, SUPPLY, Z, actionOf, supplyStatus, binds, brAlive, camera, carries, currentSpread, dressVM, ents, fixSlots, flightT, game, gunsFor, isUp, knifeFull,
  kitNo, lootName, nadesOn, nearChest, nearGun, nearKnocked, now, oneLife, player, prog, rarCss, rayWorld, refreshVM, sameTeam, saveProgress, scoreLimit, slotIdx,
  spec, squadmates, settings, squadsOn, state, storm, stormText, teamScore, teamsOn, versus, zLeft, zoomed
} from './game.js';
import { net } from './netsync.js';
import { Q } from './quality.js';
import { clearPings, drawPings, mapCursorHome } from './ping.js';
import { VEH, nearVehicle } from './vehicles.js';
import { DOM, domOn, killMedals, medal, redDot, scanOn } from './modes/cod.js';

// ---------- HUD ----------
const txtCache = new Map();
// screen effects other modules set: flash (a flashbang's white-out), dmg and dmgFrom (the red arrow toward who hit you)
export const fx = { flash: 0, dmg: 0, dmgFrom: new V3(), armorUntil: 0 };
// the scoreboard order, worked out again after scoresChanged()
let leaderCache = null;
export function scoresChanged() { leaderCache = null; }
export function setText(id, s) { if (txtCache.get(id) !== s) { txtCache.set(id, s); $(id).textContent = s; } }
let hitT = 0, toastTimer = 0;
export function hitMarker(head, isKill) { hitT = head ? 0.35 : 0.22; $('hitm').classList.toggle('kill', !!isKill || head); }
export function toast(html, name, head) {
  const el = $('toast'); el.innerHTML = html;
  const em = el.querySelector('em'); if (em) em.textContent = name + (head ? ' \u00b7 headshot' : '');
  el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
}
// knock: they went down, not out (battle royale squads)
export function addFeed(src, t, wname, head, knock) {
  if (state !== 'playing') return;
  const li = document.createElement('li'), w = WNAMES.indexOf(wname), self = !src || src === t;
  const nm = e => { const b = document.createElement('b'); b.textContent = e.name; b.className = e.isPlayer ? 'cy' : versus() && (alliesOn() ? sameTeam(e, player) : false) ? 'cb' : 'ce'; return b; };
  if (!self) li.append(nm(src));
  const p = document.createElement('span'); p.className = 'w'; p.title = wname;
  if (w >= 0 && w < WEAPONS.length) p.innerHTML = sil(w); else if (NADE_ICON[wname]) p.innerHTML = ic(NADE_ICON[wname]); else p.textContent = wname === 'Storm' ? 'storm' : wname;
  li.append(p); if (head || self) p.insertAdjacentHTML('beforeend', ic('skull'));
  if (knock) { const k = document.createElement('small'); k.textContent = 'down'; li.append(k); }
  li.append(nm(t));
  const feed = $('feed'); feed.append(li); while (feed.children.length > 4) feed.firstChild.remove();
  setTimeout(() => li.classList.add('fade'), 5400); setTimeout(() => li.remove(), 6000);
}
function sorted() { return ents.filter(e => !e.zombie).sort((a, b) => (teamsOn() || squadsOn() ? (a.team | 0) - (b.team | 0) : 0) || b.kills - a.kills || a.deaths - b.deaths); }
// the score under the map: the target, then two lines, each a label, a value and (when there's a target) how close it is
function score(goal, gv, a, av, b, bv, ka, kb) {
  setText('sGoalL', goal); setText('sGoal', String(gv)); setText('sYouL', a); setText('sYou', String(av)); setText('sLeadL', b); setText('sLead', String(bv));
  for (const [id, k] of [['sYouBar', ka], ['sLeadBar', kb]]) { $(id).parentNode.hidden = k === undefined; if (k !== undefined) $(id).style.width = 100 * clamp(k, 0, 1) + '%'; }
}
export function updateScoreTop() {
  if (game === 'zombies') return score('Wave', Z.wave || '-', 'Kills', player.kills, 'Left', zLeft());
  if (game === 'aim') return score('Time', Math.max(0, Math.ceil(AIM.end - now)), 'Hits', AIM.hits, 'Accuracy', AIM.shots ? Math.round(100 * AIM.hits / AIM.shots) + '%' : '-');
  if (oneLife()) return score('Storm', stormText(), 'Kills', player.kills, 'Alive', brAlive().length);
  const n = scoreLimit();
  if (teamsOn()) { const s = teamScore(), me = player.team | 0; return score('First to', n, `${TEAM_NAMES[me]} (you)`, s[me], TEAM_NAMES[1 - me], s[1 - me], s[me] / n, s[1 - me] / n); }
  if (!leaderCache) leaderCache = sorted();
  const lead = leaderCache.find(e => !e.isPlayer);
  score('First to', n, 'You', player.kills, lead ? lead.name : 'No rivals yet', lead ? lead.kills : '-', player.kills / n, lead ? lead.kills / n : 0);
}
const levelOf = e => e.isPlayer ? P.level(prog) : e.remote && !e.netbot ? e.lv : '\u2013';
// Use the same match totals as the HUD. Objective points and departed players
// cannot be reconstructed by adding up the visible kills.
function teamSummary(el, totals) {
  el.hidden = !totals;
  if (el.hidden) return;
  const side = i => {
    const b = document.createElement('b');
    b.style.color = i ? '#ff988f' : '#8ad1ff';
    b.textContent = TEAM_NAMES[i] + (player.team === i ? ' (you)' : '') + '  ' + totals[i];
    return b;
  };
  el.replaceChildren(side(0), 'First to ' + scoreLimit(), side(1));
}
export function buildTable(tbl, list = sorted(), totals = teamsOn() && teamScore()) {
  const live = tbl.id === 'boardTbl';
  teamSummary($(live ? 'boardSummary' : 'overSummary'), totals);
  tbl.innerHTML = '<thead><tr><th>#</th><th>Player</th><th>Lv</th><th>Kills</th><th>Deaths</th></tr></thead>';
  const squads = squadsOn();
  if (squads) {
    const header = tbl.tHead.rows[0].cells[0];
    header.textContent = 'Sq';
    header.title = 'Squad';
    header.setAttribute('aria-label', 'Squad');
  }
  const body = tbl.createTBody();
  list.forEach((e, i) => {
    const tr = body.insertRow(); if (e.isPlayer) tr.className = 'me';
    const cell = t => { const td = tr.insertCell(); td.textContent = t; return td; };
    cell(squads ? (e.team == null ? '–' : e.team + 1) : i + 1);
    const name = cell(''), dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = (teamsOn() && TEAM_COLORS[e.team]) || e.color;
    if (teamsOn()) {
      dot.setAttribute('role', 'img');
      dot.setAttribute('aria-label', TEAM_NAMES[e.team] || 'Unassigned');
      if (e.team === 1) dot.classList.add('redTeam');
    }
    // Preserve numeric callsign suffixes when a narrow column clips the name.
    const callsign = document.createElement('span'), prefix = document.createElement('span');
    const suffix = e.name.match(/\d{1,4}$/)?.[0] || '';
    prefix.textContent = e.name.slice(0, e.name.length - suffix.length);
    callsign.className = 'callsign';
    callsign.title = e.name;
    callsign.append(dot, prefix, document.createTextNode(suffix));
    name.append(callsign);
    cell(levelOf(e)); cell(e.kills); cell(e.deaths);
  });
}
let nextBoardUpdate = 0, boardKey;
function refreshBoard(opening) {
  nextBoardUpdate = performance.now() + 250;
  const list = sorted(), totals = teamsOn() && teamScore();
  const key = JSON.stringify([game, squadsOn(), totals, scoreLimit(),
    list.map(e => [e.name, e.isPlayer, e.team, e.color, levelOf(e), e.kills, e.deaths])]);
  if (!opening && key === boardKey) return;
  boardKey = key;
  const rows = $('boardRows'), top = rows.scrollTop;
  buildTable($('boardTbl'), list, totals);
  if (opening) {
    setText('boardMode', GAMES[game] || 'Scores');
    rows.scrollTop = 0;
    const me = rows.querySelector('.me');
    if (me && me.getBoundingClientRect().bottom > rows.getBoundingClientRect().bottom)
      me.scrollIntoView({ block: 'center' });
  } else rows.scrollTop = top;
}
export function showScores(down) {
  $('board').hidden = !down || state !== 'playing';
  if (!$('board').hidden) refreshBoard(true);
}
// Spectating follows the selected teammate's latest inventory. Cache the
// decoded guns until the actual contents change, even across presence ticks.
let watched = null;
function shown() {
  const e = !player.alive && spec.who;
  if (!e) { watched = null; return player; }
  if (e.ai) return e;
  if (e.netbot && e.kit) return { ...e.kit, hp: e.hp, ai: true };
  const v = e.iv;
  if (v && watched?.who === e && watched.held === e.weapon &&
      watched.raw.length === v.length && v.every((n, i) => watched.raw[i] === n)) {
    watched.view.hp = e.hp;
    return watched.view;
  }
  const guns = [];
  if (v && v.length >= 9 && v.length <= 6 + 3 * MAX_SLOTS && v.length % 3 === 0 && v.every(Number.isInteger)) {
    for (let i = 6; i < v.length; i += 3) {
      const g = v[i] === KNIFE ? { w: KNIFE } : unpackGun(v[i] + 10 * v[i + 1]);
      if (!g || g.w !== v[i]) break;
      guns.push({ ...brGun(g.w, g.r, g.b), slot: v[i + 2], mine: true });
    }
  }
  if (!guns.length || guns.length * 3 + 6 !== v.length || guns[v[0]]?.id !== e.weapon) {
    // Older bot hosts send only the visible weapon. Leave unknown counts blank.
    return { hp: e.hp, guns: [WEAPONS[e.weapon] || WEAPONS[0]], weapon: 0, ammo: [], res: {}, heals: null, frags: null };
  }
  const weapon = v[0], ammo = [], res = {}, at = AMMO_OF[guns[weapon].id];
  ammo[weapon] = clamp(v[1], 0, guns[weapon].mag);
  if (at) res[at] = clamp(v[2], 0, AMMO[at].max);
  const heals = { bandage: clamp(v[3], 0, HEALS.bandage.max), medkit: clamp(v[4], 0, HEALS.medkit.max) };
  const view = { hp: e.hp, guns, weapon, ammo, res, heals, frags: clamp(v[5], 0, FRAGS.max), isPlayer: true };
  watched = { who: e, held: e.weapon, raw: v, view };
  return view;
}
export function updateHUD(dt, viewportHeight) {
  if (!$('board').hidden && performance.now() >= nextBoardUpdate) refreshBoard(false);
  const p = player, v = shown(), w = v.guns[v.weapon], hp = clamp(v.hp || 0, 0, 100), H = $('hpbox');
  setText('hpnum', String(Math.ceil(hp))); $('hpbar').style.width = hp + '%'; H.classList.toggle('hurt', hp < 100); H.classList.toggle('low', hp < 35);
  // the gun in your hands: its picture and name (battle royale: in its rarity's colour), and what's left in it
  setText('wname', styleName(w)); $('wname').style.color = oneLife() && w.kind !== 'melee' ? rarCss(w.rar) : '';
  if (txtCache.get('wpic') !== w.id) { txtCache.set('wpic', w.id); $('wpic').innerHTML = sil(w.id); }
  const spare = carries(v) && AMMO_OF[w.id] ? v.res[AMMO_OF[w.id]] | 0 : w.mag; // battle royale shows what you carry
  const mag = v.ammo[v.weapon], ammo = $('ammo'), s = w.kind === 'melee' || mag === undefined ? 'melee' : `${mag}|${spare}|${w.mag}`;
  if (txtCache.get('ammo') !== s) { txtCache.set('ammo', s); ammo.innerHTML = s === 'melee' ? '' : `<b>${mag}</b><i>${spare}</i>`; ammo.classList.toggle('lo', s !== 'melee' && mag <= w.mag * 0.25); }
  // the other guns you carry, above it
  const br = oneLife() && v.isPlayer; if (br) fixSlots(v);
  const order = br ? [...Array(MAX_SLOTS).keys()].map(q => slotIdx(v, q)).filter(i => v.guns[i]) : v.guns.map((g, i) => i), others = order.filter(i => i !== v.weapon);
  // each with the key that switches to it, on the picture itself (your own guns only; follows rebinding, hidden on touch)
  const key = i => (v === p && order.length > 1 ? `<kbd class="key">${keyName(binds['w' + ((br ? v.guns[i].slot : i) + 1)])}</kbd>` : '');
  const slotKey = others.map(i => v.guns[i].id + '/' + (br ? v.guns[i].rar | 0 : '') + key(i)).join();
  if (txtCache.get('slots') !== slotKey) {
    txtCache.set('slots', slotKey);
    $('slots').innerHTML = others.map(i => { const g = v.guns[i]; return `<span ${br && g.kind !== 'melee' ? `class="rar" style="--rar:${rarCss(g.rar)}"` : ''}>${key(i)}${sil(g.id)}</span>`; }).join('');
  }
  const hk = key(v.weapon); if (txtCache.get('wkey') !== hk) { txtCache.set('wkey', hk); $('wkey').innerHTML = hk; }
  // the throwable: how many (battle royale), or how long until the next
  const nd = $('nade'); nd.hidden = !nadesOn() || v.frags === null;
  if (!nd.hidden) {
    const one = oneLife(), wait = v === p ? Math.ceil(p.nadeReady - now) : 0, kind = one ? 'frag' : THROWABLES[p.nade] ? p.nade : 'frag', t = one ? v.frags | 0 : wait > 0 ? wait + 's' : 1, k = kind + '|' + t;
    if (txtCache.get('nade') !== k) { txtCache.set('nade', k); nd.innerHTML = ic(kind) + `<b>${t}</b>`; nd.setAttribute('aria-label', THROWABLES[kind].name); }
    nd.classList.toggle('ready', one ? v.frags > 0 && wait <= 0 : wait <= 0);
  }
  updateSquadHud();
  fx.flash = Math.max(0, fx.flash - dt); $('flashFx').style.opacity = clamp(fx.flash, 0, 1);
  $('stunFx').style.opacity = now < p.stunUntil ? clamp((p.stunUntil - now) / 1.5, 0, 0.8) : 0;
  if (game === 'zombies' || game === 'aim' || oneLife() || (!leaderCache && !teamsOn())) updateScoreTop();
  $('armorBreak').hidden = !p.alive || !!p.knock || p.armor > 0 || now >= fx.armorUntil;
  $('reloadTxt').hidden = !p.alive || !p.reloading;
  if (p.reloading) {
    const T = Math.max(0.01, p.reloadEnd - p.reloadStart);
    $('reloadFill').style.width = (100 * clamp((now - p.reloadStart) / T, 0, 1)).toFixed(1) + '%';
    setText('reloadLeft', Math.max(0, p.reloadEnd - now).toFixed(1) + 's');
  }
  $('scope').hidden = !(zoomed && w.scope && p.alive && camera.fov < 40);
  // crosshair gap matches the real spread cone
  const px = (viewportHeight / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  $('cross').style.setProperty('--gap', (3 + currentSpread(p) * px).toFixed(1) + 'px');
  if (txtCache.get('xhair') !== settings.xhair) { txtCache.set('xhair', settings.xhair); $('cross').style.setProperty('--xc', XHAIR[settings.xhair] || '#fff'); }
  $('cross').style.opacity = zoomed || !p.alive || p.drop ? 0 : 1;
  updateBRHud(v);
  hitT = Math.max(0, hitT - dt); $('hitm').style.opacity = hitT > 0 ? Math.min(1, hitT * 6) : 0;
  const since = now - p.lastHurt;
  $('hurt').style.opacity = clamp((since < 0.5 ? 0.6 * (1 - since / 0.5) : 0) + (p.alive && p.hp < 35 ? 0.25 + 0.1 * Math.sin(now * 5) : 0), 0, 1);
  fx.dmg = Math.max(0, fx.dmg - dt * 0.9);
  // The cue marks the direction of impact, even if the shooter moves away.
  if (fx.dmg > 0) {
    const rx = fx.dmgFrom.x, rz = fx.dmgFrom.z, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const ang = Math.atan2(rx * cy - rz * sy, -rx * sy - rz * cy);
    $('dmgdir').style.transform = `rotate(${ang}rad)`;
  }
  $('dmgdir').style.opacity = p.alive ? fx.dmg : 0;
}

// ---------- XP and unlocks ----------
export const run = { xp: 0, unlocks: [], startLv: 1 }; // this match, for the Match over screen
const matchKills = WEAPONS.map(() => 0), matchHeads = WEAPONS.map(() => 0);
export function matchWeaponKills(wi) { return matchKills[wi] || 0; }
let openingPin, runOwner;
export function resetRun() {
  matchKills.fill(0); matchHeads.fill(0); clearPings();
  run.xp = 0; run.unlocks = []; run.startLv = P.level(prog);
  runOwner = trackOwner();
  openingPin = readTrack(runOwner, prog);
}
export function gainXP(xp, opts) {
  const r = P.award(prog, xp, opts);
  const wi = opts?.kill?.w;
  if (WEAPONS[wi]) { matchKills[wi]++; if (opts.kill.head) matchHeads[wi]++; }
  run.xp += xp; run.unlocks.push(...r.earned);
  saveProgress(); updateProfile();
  return r;
}
// Attach actions only to the free weapon camos earned in this match.
// Account sync can change ownership while this screen is open, so check again on click.
export function showRewards() {
  const list = $('overUnlocks');
  list.replaceChildren();
  const buttons = [];
  let shared, feature;
  for (const { key, label } of run.unlocks) {
    const match = /^c(\d+)([a-z]+)$/.exec(key);
    if (!match || !P.camoUnlocked(prog, +match[1], match[2])) {
      const item = document.createElement('li');
      list.append(item);
      item.textContent = label;
      continue;
    }
    const wi = +match[1], camo = match[2];
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'equipCamo';
    const action = document.createElement('b');
    const globalCamo = camo === 'nebula';
    if (globalCamo) {
      // One reward, individual choices. Keep each weapon's save and news key.
      if (!shared) {
        shared = document.createElement('li');
        shared.className = 'sharedCamo';
        shared.innerHTML = '<div><i class="chip" aria-hidden="true"></i><strong>Nebula</strong><span>Equip on any weapon</span></div>';
        shared.querySelector('.chip').style.backgroundImage = `url(${lookSwatch(camo)})`;
        list.append(shared);
      }
      button.append(WEAPONS[wi].name, action);
      shared.append(button);
    } else {
      const item = document.createElement('li'), swatch = document.createElement('i');
      item.className = 'camoReward';
      swatch.style.backgroundImage = `url(${lookSwatch(camo)})`;
      button.append(swatch, label, action);
      item.append(button);
      list.append(item);
      feature ??= { wi, camo, item, button };
    }
    const refresh = () => {
      const equipped = prog.camo[wi] === camo;
      button.disabled = equipped || !P.camoUnlocked(prog, wi, camo);
      button.classList.toggle('equipped', equipped);
      const status = equipped ? 'Equipped' : button.disabled ? 'Locked' : 'Equip';
      action.textContent = globalCamo ? (equipped ? '✓' : '') : status;
      button.setAttribute('aria-label', `${status} ${P.LOOKS[camo].name} on ${WEAPONS[wi].name}`);
    };
    buttons.push(refresh);
    refresh();
    button.onclick = () => {
      if (state !== 'over' || !P.camoUnlocked(prog, wi, camo)) return refresh();
      prog.camo[wi] = camo;
      P.looked(prog, key);
      loadoutChanged();
      for (const update of buttons) update();
    };
  }
  // A single reward gets a preview with the player's own attachments.
  // Keep multiple choices compact and leave the swatch usable during loading.
  if (feature && buttons.length === 1) {
    const { wi, camo, item, button } = feature;
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    item.classList.add('featured');
    const title = document.createElement('span');
    const gun = document.createElement('small'), name = document.createElement('strong');
    gun.textContent = 'New camo · ' + WEAPONS[wi].name;
    name.textContent = P.LOOKS[camo].name;
    title.append(gun, name);
    button.replaceChildren(button.firstElementChild, title, image, button.lastElementChild);
    const att = P.armedWeapon(prog, wi).att || [];
    gunPicture({ gun: wi, att, camo }, url => { image.src = url; },
      () => state === 'over' && button.isConnected);
  }
  list.hidden = !run.unlocks.length;
  showMastery();
}
// Keep the current reward visible alongside XP and newly unlocked items.
function showMastery() {
  $('mastery')?.remove();
  const owner = trackOwner(), pin = readTrack(owner, prog);
  const completed = owner === runOwner && openingPin && P.camoUnlocked(prog, openingPin.wi, openingPin.camo) ? openingPin : null;
  const report = matchProgress(prog, game, matchKills, matchHeads, run.unlocks, player.guns[player.weapon]?.id, pin || completed);
  if (!report) return;
  const { heading, title, summary, target, rows } = report;
  const card = document.createElement('div');
  card.id = 'mastery';
  card.innerHTML = `<i class="chip" aria-hidden="true"></i>
    <div><small>${heading}</small><b>${title}</b><span>${summary}</span></div>
    <div class="targets">${rows.map(({ text, count, total, previous }) =>
      `<div><span>${text}</span><b>${count} / ${total}</b></div>
       <div class="bar" aria-hidden="true"><i style="width:${100 * previous / total}%"></i><i class="earned" style="width:${100 * (count - previous) / total}%"></i></div>`
    ).join('')}</div>`;
  card.firstElementChild.style.backgroundImage = `url(${lookSwatch(target.camo)})`;
  // Never replace a pin hidden by the current mode or offer an unreachable
  // target for the next round. This is the same device preference as Gunsmith.
  const matches = goal => goal?.wi === target.wi && goal.camo === target.camo;
  if (owner === runOwner && (!pin || matches(pin)) && trackedTarget(prog, game, undefined, target)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'trackGoal';
    button.setAttribute('aria-label', `Track ${P.LOOKS[target.camo].name} for ${WEAPONS[target.wi].name}`);
    const refresh = (on, saved = true) => {
      button.setAttribute('aria-pressed', String(on));
      button.textContent = on ? 'Untrack' : 'Track';
      const label = on ? 'Tracking' : heading === 'Tracking' ? 'Camo goal' : heading;
      card.querySelector('small').textContent = saved ? label : label + ' · Session only';
    };
    refresh(matches(pin));
    button.onclick = () => {
      if (state !== 'over' || owner !== trackOwner()) return;
      const current = readTrack(owner, prog);
      if ((current && !matches(current)) || !trackedTarget(prog, game, undefined, target)) return showMastery();
      const on = !matches(current);
      refresh(on, saveTrack(owner, on ? { wi: target.wi, camo: target.camo } : null));
    };
    card.append(button);
  }
  // Keep the tracked card and its single action. Show the other guns below
  // it without changing the player's pin or writing to their save.
  const others = report.contributions;
  if (others.length) {
    const list = document.createElement('ul');
    list.className = 'weaponContributions';
    list.setAttribute('aria-label', 'Weapon kills this match');
    list.innerHTML = others.map(({name, tally, next, camo}) =>
      `<li><i aria-hidden="true" class="chip" style="background-image:url(${lookSwatch(camo)})"></i>
        <div><b>${name}</b> ${tally}</div><span>${next}</span></li>`).join('');
    card.append(list);
  }
  $('overXp').append(card);
}
// victim: who went down (for medals: revenge, longshot)
export function awardKill(wname, head, victim) {
  const w = WNAMES.indexOf(wname), p = player;
  p.streak++;
  let xp = P.XP.kill + (head ? P.XP.head : 0) + (w >= WEAPONS.length ? P.XP.frag : 0) + P.XP.streak * clamp(p.streak - 1, 0, 5);
  if (game === 'zombies') xp = Math.round(xp * P.ZOMBIE_XP_SCALE); // zombies come in crowds
  const medals = game === 'zombies' || game === 'aim' ? [] : killMedals(victim, wname, head);
  for (const [name, bonus] of medals) { xp += bonus; medal(name, bonus); }
  const r = gainXP(xp, { kill: { w, head } });
  xpPop(xp, medals.length ? medals[0][0] : p.streak >= 3 ? `${p.streak} streak` : head ? 'headshot' : '');
  if (r.levelUp || r.unlocks.length) showBanner(r.levelUp, rewardLabels(r.earned));
}
let xpPopT = 0;
function xpPop(xp, why) {
  const el = $('xpPop'); el.textContent = `+${xp} XP` + (why ? ` \u00b7 ${why}` : '');
  el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  clearTimeout(xpPopT); xpPopT = setTimeout(() => el.classList.remove('go'), 1200);
}
// level-ups and unlocks queue up and show one at a time under the score
const bannerQ = []; let bannerBusy = false;
function showBanner(levelUp, unlocks) {
  if (levelUp) bannerQ.push({ big: `Level ${levelUp}`, un: unlocks });
  else for (const u of unlocks) bannerQ.push({ big: 'Unlocked', un: [u] });
  if (!bannerBusy) nextBanner();
}
function nextBanner() {
  const el = $('banner'), b = bannerQ.shift();
  if (!b) { bannerBusy = false; el.classList.remove('show'); return; }
  bannerBusy = true; el.textContent = '';
  const big = document.createElement('div'); big.className = 'big'; big.textContent = b.big; el.append(big);
  for (const u of b.un.slice(0, 3)) {
    const d = document.createElement('div'); d.className = 'un';
    const sm = document.createElement('small'); sm.textContent = 'New';
    d.append(sm, document.createTextNode(u)); el.append(document.createElement('br'), d);
  }
  if (b.un.length > 3) { const d = document.createElement('div'); d.className = 'un'; d.textContent = `+${b.un.length - 3} more under Guns and Operator`; el.append(document.createElement('br'), d); }
  el.classList.add('show');
  if (b.big.startsWith('Level')) sfx.kill();
  setTimeout(() => { el.classList.remove('show'); setTimeout(nextBanner, 350); }, 2600);
}
export function clearBanners() { bannerQ.length = 0; bannerBusy = false; $('banner').classList.remove('show'); }
export function fillLevelBar(barId, textId) {
  const li = P.levelInfo(prog.xp);
  $(barId).style.width = li.need ? (100 * li.into / li.need).toFixed(1) + '%' : '100%';
  if (textId) $(textId).textContent = li.need ? `${li.into} / ${li.need} XP` : 'Max level';
  return li;
}
export function updateProfile() { profileChanged(); }
// the loadout or uniform changed in the menus: looks change now; in a match, weapons change when you next respawn
export function loadoutChanged() {
  if (state === 'menu') { player.guns = gunsFor(player); player.ammo = player.guns.map(w => w.mag); player.weapon = 0; refreshVM(); }
  player.corpseSrc = null;
  dressVM(); saveProgress(); updateProfile();
}

// ---------- minimap (every mode with opponents; the full map is battle royale only) ----------
// The small one is centred on you and turns with you (or keeps north up: Settings); M opens the whole map.
export const MM = { base: null, map: null, at: 0, big: false, w: 0, h: 0 };
export function toggleBigMap(on = !MM.big) {
  on = on && oneLife() && state === 'playing';
  if (on === MM.big) return;
  document.querySelector('#touch [data-k=map]')?.setAttribute('aria-label', on ? 'Close map' : 'Map');
  setText('specMap', on ? 'Close' : 'Map');
  MM.big = on; MM.at = 0; MM.w = 0;
  if (on) mapCursorHome(); else MM.cur = null;
  $('minimap').classList.toggle('big', on); $('hud').classList.toggle('mapOpen', on);
}
function drawMinimap() {
  const el = $('minimap'), hide = !(oneLife() || (versus() && game !== 'aim')) || state === 'menu' || state === 'lobby';
  if (el.hidden !== hide || $('mmBox').hidden !== hide) { el.hidden = hide; $('mmBox').hidden = hide; MM.w = 0; }
  if (MM.big && (hide || state !== 'playing')) toggleBigMap(false);
  if (hide || now < MM.at) return;
  MM.at = now + (MM.big ? 0.1 : Q.every > 1 ? 1 / 20 : 1 / 30);
  if (!MM.w) { const r = Math.min(2, devicePixelRatio || 1); MM.w = el.width = Math.round((el.clientWidth || 204) * r); MM.h = el.height = Math.round((el.clientHeight || 182) * r); MM.r = r; }
  if (MM.map !== currentMap || !MM.base) { MM.base = drawMap(); MM.map = currentMap; }
  const g = el.getContext('2d'), me = !player.alive && spec.who ? spec.who : player, W = MM.w, H = MM.h, big = MM.big, u = MM.r * (big ? 1.25 : 0.85); // u: marker size
  // P: where a point of the map goes on this canvas; turn: how far the picture is turned; k: canvas pixels a metre
  const span = LIMIT > 45 ? 62 : 40, k = big ? W / (2 * LIMIT) : W / span, turn = !big && settings.mmTurn !== false ? me.yaw : 0, cx = W / 2, cy = big ? H / 2 : turn || settings.mmTurn !== false ? H * 0.6 : H / 2;
  const ox = big ? 0 : me.pos.x, oz = big ? 0 : me.pos.z, sn = Math.sin(turn), cs = Math.cos(turn), P = (x, z) => { const a = (x - ox) * k, b = (z - oz) * k; return [cx + a * cs - b * sn, cy + a * sn + b * cs]; };
  // things you're heading for stay on the small map's edge when they're off it
  const pin = (x, z, m) => { const [a, b] = P(x, z); if (big) return [a, b]; const s = Math.max(1, Math.abs(a - cx) / (W / 2 - m), b > cy ? (b - cy) / (H - cy - m) : (cy - b) / (cy - m)); return [cx + (a - cx) / s, cy + (b - cy) / s]; };
  const dot = (x, y, r, fill) => { g.fillStyle = fill; g.strokeStyle = 'rgba(6,10,14,.9)'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(x, y, r * u, 0, 7); g.fill(); g.stroke(); };
  const line = (a, b, c, w, dash) => { g.setLineDash(dash.map(d => d * u)); g.strokeStyle = c; g.lineWidth = w * u; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); g.setLineDash([]); };
  const arrow = (e, s, fill) => { const [x, y] = P(e.pos.x, e.pos.z); g.save(); g.translate(x, y); g.rotate(turn - (e.yaw || 0)); g.scale(s * u, s * u); g.fillStyle = fill; g.strokeStyle = 'rgba(6,10,14,.9)'; g.lineWidth = 1.6; g.lineJoin = 'round'; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5.5); g.lineTo(0, 2.6); g.lineTo(-5, 5.5); g.closePath(); g.stroke(); g.fill(); g.restore(); };
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  g.save(); g.translate(cx, cy); g.rotate(turn); g.scale(k / MM.base.k, k / MM.base.k); g.drawImage(MM.base, -MM.base.at(ox), -MM.base.at(oz)); g.restore();
  if (!big && me === player && player.alive) { // what you can see from here: a fan ahead of you
    const [x, y] = P(me.pos.x, me.pos.z), a = -Math.PI / 2 + turn - me.yaw, r = H * 0.75, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, 'rgba(190,225,250,.34)'); f.addColorStop(1, 'rgba(190,225,250,0)');
    g.fillStyle = f; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a - 0.6, a + 0.6); g.fill();
  }
  if (FLIGHT.on) {
    line(P(FLIGHT.ax, FLIGHT.az), P(FLIGHT.bx, FLIGHT.bz), 'rgba(235,244,250,.8)', 2, [8, 6]);
    const t = clamp(flightT(), 0, 1); dot(...P(FLIGHT.ax + (FLIGHT.bx - FLIGHT.ax) * t, FLIGHT.az + (FLIGHT.bz - FLIGHT.az) * t), 6, '#c8d6e0');
  }
  if (oneLife()) for (const c of CH.list) if (!c.open && !c.supply && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) < 45) { const [x, y] = P(c.x, c.z), s = 3.2 * u; g.fillStyle = '#ffc561'; g.strokeStyle = 'rgba(6,10,14,.9)'; g.lineWidth = u; g.fillRect(x - s, y - s * 0.75, s * 2, s * 1.5); g.strokeRect(x - s, y - s * 0.75, s * 2, s * 1.5); }
  const sd = supplyStatus();
  if (sd) { // the supply drop: the plane's route while it's on the way, a ring where it lands, and a label
    if (SUPPLY.state !== 'done') {
      line(P(SUPPLY.ax, SUPPLY.az), P(SUPPLY.bx, SUPPLY.bz), 'rgba(255,157,60,.7)', 1.6, [6, 6]);
      if (SUPPLY.state === 'fly') { const t = clamp((now - SUPPLY.at) / SUPPLY.dur, 0, 1); dot(...P(SUPPLY.ax + (SUPPLY.bx - SUPPLY.ax) * t, SUPPLY.az + (SUPPLY.bz - SUPPLY.az) * t), 5, '#ff9d3c'); }
    }
    const [x, y] = pin(sd.x, sd.z, 14 * u), ring = (sd.landed ? 10 : 10 + 4 * Math.sin(now * 6)) * u; // it pulses until it lands
    g.strokeStyle = '#ff9d3c'; g.lineWidth = 2 * u; g.beginPath(); g.arc(x, y, ring, 0, 7); g.stroke();
    g.fillStyle = '#ff9d3c'; g.fillRect(x - 4 * u, y - 4 * u, 8 * u, 8 * u);
    if (big) { const es = Math.ceil(sd.eta); label(g, `Supply drop \u00b7 ${sd.landed ? 'landed' : `lands in ${Math.floor(es / 60)}:${String(es % 60).padStart(2, '0')}`}`, x, y - ring - 8 * u, 13 * u, '#ffc98a', W); }
  }
  if (storm.on) {
    const [x, y] = P(storm.x, storm.z), [tx, ty] = P(storm.tx, storm.tz);
    g.fillStyle = 'rgba(120,70,210,.4)'; g.beginPath(); g.rect(0, 0, W, H); { const r = Math.max(0, storm.r * k); g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); } g.fill('evenodd');
    g.strokeStyle = 'rgba(200,170,255,.9)'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(x, y, Math.max(0, storm.r * k), 0, 7); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(tx, ty, Math.max(0, storm.tr * k), 0, 7); g.stroke();
  }
  for (const v of VEH) { // vehicles: a little body, darker when someone's in it
    const [x, y] = P(v.x, v.z); g.save(); g.translate(x, y); g.rotate(turn - v.yaw); g.fillStyle = v.driver ? '#8a5a2a' : '#e8c28a'; g.strokeStyle = 'rgba(6,10,14,.9)'; g.lineWidth = 1.5 * u;
    g.beginPath(); g.roundRect(-3.6 * u, -5.5 * u, 7.2 * u, 11 * u, 2 * u); g.fill(); g.stroke(); g.fillStyle = 'rgba(6,10,14,.75)'; g.fillRect(-2.4 * u, -3 * u, 4.8 * u, 2.2 * u); g.restore();
  }
  if (domOn()) for (const f of DOM.flags) { // Domination flags: a letter in the holder's colour
    const [x, y] = pin(f.x, f.z, 10 * u); dot(x, y, 8, f.own < 0 ? '#e9eef2' : f.own === (player.team | 0) ? '#6cc0ff' : '#ff5a4d');
    g.fillStyle = '#0b1116'; g.font = `600 ${11 * u}px Saira, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.name, x, y + 0.7 * u);
  }
  drawPings(g, P, pin, u);
  if (!oneLife()) for (const e of ents) { // teammates in blue; enemies as red dots when they fire, or all of them under a Spud Scan
    if (e === player || e.zombie || !isUp(e) || e.drop) continue;
    if (sameTeam(e, player)) arrow(e, 0.82, '#6cc0ff'); else if (redDot(e)) dot(...P(e.pos.x, e.pos.z), 4, '#ff4b3e');
  }
  if (scanOn() && !oneLife()) { // the scan's sweep
    const a = (now * 2.2) % (Math.PI * 2), R = W; g.strokeStyle = 'rgba(255,100,80,.6)'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
  }
  for (const e of squadmates()) if (e !== me) { const [x, y] = pin(e.pos.x, e.pos.z, 8 * u); dot(x, y, 4, e.knock ? '#ff9d3c' : '#7fd464'); }
  if (me.alive || me !== player) arrow(me, 1.05, '#ffffff');
  if (!big) { const L = 1e4, [x, y] = pin(ox, oz - L, 9 * u); drawNorth(g, x, y + 4.5 * u, u, W); }
}
function label(g, t, x, y, px, fill, W) { g.font = `600 ${px}px Saira, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const w = g.measureText(t).width / 2 + 4; x = clamp(x, w, W - w); g.lineJoin = 'round'; g.lineWidth = px * 0.28; g.strokeStyle = 'rgba(6,10,14,.85)'; g.strokeText(t, x, y); g.fillStyle = fill; g.fillText(t, x, y); }
// Rasterize the fixed lettering once per size. Text on a live canvas can
// force the browser to resolve HUD styles in the middle of a game tick.
let north, headings;
function drawNorth(g, x, y, u, W) {
  if (north?.scale !== u) {
    const tile = document.createElement('canvas'), half = Math.ceil(12 * u);
    tile.width = tile.height = half * 2;
    const ctx = tile.getContext('2d');
    label(ctx, 'N', half, half * 1.4, 11 * u, '#dff0fb', tile.width);
    north = { tile, scale: u, half, margin: ctx.measureText('N').width / 2 + 4 };
  }
  const { tile, half, margin } = north;
  g.drawImage(tile, Math.round(clamp(x, margin, W - margin) - half), Math.round(y - half * 1.4));
}
function headingStrip(height) {
  const strip = document.createElement('canvas'), width = 2 * height;
  strip.width = 24 * width;
  strip.height = height;
  const g = strip.getContext('2d');
  g.textAlign = 'center';
  for (let a = 0; a < 360; a += 15) {
    const big = a % 45 === 0;
    g.font = big ? `600 ${height * .5}px Saira, sans-serif` : `400 ${height * .36}px Saira, sans-serif`;
    g.fillStyle = big ? '#fff' : '#d3dfe7';
    const text = big ? ['N','NE','E','SE','S','SW','W','NW'][a / 45] : a;
    g.fillText(text, (a / 15 + .5) * width, height * (big ? .55 : .52));
  }
  return strip;
}
// Replace any fallback glyphs once the local Saira faces arrive.
document.fonts?.addEventListener('loadingdone', () => { north = headings = null; cpKey = ''; });

// ---------- compass: which way you face, with north at 0 ----------
let cpKey = '', cpW = 0, cpH = 0; addEventListener('resize', () => { cpKey = ''; cpW = 0; MM.w = 0; });
function drawCompass() {
  const el = $('compass'), on = settings.compass !== false && state !== 'menu' && !MM.big, me = !player.alive && spec.who ? spec.who : player; if (el.hidden === on) el.hidden = !on; if (!on) return;
  const h = ((-me.yaw * 180 / Math.PI) % 360 + 360) % 360, key = h.toFixed(1); if (key === cpKey) return; cpKey = key;
  const r = Math.min(2, devicePixelRatio || 1); if (!cpW) { cpW = el.width = Math.round(el.clientWidth * r); cpH = el.height = Math.round(el.clientHeight * r); if (!cpW) { cpKey = ''; return; } }
  if (!cpH) { cpW = 0; cpKey = ''; return; }
  if (headings?.height !== cpH) headings = headingStrip(cpH);
  const g = el.getContext('2d'), W = cpW, H = cpH, k = W / 130; g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 3 * r;
  for (let d = Math.ceil((h - 65) / 5) * 5; d <= h + 65; d += 5) {
    const x = W / 2 + (d - h) * k, a = (d + 720) % 360, mid = a % 15 === 0; g.globalAlpha = Math.max(0, 1 - Math.pow(Math.abs(d - h) / 65, 3));
    g.fillStyle = '#fff'; g.fillRect(x - r / 2, H * 0.72, r, H * (mid ? 0.2 : 0.11));
    if (mid) g.drawImage(headings, a / 15 * 2 * H, 0, 2 * H, H, Math.round(x) - H, 0, 2 * H, H);
  }
  g.globalAlpha = 1; g.fillStyle = '#ffd564'; g.beginPath(); g.moveTo(W / 2 - 4 * r, H); g.lineTo(W / 2 + 4 * r, H); g.lineTo(W / 2, H * 0.8); g.fill();
}
// the prompt under the crosshair, the heals you carry, the heal bar and the minimap
const _lv = new V3(), _lf = new V3();
// "E · Open chest": the key as a chip, then what it does. On a phone there's no key to press, only the button
function setPrompt(s) {
  $('prompt').hidden = !s; if (txtCache.get('prompt') === s) return; txtCache.set('prompt', s);
  const i = s.indexOf(' \u00b7 '), k = i > 0 ? s.slice(0, i) : '', hold = k.startsWith('Hold '), el = $('prompt'); el.textContent = '';
  if (!k || k === 'Slots full' || k === 'Gliding') { el.textContent = s; return; }
  if (!touchUI()) {
    if (hold) el.append('Hold ');
    const b = document.createElement('span'); b.className = 'key'; b.textContent = hold ? k.slice(5) : k; el.append(b);
  }
  el.append(hold && touchUI() ? 'Hold Use to revive ' + s.slice(i + 3).replace(/^Revive /, '') : s.slice(i + 3));
}
function lookedAtGun() {
  camera.getWorldDirection(_lf);
  let best = null, bs = Infinity;
  for (const it of CH.items) {
    if (it.kind !== 'gun') continue;
    _lv.set(it.x, it.y + 0.45, it.z).sub(camera.position);
    const d = _lv.length(); if (d > 15 || d < 0.3) continue;
    const off = _lv.divideScalar(d).angleTo(_lf); // how far off the crosshair, allowing for the gun's size up close
    if (off < Math.max(0.05, 0.55 / d) && off * d < bs) { bs = off * d; best = it; }
  }
  if (best) { _lv.set(best.x, best.y + 0.45, best.z).sub(camera.position); const d = _lv.length(); if (rayWorld(camera.position, _lv.divideScalar(d), d) < d - 0.4) return null; } // behind a wall
  return best;
}
// your squad down the left: name and health, crossed out once they're out
let squadAt = 0;
function updateSquadHud() {
  const el = $('squadHud'), on = squadsOn() && state === 'playing' && player.team !== undefined;
  el.hidden = !on; if (!on || now < squadAt) return; squadAt = now + 0.25;
  const mates = ents.filter(e => e !== player && !e.zombie && sameTeam(e, player) && (!e.remote || e.netbot || e.m === net.m));
  el.textContent = '';
  const head = document.createElement('small'); head.textContent = `Squad ${(player.team | 0) + 1}`; el.append(head);
  for (const e of [player, ...mates]) {
    const up = e === player ? player.alive : isUp(e), down = up && !!e.knock, row = document.createElement('div');
    row.className = 'sqRow' + (e === spec.who ? ' watching' : '') + (up ? '' : ' out') + (down ? ' down' : '') + (e === player ? ' me' : '');
    const n = document.createElement('b'); n.textContent = e === player ? `${e.name} (you)` : e.name;
    const bar = document.createElement('span'), fill = document.createElement('i'); fill.style.width = (up ? clamp(down ? e.knock.hp : e.hp || 0, 0, 100) : 0) + '%'; bar.append(fill);
    row.append(n, bar); el.append(row);
  }
}
function navigationHUD(p, br) {
  const dx = storm.x - p.pos.x, dz = storm.z - p.pos.z;
  const distance = Math.hypot(dx, dz) - storm.r;
  const exposed = br && storm.on && !p.drop && (storm.r === 0 || distance > 0);
  $('stormWarning').hidden = !exposed;
  if (exposed) {
    // Match the north-up heading on the compass. The distance ends at the near edge.
    const octant = (Math.round(Math.atan2(dx, -dz) * 4 / Math.PI) + 8) % 8;
    const heading = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][octant];
    setText('stormWarning', storm.r === 0 ? 'Storm everywhere' : `Storm · Safe ${heading} ${Math.ceil(distance)} m`);
  }
  if (MM.big) {
    const action = touchUI() ? 'Tap to mark' : 'Click to mark';
    const flight = p.drop?.stage === 'ride';
    const status = flight ? `Auto jump ${Math.max(0, Math.ceil((FLIGHT.inEnd - flightT()) * FLIGHT.dur))}s` : 'Storm ' + stormText();
    setText('mapGuide', action + ' · ' + status);
  }
}
function updateBRHud(view) {
  const p = player, br = oneLife() && p.alive; let s = '', target = null;
  navigationHUD(spec.who || p, br || !!spec.who);
  let stage = br && p.drop ? p.drop.stage : '';
  if (stage === 'ride' && flightT() < FLIGHT.inStart) stage = 'approach';
  if ($('hud').dataset.flight !== stage) {
    $('hud').dataset.flight = stage;
    document.querySelector('#touch .tJump')?.setAttribute('aria-label', stage === 'fall' ? 'Open glider' : 'Jump');
  }
  // Match useKey's order so a vehicle beside a downed teammate never masks Revive.
  const busy = p.knock || p.rev || p.useT;
  const kd = br && !busy && !p.drop && !p.vehicle ? nearKnocked(p) : null;
  const nv = state === 'playing' && p.alive && !busy && !p.drop && !p.vehicle && !kd ? nearVehicle(p) : null;
  if (state === 'playing' && p.vehicle) s = `${keyName(binds.use)} · Get out`;
  else if (nv) s = `${keyName(binds.use)} · Drive ${nv.k.name}`;
  else if (br && p.drop) {
    const d = p.drop, t = flightT(), kj = keyName(binds.jump);
    const height = Math.max(0, Math.round(d.clearance ?? p.pos.y));
    if (d.stage === 'ride') s = t < FLIGHT.inStart ? 'Jump in ' + Math.ceil((FLIGHT.inStart - t) * FLIGHT.dur) + 's' : `${kj} · Jump · Auto in ${Math.max(0, Math.ceil((FLIGHT.inEnd - t) * FLIGHT.dur))}s`;
    else if (d.stage === 'fall') s = `${kj} · Open glider · ${height} m${d.dive < 0.3 && now - d.at < 5 ? ' · Look down to dive' : ''}`;
    else s = 'Gliding · ' + height + ' m';
  } else if (br) {
    const ku = keyName(binds.use), c = kd || busy ? null : nearChest(p);
    if (kd) s = `Hold ${ku} · Revive ${kd.name}`;
    else if (busy) s = '';
    else if (c) s = `${ku} · Open ${c.supply ? 'supply drop' : 'chest'}`;
    else {
      const it = nearGun(p); target = it;
      if (it?.kind === 'kit') { const w = p.guns[p.weapon], k = nextPart(w); s = !k ? kitNo(p) : `${ku} · ${k === 'tune' ? 'Tune' : `Fit ${ATTACH[k].name} to`} your ${w.name}`; }
      else if (it) s = knifeFull(p) ? `Slots full · hold a gun to swap for ${lootName(it)}` : `${ku} · ${p.guns.length < MAX_SLOTS ? 'Pick up' : 'Swap for'} ${lootName(it)}`;
    }
  }
  if (touchUI()) {
    const use = document.querySelector('.tUse');
    if (use) use.classList.toggle('revive', !!(kd || p.rev));
  }
  setPrompt(p.reloading && !kd && !p.drop ? '' : s); $('prompt').classList.toggle('low', !!(br && p.drop)); // clear of the blimp
  // Show the gun Use would actually pick up. A different gun under the
  // crosshair must not advertise its stats while a swap is available.
  const at = br && !p.drop && !busy && !p.vehicle && !s ? lookedAtGun() : target;
  const lk = !p.reloading && at?.kind === 'gun' ? at : null, tag = $('lookTag');
  tag.hidden = !lk;
  if (lk) {
    const W = brGun(lk.w, lk.r | 0, lk.b | 0);
    tag.style.setProperty('--rar', rarCss(lk.r));
    setText('lookName', gunTitle(W));
    setText('lookStats', `${Math.round(W.dmg)} dmg${W.pellets > 1 ? ' × ' + W.pellets : ''} · ${lk.qty}/${W.mag} · ${W.reload.toFixed(1)}s reload`);
    setText('lookParts', partNames(W).join(' · ')); $('lookParts').hidden = !W.att.length;
  }
  const hl = view.heals; $('heals').hidden = !oneLife() || !hl;
  if (oneLife() && hl) { const k = `${hl.bandage | 0}|${hl.medkit | 0}`; if (txtCache.get('heals') !== k) { txtCache.set('heals', k); $('heals').innerHTML = ['bandage', 'medkit'].map(q => `<span class="${hl[q] ? '' : 'off'}" aria-label="${HEALS[q].name}">${ic(q)}${hl[q] | 0}</span>`).join(''); } }
  // the bar under the crosshair: your heal or revive, going down, or the squadmate you're watching
  const act = state === 'playing' ? actionOf(!p.alive && spec.who ? spec.who : p) : null; $('useBar').hidden = !act;
  if (act) { setText('useName', act.name); $('useFill').style.width = (100 * clamp(act.k, 0, 1)).toFixed(1) + '%'; $('useBar').classList.toggle('down', !!act.down); }
  drawMinimap(); drawCompass();
}
