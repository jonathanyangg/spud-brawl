import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}

test('the profile handles email confirmation, sign-in, reset and Google redirect', {skip: !chromium}, async t => {
  const server = spawn(process.execPath, ['server.js'], { env: { PORT: '0' } });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data');
  const site = String(line).match(/http:\/\/localhost:\d+/)[0];
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1024, height: 650 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (/Shader Error|VALIDATE_STATUS|WebGLProgram:/.test(msg.text())) errors.push(msg.text().slice(0,1000)); });
  const email = 'sample@example.com', password = 'example-password-1';
  const tokens = { access_token: 'example', refresh_token: 'refresh', expires_in: 3600, provider_token: 'not-for-storage' };
  let challenge, reset, signup, grant, provider = true, exchanges = 0;
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/config') return route.fulfill({ json: { accounts: true, supabaseUrl: site, supabaseAnonKey: 'public' } });
    if (url.pathname === '/api/me') return route.fulfill({ json: {email, coins: 500, owned: [], spinReady: true} });
    if (url.pathname === '/api/progress') return route.fulfill({ json: route.request().postDataJSON() });
    return route.fulfill({ json: {} });
  });
  await page.route('**/auth/v1/**', route => {
    const req = route.request(), url = new URL(req.url()), q = url.searchParams;
    const data = req.postData() && req.postDataJSON();
    switch (url.pathname.slice('/auth/v1/'.length)) {
      case 'settings': return route.fulfill({ json: {external: { google: provider }} });
      case 'signup':
        if (data.email === 'outside@example.com') return route.fulfill({status:403,json:{error_code:'email_address_not_authorized'}});
        signup = [data,q.get('redirect_to')];
        return route.fulfill({json:{id:'unconfirmed'}});
      case 'recover': reset = [data.email, q.get('redirect_to'), data.code_challenge]; return route.fulfill({json:{}});
      case 'user': reset = [req.method(),req.headers().authorization,data.password]; return route.fulfill({json:{}});
      case 'authorize':
        challenge = [q.get('provider'),q.get('code_challenge_method'),q.get('code_challenge')];
        return route.fulfill({ status:302, headers:{location:q.get('redirect_to')+'&code=sample'} });
      case 'token':
        if (q.get('grant_type') === 'pkce') {
          exchanges++;
          grant = [data.auth_code, createHash('sha256').update(data.code_verifier).digest('base64url')];
          return route.fulfill({json:tokens});
        }
        if (q.get('grant_type') === 'password' && data.email === email && data.password === password) return route.fulfill({json:tokens});
        return route.fulfill({status:400,json:{}});
      default: return route.fulfill({json:{}});
    }
  });
  await page.goto(site);
  await page.click('#purse');
  await page.waitForSelector('#acctGoogle');
  await page.waitForFunction(async () => {
    const { ST } = await import('/stage.js');
    return [...ST.men.values()].some(m => m.mesh.userData.model?.lod === 0);
  });
  if (process.env.AUTH_SHOT) {
    await page.evaluate(async () => { for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame); });
    await page.screenshot({path:process.env.AUTH_SHOT});
  }
  await page.click('#acctSwitch');
  await page.fill('#acctEmail', email);
  await page.fill('#acctPassword','short');
  await page.click('#acctSubmit');
  assert.match(await page.textContent('#acctMsg'), /at least 10/);
  assert.equal(signup, undefined);
  await page.fill('#acctEmail','outside@example.com');
  await page.fill('#acctPassword',password);
  await page.press('#acctPassword','Enter');
  await page.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('team members'));
  await page.fill('#acctEmail',email);
  await page.press('#acctPassword','Enter');
  await page.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('confirm'));
  assert.deepEqual(signup,[{email,password},site+'/']);
  assert.equal(await page.isVisible('#acctIn'),false);
  await page.evaluate(() => { location.hash = 'type=signup&access_token=example&refresh_token=refresh'; });
  await page.waitForSelector('#acctIn');
  assert.equal(page.url(),site+'/');
  await page.click('#acctOutBtn');
  await page.fill('#acctEmail',email);
  await page.fill('#acctPassword','incorrect-password');
  await page.click('#acctSubmit');
  await page.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('Check your email'));
  await page.fill('#acctPassword',password);
  await page.click('#acctSubmit');
  await page.waitForSelector('#acctIn');
  assert.equal(await page.textContent('#acctCoins'),'500 coins');
  assert.equal(await page.inputValue('#acctPassword'),'');
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('example-password-1')), false);
  await page.click('#acctOutBtn');
  await page.fill('#acctEmail',email);
  await page.click('#acctForgot');
  await page.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('reset link'));
  assert.deepEqual(reset.slice(0,2),[email,site+'/?auth=reset']);
  await page.evaluate(() => { location.hash = 'type=recovery&access_token=example&refresh_token=refresh'; });
  await page.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('new reset link'));
  assert.equal(await page.isVisible('#acctReset'),false);
  await page.goto(reset[1]+'&code=recovery-code');
  await page.waitForSelector('#acctReset');
  assert.deepEqual(grant, ['recovery-code',reset[2]]);
  assert.equal(await page.evaluate(() => localStorage.getItem('spudbrawl-reset-pkce')),null);
  await page.fill('#acctNewPassword','new-example-password');
  await page.click('#acctReset [type=submit]');
  await page.waitForFunction(() => document.querySelector('#acctMsg').textContent.includes('updated'));
  assert.deepEqual(reset,['PUT','Bearer example','new-example-password']);
  assert.equal(page.url(),site+'/');
  await page.click('#acctOutBtn');
  await page.click('#acctGoogle');
  await page.waitForFunction(() => !!localStorage.getItem('spudbrawl-auth'));
  assert.deepEqual(challenge,['google','s256',grant[1]]);
  assert.equal(grant[0],'sample');
  assert.equal(page.url(),site+'/');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('spudbrawl-auth')).provider_token),undefined);
  await page.click('#me');
  await page.click('#acctOutBtn');
  provider = false;
  await page.setViewportSize({width:390,height:844});
  await page.goto(site+'/?auth=google&code=unrequested');
  await page.waitForSelector('#acctOut');
  assert.equal(exchanges,2);
  assert.equal(await page.isVisible('#acctGoogle'),false);
  assert.match(await page.textContent('#acctMsg'), /failed/);
  await page.click('#acctSwitch');
  const form = await page.locator('#acctLogin').boundingBox();
  assert(form.x >= 0 && form.x + form.width <= 390);
  const list = page.locator('.profileList');
  assert.equal(await list.evaluate(e => e.scrollWidth <= e.clientWidth), true);
  const submit = await page.locator('#acctSubmit').boundingBox();
  const flip = await page.locator('#acctSwitch').boundingBox();
  assert(submit.y + submit.height <= flip.y || submit.x + submit.width <= flip.x);
  if (process.env.AUTH_MOBILE_SHOT) await page.screenshot({path:process.env.AUTH_MOBILE_SHOT});
  assert.deepEqual(errors,[]);
});
