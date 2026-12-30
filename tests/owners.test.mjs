import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startDirectory } from './directory-fixture.mjs';

test('Only the founder can grant or revoke full administration, by account ID', async (t) => {
  const { api, origin } = await startDirectory(t);
  const founder = {}, first = {}, second = {}, regular = {};
  for (const [session, username] of [[founder, 'original'], [first, 'one'], [second, 'two'], [regular, 'three']]) {
    const { user } = await api(session, {
      op: session === founder ? 'setup' : 'register', username, name: 'Same name',
      password: randomUUID(), primary: true, founder: true, team: 'board', ownerGrants: {},
    });
    assert.equal(user.founder, session === founder);
    assert.equal(user.primary, session === founder);
  }
  const { directory: [person] } = await api(founder, {
    op: 'addProfile', profile: { name: 'Profile', kind: 'member', positions: { media: '' } },
  });
  await api(founder, {
    op: 'linkMember', person: person.id, version: person.version, accountId: first.id,
    previous: '', previousAccess: 'member', access: 'board',
  });
  await api(founder, { op: 'grantAccount', id: second.id, version: 1, previous: 'pending', grant: 'board' });
  const grant = { op: 'setOwner', id: first.id, username: 'one', version: 1, enabled: true };
  const another = { ...grant, id: second.id, username: 'two' };
  await api(first, { ...grant, founder: true }, 403);
  await api(regular, grant, 403);
  await api(founder, { ...grant, id: regular.id, username: 'three' }, 403);
  await api(founder, { ...grant, id: founder.id, username: 'original', enabled: false }, 403);
  await api(founder, { ...grant, username: 'two' }, 409);
  await api(founder, { ...grant, version: 0 }, 409);
  await api(founder, grant);
  await api(founder, grant, 409);
  await api(first, another, 403);
  const response = await api(founder, another);
  assert.deepEqual(response.accounts.filter((a) => a.primary).map((a) => a.id), [founder.id, first.id, second.id]);
  const settings = (session) => fetch(origin + '/api/parish/fanpage/settings', { headers: { cookie: session.cookie } });
  for (const session of [first, second]) {
    const view = await api(session);
    assert.ok(view.user.primary && view.user.media && view.user.verified && !view.user.founder);
    assert.equal(view.user.team, 'board');
    assert.equal(view.accounts.length, 4);
    assert.equal((await settings(session)).status, 200);
    await api(session, { ...grant, enabled: false }, 403);
    for (const id of [founder.id, first.id, second.id])
      await api(session, { op: 'saveUser', id, version: 1, disabled: true }, 403);
  }
  await api(first, { op: 'grantAccount', id: regular.id, version: 1, previous: 'pending', grant: 'member' });
  await api(second, { op: 'saveUser', id: regular.id, version: 1, password: randomUUID() });
  await api(founder, { op: 'saveUser', id: first.id, version: 1, password: randomUUID() }, 403);
  await api(founder, {
    op: 'linkMember', person: person.id, version: response.directory[0].version,
    accountId: regular.id, previous: first.id, previousAccess: 'board', access: 'member',
  });
  const after = (await api(first)).accounts;
  assert.ok(after.find((a) => a.id === first.id).primary);
  assert.ok(!after.find((a) => a.id === regular.id).primary);
  await api(founder, { ...grant, enabled: false });
  assert.ok(!(await api(first)).accounts);
  assert.equal((await settings(first)).status, 403);
  assert.ok((await api(second)).user.primary);
  await api(founder, { ...another, enabled: false });
  const restored = await api(second);
  assert.equal(restored.user.team, 'board');
  assert.ok(!restored.accounts && !restored.user.primary && !restored.user.media);
  await api(founder, { op: 'saveUser', id: second.id, version: 1, disabled: true });
  await api(founder, { ...another, version: 2 }, 403);
  assert.ok((await api(founder)).user.primary);
});
