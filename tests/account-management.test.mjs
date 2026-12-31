import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { accountRows, canDeleteAccount } from '../webapp/parish/admin.js';
import { membersPage } from '../webapp/parish/members.js';
import { accountMatcher } from '../webapp/parish/account-matches.js';
import { startDirectory } from './directory-fixture.mjs';

test('account filters combine push registration, profile links, status and Vietnamese name search', () => {
  const accounts = [
    { id: 'a', username: 'one', name: 'Nguyễn An', verified: true, pushDevices: 2 },
    { id: 'b', username: 'two', name: 'Nguyễn An', verified: true, disabled: true },
    { id: 'c', username: 'three', name: 'Nguyễn An', verified: false },
    { id: 'd', username: 'four', name: 'Nguyễn An', verified: true, pushDevices: 1 },
  ];
  const ids = (options) => [...accountRows({
    accounts, directory: [{ accountId: 'a' }, { accountId: 'b' }],
    accountFilter: 'all', profileFilter: 'all', pushFilter: 'all', accountQuery: '', ...options,
  }).matchAll(/data-user="([^"]+)"/g)].map((match) => match[1]).sort();
  assert.deepEqual(ids({ pushFilter: 'enabled' }), ['a', 'd']);
  assert.deepEqual(ids({ profileFilter: 'linked', pushFilter: 'off' }), ['b']);
  assert.deepEqual(ids({ accountFilter: 'locked', profileFilter: 'linked' }), ['b']);
  assert.deepEqual(ids({ accountFilter: 'pending' }), ['c']);
  assert.deepEqual(ids({ accountFilter: 'active', profileFilter: 'unlinked', accountQuery: 'nguyen an' }), ['d']);
  assert.deepEqual(ids({ accountQuery: '@one', profileFilter: 'unlinked' }), []);
  const owner = { primary: true, id: 'owner' };
  assert.equal(canDeleteAccount(owner, accounts[0]), true);
  assert.equal(canDeleteAccount(owner, owner), false);
  assert.equal(canDeleteAccount(owner, { primary: true, id: 'other' }), false);
  assert.equal(canDeleteAccount({ team: 'board' }, accounts[0]), false);
});

test('unlinked profiles are distinct from unlinked logins and shown once across groups to owners only', () => {
  const s = {
    user: { primary: true, team: 'board' }, rosterQuery: '', rosterUnlinked: true,
    directory: [
      { id: 'a', name: 'Hà My', kind: 'music', accountId: '', positions: { media: '', charity: '' } },
      { id: 'b', name: 'Hà My', kind: 'member', accountId: 'locked', positions: {} },
      { id: 'c', name: 'Sơ đồng hành', kind: 'adviser', accountId: '', positions: {} },
    ],
    accounts: [{ id: 'locked', disabled: true }, { id: 'unused', username: 'other', name: 'Hà My' }],
  };
  const html = membersPage(s);
  assert.match(html, /Chưa gắn tài khoản \(2\)/);
  assert.equal(html.match(/data-person="a"/g).length, 1);
  assert.match(html, /data-person="c"/);
  assert.doesNotMatch(html, /data-person="b"|class="member-row"/);
  assert.equal(html.match(/@other/g).length, 1);
  const search = membersPage({ ...s, rosterQuery: 'ha my' });
  assert.match(search, /data-person="a"/);
  assert.doesNotMatch(search, /data-person="c"|class="member-row"/);
  assert.match(search, /@other/);
  for (const team of ['board', 'member'])
    assert.doesNotMatch(membersPage({ ...s, user: { team } }), /roster-filter|link-person|@other/);
});

test('account suggestions rank Vietnamese names, keep duplicate logins distinct and exclude unavailable accounts', () => {
  const person = { id: 'person-a', name: 'Maria Nguyễn Hà My', accountId: '' };
  const accounts = [
    ['short', 'Hà My'], ['exact2', 'Maria Nguyễn Hà My'], ['plain', 'maria nguyen ha my'],
    ['exact1', 'MARIA  NGUYỄN HÀ MY'], ['taken', person.name], ['locked', person.name],
    ['other', 'Maria Nguyễn Hà Vy'], ['single', 'My'],
  ].map(([username, name]) => ({ username, name, id: username, disabled: username === 'locked' }));
  const state = { user: { primary: true }, accounts, directory: [person, { accountId: 'taken' }] };
  const matches = accountMatcher(state);
  assert.deepEqual(matches(person).map((m) => m.account.id), ['exact1', 'exact2', 'plain']);
  assert.deepEqual(matches({ ...person, accountId: 'taken' }), []);
  assert.deepEqual(accountMatcher({ ...state, user: { team: 'board' } })(person), []);
  const similar = (name, target) =>
    accountMatcher({ ...state, accounts: [{ id: 'free', name: target }] })({ name }).length;
  assert.equal(similar('Giuse Lê Thành Đô', 'le thanh do'), 1);
  assert.equal(similar('Maria Nguyễn Hà My (lớn)', 'Hà My'), 1);
  assert.equal(similar('Gioan Baotixita Trần Minh Đức', 'Tran Minh Duc'), 1);
  assert.equal(similar('Teresa Nguyễn Thủy Tiên', 'Nguyễn Lê Thủy Tiên'), 1);
  assert.equal(similar('Nguyễn Tấn Dũng', 'Nguyễn Dũng'), 1);
  assert.equal(similar('Nguyễn Thị Hương', 'Nguyen Thi Huongg'), 1);
  assert.equal(similar('Nguyễn Hoàng Anh', 'Nguyen Hoagn Anh'), 1);
  assert.equal(similar(person.name, 'Maria Nguyễn Hà Vy'), 0);
  assert.equal(similar(person.name, 'My'), 0);
  assert.equal(similar('Trần Văn An', 'Nguyễn Văn An'), 0);
  assert.equal(similar('Nguyễn Ngọc Anh', 'Nguyễn Ngọc Lan'), 0);
});

test('only owners can delete logins, retaining profiles and assignments without granting access to a reused name', async (t) => {
  const { api } = await startDirectory(t);
  const saved = (file) => JSON.parse(readFileSync(join(process.env.PARISH_DATA_DIR, file), 'utf8'));
  const owner = {}, admin = {}, board = {}, reader = {}, second = {}, pending = {};
  const password = randomUUID();
  for (const [session, username] of [[owner, 'founder'], [admin, 'admin'], [board, 'board'], [reader, 'reader'], [pending, 'pending']]) {
    await api(session, { op: session === owner ? 'setup' : 'register', username, name: username, password });
  }
  for (const session of [admin, board])
    await api(owner, { op: 'grantAccount', id: session.id, version: 1, previous: 'pending', grant: 'board' });
  await api(owner, { op: 'setOwner', id: admin.id, username: 'admin', version: 1, enabled: true });
  const { directory: [person] } = await api(owner, {
    op: 'addProfile', profile: { kind: 'music', name: 'Person', positions: { media: '' } },
  });
  const account = (await api(owner)).accounts.find((u) => u.id === reader.id);
  const link = {
    op: 'linkMember', person: person.id, previous: '', version: 1, accountId: reader.id,
    previousAccess: 'member', access: 'board', expectedAccount: account,
  };
  await api(owner, { ...link, expectedAccount: { ...account, verified: true } }, 409);
  await api(owner, { ...link, expectedAccount: { ...account, version: 0 } }, 409);
  await api(board, link, 403);
  await api(owner, link);
  await api(admin, link, 409);
  const extra = (await api(owner, {
    op: 'addProfile', profile: { kind: 'member', name: 'Person', positions: {} },
  })).directory.at(-1);
  await api(admin, { ...link, person: extra.id }, 409);
  assert.equal((await api(owner)).directory.at(-1).accountId, '');
  await api(second, { op: 'login', username: 'reader', password });
  const task = { kind: 'task', status: 'todo', title: 'Test', teams: ['media'], date: '2099-01-02', assignees: [reader.id] };
  await api(owner, { op: 'create', item: task });
  const { revision, items: [mass] } = await api(owner, {
    op: 'create', item: { kind: 'mass', title: 'Mass', date: task.date, songs: Array(6).fill(''), links: { readers: reader.id } },
  });
  const cmd = { op: 'deleteUser', id: reader.id, username: 'reader', version: 1, revision };
  await api({}, cmd, 401);
  for (const actor of [board, reader, pending]) await api(actor, { ...cmd, primary: true }, 403);
  for (const actor of [owner, admin]) {
    await api(actor, { ...cmd, id: owner.id, username: 'founder' }, 403);
    await api(actor, { ...cmd, id: admin.id, username: 'admin' }, 403);
  }
  for (const stale of [{ version: 0 }, { username: 'other' }, { revision: revision - 1 }])
    await api(owner, { ...cmd, ...stale }, 409);
  assert.equal((await api(reader)).user.id, reader.id);
  assert.equal((await api(owner)).directory[0].accountId, reader.id);
  const subscription = (n) => ({
    endpoint: 'https://web.push.apple.com/test-' + n,
    keys: { p256dh: Buffer.alloc(65, n).toString('base64url'), auth: Buffer.alloc(16, n).toString('base64url') },
  });
  await api(reader, { op: 'subscribe', subscription: subscription(1) });
  await api(reader, { op: 'subscribe', subscription: subscription(2) });
  const paused = {};
  await api(paused, { op: 'login', username: 'reader', password });
  await api(paused, { op: 'logout', endpoint: subscription(2).endpoint });
  const view = await api(admin, cmd);
  assert.ok(!view.accounts.some((a) => a.id === reader.id));
  assert.equal(view.directory[0].accountId, '');
  assert.equal(view.directory[0].access, 'member');
  assert.equal(view.directory[0].kind, 'music');
  assert.deepEqual(view.directory[0].positions, { media: '' });
  assert.equal(view.items[0].id, mass.id);
  assert.equal(view.items[0].links.readers, person.id);
  assert.equal(view.items[0].readers, 'Person');
  assert.deepEqual(view.items[1].assignees, [person.id]);
  assert.equal(view.items[1].owner, 'Person');
  for (const session of [reader, second]) assert.equal((await api(session)).user, null);
  assert.ok(!Object.values(saved('trial-sessions.json')).some((row) => row.id === reader.id));
  const { devices, paused: inactive, history } = saved('trial-reminders.json');
  assert.ok(![...devices, ...inactive].some((d) => d.owner === reader.id));
  assert.ok(!history.some((e) => e.recipient === reader.id));
  await api({}, { op: 'login', username: 'reader', password }, 401);
  const replacement = {};
  const { user } = await api(replacement, { op: 'register', username: 'reader', name: 'Person', password });
  assert.notEqual(user.id, reader.id);
  assert.ok(!user.primary && !user.verified && !user.media);
  await api(owner, { ...cmd, revision: view.revision }, 403);
  const locked = await api(owner, { op: 'saveUser', id: board.id, version: 1, disabled: true });
  await api(admin, { ...link, person: extra.id, accountId: board.id }, 400);
  const deleted = await api(owner, { ...cmd, id: board.id, username: 'board', version: 2, revision: locked.revision });
  assert.ok(!deleted.accounts.some((a) => a.id === board.id));
  assert.ok(!saved('trial.json').directGrants[board.id]);
  assert.ok(deleted.accounts.some((a) => a.id === replacement.id));
  assert.ok((await api(admin)).user.primary);
});
