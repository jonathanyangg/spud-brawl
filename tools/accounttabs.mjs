// Fast browser checks for two account panels in one storage partition.
// Intercept all requests. No game server, WebGL or real auth service needed.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { newProgress } from '../public/progress.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const root = 'http://localhost/';
  const html = (await readFile(new URL('../public/index.html', import.meta.url), 'utf8'))
    .replace('<script type="module" src="game.js"></script>', '');
  const profiles = new Map(), errors = [], uploads = [];
  const createAccount = (xp, uniform) => {
    const key = randomUUID(), owned = uniform === 'olive' ? [] : [uniform];
    profiles.set(key, { id: randomUUID(), email: 'player@example.invalid', owned, coins: 0,
      spinReady: true, progress: { ...newProgress(), xp, uniform, owned } });
    return key;
  };
  const first = createAccount(3500, 'hazard'), second = createAccount(500, 'olive');
  const guest = { ...newProgress(), xp: 200 };
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== new URL(root).origin) return route.abort();
    const path = url.pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: html });
    if (path === '/api/config') return route.fulfill({ json: { accounts: true, supabaseUrl: root.slice(0, -1) } });
    if (path === '/api/me') {
      const identity = profiles.get(req.headers().authorization?.slice(7));
      return identity ? route.fulfill({ json: identity }) : route.fulfill({ status: 401, json: {} });
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (path === '/api/progress') {
      uploads.push(req.postDataJSON().progress.xp);
      return route.fulfill({ json: { kept: 'yours', progress: req.postDataJSON().progress } });
    }
    if (/^\/[\w-]+\.(js|css)$/.test(path) || /^\/ui\/[\w.-]+\.woff2$/.test(path))
      return route.fulfill({ path: new URL('../public' + path, import.meta.url).pathname });
    return route.abort();
  });
  async function panel(key, duringPost = false, existing) {
    const page = existing || await context.newPage();
    page.on('pageerror', e => errors.push(e.name));
    if (duringPost) await page.route('**/api/progress', async route => {
      await page.evaluate(() => {
        window.match = new Promise(resolve => { window.backToMenu = resolve; });
      });
      await route.fallback();
    });
    await page.goto(root);
    await page.evaluate(async ({ key, guest, duringPost }) => {
      if (!localStorage.getItem('spudbrawl-progress')) localStorage.setItem('spudbrawl-progress', JSON.stringify(guest));
      if (key) history.replaceState(null, '', '#' + new URLSearchParams({ access_token: key, refresh_token: key, expires_in: 3600 }));
      document.querySelector('#front').hidden = document.querySelector('#profile').hidden = false;
      const { initAccount, progressSaved } = await import('/account.js');
      window.p = (await import('/device-progress.js')).readGuest();
      window.save = () => progressSaved(p);
      window.loaded = initAccount(p, {
        onProgress: save, name: () => 'Player',
        waitForMenu() {
          if (window.match) window.deferred = true;
          return window.match;
        }
      });
      if (!duringPost) await window.loaded;
    }, { key, guest, duringPost });
    return page;
  }
  const a = await panel(first), b = await panel();
  for (const page of [a, b]) assert.equal(await page.evaluate(() => p.uniform), 'hazard');
  await a.evaluate(() => { p.xp += 300; save(); });
  await b.evaluate(() => { p.xp += 100; save(); });
  const c = await panel(second);
  for (const page of [a, b]) {
    await page.waitForFunction(() => !document.querySelector('#acctOut').hidden);
    assert.deepEqual(await page.evaluate(() => [p.xp, p.uniform, p.owned]), [200, 'olive', []]);
  }
  assert.equal(await c.evaluate(() => p.xp), 500);
  assert.deepEqual(uploads, [], 'old tabs must not post after a different login');
  const d = await panel();
  assert.equal(await d.evaluate(() => p.xp), 500);
  await d.evaluate(() => document.querySelector('#acctOutBtn').click());
  await c.waitForFunction(() => p.xp === 200);
  const e = await panel(first);
  assert.deepEqual(uploads, [3800], 'only the original account resumes its pending run');
  assert.equal(await e.evaluate(() => p.uniform), 'hazard');
  await e.evaluate(() => {
    p.xp += 100;
    save();
    document.querySelector('#acctOutBtn').click();
  });
  await e.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith('spudbrawl-pending-')));
  assert.deepEqual(uploads, [3800, 3900], 'immediate sign-out flushes the last edit');
  const f = await panel();
  await f.evaluate(() => {
    localStorage.setItem('spudbrawl-local-copies', JSON.stringify([{ ...p, xp: 1000 }, { ...p, xp: 1000, matches: 1 }]));
    document.querySelector('#nameIn').dispatchEvent(new Event('input'));
  });
  const buttons = f.locator('#localCopies button');
  assert.equal(new Set(await buttons.allTextContents()).size, 2);
  for (const [width, height] of [[375, 812], [844, 390], [1280, 720]]) {
    await f.setViewportSize({ width, height });
    const box = await buttons.first().boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.y + box.height <= height, 'backup control fits ' + width);
  }
  await f.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await buttons.first().evaluate(button => button.click());
  assert.equal(await f.evaluate(() => p.xp), 200);
  assert.match(await f.textContent('#acctMsg'), /storage/);
  // A temporarily full tab must not overwrite a later save from another tab.
  const g = await panel();
  await g.evaluate(() => {
    window.write = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
    p.xp = 700; p.wk[0] = 12; p.camo[0] = 'woodland'; save();
  });
  await e.evaluate(() => { p.xp = 900; p.wk[1] = 14; save(); });
  await g.waitForFunction(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).xp === 900);
  const recovered = await g.evaluate(() => {
    Storage.prototype.setItem = window.write;
    dispatchEvent(new Event('pagehide'));
    const current = JSON.parse(localStorage.getItem('spudbrawl-progress'));
    const copy = JSON.parse(localStorage.getItem('spudbrawl-local-copies')).find(c => c.xp === 700);
    return [current.xp, current.wk[1], copy?.wk[0], copy?.camo[0], copy?.owned];
  });
  assert.deepEqual(recovered, [900, 14, 12, 'woodland', []]);
  // A sign-out from another tab cancels a login held after its guest upload.
  const delayed = await panel(second, true);
  await delayed.waitForFunction(() => window.deferred);
  await a.evaluate(() => localStorage.removeItem('spudbrawl-auth'));
  await delayed.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('another tab'));
  await delayed.evaluate(async () => {
    window.match = null;
    window.backToMenu();
    await window.loaded;
  });
  assert.deepEqual(await delayed.evaluate(() => [p.xp, document.querySelector('#acctIn').hidden]), [900, true]);
  // Device quota and a dropped cloud write during an account switch.
  const owner = createAccount(4100, 'hazard'), other = createAccount(2300, 'olive');
  const tab = await panel(owner);
  let dropped = 0;
  await tab.route('**/api/progress', route => { dropped++; return route.abort(); });
  const failed = tab.waitForEvent('requestfailed', req => req.url().endsWith('/api/progress'));
  const denyPending = () => tab.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && key.startsWith('spudbrawl-pending-'))
        throw new DOMException('Full', 'QuotaExceededError');
      return write.call(this, key, value);
    };
  });
  await denyPending();
  await tab.evaluate(() => {
    p.xp = 5400; p.wk[0] = 20; p.camo[0] = 'woodland';
    save();
    document.querySelector('#acctOutBtn').click();
  });
  await failed;
  assert.equal(dropped, 1);
  await tab.unroute('**/api/progress');
  const stats = () => tab.evaluate(() => [p.xp, p.wk[0], p.camo[0], p.uniform]);
  assert.deepEqual(await stats(), [900, 0, 'factory', 'olive']);
  const before = uploads.length;
  await panel(other, false, tab);
  assert.deepEqual(await stats(), [2300, 0, 'factory', 'olive']);
  assert.equal(uploads.length, before);
  await panel(owner, false, tab);
  assert.deepEqual(await stats(), [5400, 20, 'woodland', 'hazard'], 'same account recovers the failed save');
  assert.deepEqual(uploads.slice(before), [5400]);
  profiles.get(owner).progress = await tab.evaluate(() => p);
  await panel(owner, false, tab);
  assert.equal(uploads.length, before + 1, 'acknowledged retry is not uploaded again');
  assert.equal(await tab.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-progress')).xp), 900);
  // The same tab can recover without a sign-out or earning another kill.
  await denyPending();
  await tab.route('**/api/progress', route => route.abort(), { times: 1 });
  const offline = tab.waitForEvent('requestfailed', req => req.url().endsWith('/api/progress'));
  await tab.evaluate(() => { p.xp = 5900; p.wk[0]++; save(); });
  await offline;
  await tab.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('Cloud save unavailable'));
  await tab.evaluate(() => dispatchEvent(new Event('online')));
  await tab.waitForFunction(() => document.querySelector('#acctMsg').textContent === 'Progress synced.');
  assert.deepEqual(uploads.slice(before), [5400, 5900]);
  assert.equal(await tab.evaluate(() => Object.keys(sessionStorage).some(k => k.startsWith('spudbrawl-pending-'))), false);
  assert.deepEqual(await stats(), [5900, 21, 'woodland', 'hazard']);
  // A loadout-only edit must survive at identical XP even though the
  // active profile's camo array is mutated in place.
  profiles.get(owner).progress = await tab.evaluate(() => p);
  await panel(owner, false, tab);
  await denyPending();
  await tab.route('**/api/progress', route => route.abort(), { times: 1 });
  const missedEdit = tab.waitForEvent('requestfailed', req => req.url().endsWith('/api/progress'));
  await tab.evaluate(() => {
    p.camo[0] = 'factory';
    save();
    document.querySelector('#acctOutBtn').click();
  });
  await missedEdit;
  await panel(owner, false, tab);
  assert.deepEqual(await stats(), [5900, 21, 'factory', 'hazard']);
  assert.deepEqual(uploads.slice(before), [5400, 5900, 5900]);
  // With neither storage area writable, keep progress in memory and
  // decline to upload a stale equal-XP loadout when the network returns.
  const current = profiles.get(owner);
  current.progress = await tab.evaluate(() => p);
  await panel(owner, false, tab);
  await tab.route('**/api/progress', route => route.abort(), { times: 1 });
  const rejected = tab.waitForEvent('requestfailed', req => req.url().endsWith('/api/progress'));
  await tab.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
    p.camo[0] = 'woodland';
    save();
  });
  assert.match(await tab.textContent('#acctMsg'), /Could not save locally/);
  await rejected;
  await tab.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('Cloud save unavailable'));
  current.progress.uniform = 'olive';
  await tab.evaluate(() => dispatchEvent(new Event('online')));
  await tab.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('Another save'));
  assert.deepEqual(uploads.slice(before), [5400, 5900, 5900]);
  await panel(owner, false, tab);
  assert.deepEqual(await stats(), [5900, 21, 'factory', 'olive']);
  const guestPanel = await context.newPage();
  await guestPanel.route('**/api/config', route => route.fulfill({ json: { accounts: false } }));
  await guestPanel.setViewportSize({ width: 320, height: 568 });
  await panel(null, false, guestPanel);
  assert.equal(await guestPanel.isHidden('#acct'), true);
  const backups = guestPanel.locator('#localCopies button');
  await backups.filter({ hasText: '· 700 XP' }).click({ timeout: 4000 });
  assert.deepEqual(await guestPanel.evaluate(() => [p.xp, p.wk[0], p.camo[0], p.owned]), [700, 12, 'woodland', []]);
  await backups.filter({ hasText: '· 900 XP' }).click({ timeout: 4000 });
  assert.deepEqual(await guestPanel.evaluate(() => [p.xp, p.wk[1]]), [900, 14]);
  assert.deepEqual(errors, []);
  console.log('Shared tabs, account recovery, backup widths and storage denial ok');
} finally { await browser.close(); }
