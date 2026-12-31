// Accounts on the client: email magic-link sign-in (Supabase Auth over fetch), coin balance, the free daily spin,
// coin packs (Stripe Checkout) and cloud save. All of it stays hidden unless GET /api/config says accounts are on.
// The client only asks: the server decides rewards, prices and balances (api.js).
import { COPIES, localCopy, preserveLocal, readGuest, saveGuest, retryGuest, discardGuestRetry, guestSaveState,
  persist, saveAccount, canRetry, acknowledge, signInSave } from './device-progress.js';
import * as P from './progress.js';
import { SPIN, SPIN_TOTAL, spinLabel } from './economy.js';
import { BOARDS } from './boards.js';

const $ = id => document.getElementById(id);
const AUTH_KEY = 'spudbrawl-auth';
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cfg = null, session = null, me = null, prog = null, hooks = {}, pushT = 0, wheelRot = 0, spinning = false;
// the Gunsmith and Operator screens read this to show prices and Buy buttons
export const trackOwner = () => me?.id;
export const shop = { get on() { return !!me; }, get spin() { return !!me?.spinReady; }, get coins() { return me ? me.coins : 0; }, buy };

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const fmtCoins = n => `${Number(n).toLocaleString()} coins`;
function say(t) { $('acctMsg').textContent = t || ''; }

// ---------- session (Supabase Auth REST) ----------
function loadSession() { try { const s = JSON.parse(localStorage.getItem(AUTH_KEY)); if (s?.access_token && s.refresh_token) return s; } catch (e) {} return null; }
function saveSession(s) { session = s; try { if (s) localStorage.setItem(AUTH_KEY, JSON.stringify(s)); else localStorage.removeItem(AUTH_KEY); } catch (e) {} }
const authFetch = (path, init = {}) => fetch(cfg.supabaseUrl + path, { ...init, headers: { apikey: cfg.supabaseAnonKey, 'content-type': 'application/json', ...init.headers } });
// one refresh at a time: Supabase rotates the refresh token on every use
let refreshing = null, accountEpoch = 0;
const refresh = () => (refreshing ||= doRefresh().finally(() => { refreshing = null; }));
async function doRefresh() {
  if (!session) return false;
  const current = session;
  try {
    const r = await authFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) });
    if (session !== current) return false;
    if (r.ok) { const s = await r.json(); if (session !== current) return false; saveSession({ login: current.login, access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Date.now() / 1000 + (s.expires_in || 3600) }); return true; }
    if (r.status >= 400 && r.status < 500) signedOut('Your session ended. Sign in again.'); // refresh token revoked or used up
  } catch (e) {}
  return false;
}
async function token() {
  if (session && session.expires_at - 60 < Date.now() / 1000) await refresh();
  return session?.access_token;
}
// call our own /api with the access token; one retry after a refresh if the token was stale
async function api(path, body, retried) {
  const epoch = accountEpoch;
  const checkAccount = () => { if (epoch !== accountEpoch) throw new Error('Account changed'); };
  const t = await token();
  checkAccount();
  if (!t) throw new Error('Sign in first');
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  checkAccount();
  if (r.status === 401 && !retried && await refresh()) {
    checkAccount();
    return api(path, body, true);
  }
  const out = await r.json().catch(() => ({}));
  checkAccount();
  if (r.status === 401) signedOut('Your session ended. Sign in again.');
  if (!r.ok) throw Object.assign(new Error(out.error || 'Something went wrong, try again'), { status: r.status, data: out });
  return out;
}
// the magic link comes back as #access_token=...&refresh_token=... (or #error_description=...)
function takeRedirect() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('access_token') && !h.has('error_description')) return false;
  history.replaceState(null, '', location.pathname + location.search); // keep tokens out of the address bar and history
  if (h.get('access_token') && h.get('refresh_token')) {
    accountEpoch++;
    saveSession({ login: crypto.getRandomValues(new Uint32Array(4)).join('-'), access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_at: +h.get('expires_at') || Date.now() / 1000 + (+h.get('expires_in') || 3600) });
  } else say(`Sign-in link failed: ${h.get('error_description')}. Send a new one.`);
  return true;
}
function takeCheckout() {
  const q = new URLSearchParams(location.search), c = q.get('checkout'); if (!c) return null;
  q.delete('checkout'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash);
  return c;
}

// ---------- sign in / out ----------
async function sendLink() {
  const email = $('acctEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say('Type your email address.'); $('acctEmail').focus(); return; }
  $('acctSend').disabled = true; say('Sending…');
  try {
    const back = encodeURIComponent(location.origin + location.pathname);
    const r = await authFetch(`/auth/v1/otp?redirect_to=${back}`, { method: 'POST', body: JSON.stringify({ email, create_user: true }) });
    if (r.ok) say(`Check ${email} for a sign-in link. Open it in this browser.`);
    else if (r.status === 429) say('Too many emails. Wait a minute, then try again.');
    else say('Could not send the link. Check the address and try again.');
  } catch (e) { say('Could not reach the sign-in server. Try again.'); }
  $('acctSend').disabled = false;
}
async function signOut() {
  const t = session?.access_token;
  if (pushT) push(true);
  signedOut('Signed out. Your guest save is active.');
  if (t) authFetch('/auth/v1/logout', { method: 'POST', headers: { authorization: `Bearer ${t}` } }).catch(() => {});
}
let installing = false;
function install(p) {
  installing = true;
  try { Object.assign(prog, p); hooks.onProgress(); }
  finally { installing = false; }
}
function signedOut(msg, otherTab = false) {
  const had = !!me || !!session;
  clearTimeout(pushT); pushT = 0;
  retryOnline = false;
  accountEpoch++;
  if (otherTab) session = null;
  else saveSession(null);
  const restore = !!me;
  me = null;
  if (restore) install(readGuest());
  else retryGuest();
  if (had) { render(); if (msg) say(msg); }
}

// A guest can play without account services. Keep recovery available on
// the results card and menus even when the sign-in panel is disabled.
const guestMessages = {
  memory: 'Unsaved. Don’t reload or close this page.',
  tab: 'Saved only in this tab. Keep it open.',
  backup: 'Saved separately. Reload for the other run.'
};
export function showGuestSave() {
  const state = me ? 'device' : guestSaveState();
  for (const box of document.querySelectorAll('.guestSave')) {
    if (box.dataset.save === state) continue;
    box.dataset.save = state;
    box.hidden = state === 'device';
    box.replaceChildren();
    if (box.hidden) continue;
    const status = el('span', '', guestMessages[state]);
    status.setAttribute('role', 'status');
    box.append(status);
    if (state === 'backup') continue;
    const button = el('button', '', 'Retry save');
    button.type = 'button';
    button.onclick = () => {
      retryGuestSave();
      if (box.dataset.save === state) status.textContent = state === 'memory'
        ? 'Still unsaved. Free storage and keep this page open.'
        : 'Saved in this tab only. Free storage and retry.';
    };
    box.append(button);
  }
}
function retryGuestSave() {
  const before = guestSaveState();
  retryGuest();
  showGuestSave();
  if (before !== 'backup' && guestSaveState() === 'backup') renderCopies();
}

// ---------- profile and cloud save ----------
// A lower-XP save can contain independent weapon milestones. Keep those
// locally, with no account inventory, instead of adding totals across devices.
function renderCopies() {
  const list = $('localCopies');
  list.replaceChildren();
  list.hidden = true;
  if (session || me || guestSaveState() === 'backup') return;
  try {
    const copies = JSON.parse(localStorage.getItem(COPIES) || '[]');
    const active = JSON.stringify(localCopy(prog));
    for (const [index, raw] of copies.entries()) {
      const copy = localCopy(raw);
      if (JSON.stringify(copy) === active) continue;
      const kills = copy.wk.reduce((sum, n) => sum + n, 0);
      const button = el('button', 'btn', `Local #${index + 1} · ${copy.xp} XP · ${kills} kills`);
      button.type = 'button';
      button.onclick = () => {
        if (me || session) return;
        try { preserveLocal(prog); }
        catch { say('Could not back up your current save. Free some browser storage first.'); return; }
        if (!persist(copy, null)) { say('Could not load this save. Free some browser storage first.'); return; }
        discardGuestRetry();
        install(localCopy(copy)); render();
        say('Local save loaded. Your previous save is available here too.');
      };
      list.append(button);
      list.hidden = false;
    }
  } catch { say('Could not read local backups.'); }
}
async function loadMe() {
  const epoch = accountEpoch;
  // A login response can arrive after the player has started a guest run.
  // Fetch a fresh profile after returning to the menu, even after a POST.
  const resume = async wait => {
    await wait;
    if (session && epoch === accountEpoch) return loadMe();
  };
  const before = hooks.waitForMenu?.();
  if (before) return resume(before);
  retryGuestSave();
  const profile = await api('/api/me');
  if (!session || epoch !== accountEpoch) return;
  if (!profile.id) throw new Error('Reload to update account support.');
  for (let attempt = 0; ; attempt++) {
    if (epoch !== accountEpoch) return;
    const waiting = hooks.waitForMenu?.();
    if (waiting) return resume(waiting);
    const snapshot = JSON.stringify(prog);
    const { upload, accepted, guestImport } = signInSave(prog, profile);
    let r;
    try {
      r = accepted ? { progress: accepted, kept: 'cloud' } :
        await api('/api/progress', { progress: upload, guestImport });
    } catch (e) {
      if (e.status !== 409 || attempt >= 2) throw e;
      await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
      continue;
    }
    if (!session || epoch !== accountEpoch) return;
    const playing = hooks.waitForMenu?.();
    if (playing) return resume(playing);
    if (snapshot !== JSON.stringify(prog)) {
      if (attempt >= 2) throw new Error('Local progress changed. Reload after the match to sync.');
      continue;
    }
    const cloud = P.loadProgress(JSON.stringify(r.progress), profile.owned);
    const next = r.kept === 'capped' ? P.restoreCapped(upload, cloud, profile.owned) : cloud;
    // install() shares nested loadout arrays with the game. Keep an
    // independent baseline for detecting equal-XP edits after a reload.
    profile.progress = P.loadProgress(JSON.stringify(cloud), profile.owned);
    if (r.kept === 'capped') {
      const stored = saveAccount(next, profile);
      if (stored === 'memory') say(memoryWarning);
      if (stored === 'tab') say(tabWarning);
    } else if (upload) acknowledge(profile, JSON.stringify(upload));
    me = profile;
    install(next); render();
    if (r.kept === 'cloud') say('Cloud save loaded. Sign out to return to your guest save.');
    return;
  }
}
let retryOnline = false;
const tabWarning = 'Saved in this tab only. Keep it open until cloud sync finishes.';
const offlineWarning = 'Cloud save unavailable. Keep this tab open until progress syncs.';
const memoryWarning = 'Could not save locally. Keep this tab open until cloud sync finishes.';
// Keep the guest slot untouched while installing a profile or signing out.
export function progressSaved(p) {
  if (installing) return;
  if (!me) {
    const before = guestSaveState();
    saveGuest(p);
    if (guestSaveState() !== before) {
      showGuestSave();
      if (guestSaveState() === 'backup') renderCopies();
    }
    return;
  }
  const result = saveAccount(p, me);
  retryOnline = false;
  if (result === 'newer') {
    clearTimeout(pushT); pushT = 0;
    say('Another tab has more progress. Reload to sync it.');
    return;
  }
  if (result === 'tab') say(tabWarning);
  if (result === 'memory') say(memoryWarning);
  clearTimeout(pushT); pushT = setTimeout(push, 4000);
}
function push(keepalive = false, retry = true) {
  clearTimeout(pushT); pushT = 0;
  if (!me || !session) return;
  const current = me, snapshot = JSON.stringify(prog);
  if (!keepalive) {
    api('/api/progress', { progress: JSON.parse(snapshot) }).then(r => {
      if (r.kept === 'yours') {
        acknowledge(current, snapshot);
        if (current !== me || snapshot !== JSON.stringify(prog)) return;
        current.progress = r.progress;
        retryOnline = false;
        if ([tabWarning, memoryWarning, offlineWarning].includes($('acctMsg').textContent)) say('Progress synced.');
      }
    }).catch(e => {
      if (current !== me || pushT || snapshot !== JSON.stringify(prog)) return;
      if (!e.status || e.status >= 500) {
        retryOnline = true;
        say(offlineWarning);
        return;
      }
      if (e.status !== 409) return;
      if (retry) pushT = setTimeout(() => push(false, false), 2000);
      else say('Another device is saving. Keep this tab open to retry.');
    });
    return;
  }
  // Closing the page or signing out. Leave the pending snapshot if the reply never arrives.
  fetch('/api/progress', { method: 'POST', keepalive: true, headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' }, body: JSON.stringify({ progress: prog }) })
    .then(r => r.ok ? r.json() : null)
    .then(r => { if (r?.kept === 'yours') acknowledge(current, snapshot); })
    .catch(() => {});
}

// ---------- shop ----------
async function buy(item) {
  try {
    const r = await api('/api/buy', { item });
    me.coins = r.coins; me.owned = r.owned; P.setOwned(prog, r.owned); render();
    return { ok: true };
  } catch (e) { return { error: e.message }; }
}
async function checkout(pack, btn) {
  btn.disabled = true; $('coinMsg').textContent = 'Opening checkout…';
  try { const r = await api('/api/checkout', { pack }); location.assign(r.url); }
  catch (e) { $('coinMsg').textContent = e.message; btn.disabled = false; }
}

// ---------- UI ----------
function render() {
  showGuestSave();
  renderCopies();
  $('acctOut').hidden = !!me; $('acctIn').hidden = !me; hooks.changed?.();
  if (!me) return;
  $('acctName').textContent = hooks.name() || 'Soldier';
  $('acctEmailOut').textContent = me.email;
  $('acctCoins').textContent = fmtCoins(me.coins);
  $('coinBtn').hidden = !cfg.payments;
  tick();
}
function untilText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function tick() {
  if (!me) return;
  const left = me.spinReady ? 0 : me.nextSpin - Date.now();
  if (left <= 0) me.spinReady = true;
  $('spinBtn').textContent = me.spinReady ? 'Free spin' : `Spin in ${untilText(left)}`;
  $('spinBtn').classList.toggle('ready', me.spinReady);
  if (!spinning) {
    $('spinGo').disabled = !me.spinReady;
    $('spinWhen').textContent = me.spinReady ? 'Your free spin is ready.' : `Next free spin in ${untilText(left)}`;
  }
}

function buildWheel() {
  const n = SPIN.length, step = 360 / n, wheel = $('wheel');
  const cols = ['#ffc83d', '#e5432d', '#8cc63f', '#f09a3e', '#5aa6e8', '#b05cd6', '#f6d26b', '#3f9b4c'];
  wheel.style.background = `conic-gradient(${SPIN.map((s, i) => `${cols[i % cols.length]} ${i * step}deg ${(i + 1) * step}deg`).join(',')})`;
  SPIN.forEach((s, i) => {
    const lab = el('span', 'wlab', s.item ? P.LOOKS[s.item].name : String(s.coins));
    lab.style.transform = `rotate(${(i + 0.5) * step}deg)`; // a spoke from the hub, text at the rim
    wheel.append(lab);
  });
  // spins are free, but the odds are still published
  const odds = $('spinOdds');
  for (const s of SPIN) odds.append(el('li', null, `${spinLabel(s)}${s.item ? ' (exclusive look)' : ''}: ${Math.round(1000 * s.w / SPIN_TOTAL) / 10}%`));
}
function openSpin() { $('spinMsg').textContent = ''; tick(); $('spinOv').hidden = false; ($('spinGo').disabled ? $('spinDone') : $('spinGo')).focus(); }
function closeSpin() { if (spinning) return; $('spinOv').hidden = true; $('spinBtn').focus(); }
async function doSpin() {
  if (spinning || !me?.spinReady) return;
  spinning = true; $('spinGo').disabled = true; $('spinMsg').textContent = ''; $('spinWhen').textContent = 'Spinning…';
  let r;
  try { r = await api('/api/spin', {}); }
  catch (e) {
    spinning = false; $('spinMsg').textContent = e.message;
    if (e.data?.nextSpin) { me.spinReady = false; me.nextSpin = e.data.nextSpin; }
    tick(); return;
  }
  const step = 360 / SPIN.length, center = (r.reward.seg + 0.5) * step;
  const jitter = (Math.random() - 0.5) * step * 0.6; // land somewhere inside the segment, not dead center
  wheelRot += 5 * 360 + ((((-center - jitter - wheelRot) % 360) + 360) % 360);
  const wheel = $('wheel');
  wheel.style.transition = reduceMotion ? 'none' : 'transform 4s cubic-bezier(.15,.7,.2,1)';
  wheel.style.transform = `rotate(${wheelRot}deg)`;
  setTimeout(() => {
    spinning = false;
    me.coins = r.coins; me.owned = r.owned; me.spinReady = r.spinReady; me.nextSpin = r.nextSpin;
    P.setOwned(prog, r.owned); hooks.onProgress();
    const w = r.reward;
    $('spinMsg').textContent = w.item ? `You won the ${P.LOOKS[w.item].name} ${P.PREMIUM[w.item].kind}! ${P.PREMIUM[w.item].kind === 'camo' ? 'Put it on a gun in the Gunsmith.' : 'Wear it from the Operator screen.'}`
      : w.dupe ? `You already own that look, so here are ${fmtCoins(w.coins)}.` : `You won ${fmtCoins(w.coins)}!`;
    render(); $('spinDone').focus();
  }, reduceMotion ? 50 : 4100);
}
function openCoins() {
  const list = $('coinPacks'); list.textContent = ''; $('coinMsg').textContent = '';
  for (const p of cfg.packs) {
    const b = el('button', 'btn ghost pack'); b.type = 'button';
    b.append(el('b', null, fmtCoins(p.coins)), el('span', null, `$${(p.cents / 100).toFixed(2)}`));
    b.addEventListener('click', () => checkout(p.id, b));
    list.append(b);
  }
  $('coinTest').hidden = !cfg.testMode;
  $('coinOv').hidden = false; list.querySelector('button')?.focus();
}
function closeCoins() { $('coinOv').hidden = true; $('coinBtn').focus(); }

// ---------- leaderboards ----------
// anyone can look; signed in, your runs go up (your best stays) and your row is marked
export const boards = { get on() { return !!cfg?.accounts; }, get signedIn() { return !!me; } };
// when a run starts: the server's token for it, or null (signed out, accounts off, or it failed: the run plays, it just won't post)
export async function startRun(board) {
  if (!me) return null;
  try { return (await api('/api/run', { board })).run || null; } catch (e) { return null; }
}
// after an Aim Trainer or Zombies run, with its token: { best, bestExtra, rank, newBest }, or null when signed out or it failed
export async function postScore(board, score, extra, name, run) {
  if (!me || !run) return null;
  try { return await api('/api/score', { board, score, extra, name, run }); } catch (e) { return null; }
}
let lbBoard = 'aim', lbReq = 0;
async function showBoard(board) {
  lbBoard = board; const req = ++lbReq, B = BOARDS[board];
  for (const b of $('lbTabs').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === board));
  $('lbHow').textContent = board === 'aim' ? 'Most hits in 60 seconds; accuracy breaks ties.' : 'Highest wave reached; kills break ties.';
  const list = $('lbList'); list.textContent = ''; $('lbMine').textContent = 'Loading…';
  let out;
  try {
    const t = me ? await token() : null;
    const r = await fetch(`/api/leaderboard?board=${board}`, { headers: t ? { authorization: `Bearer ${t}` } : {} });
    out = await r.json(); if (!r.ok) throw new Error(out.error);
  } catch (e) { if (req === lbReq) $('lbMine').textContent = 'Could not load the leaderboard. Try again in a moment.'; return; }
  if (req !== lbReq) return; // switched tabs meanwhile
  out.top.forEach((r, i) => {
    const li = el('li', r.me ? 'me' : null);
    const sc = el('span', null, B.score(r.score)); sc.append(el('small', null, B.extra(r.extra)));
    li.append(el('i', null, `${i + 1}.`), el('b', null, r.name), sc); list.append(li);
  });
  if (!out.top.length) list.append(el('li', 'empty', 'No scores yet. Be the first.'));
  $('lbMine').textContent = !me ? `Sign in to put your ${B.name} runs on the board.`
    : !out.mine ? `You have no ${B.name} score yet. Play a run while signed in.`
    : `Your best: ${B.score(out.mine.score)}, ${B.extra(out.mine.extra)}${out.mine.rank ? ` (#${out.mine.rank})` : ''}.`;
}
function openBoards() { $('lbOv').hidden = false; showBoard(lbBoard); $('lbDone').focus(); }
function closeBoards() { $('lbOv').hidden = true; $('lbBtn').focus(); }

// After a paid checkout the webhook credits coins a moment later: poll a few times.
async function awaitCoins(before) {
  for (let i = 0; i < 8 && me; i++) {
    await new Promise(r => setTimeout(r, 2000));
    try { const m = await api('/api/me'); me.coins = m.coins; render(); if (m.coins > before) { say(`Payment received: you now have ${fmtCoins(m.coins)}.`); return; } } catch (e) {}
  }
  say('Payment received. Your coins can take a minute to show up; reload the page if they have not.');
}

// onProgress: prog changed under the game (cloud save, owned looks); name: the current callsign
export async function initAccount(p, h) {
  prog = p; hooks = h;
  showGuestSave();
  addEventListener('pagehide', retryGuestSave);
  document.addEventListener('visibilitychange', retryGuestSave);
  try { const r = await fetch('/api/config'); cfg = r.ok ? await r.json() : null; } catch (e) { cfg = null; }
  if (!cfg?.accounts) {
    $('profile').append($('localCopies'), $('acctMsg'));
    renderCopies();
    if (prog.owned.length) { P.setOwned(prog, []); hooks.onProgress(); } // no accounts on this server: no shop looks
    return;
  }
  $('acct').hidden = false;
  $('acctSend').addEventListener('click', sendLink);
  $('acctEmail').addEventListener('keydown', e => { if (e.key === 'Enter') sendLink(); });
  $('acctOutBtn').addEventListener('click', signOut);
  $('nameIn').addEventListener('input', render); // the panel shows your callsign
  $('spinBtn').addEventListener('click', openSpin);
  $('spinGo').addEventListener('click', doSpin);
  $('spinDone').addEventListener('click', closeSpin);
  $('coinBtn').addEventListener('click', openCoins);
  $('coinDone').addEventListener('click', closeCoins);
  $('lbBtn').addEventListener('click', openBoards);
  $('lbDone').addEventListener('click', closeBoards);
  for (const b of $('lbTabs').querySelectorAll('button')) b.addEventListener('click', () => showBoard(b.dataset.v));
  document.addEventListener('keydown', e => {
    if (e.code !== 'Escape') return;
    if (!$('spinOv').hidden) { e.preventDefault(); closeSpin(); } else if (!$('coinOv').hidden) { e.preventDefault(); closeCoins(); }
    else if (!$('lbOv').hidden) { e.preventDefault(); closeBoards(); }
  });
  addEventListener('storage', e => {
    if (!session || (e.key !== AUTH_KEY && e.key !== null)) return;
    const latest = loadSession();
    if (latest?.login && latest.login === session.login) { session = latest; return; }
    signedOut('Account changed in another tab. Reload to sign in here.', true);
  });
  addEventListener('online', async () => {
    if (!retryOnline || !me || pushT) return;
    retryOnline = false;
    const current = me, snapshot = JSON.stringify(prog);
    try {
      const fresh = await api('/api/me');
      if (current !== me || pushT || snapshot !== JSON.stringify(prog)) return;
      if (canRetry(prog, current, fresh)) push();
      else say('Another save is available. Reload to sync it.');
    } catch { if (me === current && !pushT) retryOnline = true; }
  });
  addEventListener('pagehide', () => { if (pushT) push(true); }); // don't lose the last few seconds of XP
  // a magic link opened in this same tab only changes the hash
  addEventListener('hashchange', () => { if (!me && takeRedirect() && session) loadMe().catch(e => say(`Could not load your account: ${e.message}`)); });
  buildWheel();
  setInterval(tick, 1000);
  takeRedirect();
  const paid = takeCheckout();
  session = session || loadSession();
  if (!session) { if (prog.owned.length) { P.setOwned(prog, []); hooks.onProgress(); } render(); return; }
  try {
    await loadMe();
    if (me && paid === 'success') { say('Payment received. Adding your coins…'); awaitCoins(me.coins); }
    else if (paid === 'cancel') say('Checkout cancelled. You were not charged.');
  } catch (e) { if (session) say(`Could not load your account: ${e.message}`); render(); }
}
