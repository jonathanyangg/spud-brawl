// Optional integration check. Disposable local PostgreSQL and PostgREST only.
// Docker must have postgres:16-alpine and postgrest/postgrest:v12.2.12 cached.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim();
const uid = randomUUID();
const http = globalThis.fetch;
let db, rest, server;
async function ready(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await sleep(150);
  }
  throw new Error('Local database did not become ready');
}
try {
  // Only the temporary REST listener is published, on a random loopback port.
  // Postgres itself is reachable only inside the shared network namespace.
  db = docker('run', '--pull=never', '--rm', '-d', '-p', '127.0.0.1::3000',
    '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust',
    'postgres:16-alpine', '-c', 'listen_addresses=127.0.0.1');
  await ready(() => {
    try { return docker('exec', db, 'pg_isready', '-h', '127.0.0.1').includes('accepting connections'); }
    catch { return false; }
  });
  const sql = query => docker('exec', db, 'psql', '-U', 'postgres', '-At', '-v', 'ON_ERROR_STOP=1', '-c', query);
  sql(`create role saver nologin;
    create table profiles(id uuid primary key, progress jsonb, coins int default 0, last_spin timestamptz, owned jsonb default '[]');
    grant select, insert, update(progress) on profiles to saver;
    insert into profiles(id) values ('${uid}');`);
  rest = docker('run', '--pull=never', '--rm', '-d', '--network', 'container:' + db,
    '-e', 'PGRST_DB_URI=postgres://postgres@127.0.0.1:5432/postgres',
    '-e', 'PGRST_DB_ANON_ROLE=saver', 'postgrest/postgrest:v12.2.12');
  const port = docker('port', db, '3000/tcp').split(':').at(-1);
  assert.match(port, /^\d+$/);
  const endpoint = 'http://127.0.0.1:' + port;
  await ready(() => http(endpoint + '/profiles?select=id').then(r => r.ok, () => false));

  // Replace Supabase Auth with one synthetic identity. Forward the real API's
  // profile paths, filters, body and return preference to the local database.
  process.env.SUPABASE_URL = 'http://fixture.invalid';
  process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY = randomUUID();
  const { handleApi } = await import('../api.js');
  let pause, patches = 0;
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/auth/v1/user') return Response.json({ id: uid });
    assert.equal(path, '/rest/v1/profiles');
    if (init.method === 'PATCH') {
      patches++;
      if (pause) { const run = pause; pause = null; await run(); }
    }
    const headers = new Headers(init.headers);
    headers.delete('authorization'); headers.delete('apikey');
    return http(endpoint + url.slice(url.indexOf('/profiles')), { ...init, headers });
  };
  server = createServer(handleApi).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const submit = async (progress, guestImport = false) => {
    const r = await http('http://127.0.0.1:' + server.address().port + '/api/progress', {
      method: 'POST', headers: { authorization: 'Bearer ' + randomUUID(), 'content-type': 'application/json' },
      body: JSON.stringify({ progress, guestImport }), signal: AbortSignal.timeout(10000)
    });
    assert.equal(r.status, 200);
    const result = await r.json();
    assert.ok(!('revision' in result.progress));
    return result;
  };
  const read = () => JSON.parse(sql('select progress from profiles'));
  for (const initial of ['null', `'null'`, `'{"xp": 25}'`]) {
    sql('update profiles set progress = ' + initial);
    patches = 0;
    pause = () => submit({ xp: 1100, wk: [10] });
    const stale = await submit({ xp: 100, ev: ['frostfest'] });
    assert.equal(stale.kept, 'cloud');
    assert.equal(patches, 3);
    const row = read();
    assert.equal(row.xp, 1100);
    assert.equal(row.wk[0], 10);
    assert.deepEqual(row.ev, ['frostfest']);
    pause = () => submit({ xp: 2100, wk: [20] });
    await submit({ xp: 3000 });
    assert.equal(patches, 6);
    assert.equal(read().wk[0], 20);
    assert.equal(read().xp, 3000);
    assert.notEqual(read().revision, row.revision);
  }
  // A real burst, without controlling the order of the three PATCHes.
  await Promise.all([submit({ xp: 4100, wk: [30] }), submit({ xp: 5200, wk: [40] }), submit({ xp: 6300, wk: [50] })]);
  const latest = read();
  assert.equal(latest.xp, 6300);
  assert.equal(latest.wk[0], 50);
  assert.deepEqual(latest.ev, ['frostfest']);
  const tied = await submit({ xp: latest.xp, wk: [50], camo: ['woodland'] }, true);
  assert.equal(tied.kept, 'cloud');
  assert.equal(tied.progress.camo[0], 'factory');
  const edited = await submit({ xp: latest.xp, wk: [50], camo: ['woodland'] });
  assert.equal(edited.progress.camo[0], 'woodland');
  console.log('PostgreSQL and PostgREST concurrent saves ok');
} finally {
  globalThis.fetch = http;
  server?.close();
  for (const id of [rest, db]) if (id) docker('stop', '-t', '3', id);
}
