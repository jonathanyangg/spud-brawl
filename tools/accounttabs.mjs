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
  async function panel(key) {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.name));
    await page.goto(root);
    await page.evaluate(async ({ key, guest }) => {
      if (!localStorage.getItem('spudbrawl-progress')) localStorage.setItem('spudbrawl-progress', JSON.stringify(guest));
      if (key) history.replaceState(null, '', '#' + new URLSearchParams({ access_token: key, refresh_token: key, expires_in: 3600 }));
      document.querySelector('#front').hidden = document.querySelector('#profile').hidden = false;
      const { initAccount, progressSaved } = await import('/account.js');
      window.p = (await import('/device-progress.js')).readGuest();
      window.save = () => progressSaved(p);
      await initAccount(p, { onProgress: save, name: () => 'Player' });
    }, { key, guest });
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
  assert.deepEqual(errors, []);
  console.log('Shared tabs, account recovery, backup widths and storage denial ok');
} finally { await browser.close(); }
