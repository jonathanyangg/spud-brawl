// Supabase handles credentials and issues the same session for every provider.

const proofKey = flow => 'spudbrawl-' + flow + '-pkce';
// Email opens a new tab. Google returns in the tab that started sign-in.
const proofStore = flow => flow === 'reset' ? localStorage : sessionStorage;
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const byId = id => document.getElementById(id);
const post = data => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), signal: AbortSignal.timeout(20000) });

async function proof(flow) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  proofStore(flow).setItem(proofKey(flow), JSON.stringify({ verifier, time: Date.now() }));
  return { code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 's256' };
}

async function authorizeGoogle(origin) {
  const url = new URL('/auth/v1/authorize', origin);
  url.search = new URLSearchParams({
    provider: 'google', redirect_to: location.origin + location.pathname + '?auth=google',
    ...await proof('google'),
  });
  location.assign(url);
}

export async function finishRedirect(authFetch) {
  const url = new URL(location.href);
  const flow = url.searchParams.get('auth');
  if (flow !== 'google' && flow !== 'reset') return null;
  const code = url.searchParams.get('code');
  for (const k of ['auth','code','error','error_code','error_description']) url.searchParams.delete(k);
  url.hash = '';
  history.replaceState(history.state, '', url);
  const store = proofStore(flow), key = proofKey(flow);
  const saved = JSON.parse(store.getItem(key) || 'null');
  const limit = flow === 'reset' ? 60 : 10;
  if (!code || !saved?.verifier || Date.now() - saved.time > limit * 60 * 1000) throw new Error('Link expired or canceled.');
  const r = await authFetch('/auth/v1/token?grant_type=pkce', post({ auth_code: code, code_verifier: saved.verifier }));
  if (!r.ok) throw new Error('Code exchange failed.');
  store.removeItem(key);
  return { flow, tokens: await r.json() };
}

const validPassword = password => Array.from(password).length >= 10 && new TextEncoder().encode(password).length <= 72 && /\S/.test(password);
const passwordTip = 'Use at least 10 characters and at most 72 bytes.';
const redirect = (query = '') => encodeURIComponent(location.origin + location.pathname + query);
const slowDown = 'Too many attempts. Please wait before trying again.';
async function failed(response, fallback) {
  if (response.status === 429) return slowDown;
  const { error_code } = await response.json().catch(() => ({}));
  switch (error_code) {
    case 'email_not_confirmed': return 'Open the confirmation link in your email before signing in.';
    case 'weak_password': return 'Choose a stronger password. ' + passwordTip;
    case 'email_address_not_authorized': return 'This test server can only send email to project team members.';
    case 'over_email_send_rate_limit': return slowDown;
    default: return fallback;
  }
}

export function mountLogin(origin, authFetch, accept, say) {
  const form = byId('acctLogin'), address = byId('acctEmail'), secret = byId('acctPassword');
  const google = byId('acctGoogle'), submit = byId('acctSubmit'), toggle = byId('acctSwitch');
  let signup = false, pending = false;
  // Only offer Google when the project's OAuth provider is ready.
  if (crypto.subtle) authFetch('/auth/v1/settings', { signal: AbortSignal.timeout(10000) })
    .then(r => r.ok && r.json()).then(s => { google.hidden = !s?.external?.google; }).catch(() => {});
  google.addEventListener('click', () => {
    if (pending) return;
    secret.value = '';
    authorizeGoogle(origin).catch(() => say('Google needs this tab to allow session storage. Try signing in again.'));
  });
  function show(create) {
    signup = create;
    byId('acctTitle').textContent = signup ? 'Create an account to save your progress.' : 'Sign in to sync progress, coins and skins.';
    submit.textContent = signup ? 'Create account' : 'Sign in';
    toggle.textContent = signup ? 'Back to sign in' : 'Create account';
    secret.autocomplete = signup ? 'new-password' : 'current-password';
    secret.placeholder = signup ? '10+ characters' : 'Password';
  }
  show(false);
  toggle.addEventListener('click', () => { show(!signup); say(''); address.focus(); });
  async function request(kind) {
    if (pending || !address.reportValidity()) return;
    const email = address.value.trim(), password = secret.value;
    if (kind === 'signup' && !validPassword(password)) { say(passwordTip); secret.focus(); return; }
    pending = true;
    const controls = [submit, toggle, google, byId('acctSend'), byId('acctForgot')];
    controls.forEach(el => el.disabled = true);
    try {
      if (kind === 'otp' || kind === 'recover') {
        say('Sending…');
        const body = kind === 'otp' ? { email, create_user: true } : { email, ...await proof('reset') };
        const target = redirect(kind === 'recover' ? '?auth=reset' : '');
        const r = await authFetch('/auth/v1/' + kind + '?redirect_to=' + target, post(body));
        say(r.ok ? (kind === 'otp' ? 'Check ' + email + ' for a sign-in link.' : 'If you have an account, open the reset link from your email in this browser.')
          : await failed(r, 'Could not send the link. Check the address and try again.'));
        return;
      }
      say(signup ? 'Creating account…' : 'Signing in…');
      const path = signup ? '/auth/v1/signup?redirect_to=' + redirect() : '/auth/v1/token?grant_type=password';
      const r = await authFetch(path, post({email, password}));
      if (!r.ok) {
        say(await failed(r, signup ? 'Could not create the account. Try signing in or resetting your password.' : 'Could not sign in. Check your email and password.'));
        return;
      }
      const data = await r.json();
      secret.value = '';
      if (signup && !data.access_token) {
        say('Check your inbox to confirm your email. If you already have an account, sign in or reset your password.');
        show(false);
        return;
      }
      show(false);
      say('');
      await accept(data);
      address.value = '';
    } catch {
      say('Could not load your account. Please try again.');
    } finally {
      controls.forEach(el => el.disabled = false);
      pending = false;
    }
  }
  form.addEventListener('submit', event => { event.preventDefault(); request(signup ? 'signup' : 'login'); });
  byId('acctSend').addEventListener('click', () => request('otp'));
  byId('acctForgot').addEventListener('click', () => request('recover'));
}

export function mountReset(authFetch, token, close, say) {
  const form = byId('acctReset'), input = byId('acctNewPassword'), submit = form.querySelector('button[type=submit]');
  byId('acctCancelReset').addEventListener('click', () => { input.value = ''; close(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || form.hidden) return;
    if (!validPassword(input.value)) { say(passwordTip); return; }
    submit.disabled = true;
    try {
      const access = await token();
      if (!access) { say('Request a new reset link.'); return; }
      const r = await authFetch('/auth/v1/user', {
        method: 'PUT', headers: { authorization: 'Bearer ' + access },
        body: JSON.stringify({password: input.value}), signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) { say(await failed(r, 'Could not change your password. Try a new reset link.')); return; }
      input.value = '';
      close();
      say('Password updated.');
    } catch { say('Could not reach the sign-in server. Please try again.'); }
    finally { submit.disabled = false; }
  });
}
