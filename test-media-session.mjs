import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';

let dir, server;
export async function openMedia(page) {
  let origin = process.env.VIDEO_TEST_URL,
    username = process.env.VIDEO_TEST_USER,
    password = process.env.VIDEO_TEST_PASSWORD;
  if (!origin) {
    dir = await mkdtemp(join(tmpdir(), 'gxtt-media-'));
    process.env.PARISH_DATA_DIR = dir;
    process.env.LOCAL_PREVIEW = '1';
    const { handleRequest } = await import('./server.mjs');
    server = http.createServer(handleRequest).listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
    username = 'media';
    password = randomUUID();
  } else {
    assert(
      username && password,
      'Set VIDEO_TEST_USER and VIDEO_TEST_PASSWORD for an existing media test account.',
    );
    origin = new URL(origin).origin;
  }
  const api = async (data) => {
    const response = await page.request.post(origin + '/api/parish', { headers: { origin }, data });
    assert.equal(response.status(), 200);
    return response.json();
  };
  if (server) {
    const { user } = await api({ op: 'setup', name: 'Board', username: 'board', password: randomUUID() });
    await api({ op: 'addUser', actor: user.id, team: 'media', name: 'Media', username, password });
    await api({ op: 'logout', actor: user.id });
  }
  assert.equal((await api({ op: 'login', username, password })).user.team, 'media');
  await page.goto(origin);
  await page.locator('#mediaTools').waitFor({ state: 'visible' });
}
export async function closeMedia() {
  if (server)
    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  if (dir) await rm(dir, { recursive: true, force: true });
}
