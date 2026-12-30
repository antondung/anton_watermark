import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

test('Delayed pushes hide the previous account’s message and links on a shared device', async () => {
  const handlers = {};
  let audience, shown;
  runInNewContext(readFileSync(new URL('../webapp/sw.js', import.meta.url), 'utf8'), {
    self: {
      addEventListener(name, handler) { handlers[name] = handler; },
      registration: { showNotification(title, options) { shown = { title, ...options }; } },
    },
    caches: {
      async match(key, options) {
        assert.equal(key, '/push-audience');
        assert.equal(options.cacheName, 'gxtt-cache-policy-v1');
        return audience && new Response(audience);
      },
    },
  });
  const notice = { audience: 'reader', title: 'Private assignment', body: 'Private schedule', massId: 'private-id' };
  for (audience of [undefined, 'reader', 'off', 'another-person']) {
    let done;
    handlers.push({ data: { json: () => notice }, waitUntil(promise) { done = promise; } });
    await done;
    if (!audience || audience === 'reader') assert.equal(shown.data.massId, notice.massId);
    else assert.doesNotMatch(JSON.stringify(shown), /private assignment|private schedule|private-id/i);
  }
});

test('Push pauses per device and only a verified owner with the same subscription can resume', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'gxtt-push-'));
  process.env.LOCAL_PREVIEW = '1';
  process.env.PARISH_DATA_DIR = folder;
  const { handleRequest } = await import('../server.mjs');
  const { dispatchReminders } = await import('../parish-push/index.mjs');
  const server = createServer(handleRequest).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
    rmSync(folder, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const account = (username) => ({ username, name: username, password: randomUUID() });
  const owner = account('owner'), reader = account('reader'), pending = account('pending');
  async function api(who, op, extra = {}, status = 200) {
    const response = await fetch(origin + '/api/parish', {
      headers: { Origin: origin, 'Content-Type': 'application/json', cookie: who.cookie || '' },
      method: op ? 'POST' : 'GET',
      body: op ? JSON.stringify({ op, actor: who.id, ...extra }) : undefined,
    });
    const result = await response.json();
    assert.equal(response.status, status, result.error || op);
    if (response.headers.has('set-cookie')) who.cookie = response.headers.get('set-cookie').split(';')[0];
    if (result.user) who.id = result.user.id;
    return result;
  }
  const login = (user) => api(user, 'login', { username: user.username, password: user.password });
  await api(owner, 'setup', owner);
  await api(reader, 'register', reader);
  await api(pending, 'register', pending);
  await api(owner, 'grantAccount', { id: reader.id, version: 1, previous: 'pending', grant: 'member' });
  const device = (n) => ({
    endpoint: 'https://web.push.apple.com/test-' + n,
    keys: { p256dh: Buffer.alloc(65, n).toString('base64url'), auth: Buffer.alloc(16, n).toString('base64url') },
  });
  const phone = device(1), tablet = device(2);
  const count = async () => (await api(owner)).accounts.find((a) => a.id === reader.id).pushDevices;
  const send = async (id) => {
    const delivered = [];
    const at = Date.now() + 1000;
    const alert = { id, postId: id, at, recipient: reader.id, title: 'Test', body: 'Test' };
    await dispatchReminders([], at, async (sub) => delivered.push(sub.endpoint), [alert]);
    return delivered.sort();
  };
  for (const subscription of [phone, tablet]) await api(reader, 'subscribe', { subscription });
  assert.deepEqual(await send('initial'), [phone.endpoint, tablet.endpoint]);
  await api(reader, 'logout', { endpoint: phone.endpoint });
  assert.equal(await count(), 1);
  assert.deepEqual(await send('paused'), [tablet.endpoint]);
  assert.ok(!readFileSync(join(folder, 'trial-reminders.json'), 'utf8').includes(phone.endpoint));
  await api(reader, 'resumePush', { subscription: phone }, 401);
  await api(pending, 'resumePush', { subscription: phone }, 403);
  assert.deepEqual((await api(owner, 'resumePush', { subscription: phone })).pushKeys, []);
  assert.deepEqual((await login(reader)).pausedPushKeys, [phone.keys.p256dh]);
  const wrong = { ...phone, keys: { ...phone.keys, auth: tablet.keys.auth } };
  await api(reader, 'resumePush', { subscription: wrong });
  await api(reader, 'resumePush', { subscription: device(3) });
  assert.equal(await count(), 1);
  const resume = () => api(reader, 'resumePush', { subscription: phone });
  assert.deepEqual((await resume()).pausedPushKeys, []);
  await resume();
  assert.equal(await count(), 2);
  assert.deepEqual(await send('resumed'), [phone.endpoint, tablet.endpoint]);
  await api(reader, 'logout', { pushKey: phone.keys.p256dh });
  assert.equal(await count(), 1);
  // A second person can opt in and then opt out without erasing the first person's preference.
  await api(owner, 'subscribe', { subscription: phone });
  assert.equal((await api(owner, 'unsubscribe', { endpoint: phone.endpoint })).releaseSubscription, false);
  await login(reader);
  await resume();
  assert.deepEqual(await send('resumed'), []);
  assert.equal((await api(reader, 'unsubscribe', { endpoint: phone.endpoint })).releaseSubscription, true);
  await api(reader, 'logout', { endpoint: phone.endpoint });
  assert.deepEqual((await login(reader)).pausedPushKeys, []);
  assert.deepEqual((await resume()).pushKeys, [tablet.keys.p256dh]);
  await api(reader, 'logout', { endpoint: tablet.endpoint });
  await api(owner, 'saveUser', { id: reader.id, version: 1, disabled: true });
  await api(owner, 'saveUser', { id: reader.id, version: 2, disabled: false });
  assert.deepEqual((await login(reader)).pausedPushKeys, []);
});
