// The menu screens: Play (and online: find or create a room), the room's lobby, Guns, Gunsmith, Operator, Settings and
// your profile. Each screen in V returns its own markup and says what focusing, picking and changing an entry does;
// everything selectable has a data-f id. The pause menu opens Guns, Operator and Settings over the match.
// The rules behind them are elsewhere: rooms and getting ready in menu.js, unlocks in progress.js, the shop in account.js.
import { readyAction } from './readiness.js';
import { ACTIONS, DEFAULT_BINDS, EVENT, GAMES, PERKS, TEAM_COLORS, THROWABLES, WEAPONS, eventOn, keyName, validCode } from './config.js';
import * as P from './progress.js';
import { canTrack, readTrack, saveTrack } from './tracking.js';
import { islandGoalHint, ladderGoalHint, goalRestriction, trackedTarget, ladderHint, pendingCamo, playGoal, weaponGoal, weaponReport } from './mastery.js';
import { SLOTS, applyParts, attachFor, withPart } from './attachments.js';
import { lookSwatch } from './skins.js';
import { updateWaveGoal } from './modes/zombies.js';
import { waveBest, waveGoal } from './modes/wave-record.js';
import { trackOwner, shop, showGuestSave } from './account.js';
import { setVolume } from './audio.js';
import { setMusicOn } from './music.js';
import { gunView } from './gun3d.js';
import { ic, sil } from './icons.js';
import { ST, drawStage, onScreen, setMen, shot, turn } from './stage.js';
import { loadoutChanged, matchWeaponKills } from './hud.js';
import { cleanRoom, net, netSend } from './netsync.js';
import { $, clamp } from './util.js';
import { currentMap, mapFor, MAPS } from './world.js';
import { confirmSolo, copyInvite, freshCode, GAME_HELP, joinCode, readRoom, lobbyGroups, lobbyStatus, renderLobbyUI, roomInfo, roomList } from './menu.js';
import { actionFor, applyQuality, binds, cfg, game, maxTeams, player, prog, saveProgress, saveSettings, settings, squadsOn, startGame, state, teamsOn, toMenu } from './game.js';

const root = $('front'), ui = $('ui'), qs = (q, r = ui) => r.querySelector(q), qa = (q, r = ui) => [...r.querySelectorAll(q)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let scr = 'play', sub = null, foc = null, slot = 0, cat = 'Controls', camoTab = false, up = false, over = false; // up: on screen; over: opened from the pause menu
let view = null, pick = null, code = freshCode(), copied = false; // pick: the player whose menu is open in the lobby
const last = {};

// ---------- pieces ----------
const key = k => `<span class="key">${k}</span>`, dot = '<i class="dot"></i>', ARROWS = '&#9666; &#9656;';
const TABS = [['play', 'Play'], ['guns', 'Guns'], ['op', 'Operator'], ['set', 'Settings']], tabs = () => (over ? TABS.slice(1) : TABS);
function head(title, list = tabs(), on = scr) {
  const li = P.levelInfo(prog.xp);
  return `<div id="hd"><h1>${title}</h1><div id="tabs">${key('Q')}${list.map(([k, n]) => `<button type="button" id="tab-${k}" data-t="${k}" class="${k === on ? 'on' : ''}">${n}${k === 'guns' || k === 'op' ? count(prog.news.filter(q => (q[0] === 'u') === (k === 'op'))) : ''}</button>`).join('')}<span class="key r">E</span></div>
    ${shop.on ? `<button type="button" id="purse" data-t="me">${shop.coins.toLocaleString()} coins${shop.spin ? '<b class="new">Free spin</b>' : ''}</button>` : ''}<button type="button" id="me" data-t="me" aria-label="Your profile, level ${li.level}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M3 12l9-7 9 7M3 19l9-7 9 7"/></svg><b>${li.level}</b><span><i>${esc(settings.name)}</i><u><em style="width:${li.need ? 100 * li.into / li.need : 100}%"></em></u></span></button></div>`;
}
const foot = (keys, tip = '') => `<div id="ft">${keys.map(([a, b, c]) => `<button type="button" data-k="${c || ''}" tabindex="-1">${key(a)}${b}</button>`).join('')}${tip ? `<span class="tip">${tip}</span>` : ''}</div>`;
// the tag on whatever you've unlocked and not looked at yet, and on the way to it (with how many). Looking takes it off, from the next time the screen is drawn
const tag = (...keys) => (P.isNew(prog, ...keys) ? '<b class="nu">New</b>' : ''), count = l => (l.length ? `<b class="nu">${l.length} new</b>` : '');
const looked = (...keys) => { if (P.looked(prog, ...keys)) saveProgress(); };
const BACK = ['Esc', 'Back', 'Escape'];
const row = (id, name, v = '', text = '', cls = '', more = '', dom = '') => `<button type="button" class="row ${cls}" data-f="${id}" ${dom}><span class="l"><span class="n">${name}</span>${v}</span>${text || more ? `<span class="x">${text}${more}</span>` : ''}</button>`;
const val = v => `<span class="v">${v}</span>`, cyc = (id, v) => `<span class="v plain">${v}</span><span class="arr"><span data-d="-1" data-of="${id}">&#9666;</span><span class="v">${v}</span><span data-d="1" data-of="${id}">&#9656;</span></span>`;
const chip = id => { const u = lookSwatch(id); return `<i class="chip ${u ? '' : 'plain'}" ${u ? `style="background-image:url(${u})"` : ''}></i>`; };
const lock = t => `<span class="v lockd">${ic('lock')}${t}</span>`;
const turnHint = () => `<div class="turn"><button type="button" data-turn="-1" tabindex="-1" aria-label="Turn left">&#9666;</button><span>Drag to turn</span><button type="button" data-turn="1" tabindex="-1" aria-label="Turn right">&#9656;</button></div>`;

// ---------- the game's options: the same rows on Play, Create a room and in the lobby ----------
// what's being set up: your own settings, or in the lobby the room's (the server tells everyone)
const setup = () => (scr === 'lobby'
  ? { g: game, map: net.map || currentMap, c: { ...cfg(), pub: net.pub !== false }, online: true, put: (k, v) => { if (net.room) net.room.control({ t: 'set', [k]: v }); } }
  : { g: settings.game, map: settings.map, c: settings, online: settings.mode === 'online', put: (k, v) => { settings[k] = v; fix(); saveSettings(); } });
const mapsFor = g => Object.keys(MAPS).filter(k => mapFor(g, k) === k), gamesFor = online => Object.keys(GAMES).filter(k => !(k === 'aim' && online) && !(k === EVENT.game && !eventOn()));
const MAP_HELP = { depot: 'Rail depot with sheds and long roofs.', yard: 'Walled market square and tall houses.', dunes: 'Desert outpost with open ground.', frost: 'Frozen base with icy lanes.', stack: 'Tight container yard. Close and fast.', highrise: 'Rooftops with a long drop between.', island: 'The whole island. Battle Royale only.' };
const DIFF_HELP = { easy: 'Slow to react, soft hits.', normal: 'A fair fight.', hard: 'Quick, accurate and pushing you.' };
// [setting, label, choices, value, what it does]
function options({ g, c, online }) {
  const o = [], team = g === 'tdm' || g === 'dom', br = g === 'br', sq = clamp(c.sq | 0, 1, 4), bots = (n, w = 'bot') => `${n || 'no'} ${w}${n === 1 ? '' : 's'}`;
  if (team) {
    o.push(['ts', 'Teams', [1, 2, 3, 4, 5].map(n => [n, `${n}v${n}`]), c.ts, online ? 'Bots fill the empty seats on both sides.' : `You and ${bots(c.ts - 1)} against ${bots(c.ts)}.`]);
    if (g === 'tdm') o.push(['lim', 'Score to win', [15, 25, 50].map(n => [n, n]), c.lim, 'Eliminations the winning team needs.']);
    if (online) o.push(['side', 'Players', [['together', 'Together'], ['split', 'Split evenly']], c.side, c.side === 'split' ? 'Players are split between Blue and Red.' : 'Everyone joins Blue against the bots.']);
  }
  if (br) {
    const party = scr === 'lobby' ? 1 + net.remotes.size : 1, least = party > 1 && party < 5 ? party : 1, mt = maxTeams(sq); // a party of 2 to 4 stays in one squad
    o.push(['sq', 'Squads', [[1, 'Solo'], [2, 'Duos'], [3, 'Trios'], [4, 'Squads']].filter(([v]) => v >= least), Math.max(sq, least), sq === 1 ? 'Everyone for themselves.' : 'Down, not out: squadmates can revive you.']);
    if (sq > 1) o.push(['fill', 'Empty seats', [[1, 'Bots'], [0, 'Stay empty']], c.fill === 0 ? 0 : 1, c.fill === 0 ? 'Only your own squad goes without bots.' : 'Bots take the empty seats in your squad.'],
      ['teams', 'Squads in the match', Array.from({ length: mt - 1 }, (_, i) => [i + 2, i + 2]), clamp(c.teams | 0 || mt, 2, mt), `${clamp(c.teams | 0 || mt, 2, mt) * sq} soldiers in all.`]);
    o.push(['hok', 'Heal on kill', [[0, 'Off'], [25, '+25 HP'], [50, '+50 HP']], c.hok | 0, 'Health back for each elimination.']);
  }
  if (g !== 'zombies' && g !== 'aim' && g !== EVENT.game) {
    if (!team && !(br && sq > 1)) o.push(['bots', 'Bots', [...(online ? [[0, 'None']] : []), [3, 3], [5, 5], [7, 7], ...(br || scr === 'lobby' ? [[11, 11]] : [])], c.bots, 'How many bots play.']);
    o.push(['diff', 'Bot skill', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], c.diff, DIFF_HELP[c.diff] || '']);
  }
  if (online) o.push(['pub', 'Who can join', [[true, 'Anyone'], [false, 'Code only']], c.pub !== false, c.pub !== false ? 'The room is listed under Find a game.' : 'Friends join with the code or your link.']);
  return o;
}
// battle royale: say up front that nothing you've unlocked comes along (docs/battle-royale-fairness.md)
const equal = () => (setup().g === 'br' ? 'Battle Royale: everyone starts equal. Your attachments and perks stay out' : '');
const optName = o => o[2].find(([v]) => v === o[3])?.[1] ?? o[3];
function rows(S = setup(), can = true) {
  const set = (id, n, v, x, list) => (can ? row(id, n, list ? val(v) : cyc(id, v), x) : row(id, n, val(v), 'Only the leader can change this.', 'off'));
  return row('mode', 'Game type', val(GAMES[S.g]), can ? GAME_HELP[S.g] : 'Only the leader can change this.', can ? '' : 'off') + (S.g === EVENT.game ? '' : set('map', 'Map', MAPS[S.map], MAP_HELP[S.map], true)) + options(S).map(o => set('o_' + o[0], o[1], optName(o), o[4])).join('');
}
function flys() { // the lists of game types and maps
  const S = setup(), fly = (p, list, on, name, help) => `<div class="col fly">${list.map(k => row(p + k, name[k] + (k === EVENT.game && p === 'm_' ? ' <b class="new">Event</b>' : ''), k === on ? dot : '', help[k])).join('')}</div>`;
  return sub === 'mode' ? fly('m_', gamesFor(S.online), S.g, GAMES, GAME_HELP) : sub === 'map' ? fly('p_', mapsFor(S.g), S.map, MAPS, MAP_HELP) : '';
}
const step = (list, v, d) => list[(Math.max(0, list.indexOf(v)) + d + list.length) % list.length];
// left and right on one of those rows; false: not one of them
function turnSetup(id, d) {
  const S = setup();
  if (id === 'mode') S.put('game', step(gamesFor(S.online), S.g, d)); else if (id === 'map') S.put('map', step(mapsFor(S.g), S.map, d));
  else if (id.startsWith('o_')) { const o = options(S).find(q => q[0] === id.slice(2)); if (o) S.put(o[0], step(o[2].map(q => q[0]), o[3], d)); } else return false;
  return true;
}
function enterSetup(id) {
  const S = setup();
  if (id === 'mode') return open('mode', 'm_' + S.g), true; if (id === 'map') return open('map', 'p_' + S.map), true;
  if (id.startsWith('m_') || id.startsWith('p_')) { const m = id[0] === 'm'; S.put(m ? 'game' : 'map', id.slice(2)); sub = null; draw(m ? 'mode' : 'map'); return true; }
  if (id.startsWith('o_')) { turnSetup(id, 1); draw(id); return true; } return false;
}
// keep your own settings to what the chosen game can use
export function fix() {
  const s = settings; if (!GAMES[s.game] || (s.game === EVENT.game && !eventOn()) || (s.mode === 'online' && s.game === 'aim')) s.game = 'ffa';
  if (!MAPS[s.map]) s.map = 'depot'; s.map = mapFor(s.game, s.map); s.sq = clamp(s.sq | 0, 1, 4); const mt = maxTeams(s.sq); s.teams = clamp(s.teams | 0 || mt, 2, mt);
  if (![0, 3, 5, 7, 11].includes(s.bots) || (s.bots === 0 && s.mode !== 'online') || (s.bots === 11 && s.game !== 'br')) s.bots = 5;
}
const mapPic = m => `/ui/map-${m}.v1.webp`, playMap = S => (S.g === EVENT.game ? EVENT.map : S.map);
const card = (S, can = true) => `<button type="button" id="card" ${can && S.g !== EVENT.game ? 'data-f="card"' : ''}><span class="ph" style="background-image:url(${mapPic(playMap(S))})"></span><span class="ov">${MAPS[playMap(S)]}</span><span class="cp"><span>${GAMES[S.g]}</span>${can && S.g !== EVENT.game ? `${key('M')}Change` : ''}</span></button>`;
function peek(id) { // looking down the lists changes the picture
  const c = qs('#card'); if (!c) return; if (id.startsWith('p_')) { qs('.ph', c).style.backgroundImage = `url(${mapPic(id.slice(2))})`; qs('.ov', c).textContent = MAPS[id.slice(2)]; } else if (id.startsWith('m_')) qs('.cp span', c).textContent = GAMES[id.slice(2)];
}

const V = {};
// ---------- Play ----------
function rewardRow() {
  const reward = pendingCamo(prog);
  if (!reward) return '';
  const { wi, camo, key } = reward, name = P.LOOKS[camo].name, gun = WEAPONS[wi].name;
  return `<div class="newFinish">
    <button type="button" data-f="equip_${key}" aria-label="Equip ${name} on ${gun}">${chip(camo)}
      <span><small>New camo · ${gun}</small><strong>${name}</strong></span><b>Equip</b></button>
    <button type="button" data-f="dismiss_${key}" aria-label="Dismiss ${name} for ${gun}">×</button></div>`;
}

function handleReward(id) {
  // Revalidate against the active profile in case a sync changed the menu.
  const reward = pendingCamo(prog);
  if (!reward || sub) return;
  const { wi, camo, key } = reward;
  if (id === 'equip_' + key) {
    prog.camo[wi] = camo;
    P.looked(prog, key);
    loadoutChanged();
    say(P.LOOKS[camo].name + ' equipped · ' + WEAPONS[wi].name);
  } else if (id === 'dismiss_' + key) {
    looked(key);
    draw();
  }
}

function waveTarget(mode) {
  if (mode !== 'zombies') return '';
  const [label, target] = waveGoal(waveBest(trackOwner()));
  return `<div class="matchScore waveTarget"><span>${label}</span><b>${target}</b></div>`;
}

function nextCamo(mode, held) {
  const pin = readTrack(trackOwner(), prog);
  const tracked = trackedTarget(prog, mode, held, pin);
  const reason = pin && !tracked && goalRestriction(prog, mode, held, pin.wi);
  const notice = reason ? `<div class="pausedGoal"><b>${WEAPONS[pin.wi].name} · ${P.LOOKS[pin.camo].name} paused</b> ${reason}</div>` : '';
  if (!tracked && mode === 'br' && held == null) return `<div class="lootGoal"><small>Weapon camos</small>
    Find a gun in a chest. Kills count toward that gun’s camo.</div>`;
  const report = tracked ? weaponReport(prog, tracked) : playGoal(prog, mode, held);
  if (!report) return notice;
  const { title, heading, summary, target: { camo, goals } } = report;
  let label = heading + ' · ' + summary, caption = '';
  if (tracked) label = 'Tracking · ' + summary;
  if (mode === 'gungame') {
    const stage = ladderHint(report.target.wi);
    if (tracked) {
      label += ' · ' + stage;
      if (held != null) caption = ladderGoalHint(tracked.wi, held, player.kills);
    } else {
      label = held == null ? stage + ' · ' + summary + ' · Career camo'
        : summary + ' · ' + ladderHint(held, player.kills);
    }
  } else if (tracked && mode === 'br') {
    const hint = islandGoalHint(tracked.wi, held, player.guns);
    if (held == null || held === tracked.wi) label += ' · ' + hint;
    else caption = hint;
  } else if (held != null) {
    const n = matchWeaponKills(held);
    const other = tracked && tracked.wi !== held;
    if (other || n) {
      caption = WEAPONS[held].name + ' · ' + n + (n === 1 ? ' kill' : ' kills') + ' this match';
      if (other && player.guns.some(g => g.id === tracked.wi)) caption += ' · Switch to ' + WEAPONS[tracked.wi].name;
    }
  }
  const pending = goals.filter(([, count, total]) => count < total);
  const counts = pending.map(([label, count, total]) =>
    `<span>${count}/${total} ${label.toLowerCase()}</span>`).join('');
  const fraction = Math.min(...pending.map(([, count, total]) => count / total));
  return notice + `<div class="playGoal">${chip(camo)}<div><small>${label}</small>
    <strong>${title}</strong></div><div class="goalCounts">${counts}</div>
    <i aria-hidden="true" style="width:${100 * fraction}%"></i></div>
    ${caption ? `<div class="goalHint">${caption}</div>` : ''}`;
}
function playTip(s) {
  if (s.online) return 'Your room sets the game mode.';
  if (s.g === 'gungame') return 'Two kills per gun. One knife kill wins. Camo progress carries over.';
  if (s.g === 'snipe') return 'Sniper only · One body shot to eliminate';
  if (s.g === 'moon') return 'Knife only · Low gravity';
  if (s.g === 'aim') return 'Practice targets give no camo progress.';
  return equal() || `Carrying ${prog.loadout.map(g => WEAPONS[g].name).join(', ')}`;
}

function pauseGoal() {
  const panel = $('pauseGoal');
  const held = player.guns[player.weapon]?.id;
  panel.innerHTML = player.alive && held != null ? nextCamo(game, held) : '';
  if (game === 'zombies') {
    panel.insertAdjacentHTML('afterbegin', '<div class="matchScore waveTarget" id="pauseWave"><span></span><b></b></div>');
    updateWaveGoal($('pauseWave'));
  }
  panel.hidden = !panel.childElementCount;
}

V.play = {
  html() {
    const S = setup(), o = options(S), line = o.filter(q => ['ts', 'sq', 'bots', 'diff', 'lim'].includes(q[0])).slice(0, 2).map(q => (q[0] === 'bots' ? `${q[3]} bots` : q[0] === 'lim' ? `First to ${q[3]}` : optName(q))), opp = row('net', 'Opponents', cyc('net', S.online ? 'Online' : 'Bots'), S.online ? 'Real players, in a room of up to 12.' : 'Play offline against bots.');
    const name = row('name', 'Callsign', val(esc(settings.name)), 'The name other players see.');
    const body = S.online
      ? row('find', 'Find a game', '', 'Join a public room, or a friend with their code.', 'big') + row('new', 'Create a room', '', 'Pick the game and map, then invite friends.') + rewardRow() + opp + name
      : row('go', 'Play', '', S.g === EVENT.game ? GAMES[S.g] : `${GAMES[S.g]} on ${MAPS[S.map]}`, 'big', `<span class="st"><span>${line[0] || 'Solo'}</span><span>${line[1] || ''}</span></span>`, 'id="playBtn"') + rewardRow() + waveTarget(S.g) + nextCamo(S.g) + rows(S) + opp + name;
    return head(S.online ? 'Online' : 'Multiplayer') + `<div class="col"><div class="guestSave" hidden></div>${body}</div>${sub === 'find' ? this.find() : flys()}${S.online ? '' : card(S)}` + foot([...(sub ? [BACK] : []), ['Enter', 'Select', 'Enter'], [ARROWS, 'Change'], ...(S.online ? [] : [['P', 'Play now', 'p']])], playTip(S));
  },
  find: () => `<div class="col fly find"><div id="roomError" role="alert" hidden></div><div id="roomList" aria-live="polite"></div><div class="inp"><label for="joinIn">Room code or invite link</label><input type="text" id="joinIn" maxlength="2048" autocapitalize="none" enterkeyhint="go" autocomplete="off" spellcheck="false" placeholder="spud-"><button type="button" class="btn" data-f="join" id="joinBtn">Join</button></div><p>Private rooms aren't listed: use their code or an invite link. In public rooms each player's game reports its own hits, so a modded one can cheat.</p></div>`,
  get first() { return settings.mode === 'online' ? 'find' : 'go'; },
  drawn() { showGuestSave(); if (sub === 'find') drawRooms(); },
  focus: peek,
  turn(id, d) { if (id === 'net') { settings.mode = settings.mode === 'online' ? 'bots' : 'online'; fix(); saveSettings(); } else if (!turnSetup(id, d)) return false; draw(id); return true; },
  enter(id) {
    if (id.startsWith('equip_') || id.startsWith('dismiss_')) return handleReward(id);
    if (id === 'go') return startGame(); if (id === 'find') return open('find', 'join'); if (id === 'new') { code = freshCode(); copied = false; return go('create'); }
    if (id === 'name') { go('me'); $('nameIn').focus(); $('nameIn').select(); return; } if (id === 'card') return enterSetup('map');
    if (id === 'join') return joinCode(readRoom($('joinIn'), true)); if (id.startsWith('r_')) { const r = roomList.list?.find(room => room.code === id.slice(2)); if (r && !r.busy && r.players < r.max) joinCode(r.code); return; }
    if (!enterSetup(id)) this.turn(id, 1);
  },
  key(k) { if (settings.mode === 'online' || sub) return; if (k === 'p') startGame(); if (k === 'm' && settings.game !== EVENT.game) enterSetup('map'); },
};
// the open rooms, refreshed while the list is up (menu.js fetches them)
// The gameplay HUD (including its toast) is hidden after a rejected join.
export function showRoomError(message, retry) {
  go('play', 'find');
  open('find', 'join');
  $('roomError').textContent = message;
  $('roomError').hidden = false;
  if (retry) $('joinIn').value = settings.room;
}
export const wantRooms = () => up && scr === 'play' && sub === 'find';
export function drawRooms() {
  const box = $('roomList'), L = roomList.list; if (!box) return;
  box.innerHTML = L === undefined ? '<p>Looking for games…</p>' : !L ? "<p>Couldn't reach the server. Trying again…</p>" : !L.length ? '<p>No public games right now. Create a room and your friends will find it here.</p>'
    : L.map(r => { const full = r.players >= r.max; return row('r_' + cleanRoom(r.code), esc(cleanRoom(r.code)), val(r.busy ? 'In progress' : full ? 'Full' : `${r.players}/${r.max}`), esc(roomInfo(r)), 'room' + (r.busy || full ? ' off' : '')); }).join('');
  if (foc?.startsWith('r_') && !focus(foc, false)) focus('join', false);
}
V.create = {
  html() {
    const S = setup();
    return head('Create a room', tabs(), 'play') + `<div class="col">${row('make', 'Create room', val(S.c.pub === false ? 'Code only' : 'Public'), S.g === EVENT.game ? GAMES[S.g] : `${GAMES[S.g]} on ${MAPS[S.map]}`, 'big', '', 'id="makeBtn"')}<div class="roomOptions">${waveTarget(S.g)}${nextCamo(S.g)}${rows(S)}
      <div class="row inp"><label class="l" for="roomIn"><span class="n">Room code</span><input type="text" id="roomIn" autocapitalize="none" enterkeyhint="go" autocomplete="off" spellcheck="false" value="${esc(code)}"></label></div>${row('inv', 'Copy invite link', val(copied ? 'Copied' : ''), 'Opening it brings your friend straight to this room.')}</div></div>${flys()}${card(S)}` + foot([BACK, ['Enter', 'Select', 'Enter'], [ARROWS, 'Change']], 'You lead the room you create');
  },
  first: 'make', focus: peek,
  turn(id, d) { if (sub || !turnSetup(id, d)) return false; draw(id); return true; },
  enter(id) {
    if (id === 'make' || id === 'inv') {
      const room = readRoom($('roomIn')); if (!room) return;
      if (id === 'inv') return invite(room);
      settings.room = room; saveSettings(); return startGame();
    }
    if (id === 'card') return enterSetup('map'); enterSetup(id);
  },
};
// Keep the room input, selection and scroll position intact as feedback expires.
let copyTimer;
function showCopy(done) {
  copied = done;
  if (scr !== 'create' && scr !== 'lobby') return;
  const value = qs('[data-f=inv] .v'), shortcut = qs('[data-room=inv]');
  if (value) value.textContent = scr === 'create' ? (done ? 'Copied' : '') : (done ? 'Link copied' : settings.room);
  if (shortcut) shortcut.textContent = done ? 'Link copied' : 'Invite';
}
async function invite(c) {
  if (!await copyInvite(c)) return;
  if (c !== (scr === 'create' ? code.trim().toLowerCase() : settings.room)) return;
  clearTimeout(copyTimer);
  showCopy(true);
  copyTimer = setTimeout(() => showCopy(false), 1800);
}

// ---------- the lobby: everyone in the room lined up, until everyone is ready ----------
const isHost = () => net.host === net.myPeer, idOf = e => (e === player ? 'me' : e.peer);
let line = [], seats = null, lobKey = '', readyKey = '';
const ready = e => (e === player ? net.ready : e.ready), group = t => (teamsOn() ? ['Blue', 'Red'][t] : squadsOn() ? `Squad ${t + 1}` : '');
function lobbyCount() {
  const st = lobbyStatus();
  if (st.side) return 'Your team · ' + st.side;
  if (st.live) return line.length + ' players';
  const n = line.length;
  return `${line.filter(p => ready(p.e)).length} of ${n} ready`;
}
function lobbyAction() {
  const st = lobbyStatus();
  if (!net.ready && st.live) return game === 'zombies' ? 'Join wave' : 'Join match';
  return !net.ready && st.practice ? 'Practice alone' : readyAction(net.ready);
}
const seatStatus = q => ready(q) ? 'Ready' : q !== player && q.over ? 'Finished' : q !== player && !q.lobby ? 'In a match' : 'Not ready';
V.lobby = {
  html() {
    const S = setup(), ld = isHost(), st = lobbyStatus(), can = ld && !st.still, e = pick && net.remotes.get(pick);
    return head('Online lobby', tabs(), 'play') + `<div class="col">${row('rdy', lobbyAction(), `<span class="personalReady"${net.ready ? '' : ' hidden'}>Ready</span>`, S.g === EVENT.game ? GAMES[S.g] : `${GAMES[S.g]} on ${MAPS[S.map]}`, 'big', `<span class="st"><span id="lobbyCount">${lobbyCount()}</span><span>${S.c.pub ? 'Public room' : 'Private room'}</span></span>`, 'id="lobbyReady"')}
      ${st.canSolo ? row('solo', st.practice ? 'Practice alone' : 'Play solo', '', '', 'soloChoice', '', 'id="lobbySolo"') : ''}${st.addBots ? row('addBots', 'Add 3 bots', '', '', 'soloChoice', '', 'id="lobbyAddBots"') : ''}${rewardRow()}${waveTarget(S.g)}${nextCamo(S.g)}${rows(S, can)}
      ${row('inv', 'Invite friends', val(copied ? 'Link copied' : esc(settings.room)), 'Copies a link that opens the game in this room.', '', '', 'id="lobbyInvite"')}${row('leave', 'Leave room', '', 'Back to the main menu.', '', '', 'id="lobbyLeave"')}</div>${flys()}
      <div class="lh" id="lobbyMsg" role="status"></div><div class="seats${line.length >= 3 ? ' roster' : ''}" role="group" aria-label="Room players">${line.map((p, i) => { const q = p.e; return `<button type="button" class="seat ${p.back ? 'back' : ''}" data-f="seat_${esc(idOf(q))}" data-i="${i}" style="--tc:${esc(teamsOn() ? TEAM_COLORS[p.t] : q.color)}"><b><span title="${esc(q.name)}">${esc(q.name)}</span><i>${q === player ? P.level(prog) : q.lv || 1}</i></b><span class="s2"><em class="${ready(q) ? 'rdy' : ''}">${seatStatus(q)}</em><u>${(q === player ? net.myPeer : q.peer) === net.host ? 'Leader' : group(p.t)}</u></span></button>`; }).join('')}
      ${sub === 'pl' && e ? `<div class="pop lpop" data-for="${esc(pick)}"><h4>${esc(e.name)}</h4>${row('a_lead', 'Make leader', '', 'They choose the map and settings instead of you.')}${row('a_kick', 'Kick from the room', '', "They can't come back to this room.")}${row('a_no', 'Close')}</div>` : ''}</div>`
      + `<div class="roomNav">${sub ? '<button type="button" data-k="Escape">Back</button>' :
        `<button type="button" data-room="rdy">Overview</button><button type="button" data-room="mode">Rules</button><button type="button" data-room="inv">${copied ? 'Link copied' : 'Invite'}</button>`}</div>`
      + foot([['Enter', 'Select', 'Enter'], ...(can ? [[ARROWS, 'Change']] : [])], equal() || (ld ? 'You lead this room. Pick a player to hand over the lead or kick them' : 'The leader picks the game and map'));
  },
  first: 'rdy',
  drawn() { seats = null; this.msg(); },
  msg() { const st = lobbyStatus(), L = $('lobbyMsg'); if (!L) return; L.classList.toggle('go', st.go); const h = `<h2>${st.go ? (st.left ? `Starting in ${st.left}` : 'Starting…') : `Room ${esc(settings.room)}`}</h2><p>${esc(st.text)}</p>`; if (L.dataset.h !== h) { L.dataset.h = h; L.innerHTML = h; } },
  focus: peek,
  turn(id, d) { if (sub) return false; if (!isHost() || lobbyStatus().still) return ['mode', 'map'].includes(id) || id.startsWith('o_'); return turnSetup(id, d); },
  enter(id) {
    if (id.startsWith('equip_') || id.startsWith('dismiss_')) return handleReward(id);
    if (id === 'addBots') {
      // Recheck membership at activation. Wait for the relay to reflect the change.
      if (lobbyStatus().addBots) setup().put('bots', 3);
      return focus('rdy');
    }
    if (id === 'solo') { confirmSolo(); return focus('rdy'); }
    if (id === 'rdy') { net.partyHold = false; net.ready = !net.ready; netSend(true); renderLobbyUI(); return focus('rdy'); } if (id === 'leave') return toMenu(); if (id === 'inv') return invite(settings.room);
    if (id.startsWith('seat_')) { const p = id.slice(5); if (p === 'me' || !isHost()) return; pick = p; return open('pl', 'a_lead'); }
    if (id.startsWith('a_')) { if (!isHost() || !net.remotes.has(pick)) return; const p = pick; sub = pick = null; if (id === 'a_lead') net.room?.control({ t: 'lead', k: p }); if (id === 'a_kick') net.room?.control({ t: 'kick', k: p }); return draw('seat_' + p); }
    if (isHost() && !lobbyStatus().still) enterSetup(id);
  },
};
// called twice a second and whenever someone's news arrives: draws again only what changed
export function lobbyChanged(groups) {
  if (!up || state !== 'lobby') return;
  const next = groups.flatMap(g => g.list.map(e => ({ e, t: g.t })));
  const st = lobbyStatus();
  const k = JSON.stringify([net.host === net.myPeer, net.host, settings.room, game, net.map, net.pub, cfg(), st.live, st.practice, st.addBots, st.canSolo, st.still > 0, next.map(({ e, t }) => [e.peer, e.name, e.color, e.lobby, e.over, e.lv, t])]);
  const flags = next.map(({ e }) => ready(e) ? '1' : '0').join('');
  if (k !== lobKey) {
    lobKey = k; line = next; lineUp();
    if (scr === 'lobby' && (sub === 'mode' || sub === 'map') && (!isHost() || lobbyStatus().still)) sub = null;
    if (sub === 'pl' && (!isHost() || !net.remotes.has(pick))) sub = pick = null;
    if (scr === 'lobby') draw(foc);
  } else if (scr === 'lobby') {
    // Keep the active button, open leader menu and ongoing touch scroll intact.
    if (flags !== readyKey) {
      $('lobbyCount').textContent = lobbyCount();
      qs('#lobbyReady .personalReady').hidden = !net.ready;
      const button = qs('#lobbyReady .n'), action = lobbyAction();
      if (button.textContent !== action) button.textContent = action;
      qa('.seat em').forEach((label, i) => {
        const q = next[i].e;
        if (label.classList.contains('rdy') === ready(q)) return;
        label.classList.toggle('rdy', ready(q));
        label.textContent = seatStatus(q);
      });
    }
    V.lobby.msg();
  }
  // A peer can change gear without changing seats or readiness. Refresh
  // only the 3D stage so an open leader menu and touch scroll survive.
  if (onLobbyStage() && line.some(({ e }) => {
    if (e === player) return false;
    const w = ST.men.get(e.peer)?.w;
    return !w || w.gun !== e.weapon || w.camo !== e.cm || w.uniform !== e.sk || w.suppressed !== !!e.su;
  })) shots();
  readyKey = flags;
}
// where everyone stands: one row of up to six, the rest behind them in the gaps
const lineupGap = 1.12, frontCount = n => n > 6 ? Math.ceil(n / 2) : n;
let lobShot = null;
function portraitLineup() {
  const top = $('lobbyMsg').getBoundingClientRect().bottom;
  const bottom = (qs('.fly') || qs('.col')).getBoundingClientRect().top;
  const width = innerWidth, height = Math.max(64, bottom - top);
  const front = frontCount(line.length);
  // Fit shoulders in short rooms, then show more of the uniform as space allows.
  const span = Math.max(1.18, (front * lineupGap + (line.length > front ? .72 : .28)) * height / width);
  const d = span * innerHeight / height / (2 * Math.tan(25 * Math.PI / 360));
  const y = Math.max(.98, 2.02 - span / 2);
  const lift = line.length > front ? Math.min(1.9, Math.max(.12, (span - 2.2) * .7)) : .12;
  return { fov: 25, pos: [0, y + lift, d], at: [0, y, 0], ox: 0, oy: (top + bottom - innerHeight) / (2 * innerHeight) };
}
function lineUp() {
  const n = line.length, front = frontCount(n), W = innerWidth, H = innerHeight, left = W <= H ? 0 : (qs('.col')?.getBoundingClientRect().right || W * 0.28) + 24, frac = (W - left - 24) / W, gap = lineupGap;
  line.forEach((p, i) => { p.back = i >= front; const m = p.back ? n - front : front, j = p.back ? i - front : i; p.x = (j - (m - 1) / 2) * gap + (p.back && m === front ? gap / 2 : 0); p.z = p.back ? -1.7 : -Math.abs(j - (m - 1) / 2) * 0.1; });
  // Leave the top quarter clear for the room code and countdown when
  // a solo or duo fills the stage. Portrait uses its own stacked layout.
  const close = W > H && n <= 2;
  const fov = 25, wide = 2 * Math.tan(fov * Math.PI / 360) * (W / H) * frac, d = clamp((Math.max(front, 1) * gap + (n > front ? 0.6 : 0.35)) / wide, close ? (H < 480 ? 7.8 : 6.8) : 4.7, 16);
  lobShot = { fov, pos: [0, 1.25, d], at: [0, n > front ? 1.05 : 0.98, 0], ox: (left + (W - left) / 2 - W / 2) / H, oy: close ? 0.1 : 0.015 };
}

// ---------- Guns: what you carry ----------
const ATT = P.ATTACH, PERK = Object.fromEntries(PERKS.flatMap((l, i) => l.map(([id, name, desc, lv]) => [id, { id, name, desc, lv, slot: i }])));
const KIND = ['Submachine gun', 'Shotgun', 'Sniper rifle', 'Assault rifle', 'Launcher', 'Melee'], ABOUT = ['Light and quick. You move faster with it.', 'Nine pellets. Ends a fight inside a room.', 'One clean shot. Slow to work the bolt.', 'Steady at most ranges, fully automatic.', 'One rocket, then a long reload.', 'Silent. The fastest way to move.'];
const NADES = { frag: ['Lethal', 'Explodes after a short fuse.'], stun: ['Tactical', 'Slows movement and aim for a few seconds.'], flash: ['Tactical', 'Blinds anyone looking at it.'] };
const WORN = { quick: 'Pull cord on the magazine', thick: 'Steel plate on the receiver', ghost: 'Burlap round the barrel', rush: 'Tags under the receiver', steady: 'Tape on the grip', legs: 'Sling from stock to handguard' };
const lv = () => P.level(prog), changed = () => { loadoutChanged(); }, later = () => (over ? 'Changes to your guns apply when you next respawn' : '');
// a gun's numbers with these attachments and perks
function nums(g, att = [], perks = []) {
  const w = applyParts({ ...WEAPONS[g] }, att), p = k => perks.includes(k), run = (w.speed || 1) * (p('legs') ? 1.1 : 1), zoom = v => Math.tan(37.5 * Math.PI / 180) / Math.tan(v * Math.PI / 360);
  return { mag: w.mag, reload: w.reload * (p('quick') ? 0.7 : 1), range: w.range, spread: w.spread, hip: (w.spread + (w.scope ? 0.05 : 0)) * (w.hipK || 1) * (p('steady') ? 0.75 : 1), wander: w.spread + 0.012 * (w.moveK || 1), kick: w.kick, dmg: w.dmg * w.pellets, rate: 60 / w.rate,
    ads: w.adsK || 1, walk: (w.speed || 1) * (w.adsMove || 1), zoom: zoom(w.fov), move: run };
}
// [name, number, how full its bar is, how it's written, 1 when less is better]. Spread and recoil go on a root scale, so small numbers still show a change
const tight = (max, q = Math.sqrt) => [v => 1 - q(v / max), v => Math.round(100 * (1 - q(v / max))), 1], pc = v => Math.round(v * 100);
const S1 = { acc: ['Accuracy', 'spread', ...tight(0.09)], hip: ['Hip fire', 'hip', ...tight(0.12)], wander: ['On the move', 'wander', ...tight(0.12)], kick: ['Recoil control', 'kick', ...tight(0.11)], dmg: ['Damage', 'dmg', v => v / 135, v => v], range: ['Range', 'range', v => v / 180, v => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' m'], rate: ['Fire rate', 'rate', v => v / 760, v => Math.round(v)], mag: ['Magazine', 'mag', v => v / 62, v => v],
  reload: ['Reload', 'reload', v => (v ? 1 - v / 3.6 : 0), v => (v ? v.toFixed(1) + ' s' : 'None'), 1], zoom: ['Zoom', 'zoom', v => v / 7.2, v => v.toFixed(1) + 'x'], ads: ['Aim speed', 'ads', v => (v - 0.45) / 1.1, pc], walk: ['Aim walk', 'walk', v => (v - 0.7) / 0.6, pc], move: ['Mobility', 'move', v => (v - 0.7) / 0.6, pc] };
const CARD = ['acc', 'kick', 'dmg', 'range', 'rate', 'mag', 'reload', 'ads', 'move'], SMITH = ['acc', 'hip', 'wander', 'kick', 'range', 'zoom', 'mag', 'reload', 'ads', 'walk', 'move']; // all of a gun; only what parts and perks can change
const bars = (now, base, list = CARD) => `<div class="stats">${list.map(q => { const [n, k, f, t, inv] = S1[q], a = clamp(f(base[k]), 0.02, 1), b = clamp(f(now[k]), 0.02, 1), same = Math.abs(now[k] - base[k]) < 1e-6, up_ = inv ? now[k] < base[k] : now[k] > base[k], c = same ? '' : up_ ? 'up' : 'dn'; return `<span>${n}</span><div class="bar"><em class="${c}" style="left:${Math.min(a, b) * 100}%;width:${same ? 0 : Math.max(1, Math.abs(a - b) * 100)}%"></em><i style="width:${Math.min(a, b) * 100}%"></i></div><b class="${c}">${t(now[k])}</b>`; }).join('')}</div>`;
const attOf = g => prog.att[g].filter(a => P.attachUnlocked(prog, a, g)), perksOn = g => (g === 5 ? [] : prog.perks);
const pips = g => Array.from({ length: P.carryMax(prog, g) }, (_, i) => `<i class="dot ${i < attOf(g).length ? '' : 'no'}"></i>`).join(''), dots = g => (WEAPONS[g].noAtt ? '' : `<span class="dots">${pips(g)}</span>`); // one for each part it can carry
// Use the same requirement as the match report. A full kill bar used to
// imply that the camo was ready even when the player still needed headshots.
function kills(g) {
  const focus = weaponGoal(prog, g), { goals, camo } = focus;
  const target = goals.find(([, count, total]) => count < total);
  const k = prog.wk[g];
  if (!target) {
    const { target: next } = weaponReport(prog, focus);
    const hint = next.goals.length ? 'Try ' + WEAPONS[next.wi].name : `${k} kills`;
    return `<span class="lv mastered"><b>${hint}</b><span>${k} kills ·&nbsp;</span>Mastered</span>`;
  }
  const [label, count, total] = target;
  const short = label === 'Headshots' ? 'HS' : label === 'Gold weapons' ? 'Gold' : 'kills';
  const hint = `${P.LOOKS[camo].name} · ${label} ${count} / ${total}`;
  return `<span class="lv" title="${hint}"><b>${P.LOOKS[camo].name}</b>${count}/${total} ${short}<u><i style="width:${100 * count / total}%"></i></u></span>`;
}
function camoTarget(g) {
  if (!P.weaponUnlocked(prog, g)) return '';
  const focus = weaponGoal(prog, g), { camo, goals } = focus;
  if (!goals.length || camo === 'nebula') {
    const { title, summary, target } = weaponReport(prog, focus);
    const progress = goals.length ? ' · ' + goals[0][1] + '/' + goals[0][2] : '';
    return `<p class="camoTarget"><b>${title}${progress}</b>${target.goals.length ? ' · ' + summary : ''}</p>`;
  }
  const remaining = goals.filter(([, n, total]) => n < total).map(([label, n, total]) =>
    `${total - n} ${label.toLowerCase().replace(/s$/, total - n === 1 ? '' : 's')}`);
  return `<p class="camoTarget"><b>${P.LOOKS[camo].name}</b> · ${remaining.join(' + ')} to go</p>`;
}
// the names of what's new for a gun, under its numbers
const gotText = g => { const l = P.newsFor(prog, g).map(k => (k[0] === 'w' ? 'This gun' : P.newsName(prog, k))), n = l.length; return n ? `<p class="got"><b class="nu">New</b>${l.slice(0, 4).join(', ')}${n > 4 ? ` and ${n - 4} more` : ''}</p>` : ''; };
V.guns = {
  html() {
    const L = prog.loadout, thr = sub === 'thr', pk = sub === 'pick';
    const list = pk ? WEAPONS.map((w, g) => { const ok = P.weaponUnlocked(prog, g), at = L.indexOf(g); return `<button type="button" class="gc short ${ok ? '' : 'off'}" data-f="g_${g}"><span class="nm">${w.name}${tag('w' + g) || count(P.newsFor(prog, g))}</span>${sil(g)}${at >= 0 ? `<span class="dots">${dot}<span class="k">Slot ${at + 1}</span></span>` : ''}${ok ? kills(g) : lock(`Level ${w.level}`)}</button>`; }).join('') + (L.length > 1 && slot < L.length ? row('g_none', 'Leave this slot empty') : '')
      : thr ? Object.entries(THROWABLES).map(([k, t]) => row('t_' + k, t.name + tag('t' + k), k === prog.nade ? dot : P.throwableUnlocked(prog, k) ? '' : lock(`Level ${t.level}`), '', 'trow ' + (P.throwableUnlocked(prog, k) ? '' : 'off'))).join('')
      : [0, 1, 2].map(i => { const g = L[i]; return g === undefined ? `<button type="button" class="gc none" data-f="s_${i}"><span class="k">Slot ${i + 1}</span><span class="nm">Empty</span></button>` : `<button type="button" class="gc" data-f="s_${i}"><span class="k">Slot ${i + 1}</span><span class="nm">${WEAPONS[g].name}${count(P.newsFor(prog, g))}</span>${sil(g)}${dots(g)}${kills(g)}</button>`; }).join('')
        + row('thr', 'Throwable' + count(prog.news.filter(k => k[0] === 't')), val(THROWABLES[prog.nade].name)) + `<div class="half">${prog.perks.map((p, i) => `<button type="button" class="gc" data-f="k_${i}">${ic(p)}<span class="nm">${PERK[p].name}</span>${tag(...PERKS[i].map(q => 'p' + q[0]))}</button>`).join('')}</div>`;
    return head(pk ? `Slot ${slot + 1} weapon` : thr ? 'Throwable' : 'Loadout') + `<div class="col tight">${list}</div><div class="info ${thr ? 'side' : ''}" id="inf"></div>${thr ? turnHint() : ''}${sub ? '' : `<div class="acts"><button type="button" class="btn" data-f="chg">${key('C')}Change gun${count([0, 1, 2, 3, 4, 5].filter(g => !L.includes(g)).flatMap(g => P.newsFor(prog, g)).filter((k, i, l) => /\d/.test(k[1]) && l.indexOf(k) === i))}</button><button type="button" class="btn" data-f="smith">${key('G')}Gunsmith<span id="gsNew"></span></button></div>`}`
      + foot([BACK, ['Enter', pk ? 'Carry this gun' : thr ? 'Carry this' : 'Select', 'Enter'], ['Drag', thr ? 'Turn it' : 'Turn the gun']], equal() || later() || (pk ? 'Bars compare with the gun you carry now' : thr ? 'You carry one kind of throwable' : 'Perks work on every gun you carry'));
  },
  first: 's_0',
  show(g, base) { stage({ gun: g }); $('inf').innerHTML = `<h2>${WEAPONS[g].name}</h2><p>${KIND[g]}. ${ABOUT[g]}</p>${bars(nums(g, attOf(g), base ? [] : perksOn(g)), base || nums(g))}${camoTarget(g)}${gotText(g)}`; const n = $('gsNew'); if (n) n.innerHTML = count(P.newsFor(prog, g).filter(k => k[0] !== 'w')); },
  turn(id, d) { if (sub !== 'thr') return false; view.push(d); return true; },
  focus(id) {
    const k = id.slice(2), t = id[1] === '_' ? id[0] : '';
    if (t === 't') looked('t' + k); if (t === 'g') looked('w' + k);
    if (t === 't') { const w = THROWABLES[k], on = prog.nade === k, ok = P.throwableUnlocked(prog, k); stage({ nade: k }); view.turnTo(view.state.yaw, 0.12, 1); $('inf').innerHTML = `<h2>${w.name}</h2><p>${NADES[k][1]}</p>${kv([['Type', NADES[k][0]], ['Next one ready in', `${w.cd} s`], ['Status', on ? '<em>Carrying</em>' : ok ? 'Ready to carry' : `Unlocks at level ${w.level}`]])}`; return; }
    if (t === 's' && prog.loadout[+k] !== undefined) { slot = +k; this.show(prog.loadout[slot]); }
    if (t === 's' && prog.loadout[+k] === undefined) { slot = +k; $('inf').innerHTML = '<h2>Empty</h2><p>Carry up to three guns. Pick one for this slot.</p>'; }
    if (t === 'g') { const c = prog.loadout[slot]; if (k === 'none') $('inf').innerHTML = '<h2>Empty</h2><p>Carry fewer guns.</p>'; else this.show(+k, c === undefined ? nums(+k) : nums(c, attOf(c))); }
    if (t === 'k') { const p = prog.perks[+k]; this.show(prog.loadout.find(g => g !== 5) ?? 3); point(p); qs('#inf p').textContent = `${PERK[p].name}. ${PERK[p].desc}. ${WORN[p]}.`; return; }
    point(null);
  },
  enter(id) {
    const k = id.slice(2), L = prog.loadout;
    if (id === 'thr') return open('thr', 't_' + prog.nade); if (id === 'chg') return open('pick', 'g_' + (L[slot] ?? 0)); if (id === 'smith') return smith();
    if (id.startsWith('s_')) { slot = Math.min(+k, L.length); return open('pick', 'g_' + (L[slot] ?? [0, 1, 2, 3, 4, 5].find(g => !L.includes(g)))); }
    if (id === 'g_none') { L.splice(slot, 1); slot = Math.min(slot, L.length - 1); changed(); sub = null; return draw('s_' + slot); }
    if (id.startsWith('g_')) { const g = +k, at = L.indexOf(g); if (!P.weaponUnlocked(prog, g)) return; if (at >= 0 && slot < L.length) L[at] = L[slot]; else if (at >= 0) L.splice(at, 1); L[Math.min(slot, L.length)] = g; slot = L.indexOf(g); changed(); sub = null; return draw('s_' + slot); }
    if (id.startsWith('t_')) { if (!P.throwableUnlocked(prog, k)) return; prog.nade = k; changed(); sub = null; return draw('thr'); }
    if (id.startsWith('k_')) smith('p' + k);
  },
  key(k) { if (sub) return; if (k === 'c') this.enter('chg'); if (k === 'g') smith(); },
};
const kv = list => list.map(([a, b]) => `<div class="kv">${a}<b>${b}</b></div>`).join('');

// ---------- Gunsmith: attachments, perks and camos, each shown on the gun itself ----------
// where the gun turns to when you look at a slot or a perk: [yaw, pitch, zoom]
const TURN = { muzzle: [-0.55, 0.1, 1.1], barrel: [-0.4, 0.1, 1.15], optic: [-0.35, 0.3, 1.3], laser: [2.8, 0.1, 1.3], grip: [-0.3, -0.16, 1.35], mag: [0.3, -0.12, 1.4], stock: [2.75, 0.08, 1.1], ammo: [0.35, -0.2, 1.4], quick: [0.35, -0.2, 1.45], thick: [0.15, 0.02, 1.5], ghost: [-0.4, 0.1, 1.3], rush: [0.25, -0.1, 1.45], steady: [0.3, -0.02, 1.45], legs: [0.12, -0.12, 1.05] }, REST = [-0.12, 0.07, 1];
// the point on the gun a slot's line goes to when there's no part to point at
const POINT = { muzzle: 'muzzle', barrel: 'barrel', optic: 'optic', laser: 'laser', grip: 'fore', mag: 'mag', stock: 'stock', ammo: 'ammo' }, UNDER = ['grip', 'mag', 'ammo'], isPerk = id => /^p\d$/.test(id);
const G = () => prog.loadout[slot] ?? prog.loadout[0], inSlot = s => attOf(G()).find(a => ATT[a].slot === s), partOf = id => (isPerk(id) ? prog.perks[+id[1]] : inSlot(id));
const open_ = o => (PERK[o] ? P.perkUnlocked(prog, PERK[o].slot, o) : P.attachUnlocked(prog, o, G()));
const plates = () => [...(WEAPONS[G()].noAtt ? [] : SLOTS.filter(([s]) => attachFor(G(), s).length)), ...(G() === 5 ? [] : prog.perks.map((p, i) => ['p' + i, `Perk ${i + 1}`]))];
// a gun that carries all it can takes a part only in place of the one in the same slot
const full = s => !isPerk(s) && !inSlot(s) && attOf(G()).length >= P.carryMax(prog, G());
function fullText() { const g = G(), n = P.carryMax(prog, g), next = P.carryNext(prog, g); return `Your ${WEAPONS[g].name} carries ${n} parts and has ${n} on. Take one off first${next ? `, or get ${next[1]} kills with it to carry ${next[0]}` : ''}.`; }
function carryText() { const g = G(), n = attOf(g).length, max = P.carryMax(prog, g), next = P.carryNext(prog, g); return `<span>${n} of ${max} parts${tag(`n${g}${max}`)}</span>${pips(g)}${next ? `<span class="nx"><span>Carry ${next[0]} at ${next[1]} kills</span><u><i style="width:${100 * prog.wk[g] / next[1]}%"></i></u>${prog.wk[g]}/${next[1]}<span class="nextParts">kills for ${next[0]} parts</span></span>` : ''}`; }
const camos = () => [...P.CAMOS.map(c => c[0]), ...(shop.on ? P.premiumOf('camo') : P.premiumOf('camo').filter(id => prog.owned.includes(id)))];
// a shop look you don't own yet: its price, or that only the spin gives it
const price = id => (P.PREMIUM[id] && !prog.owned.includes(id) ? P.PREMIUM[id].price : null), priceText = n => (n ? `${n.toLocaleString()} coins` : 'Daily spin only');
let spot = null; // the part a callout line points at
V.smith = {
  html() {
    const g = G(), w = WEAPONS[g];
    const plate = ([id, nm]) => { const o = partOf(id), any = o || attachFor(g, id).some(open_); return `<button type="button" class="plate ${o ? 'f' : ''} ${isPerk(id) ? 'pk' : ''}" data-f="${id}">${ic(o || (any ? attachFor(g, id)[0] : 'lock'))}<span class="k">${nm}${isPerk(id) ? tag(...PERKS[+id[1]].map(q => 'p' + q[0])) : tag(...attachFor(g, id).map(a => P.partKey(a, g)))}</span><span class="nm">${o ? (PERK[o] || ATT[o]).name : any ? 'Empty' : 'Locked'}</span>${o ? dot : ''}</button>`; };
    const pin = camoTab && readTrack(trackOwner(), prog);
    const body = camoTab ? `<div class="camoPanel"><div class="camos">${camos().map(c => {
      const ok = P.camoUnlocked(prog, g, c), trackable = !ok && canTrack(c);
      const active = pin?.wi === g && pin.camo === c;
      const toggle = trackable ? ` aria-pressed="${active}" aria-label="Track ${P.LOOKS[c].name} for ${w.name}"` : '';
      const mark = trackable ? `<b class="trackMark">${active ? 'Tracking' : 'Track'}</b>` : '';
      return `<button type="button" class="sq ${ok ? '' : 'off'}" data-f="c_${c}" data-key="${c}"${toggle}>${chip(c)}${mark}<span>${P.LOOKS[c].name}</span>${tag(`c${g}${c}`)}${prog.camo[g] === c ? dot : ok ? '' : ic('lock')}</button>`;
    }).join('')}</div><div class="camoNote" id="cn"></div></div>`
      : `<svg id="ln"></svg><div id="pls" class="${sub ? 'open' : ''}">${plates().map(plate).join('')}</div>${sub ? this.pop() : ''}`;
    return head(w.name + ' Gunsmith', [...(g === 5 ? [] : [['c0', 'Attachments' + count([...P.newsFor(prog, g).filter(k => k[0] === 'a' || k[0] === 'n'), ...prog.news.filter(k => k[0] === 'p')])]]), ['c1', 'Camo' + count(P.newsFor(prog, g).filter(k => k[0] === 'c'))]], camoTab ? 'c1' : 'c0') + body + `<div class="eq">${w.noAtt ? (g === 5 ? 'Camo only' : 'Takes no attachments') : carryText()}</div><div class="sb" id="sb"></div>`
      + (sub === 'buy' ? buyBox(pick) : '') + foot([BACK, ['Enter', 'Select', 'Enter'], ...(camoTab ? [] : [['X', 'Remove', 'x'], ['R', 'Remove all', 'r']]), ['Drag', 'Turn the gun'], ['Wheel', 'Zoom']], equal() || later() || (camoTab ? 'Each gun keeps its own camo' : 'Perks work on every gun you carry'));
  },
  pop() { // everything that goes in one place, with what each does and what a locked one asks for
    const g = G(), on = partOf(sub), pk = isPerk(sub), list = pk ? PERKS[+sub[1]].map(p => p[0]) : ['none', ...attachFor(g, sub)];
    return `<div class="pop opts"><h4>${plates().find(p => p[0] === sub)[1]}</h4>${full(sub) ? `<p class="full" id="full">${fullText()}</p>` : ''}${list.map(k => {
      if (k === 'none') return row('o_none', `${ic('none')}None`, on ? '' : dot, 'The gun as it came.');
      const D = PERK[k] || ATT[k], ok = open_(k), need = ok || pk ? null : P.attachNeed(prog, k, g);
      return row('o_' + k, `${ic(ok ? k : 'lock')}${D.name}${tag(pk ? 'p' + k : P.partKey(k, g))}`, k === on ? dot : ok ? '' : pk ? val(`Level ${D.lv}`) : '', `${D.desc}.`, ok ? '' : 'off', need ? `<span class="need">${need.text}<span><u><i style="width:${100 * need.done}%"></i></u><b>${need.short}</b></span></span>` : '');
    }).join('')}</div>`;
  },
  get first() { return camoTab ? 'c_' + prog.camo[G()] : plates()[0]?.[0]; },
  drawn() { place(); this.nums(); if (!camoTab) looked(`n${G()}${P.carryMax(prog, G())}`); },
  // the gun as it is against a bare one, or a part you're looking at against the gun as it is
  nums(att, perks) { const g = G(), now = nums(g, attOf(g), perksOn(g)); $('sb').innerHTML = `<p>${att ? 'Against your gun as it is' : 'Against the bare gun'}</p>${att ? bars(nums(g, att, perks), now, SMITH) : bars(now, nums(g), SMITH)}`; },
  focus(id) {
    if (id.startsWith('b_')) return;
    if (id.startsWith('c_')) { const c = id.slice(2), g = G(), ok = P.camoUnlocked(prog, g, c); looked(`c${g}${c}`); const pr = price(c); stage({ camo: c }); $('cn').textContent = `${P.LOOKS[c].name}: ${prog.camo[g] === c ? 'on your gun' : ok ? 'ready to use' : pr !== null ? `${priceText(pr)}, fits every gun` : `needs ${P.camoNeed(prog, g, c)}`}`; return; }
    if (id.startsWith('o_')) { const k = id.slice(2), a = attOf(G()); if (k !== 'none') looked(PERK[k] ? 'p' + k : P.partKey(k, G())); point(k === 'none' ? sub : k, true, k === 'none' ? null : k); if (PERK[k]) this.nums(a, prog.perks.map((p, i) => (i === PERK[k].slot ? k : p))); else this.nums(k === 'none' ? a.filter(x => ATT[x].slot !== sub) : withPart(a, k), perksOn(G())); return; }
    const o = partOf(id); point(o || id, false, o || (id === 'laser' ? null : id)); this.nums(); // (there's a part called laser too)
  },
  enter(id) {
    const g = G(), k = id.slice(2);
    if (id.startsWith('b_')) return buyEnter(id, k2 => { prog.camo[g] = k2; }, 'c_');
    if (id.startsWith('c_')) {
      if (P.camoUnlocked(prog, g, k)) { prog.camo[g] = k; changed(); return draw(id); }
      if (canTrack(k)) {
        const owner = trackOwner(), pin = readTrack(owner, prog);
        const off = pin?.wi === g && pin.camo === k;
        const saved = saveTrack(owner, off ? null : { wi:g, camo:k });
        draw(id);
        if (!saved) $('cn').textContent += ' · This session only';
        return;
      }
      if (price(k)) { pick = k; return open('buy', 'b_yes'); }
      return;
    }
    if (id.startsWith('o_')) { if (k !== 'none' && !open_(k)) return; const s = sub, a = attOf(g); if (PERK[k]) prog.perks[PERK[k].slot] = k; else if (k === 'none') prog.att[g] = a.filter(x => ATT[x].slot !== s); else if (full(s)) { $('full').animate([{ opacity: 0.2 }, { opacity: 1 }], 300); $('full').scrollIntoView({ block: 'nearest' }); return; } else prog.att[g] = withPart(a, k); changed(); sub = null; stage({}); return draw(s); }
    open(id, 'o_' + (partOf(id) || 'none'));
  },
  key(k) { const g = G(), t = sub || foc; if (camoTab || WEAPONS[g].noAtt) return; if (k === 'x' && !isPerk(t)) prog.att[g] = attOf(g).filter(x => ATT[x].slot !== t); else if (k === 'r') prog.att[g] = []; else return; sub = null; changed(); stage({}); draw(t); },
};
function smith(id) { if (prog.loadout[slot] === undefined) slot = 0; if (id && G() === 5) slot = Math.max(0, prog.loadout.findIndex(g => g !== 5)); camoTab = G() === 5; go('smith', G() === 5 ? undefined : id); }
// buying a shop look: say what it costs, then ask
let buyMsg = '';
const buyBox = id => { const p = price(id), name = `${P.LOOKS[id].name} ${P.PREMIUM[id].kind}`, can = shop.coins >= p; return `<div class="pop buy"><h4>${name}</h4><p id="armMsg" aria-live="polite">${buyMsg || (can ? `You have ${shop.coins.toLocaleString()} coins.` : `It costs ${priceText(p)} and you have ${shop.coins.toLocaleString()}.`)}</p>${can ? row('b_yes', `Buy for ${p.toLocaleString()}`, '', '', '', '', 'id="armBuy"') : ''}${row('b_no', can ? 'Not now' : 'Close')}</div>`; };
async function buyEnter(id, wear, back) {
  const k = pick; if (id === 'b_no') { sub = pick = null; buyMsg = ''; return draw(back + k); }
  if (buyMsg === 'Buying…') return; buyMsg = 'Buying…'; draw('b_yes'); const r = await shop.buy(k); buyMsg = r.error || '';
  if (r.error) { if (sub === 'buy') draw('b_yes'); return; } wear(k); changed(); sub = pick = null; if (up) draw(back + k); say(`${P.LOOKS[k].name} ${P.PREMIUM[k].kind} bought and equipped`);
}
let sayT = 0; function say(t) { const e = $('say'); e.textContent = t; e.classList.add('show'); clearTimeout(sayT); sayT = setTimeout(() => e.classList.remove('show'), 2600); }
// the one turnable model, shared by Guns and Gunsmith
function stage(o) {
  if (scr !== 'guns' && scr !== 'smith') return;
  const g = o.gun ?? G(), full = { gun: g, nade: o.nade || null, camo: o.camo || prog.camo[g], att: attOf(g), perks: [...perksOn(g)] };
  if (!view) { view = gunView($('stage'), { ...full, yaw: REST[0], pitch: REST[1], accent: 0x1b5480, rim: 0x6f93ab }); view.onDraw(callout); } else view.set(full);
}
// p: a part, a perk or an empty slot; glow: what lights up
function point(p, near, glow = p) { spot = p; if (!view) return; view.highlight(glow); const t = p && TURN[ATT[p]?.slot || p]; if (t) view.turnTo(t[0], t[1], 1 + (t[2] - 1) * (near ? 0.5 : 0.25)); else view.turnTo(...REST); callout(); }
const spotAt = p => (!POINT[p] && view.at(p)) || view.at(POINT[ATT[p]?.slot || p]) || view.at('mag') || view.at('grip');
let spots = {}; // where each plate is: [x, y, w, h, under the gun]
// Parts sit in two rows, over and under the gun, in the order they come along it; perks stack at the right; the open list
// takes the right side, and the gun moves over for it (.opt)
function place() {
  root.classList.toggle('opt', !!qs('.opts')); if (!$('pls') || !view) return;
  // Compact layouts flow in CSS. The hidden leader lines also disable projection work.
  const compact = !$('ln').getClientRects().length, stats = $('sb');
  const panel = compact ? qs('.opts') || $('pls') : ui;
  if (stats.parentNode !== panel) panel.append(stats);
  if (compact) { spots = {}; return; }
  if (sub) { spots = {}; return callout(); }
  const st = view.state, k = [st.yaw, st.pitch, st.zoom], p0 = qs('.plate'); if (!p0) return; [st.yaw, st.pitch, st.zoom] = REST; view.render();
  const sr = $('stage').getBoundingClientRect(), W = innerWidth, H = innerHeight, phone = H < 480, B = $('sb').getBoundingClientRect(), m = B.left, w = p0.offsetWidth, h = p0.offsetHeight, gap = phone ? 6 : Math.max(12, w * 0.09), top = qs('#hd').offsetHeight + (phone ? 6 : 16), low = H - qs('#ft').offsetHeight - (phone ? 6 : 18) - h, at = {};
  for (const [id] of plates()) at[id] = spotAt(partOf(id) || id).x + sr.left; [st.yaw, st.pitch, st.zoom] = k; view.render();
  const put = (id, x, y, u) => { const e = qs(`.plate[data-f=${id}]`); e.style.left = x + 'px'; e.style.top = y + 'px'; spots[id] = [x, y, w, h, u]; }, ids = plates().map(p => p[0]), pk = ids.filter(isPerk);
  const line = (ids, y, lo, hi, u) => { // each as near its part as the others let it
    const L = ids.map(id => ({ id, x: at[id] - w / 2 })).sort((a, b) => a.x - b.x), step = Math.min(w + gap, (hi - lo) / Math.max(1, L.length - 1));
    L.forEach((p, i) => { p.x = Math.max(p.x, i ? L[i - 1].x + step : lo); }); for (let i = L.length - 1, lim = hi; i >= 0; i--) { L[i].x = Math.min(L[i].x, lim); lim = L[i].x - step; } for (const p of L) put(p.id, p.x, y, u);
  };
  line(ids.filter(i => !isPerk(i) && !UNDER.includes(i)), top, m, W - m - w, false);
  line(ids.filter(i => UNDER.includes(i)), low, phone ? m : B.right + gap, W - m - w - (phone ? 0 : w + gap), true);
  const all = pk.length * (h + 6) - 6, y0 = phone ? (top + h + low - all) / 2 : low + h - all; pk.forEach((id, i) => put(id, W - m - w, y0 + i * (h + 6), 'side'));
  callout();
}
function callout() { // a thin line from every slot to its place on the gun, a bright one for the slot you're on
  const L = $('ln'); if (!L || !L.getClientRects().length) return; if (scr !== 'smith' || camoTab || !view) { L.innerHTML = ''; return; }
  const r = $('stage').getBoundingClientRect(), on = (p, x0, y0, hot) => { const X = p.x + r.left, Y = p.y + r.top; return `<path d="M${x0(X)} ${y0(Y)}L${X} ${Y}" stroke="#bfe3fb" stroke-opacity="${hot ? 0.75 : 0.2}" fill="none"/>${hot ? `<circle cx="${X}" cy="${Y}" r="4.5" fill="none" stroke="#d9f0ff" stroke-width="1.4"/><circle cx="${X}" cy="${Y}" r="1.5" fill="#fff"/>` : `<circle cx="${X}" cy="${Y}" r="1.8" fill="#bfe3fb" fill-opacity=".45"/>`}`; };
  const pop = qs('.opts'); if (pop) { const p = spot && spotAt(spot), q = pop.getBoundingClientRect(), e = qs('.row.on', pop)?.getBoundingClientRect() || q; L.innerHTML = p ? on(p, () => q.left, () => clamp(e.top + e.height / 2, q.top, q.bottom), true) : ''; return; }
  L.innerHTML = Object.entries(spots).filter(([id]) => id === foc || !isPerk(id)).sort(([a]) => (a === foc ? 1 : -1)).map(([id, [x, y, w, h, u]]) => { const p = spotAt(partOf(id) || id); return p ? on(p, X => (u === 'side' ? x : clamp(X, x + 14, x + w - 14)), () => (u === 'side' ? y + h / 2 : u ? y : y + h), id === foc) : ''; }).join('');
}

// ---------- Operator: your uniform ----------
const uniforms = () => [...P.UNIFORMS.map(u => u[0]), ...P.EVENT_LOOKS.map(e => e[0]).filter(id => P.uniformUnlocked(prog, id) || (id === EVENT.look && eventOn())), ...P.premiumOf('uniform').filter(id => shop.on || prog.owned.includes(id))];
const unlockOf = id => { const u = P.UNIFORMS.find(q => q[0] === id), e = P.EVENT_LOOKS.find(q => q[0] === id); return u ? `Level ${u[1]}` : e ? e[1] : priceText(P.PREMIUM[id].price); };
let look = null; // the uniform being looked at
V.op = {
  html: () => head('Operator') + `<div class="col tight uni">${uniforms().map(id => { const ok = P.uniformUnlocked(prog, id); return `<button type="button" class="row ${ok ? '' : 'off'}" data-f="u_${id}" data-key="${id}" aria-pressed="${prog.uniform === id}"><span class="l">${chip(id)}<span class="n">${P.LOOKS[id].name}${tag('u' + id)}</span>${prog.uniform === id ? dot : ok ? '' : P.EVENT_LOOKS.some(e => e[0] === id) ? lock('Event') : lock(unlockOf(id))}</span></button>`; }).join('')}</div><div class="opi" id="opi"></div>${turnHint()}${sub === 'buy' ? buyBox(pick) : ''}` + foot([BACK, ['Enter', 'Wear', 'Enter'], [ARROWS, 'Turn']], 'Your uniform is what other players see'),
  get first() { return 'u_' + prog.uniform; },
  turn(id, d) { turn(-d * 2.2); return true; },
  focus(id) { if (id.startsWith('b_')) return; const k = look = id.slice(2), ok = P.uniformUnlocked(prog, k); looked('u' + k);
    // Focus previews only. Lobby presence continues to use the worn uniform.
    if (ST.men.get('me')?.w.uniform !== k) shots();
    $('opi').innerHTML = `<h2>${P.LOOKS[k].name}</h2>${kv([['Unlock', unlockOf(k)], ['Status', prog.uniform === k ? '<em>Wearing</em>' : ok ? 'Ready to wear' : price(k) ? 'For sale' : 'Locked'], ['Matches', prog.matches], ['Won', prog.wins]])}`; },
  enter(id) { const k = id.slice(2); if (id.startsWith('b_')) return buyEnter(id, u => { prog.uniform = u; }, 'u_'); if (P.uniformUnlocked(prog, k)) { prog.uniform = k; changed(); return draw(id); } if (price(k)) { pick = k; open('buy', 'b_yes'); } },
};

// ---------- Settings ----------
const ONOFF = [[true, 'On'], [false, 'Off']], pct = v => Math.round(v * 100) + '%';
export const XHAIR = ['#ffffff', '#7dff6b', '#ffe45c', '#6ff3ff'];
// [setting, name, what it does, default, choices [[value, name]] or slider [low, high, step, text], when changed]
const SETS = {
  Controls: ['Mouse and aiming.', [['sens', 'Mouse sensitivity', 'How far the view turns for each movement of the mouse.', 1, [0.3, 2.5, 0.1, v => v.toFixed(1)]], ['adsSens', 'Aiming sensitivity', 'The same while you aim down sights.', 1, [0.3, 2, 0.1, v => v.toFixed(1)]]]],
  'Key bindings': ['Every key used in a match. Select one, then press the new key or mouse button.', []],
  Graphics: ['How the match looks and how smoothly it runs.', [['quality', 'Quality', 'Shadows, textures and detail. Auto lowers it when the game runs slowly.', 'auto', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], () => applyQuality()], ['fov', 'Field of view', 'A wide view shows more at the sides and makes targets smaller.', 75, [60, 100, 1, v => String(v)]]]],
  Audio: ['How loud the game is.', [['vol', 'Volume', 'Everything at once.', 1, [0, 1, 0.05, pct], () => setVolume(settings.vol)], ['music', 'Music', 'The soundtrack in the menus. Matches have none.', true, ONOFF, () => setMusicOn(settings.music)]]],
  Interface: ['What you see during a match.', [['mmTurn', 'Minimap', 'Turn the map so ahead is always up, or keep north up.', true, [[true, 'Turns with you'], [false, 'North up']]], ['compass', 'Compass', 'The heading strip along the top.', true, ONOFF], ['xhair', 'Crosshair colour', 'Pick what stands out most on the maps you play.', 0, [[0, 'White'], [1, 'Green'], [2, 'Yellow'], [3, 'Cyan']]]]],
  Licences: ['Who made the parts of the game we did not.', []],
};
const num = r => typeof r[4][0] === 'number', setOf = id => Object.values(SETS).flatMap(s => s[1]).find(r => r[0] === id);
export let rebinding = null; let bindMsg = '';
export const stopRebind = () => { rebinding = null; };
V.set = {
  html() {
    const ctl = r => (num(r) ? `<span class="sl"><u data-sl="${r[0]}"><i style="width:${(settings[r[0]] - r[4][0]) / (r[4][1] - r[4][0]) * 100}%"></i></u><b>${r[4][3](settings[r[0]])}</b></span>` : `<span class="op2"><em data-d="-1" data-of="${r[0]}">&#9666;</em>${r[4].find(q => q[0] === settings[r[0]])?.[1] ?? ''}<em data-d="1" data-of="${r[0]}">&#9656;</em></span>`);
    const list = cat === 'Key bindings' ? ACTIONS.map(([k, n]) => row('k_' + k, n, rebinding === k ? '<span class="v listen">Press a key</span>' : `<span class="v">${key(keyName(binds[k]))}</span>`, '', '', '', `data-k2="${k}"`)).join('') : cat === 'Licences' ? `<div class="licence">${$('licences').innerHTML}</div>` : SETS[cat][1].map(r => row(r[0], r[1], ctl(r))).join('');
    return head('Settings') + `<div class="col cats">${Object.keys(SETS).map(c => row('cat_' + c, c, '', '', c === cat ? 'sel' : '')).join('')}</div><div class="col set">${list}</div><div class="desc" id="ds" aria-live="polite"></div>` + foot([BACK, ...(cat === 'Licences' ? [] : [[ARROWS, 'Change'], ['R', 'Reset this list', 'r']])], 'Changes are kept');
  },
  get first() { return 'cat_' + cat; },
  focus(id) {
    const D = $('ds'); if (id.startsWith('cat_')) { const c = id.slice(4); if (c !== cat) { cat = c; bindMsg = ''; return draw(id); } D.innerHTML = `<h3>${c}</h3>${SETS[c][0]}`; return; }
    const r = setOf(id); if (r) D.innerHTML = `<h3>${r[1]}</h3>${r[2]}`; else if (id.startsWith('k_')) D.innerHTML = `<h3>${ACTIONS.find(a => a[0] === id.slice(2))[1]}</h3>${bindMsg || 'Select, then press the new key or mouse button. Esc cancels. A key already in use swaps with this one.'}`;
  },
  put(id, v) { settings[id] = v; saveSettings(); setOf(id)[5]?.(); draw(id); },
  turn(id, d) { const r = setOf(id); if (!r) return false; this.put(id, num(r) ? +clamp(settings[id] + d * r[4][2], r[4][0], r[4][1]).toFixed(2) : step(r[4].map(q => q[0]), settings[id], d)); return true; },
  enter(id) { if (id.startsWith('cat_')) { const f = qs('.set [data-f]'); if (f) focus(f.dataset.f); return; } if (id.startsWith('k_')) { bindMsg = ''; rebinding = id.slice(2); return draw(id); } if (!num(setOf(id))) this.turn(id, 1); },
  key(k) { if (k !== 'r') return; if (cat === 'Key bindings') { Object.assign(binds, DEFAULT_BINDS); settings.binds = { ...binds }; } for (const r of SETS[cat][1]) { settings[r[0]] = r[3]; r[5]?.(); } saveSettings(); draw(foc); },
};
function finishRebind(c) {
  const k = rebinding, other = actionFor(c), old = binds[k], name = q => ACTIONS.find(a => a[0] === q)[1];
  if (c === 'Escape') { rebinding = null; return draw('k_' + k); } if (!validCode(c)) { bindMsg = `${esc(keyName(c))} can't be used. Pick another key.`; return draw('k_' + k); }
  binds[k] = c; bindMsg = `Now ${esc(keyName(c))}.`; if (other && other !== k) { binds[other] = old; bindMsg += ` ${name(other)} moved to ${esc(keyName(old))}.`; }
  rebinding = null; settings.binds = { ...binds }; saveSettings(); draw('k_' + k);
}

// ---------- your profile: callsign, account, record ----------
V.me = {
  html() { const best = prog.wk.indexOf(Math.max(...prog.wk)), n = prog.wk.reduce((a, b) => a + b, 0), li = P.levelInfo(prog.xp); return head('Profile') + `<div class="opi rec"><h2>Level ${li.level}</h2>${kv([['Next level', li.need ? `${li.into} / ${li.need} XP` : 'Top level'], ['Matches', prog.matches], ['Won', prog.wins], ['Kills', n], ['Headshots', prog.wh.reduce((a, b) => a + b, 0)], ['Best gun', n ? WEAPONS[best].name : 'None yet']])}</div>` + foot([BACK]); },
  first: null, enter() {}, turn: () => false,
};

// ---------- moving about ----------
export function focus(id, real = true) {
  const e = id && qa('[data-f]').find(x => x.dataset.f === id); if (!e) return false;
  for (const x of qa('.on[data-f]')) x.classList.remove('on'); e.classList.add('on'); foc = id; last[scr] = id; hint(e); if (real && !covered()) { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest' }); } V[scr].focus?.(id); return true;
}
// what the marked row does, under its list. The rows keep their height, so the list never moves away from the mouse
function hint(e) {
  const col = e.closest('.col'); if (!col) return; const x = !e.closest('.big, #roomList') && e.querySelector('.x');
  let h = qs('.hint', col); if (!h) { if (!x) return; col.insertAdjacentHTML('beforeend', '<p class="hint"></p>'); h = qs('.hint', col); } h.innerHTML = x ? x.innerHTML : '';
}
function draw(id) {
  if (!up) return; const cols = qa('.col,.roomOptions').map(c => c.scrollTop), s0 = root.dataset.s, joining = $('joinIn')?.value;
  const rosterTop = scr === 'lobby' && qs('.seats')?.scrollTop;
  root.dataset.s = scr; root.classList.toggle('sub', !!sub); root.classList.toggle('thr', scr === 'guns' && sub === 'thr'); $('profile').hidden = scr !== 'me'; $('nameIn').disabled = state !== 'menu';
  ui.innerHTML = V[scr].html(); spots = {}; if (s0 === scr) qa('.col,.roomOptions').forEach((c, i) => { c.scrollTop = cols[i] || 0; }); if (joining && $('joinIn')) $('joinIn').value = joining;
  const want = id || V[scr].first; foc = null; V[scr].drawn?.(); if (foc !== want && !focus(want)) focus(V[scr].first); shots(); if (scr === 'smith') place();
  if (rosterTop) qs('.seats').scrollTop = rosterTop;
}
function open(s, id) { sub = s; buyMsg = ''; draw(id); if (s === 'find') roomList.now?.(); }
export function go(s, id) {
  if (s === 'play' && state === 'lobby') s = 'lobby'; const was = scr; scr = s; sub = pick = null; look = null; rebinding = null;
  if ((s === 'guns' || s === 'smith') && up) { root.dataset.s = s; stage({}); view.turnTo(...REST); }
  if (s === 'op') { ST.yaw = 0; ST.spin = 0; }
  draw(id || (s !== 'smith' && s !== 'set' ? last[s] : null)); if (!calm && was !== s && up) ui.animate([{ opacity: 0 }, { opacity: 1 }], 150);
}
function back() {
  if (sub) { const s = sub, p = pick; sub = pick = null; return draw(s === 'pick' ? 's_' + slot : s === 'pl' ? 'seat_' + p : s === 'buy' ? (scr === 'op' ? 'u_' : 'c_') + p : s); }
  if (scr === 'smith') return go('guns', 's_' + slot); if (scr === 'create') return go('play', 'new'); if (over) return closeFront(); if (scr === 'lobby') return focus('leave'); if (scr !== 'play') go('play');
}
function tabTo(d) {
  if (scr === 'smith') { if (G() !== 5) { camoTab = !camoTab; sub = null; stage({}); point(null); draw(); } return; }
  const L = tabs().map(t => t[0]), i = L.indexOf(scr === 'lobby' || scr === 'create' || scr === 'me' ? 'play' : scr); go(L[(Math.max(0, i) + d + L.length) % L.length]);
}
// what the arrow keys and the mouse can reach: an open list closes off the rest
const reach = () => qa('[data-f]').filter(e => e.offsetParent && !(sub && scr !== 'guns' && !e.closest('.fly,.pop')));
function move(k) {
  const A = reach(), c = A.find(e => e.dataset.f === foc) || A[0]; if (!c) return; const q = c.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, v = k === 'ArrowUp' || k === 'ArrowDown', s = k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1; let b = null, bs = 1e9;
  for (const e of A) { if (e === c) continue; const r = e.getBoundingClientRect(), dx = v ? Math.max(0, r.left - q.right, q.left - r.right) : (r.left + r.width / 2 - x) * s, dy = v ? (r.top + r.height / 2 - y) * s : Math.max(0, r.top - q.bottom, q.top - r.bottom), m = v ? dy : dx; if (m < 4) continue; const n = m + (v ? dx : dy) * 3 + (v ? Math.abs(r.left - q.left) * 0.05 : Math.abs(r.top - q.top) * 0.3); if (n < bs) { bs = n; b = e; } }
  if (b) focus(b.dataset.f); else if (v) { const col = A.filter(e => Math.abs(e.getBoundingClientRect().left - q.left) < 30); if (col.length > 1) focus((s > 0 ? col[0] : col.at(-1)).dataset.f); }
}
const covered = () => ['spinOv', 'coinOv', 'lbOv'].some(id => !$(id).hidden);
function onKey(e) {
  if (!up || covered() || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key, l = k.toLowerCase(), typing = e.target.tagName === 'INPUT';
  if (typing) {
    if (k === 'Enter') { e.preventDefault(); if (e.target.id === 'joinIn') joinCode(readRoom(e.target, true)); else if (e.target.id === 'roomIn') V.create.enter('make'); else if (e.target.id === 'nameIn') { e.target.blur(); back(); } }
    if (k === 'Escape') { e.preventDefault(); e.target.blur(); back(); } return;
  }
  if (k.startsWith('Arrow')) { e.preventDefault(); if ((k === 'ArrowLeft' || k === 'ArrowRight') && (!sub || sub === 'thr') && foc && V[scr].turn?.(foc, k === 'ArrowLeft' ? -1 : 1)) return; return move(k); }
  if (k === 'Enter' || k === ' ') { if (e.target.closest?.('#profile, .guestSave')) return; e.preventDefault(); if (!e.repeat && foc) V[scr].enter(foc); return; }
  if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); if (!e.repeat) back(); return; } if (e.repeat) return;
  if (l === 'q') return tabTo(-1); if (l === 'e') return tabTo(1); V[scr].key?.(l);
}
function onClick(e) {
  if (rebinding) return; const q = s => e.target.closest(s), t = q('[data-t]'), k = q('[data-k]'), d = q('[data-d]'), n = q('[data-turn]'), f = q('[data-f]');
  const shortcut = q('[data-room]')?.dataset.room;
  if (shortcut && scr === 'lobby' && !sub) {
    if (shortcut === 'inv') return invite(settings.room);
    if (focus(shortcut)) qs('[data-f="' + shortcut + '"]').scrollIntoView({ block: 'start' });
    return;
  }
  if (t) { const s = t.dataset.t; if (s[0] === 'c' && s.length === 2) { camoTab = s === 'c1'; sub = null; stage({}); point(null); return draw(); } return go(s); }
  if (k) { if (k.dataset.k) onKey({ key: k.dataset.k, target: document.body, preventDefault() {} }); return; }
  if (n) { const s = +n.dataset.turn; if (scr === 'op') turn(s * 2.6); else view.push(s); return; }
  if (q('[data-sl]')) return; if (d) { focus(d.dataset.of); V[scr].turn(d.dataset.of, +d.dataset.d); return; }
  if (f) { if (!reach().includes(f)) return back(); const id = f.dataset.f; focus(id); if (!id.startsWith('cat_')) V[scr].enter(id); }
}
let sliding = null;
const slide = e => { const r = qs(`[data-sl="${sliding}"]`)?.getBoundingClientRect(), [lo, hi, st] = setOf(sliding)[4]; if (r) V.set.put(sliding, +clamp(Math.round((lo + clamp((e.clientX - r.left) / r.width, 0, 1) * (hi - lo)) / st) * st, lo, hi).toFixed(2)); };

// ---------- the 3D stage behind it ----------
// your soldier on the main menu and Operator, everyone in the lobby
const onLobbyStage = () => scr === 'lobby' || (state === 'lobby' && (scr === 'me' || scr === 'set'));
function shots(snap) {
  const primary = P.armedWeapon(prog, prog.loadout[0]);
  const own = { id: 'me', uniform: scr === 'op' && look ? look : prog.uniform, gun: primary.id, suppressed: !!primary.sup, camo: prog.camo[primary.id], color: '#4a5240', own: scr === 'op' };
  if (onLobbyStage()) {
    if (!lobShot) lineUp();
    const angle = line.length <= 2 ? 0.94 : 0.32;
    setMen(line.map(({ e, x, z }) => (e === player ? { ...own, own: false, color: e.color, x, z, turn: angle - x * 0.12 } : { id: e.peer, uniform: P.LOOKS[e.sk] ? e.sk : 'olive', camo: P.LOOKS[e.cm] ? e.cm : 'factory', gun: WEAPONS[e.weapon] ? e.weapon : 3, suppressed: !!e.su, color: e.color, x, z, turn: angle - x * 0.12 })));
    if (scr === 'lobby' && innerWidth <= innerHeight) shot(portraitLineup(), true);
    else shot(lobShot, snap);
    return;
  }
  const portraitPlay = scr === 'play' && innerWidth <= innerHeight;
  setMen([{ ...own, turn: scr === 'op' || portraitPlay ? 0.98 : 0.5 }]); const wide = innerWidth / innerHeight;
  if (portraitPlay) {
    // Keep the helmet and weapon between the tabs and the scrollable actions.
    const top = $('hd').getBoundingClientRect().bottom;
    const bottom = qs('.col').getBoundingClientRect().top;
    const height = Math.max(80, Math.min(bottom - top, innerWidth * 0.78));
    const center = Math.min((top + bottom) / 2, top + height * 0.64);
    shot({ fov: 25.5, pos: [0, 1.48, 2.45 * innerHeight / height], at: [0, 1.42, 0],
      ox: -0.08 * height / innerHeight, oy: center / innerHeight - 0.5 }, snap);
  } else if (scr === 'op' && getComputedStyle(root).getPropertyValue('--preview-top')) {
    // Fit head to boots inside the draggable space, leaving room to rotate a rifle.
    const box = $('turner').getBoundingClientRect();
    const d = 4.1 * innerHeight / Math.max(100, Math.min(box.height, box.width * 1.12));
    shot({ fov: 29.5, pos: [0, 1.05, d], at: [0, 0.94, 0],
      ox: (box.left + box.width / 2 - innerWidth / 2) / innerHeight,
      oy: (box.top + box.height / 2 - innerHeight / 2) / innerHeight }, snap);
  } else if (scr === 'op') shot({ fov: 29.5, pos: [0, 1.05, 5.2], at: [0, 0.94, 0], ox: 0.02 * wide, oy: -0.04 }, snap);
  else shot({ fov: 25.5, pos: [0, 1.5, 2.5], at: [0, 1.4, 0], ox: scr === 'play' && !sub ? 0.16 : scr === 'play' || scr === 'create' ? 0.36 : 0.5, oy: 0.02 }, snap);
}
export const frontUp = () => up;
// draws the stage, if this screen has one. The name plates follow the soldiers
export function drawFront(renderer, dt) {
  if (scr === 'guns' || scr === 'smith') return; drawStage(renderer, dt); if (scr !== 'lobby' || line.length >= 3 || innerWidth <= innerHeight) return;
  seats ||= [...qa('.seat').map(e => [e, line[+e.dataset.i]]), ...qa('.lpop').map(e => [e, line.find(p => idOf(p.e) === e.dataset.for)])];
  const floor = innerHeight - (qs('#ft')?.offsetHeight || 0) - 10;
  // Short windows can project two soldiers closer than a nameplate's
  // width. Keep the plates on opposite sides of the lineup midpoint.
  const split = line.length === 2 && seats.length >= 2 ? clamp(onScreen(0, .12, line[0].z)[0],
    seats[0][0].offsetWidth + 12, innerWidth - seats[1][0].offsetWidth - 12) : null;
  for (const [e, p] of seats) if (p) {
    const [x, y] = onScreen(p.x, p.back ? 2.02 : .12, p.z), w = e.offsetWidth / 2;
    const center = split === null || !e.classList.contains('seat') ? x :
      p.x < 0 ? Math.min(x, split - w - 4) : Math.max(x, split + w + 4);
    e.style.left = clamp(center, w + 8, innerWidth - w - 8) + 'px';
    e.style.top = Math.min(y, floor) + 'px';
  }
}

// ---------- showing and hiding ----------
export function frontState(s) { // from setState: the menu and lobby are this, a match isn't
  if (s === 'paused') pauseGoal();
  const on = s === 'menu' || s === 'lobby'; over = false; lobKey = ''; sub = pick = null; rebinding = null;
  if (on) { show(true); if (s === 'lobby') line = lobbyGroups().flatMap(g => g.list.map(e => ({ e, t: g.t }))); lobShot = null; if (s === 'lobby') go('lobby', 'rdy'); else go(['lobby', 'create', 'smith'].includes(scr) || !root.dataset.s ? 'play' : scr); } else show(false);
}
export function openFront(s, c) { over = true; if (c) cat = c; show(true); go(s); }
export function closeFront() { if (state === 'paused') pauseGoal(); show(false); over = false; $('resumeBtn').focus(); }
function show(on) { up = on; root.hidden = !on; document.documentElement.classList.toggle('inMenu', on); }
export function profileChanged() { if (up && !sub && !rebinding && document.activeElement?.tagName !== 'INPUT' && !sliding) draw(foc); }

export function initFront() {
  for (const s of Object.values(SETS)) for (const [id, , , def, ch] of s[1]) { if (typeof ch[0] === 'number') settings[id] = Number.isFinite(+settings[id]) ? clamp(+settings[id], ch[0], ch[1]) : def; else if (!ch.some(q => q[0] === settings[id])) settings[id] = def; }
  setVolume(settings.vol); setMusicOn(settings.music); fix();
  ui.addEventListener('input', e => {
    if (e.target.id === 'joinIn') $('roomError').hidden = true;
    if (e.target.id === 'roomIn') { code = e.target.value; if (copied) showCopy(false); }
    if (['roomIn', 'joinIn'].includes(e.target.id)) e.target.setCustomValidity('');
  });
  $('nameIn').value = settings.name; $('nameIn').addEventListener('input', () => { settings.name = $('nameIn').value.trim() || 'Soldier'; saveSettings(); const n = qs('#me i'); if (n) n.textContent = settings.name; });
  // changing a control: the next key or mouse button is the answer, whatever it is
  document.addEventListener('keydown', e => { if (!rebinding) return; e.preventDefault(); e.stopImmediatePropagation(); finishRebind(e.code); }, true);
  let swallow = false; document.addEventListener('mousedown', e => { swallow = false; if (!rebinding) return; e.preventDefault(); e.stopImmediatePropagation(); swallow = true; finishRebind('Mouse' + e.button); }, true);
  document.addEventListener('click', e => { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  document.addEventListener('keydown', onKey); ui.addEventListener('click', onClick); root.addEventListener('contextmenu', e => e.preventDefault());
  ui.addEventListener('pointerover', e => { if (e.pointerType === 'touch' || rebinding || sliding || document.activeElement?.tagName === 'INPUT') return; const f = e.target.closest('[data-f]'); if (!f || f.dataset.f === foc || f.dataset.f.startsWith('cat_') || !reach().includes(f)) return; focus(f.dataset.f); });
  ui.addEventListener('pointerdown', e => { const s = e.target.closest('[data-sl]'); if (s) { sliding = s.dataset.sl; focus(sliding); slide(e); } }); addEventListener('pointermove', e => { if (sliding) slide(e); }); addEventListener('pointerup', () => { sliding = null; });
  // drag anywhere clear of the menus to turn your soldier
  let drag = null; const T = $('turner'); T.addEventListener('pointerdown', e => { drag = [e.clientX, e.timeStamp]; ST.spin = 0; T.setPointerCapture(e.pointerId); });
  T.addEventListener('pointermove', e => { if (!drag) return; const d = (e.clientX - drag[0]) * 0.0095, dt = Math.max(1, e.timeStamp - drag[1]) / 1000; ST.yaw += d; ST.spin = calm ? 0 : clamp(d / dt, -7, 7); drag = [e.clientX, e.timeStamp]; });
  const end = e => { if (drag && e.timeStamp - drag[1] > 90) ST.spin = 0; drag = null; }; T.addEventListener('pointerup', end); T.addEventListener('pointercancel', end);
  addEventListener('resize', () => { if (!up) return; lineUp(); if (scr !== 'guns' && scr !== 'smith') shots(scr === 'play' || scr === 'lobby'); if (scr === 'smith') place(); });
}
