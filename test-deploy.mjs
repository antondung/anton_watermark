// Run from a fresh checkout before installing anything. Only loopback and disposable data are used.
import { mkdtemp, rm, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import assert from 'node:assert/strict';
import webPush from './parish-push/vendor/web-push.cjs';
const vapidDetails = { subject: 'https://example.invalid/', ...webPush.generateVAPIDKeys() };
const mock = {
  endpoint: 'https://fcm.googleapis.com/test-only',
  keys: { p256dh: webPush.generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') },
};
const details = webPush.generateRequestDetails(mock, 'Test', { vapidDetails });
assert(details.body.length > 4 && details.headers.Authorization);
const folder = await mkdtemp(join(tmpdir(), 'parish-start-'));
await copyFile('parish-data/calendar-2027.json', join(folder, 'calendar-2027.json'));
const probe = http.createServer().listen(0, '127.0.0.1');
await once(probe, 'listening');
const port = probe.address().port;
probe.close();
const env = {
  ...process.env,
  NODE_PATH: '',
  PARISH_DATA_DIR: folder,
  LOCAL_PREVIEW: '1',
  VIDEO_AI_KEY: randomUUID(),
  PORT: String(port),
};
const child = spawn(process.execPath, ['server.mjs'], {
  env,
  windowsHide: true,
  stdio: ['ignore', 'ignore', 'inherit'],
});
try {
  const origin = 'http://127.0.0.1:' + port;
  let res;
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw Error('Server stopped during launch');
    try {
      res = await fetch(origin + '/api/parish');
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.equal(res?.status, 200);
  const guest = await res.json();
  assert.equal(guest.items.length, 497);
  assert(!guest.directory && !guest.user);
  assert.equal((await fetch(origin)).status, 200);
  const setup = await fetch(origin + '/api/parish', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'setup', name: 'Local', username: 'local', password: randomUUID() }),
  });
  assert.equal(setup.status, 200);
  assert((await setup.json()).publicKey);
  console.log(
    'Server started, public calendar and authenticated API passed, Web Push request generated offline.',
  );
} finally {
  if (child.exitCode === null) {
    const closed = once(child, 'close');
    child.kill();
    await closed;
  }
  await rm(folder, { recursive: true, force: true });
}
