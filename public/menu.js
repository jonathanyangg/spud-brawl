// Rooms and getting ready: the list of open rooms, the online lobby and its countdown, invite links, and the buttons on
// the pause, death and match-over cards. What the menu screens look like is in front.js.
// The match itself (startGame, beginMatch, endGame, toMenu) is in game.js.
import { countdown, inviteRound, readyAction, readyMessage, soloBots } from './readiness.js';
import { initAudio } from './audio.js';
import { EVENT, GAMES, TEAM_NAMES } from './config.js';
import { drawRooms, initFront, lobbyChanged, openFront, wantRooms } from './front.js';
import { setText } from './hud.js';
import { cleanRoom, net, netSend, sendLock } from './netsync.js';
import { $, clamp } from './util.js';
import { MAPS } from './world.js';
import {
  alliesOn, beginMatch, deathToLobby, game, maxTeams, mode, oneLife, playAgain, player, plWorks, requestLock,
  saveSettings, scoreLimit, setState, settings, SQUAD_NAMES, startGame, state, toMenu
} from './game.js';

export const GAME_HELP = {
  ffa: 'Everyone for themselves. First to 20 eliminations.',
  tdm: 'Blue against Red. Every elimination scores for your team.',
  dom: 'Hold flags A, B and C. Each one scores every 2 seconds. First to 150.',
  br: 'One life. Everyone starts equal: your attachments and perks stay out, and guns get their parts from chests.',
  zombies: 'Hold out together against wave after wave. The downed return next wave.',
  gungame: 'Every two kills hands you the next weapon. One knife kill wins.',
  moon: 'Knives only, in low gravity. First to 20.',
  snipe: 'Snipers only, and one body shot drops anyone. First to 20.',
  fest: `Through ${EVENT.last}. A snowstorm, slick ground and 7 hard bots. Win to keep the uniform.`,
  aim: 'Solo. 60 seconds, as many targets as you can hit.',
};

// ---------- the open rooms ----------
// list: undefined while the first answer is on its way, null when the server can't be reached. now(): ask again
export const roomList = { list: undefined, timer: 0, request: 0, async now() {
  const request = ++roomList.request;
  clearTimeout(roomList.timer); if (!wantRooms()) return;
  let list = null;
  try { const r = await fetch('/rooms', { cache: 'no-store' }); if (r.ok) list = await r.json(); } catch (e) {}
  if (request !== roomList.request || !wantRooms()) return;
  roomList.list = Array.isArray(list) ? list.sort((a, b) => b.players - a.players) : null;
  drawRooms();
  clearTimeout(roomList.timer); roomList.timer = setTimeout(roomList.now, 4000);
} };
export function roomInfo(r) {
  const sq = r.game === 'br' && r.sq > 1;
  return `${GAMES[r.game] || r.game}${r.game === 'tdm' || r.game === 'dom' ? ` ${r.ts}v${r.ts}` : ''}${sq ? ` ${SQUAD_NAMES[r.sq] || ''}` : ''} \u00b7 ${MAPS[r.map] || r.map}${sq ? ` \u00b7 ${clamp(r.teams | 0 || maxTeams(r.sq), 2, maxTeams(r.sq))} squads` : r.bots && r.game !== 'tdm' ? ` \u00b7 ${r.bots} bots` : ''}`;
}
export function joinCode(code) {
  if (state !== 'menu' || !validCode(code)) return;
  settings.mode = 'online';
  settings.room = code; saveSettings(); startGame();
}
// a new room gets a fresh code, so two people creating rooms don't land in the same one by accident
export function freshCode() { return 'spud-' + Math.random().toString(36).slice(2, 6); }

// ---------- the lobby: everyone in the room, standing in a line-up, until everyone is ready ----------
// the leader's game starts the match on its own: everyone (the leader too) goes straight in, no Play click needed
function startFromLobby() {
  const hi = Math.max(net.m, ...[...net.remotes.values()].map(r => r.m));
  beginMatch(hi > net.m ? hi : net.m + 1, false);
}
export function enterLobby() {
  status = null; net.goAt = 0;
  if (!net.ready) net.partyHold = false;
  net.lobbyFrom = net.m; setState('lobby'); netSend(true);
  net.unlockDue = true; // the lobby unlocks the room once nobody from the match is still alive (renderLobbyUI)
}
// battle royale: players from the last match who are still alive in it
const stillInMatch = () => (oneLife() ? [...net.remotes.values()].filter(r => !r.lobby && !r.dead && !r.over).length : 0);
// the room's players in groups: squads in battle royale, Blue and Red in team deathmatch, otherwise one line
export function lobbyGroups() {
  const all = [player, ...net.remotes.values()];
  const by = new Map();
  for (const e of all) { const k = alliesOn() && e.team !== undefined ? e.team : 0; if (!by.has(k)) by.set(k, []); by.get(k).push(e); }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([t, list]) => ({ t, list: list.sort((a, b) => (a === player ? -1 : b === player ? 1 : a.name.localeCompare(b.name))) }));
}
let lobbyAt = 0;
export function updateLobby() { if (performance.now() > lobbyAt) { lobbyAt = performance.now() + 500; renderLobbyUI(); } }
export function renderLobbyUI() {
  // battle royale: the leader can't start the next one while anyone is still alive in the last one,
  // and the room stays locked until then, so nobody joins and the settings can't re-seat the squads mid-match
  if (!net.finals && !net.catchup && net.host === net.myPeer && !stillInMatch() && net.unlockDue && net.status === 'ready') { net.unlockDue = false; sendLock(false); }
  status = readyTick(); if (state === 'lobby') lobbyChanged(lobbyGroups()); // (that tick may have started the match)
}
let status = null;
// what the lobby is waiting for, in words
export function lobbyStatus() {
  const current = status || countdown(net, stillInMatch(), true, performance.now());
  const bots = soloBots(net, game);
  let text = readyMessage(current, net.ready, true);
  if (bots !== null && !current.canSolo) {
    if (!bots) text = current.go ? 'Practice with no opponents.' : 'No opponents. Add bots or invite friends.';
    else text = (current.go ? 'Starting against ' : 'Ready up against ') + bots + (bots === 1 ? ' bot.' : ' bots.');
  }
  const round = inviteRound(net, game, scoreLimit());
  if (round && !current.go) {
    if (round.finished) text = net.ready ? 'Ready for the next match.' : 'Match over. Ready up for the next one.';
    else if (round.wave) {
      const { number, left } = round.wave;
      text = left ? `Wave ${number} · ${left} ${left === 1 ? 'zombie' : 'zombies'} left` : `Wave ${number + 1} starting soon`;
    } else if (round.totals) {
      const [blue, red] = round.totals;
      text = `Blue ${blue} · Red ${red} · First to ${scoreLimit()}`;
    } else text = (net.ready ? 'Joining…' : 'In progress.') + ' Top score ' + round.lead + ' of ' + scoreLimit() + '.';
  }
  return { ...current, text, side: round?.totals && !round.finished ? TEAM_NAMES[player.team] : null, live: !!round && !round.finished, practice: bots === 0, addBots: bots === 0 && !net.ready };
}
// ---------- ready for the next match: from the lobby, or right where you are once you're out of this one ----------
// Out of the match: down for good in battle royale (spectating or not), or on the match-over card. Either way the
// next match starts by itself a few seconds after everyone in the room is ready, wherever they are (the leader's game
// starts it); anyone who un-readies in that time stops the countdown.
export const outOfMatch = () => mode === 'online' && (state === 'over' || (oneLife() && !player.alive && !player.drop && (state === 'playing' || state === 'paused')));
export const readyHere = () => state === 'lobby' || outOfMatch();
function readyTick() {
  const current = countdown(net, stillInMatch(), state === 'lobby', performance.now());
  net.goAt = current.deadline;
  if (current.start) { net.goAt = 0; startFromLobby(); }
  return current;
}
export function confirmSolo() {
  // A peer or a lock may have arrived since this button was drawn.
  if (!readyHere() || !countdown(net, stillInMatch(), state === 'lobby', performance.now()).canSolo) return;
  net.partyHold = false;
  net.goAt = 0;
  if (state === 'lobby') renderLobbyUI();
  else updateReadyOut();
}
export function toggleReadyOut() {
  if (!outOfMatch()) return;
  net.partyHold = false; net.ready = !net.ready; netSend(true); updateReadyOut();
}
let readyAt = 0;
export function updateReadyOut() {
  readyAt = performance.now() + 250;
  const current = readyTick();
  if (!outOfMatch()) return;
  const practice = soloBots(net, game) === 0;
  setText('overSolo', practice ? 'Practice alone' : 'Play solo');
  const msg = practice && !current.canSolo
    ? current.go ? 'Practice in ' + current.left + '…' : 'No opponents. Add bots in the lobby.'
    : readyMessage(current, net.ready, false);
  const action = readyAction(net.ready);
  for (const id of ['deathSolo', 'overSolo']) $(id).hidden = !current.canSolo;
  for (const id of ['deathReady', 'specReadyMsg', 'overReady']) setText(id, msg);
  for (const id of ['deathAgain', 'specReady', 'againBtn']) {
    const b = $(id);
    if (b.textContent !== action) b.textContent = action;
    b.classList.toggle('ghost', net.ready);
  }
  const hint = 'or press Enter to ' + action.toLowerCase();
  if ($('deathKeys').textContent !== hint) $('deathKeys').textContent = hint;
}
export function readyOutFrame() { if (outOfMatch() && performance.now() > readyAt) updateReadyOut(); }

// ---------- invite links ----------
// A link ending in #room=<code> opens the game in online mode with that room filled in.
// cleanRoom supplies a default for internal callers. Never guess a room from user input.
function validCode(value) { return typeof value === 'string' && /^[a-z0-9_-]{1,20}$/.test(value); }
function roomFromLink(link) {
  let url;
  try { url = new URL(link); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const room = new URLSearchParams(url.hash.slice(1)).get('room') ?? url.searchParams.get('room');
  return validCode(room?.toLowerCase() || '') ? room.toLowerCase() : null;
}
export function readRoom(input, allowLink = false) {
  const raw = input.value.trim(), code = raw.toLowerCase();
  if (validCode(code)) return code;
  const room = allowLink && roomFromLink(raw);
  if (room) return room;
  input.setCustomValidity('Use 1–20 letters, numbers, underscores or dashes' + (allowLink ? ', or paste an invite link.' : '.'));
  input.reportValidity();
  return null;
}
export function inviteLink(code) { return location.origin + location.pathname + '#room=' + cleanRoom(code); }
export async function copyInvite(code) {
  const link = inviteLink(code);
  try { await navigator.clipboard.writeText(link); return true; } catch (e) { prompt('Copy this link and send it to your friends', link); return false; } // clipboard blocked: copy it by hand
}
export function applyInvite() {
  const code = roomFromLink(location.href); if (!code) return;
  settings.mode = 'online'; settings.room = code; saveSettings();
  startGame(true);
}

// the wiring: game.js calls this once its own state is set up
export function initMenu() {
  if (settings.mode !== 'online') settings.mode = 'bots';
  initFront();
  $('lobbyBtn').addEventListener('click', () => { if (mode === 'online') { net.ready = false; enterLobby(); } });
  // browsers only start audio after a user gesture
  addEventListener('pointerdown', initAudio, { once: true });
  addEventListener('keydown', initAudio, { once: true });
  for (const id of ['deathSolo', 'overSolo']) $(id).addEventListener('click', confirmSolo);
  $('againBtn').addEventListener('click', () => (mode === 'online' ? toggleReadyOut() : playAgain())); // online: ready for the next one, right here
  $('deathAgain').addEventListener('click', () => (mode === 'online' ? toggleReadyOut() : playAgain()));
  $('deathMenu').addEventListener('click', () => (mode === 'online' ? deathToLobby(false) : toMenu()));
  $('menuBtn').addEventListener('click', toMenu);
  $('quitBtn').addEventListener('click', toMenu);
  $('pArmBtn').addEventListener('click', () => openFront('guns'));
  $('pSetBtn').addEventListener('click', () => openFront('set', 'Controls'));
  $('pCtrlBtn').addEventListener('click', () => openFront('set', 'Key bindings'));
  $('pInviteBtn').addEventListener('click', async () => {
    if (!await copyInvite(settings.room)) return;
    $('pInviteBtn').textContent = 'Link copied'; setTimeout(() => { $('pInviteBtn').textContent = 'Copy invite link'; }, 2000);
  });
  addEventListener('hashchange', () => { if (state === 'menu') applyInvite(); });
  $('resumeBtn').addEventListener('click', () => { if (plWorks === false || (!player.alive && mode !== 'online')) setState('playing'); else requestLock(); }); // dead: keep the mouse free for Play again
}
