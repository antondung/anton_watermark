import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export async function startDirectory(t) {
  const folder = mkdtempSync(join(tmpdir(), 'gxtt-roster-'));
  process.env.LOCAL_PREVIEW = '1';
  process.env.PARISH_DATA_DIR = folder;
  const { handleRequest } = await import('../server.mjs');
  const server = createServer(handleRequest).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
    rmSync(folder, { recursive: true, force: true });
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function api(session, cmd, status = 200) {
    const response = await fetch(origin + '/api/parish', {
      method: cmd ? 'POST' : 'GET',
      headers: { Origin: origin, 'Content-Type': 'application/json', cookie: session.cookie || '' },
      body: cmd && JSON.stringify({ actor: session.id, ...cmd }),
    });
    const data = await response.json();
    assert.equal(response.status, status, data.error || cmd?.op);
    if (response.headers.has('set-cookie')) session.cookie = response.headers.get('set-cookie').split(';')[0];
    if (data.user) session.id = data.user.id;
    return data;
  }
  return { api, origin };
}
