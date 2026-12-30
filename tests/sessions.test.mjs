import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Use new Node processes with the same private data directory, as in a deployment.
test('Sessions survive restarts, renew on use and remain revocable', { timeout: 45000 }, async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'parish-sessions-'));
  let server, origin;
  async function stop() {
    if (!server || server.exitCode !== null || server.signalCode !== null) return;
    const exit = once(server, 'exit');
    server.kill();
    await exit;
  }
  t.after(async () => {
    await stop();
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
  });
  async function restart(days = 0, preview = false) {
    await stop();
    server = spawn(process.execPath, ['--input-type=module', '-e', `
      import { createServer } from 'node:http';
      import { handleRequest } from './server.mjs';
      const now = Date.now;
      Date.now = () => now() + ${days} * 86400000;
      const app = createServer(handleRequest).listen(0, '127.0.0.1', () => process.send(app.address().port));
    `], {
      cwd: new URL('../', import.meta.url),
      env: { ...process.env, PARISH_DATA_DIR: folder, LOCAL_PREVIEW: preview ? '1' : '0' },
      windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    });
    const [port] = await once(server, 'message');
    origin = 'http://127.0.0.1:' + port;
  }
  const api = async (cookie = '', body, path = '/api/parish', local = false) => {
    const headers = { cookie, 'Content-Type': 'application/json', Origin: origin };
    if (!local) {
      headers['X-Forwarded-Proto'] = 'https';
      headers.Origin = origin.replace('http:', 'https:');
    }
    const response = await fetch(origin + path, {
      headers, method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    });
    assert.equal(response.status, 200);
    const set = response.headers.get('set-cookie') || '';
    return { set, cookie: set.split(';')[0], ...await response.json() };
  };
  const credentials = { username: 'owner', password: randomUUID() };
  await restart();
  await api('', { op: 'setup', name: 'Owner', ...credentials }, '/api/parish', true);
  const first = await api('', { op: 'login', ...credentials });
  const second = await api('', { op: 'login', ...credentials });
  const actor = first.user.id;
  assert.notEqual(first.cookie, second.cookie);
  assert.match(first.set, /^__Host-gxtt_session=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=34560000; Secure$/);
  const saved = readFileSync(join(folder, 'sessions.json'), 'utf8');
  assert.ok(!saved.includes(first.cookie.split('=')[1]) && !saved.includes(credentials.password));
  assert.equal((await api(first.cookie)).set, '');
  await restart(1);
  const renewed = await api(first.cookie);
  assert.equal(renewed.user.id, actor);
  assert.equal(renewed.cookie, first.cookie);
  assert.ok((await api(second.cookie)).user.primary);
  const signedOut = await api(first.cookie, { op: 'logout', actor });
  assert.match(signedOut.set, /Max-Age=0/);
  await restart(2);
  assert.equal((await api(first.cookie)).user, null);
  assert.equal((await api(second.cookie)).user.id, actor);
  const third = await api('', { op: 'login', ...credentials });
  const changed = await api(second.cookie, {
    op: 'password', actor, previous: credentials.password, password: randomUUID(),
  });
  assert.notEqual(changed.cookie, second.cookie);
  await restart(3);
  assert.equal((await api(second.cookie)).user, null);
  assert.equal((await api(third.cookie)).user, null);
  assert.equal((await api(changed.cookie)).user.id, actor);
  const account = await api('', { op: 'register', username: 'reader', name: 'Reader', password: randomUUID() });
  await api(changed.cookie, { op: 'saveUser', actor, id: account.user.id, version: 1, disabled: true });
  await api(changed.cookie, { op: 'saveUser', actor, id: account.user.id, version: 2, disabled: false });
  await restart(402);
  assert.equal((await api(account.cookie)).user, null);
  assert.equal((await api(changed.cookie, null, '/api/parish/album')).cookie, changed.cookie);
  await restart(790);
  assert.equal((await api(changed.cookie)).user.id, actor);
  await restart(790, true);
  const previewCookie = changed.cookie.replace('__Host-gxtt_session', 'gxtt_preview');
  assert.equal((await api(previewCookie, null, '/api/parish', true)).user, null);
  await restart(1191);
  assert.equal((await api(changed.cookie)).user, null);
});
