import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('Directory visibility, profile-only edits and owner-only push counts', async (t) => {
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
  const owner = {}, board = {}, member = {};
  for (const [session, username] of [[owner, 'owner'], [board, 'editor'], [member, 'reader']]) {
    await api(session, { op: session === owner ? 'setup' : 'register', username, name: username, password: randomUUID() });
  }
  const profile = { name: 'A', kind: 'music', positions: { liturgy: 'Phụng vụ' }, note: 'Private note' };
  const [person] = (await api(owner, { op: 'addProfile', profile })).directory;
  for (const session of [{}, member]) {
    const view = await api(session);
    assert.ok(!view.directory && !view.accounts);
  }
  await api(owner, { op: 'grantAccount', id: member.id, version: 1, previous: 'pending', grant: 'member' });
  await api(owner, {
    op: 'linkMember', person: person.id, version: person.version, accountId: board.id,
    previous: '', previousAccess: 'member', access: 'board',
  });
  const view = await api(member);
  assert.deepEqual(view.directory, [{ name: 'A', kind: 'music', positions: profile.positions, note: '' }]);
  assert.ok(!view.accounts);
  for (const op of ['addProfile', 'removeProfile', 'updateProfile', 'linkMember', 'grantAccount'])
    await api(member, { op, profile, person: person.id }, 403);

  const editor = await api(board);
  assert.ok(!editor.accounts && editor.directory[0].linked && !editor.directory[0].accountId);
  assert.equal(editor.user.media, false);
  const edit = {
    op: 'updateProfile', person: person.id, version: editor.directory[0].version,
    profile: { ...profile, name: 'B', positions: { ...profile.positions, media: '' } },
  };
  await api(board, { ...edit, accountId: member.id }, 403);
  await api(board, { ...edit, access: 'board' }, 403);
  await api(board, { op: 'linkMember', person: person.id }, 403);
  await api(board, { op: 'grantAccount', id: member.id }, 403);
  const updated = await api(board, edit);
  assert.equal(updated.user.media, false);
  assert.equal(updated.user.name, 'B');
  assert.equal((await api(owner)).directory[0].accountId, board.id);
  await api(board, edit, 409);
  const adviser = (await api(board, {
    op: 'addProfile', profile: { name: 'C', kind: 'adviser', positions: {} },
  })).directory.find((p) => p.kind === 'adviser');
  await api(board, { op: 'removeProfile', person: adviser.id, version: adviser.version });
  assert.equal((await api(member)).directory.length, 1);

  const count = async () => (await api(owner)).accounts.find((u) => u.id === member.id).pushDevices;
  assert.equal(await count(), 0);
  const endpoints = ['https://web.push.apple.com/trial', 'https://fcm.googleapis.com/trial'];
  for (const endpoint of endpoints) {
    await api(member, { op: 'subscribe', subscription: {
      endpoint, keys: { p256dh: Buffer.alloc(65, 1).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') },
    } });
  }
  assert.equal(await count(), 2);
  assert.ok(!JSON.stringify(await api(owner)).includes(endpoints[0]));
  assert.ok(!JSON.stringify(await api(board)).includes('pushDevices'));
  await api(member, { op: 'unsubscribe', endpoint: endpoints[0] });
  assert.equal(await count(), 1);
  await api(member, { op: 'logout', endpoint: endpoints[1] });
  assert.equal(await count(), 0);
});
