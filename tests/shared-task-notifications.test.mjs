import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { startDirectory } from './directory-fixture.mjs';
import webPush from '../parish-push/vendor/web-push.cjs';

test('Shared assignments reach each active inbox and opted-in device once', async (t) => {
  const pushes = [];
  t.mock.method(webPush, 'sendNotification', async (sub, payload) => {
    pushes.push({ endpoint: sub.endpoint, notice: JSON.parse(payload) });
  });
  const { api } = await startDirectory(t);
  const { parishFile, store } = await import('../parish-records.mjs');
  const { dispatchReminders, due } = await import('../parish-push/index.mjs');
  const stored = () => JSON.parse(readFileSync(parishFile, 'utf8')).items;
  const owner = {}, coordinator = {}, helper = {}, webOnly = {}, pending = {}, disabled = {};
  for (const [username, account] of Object.entries({ owner, coordinator, helper, webOnly, pending, disabled })) {
    await api(account, {
      op: account === owner ? 'setup' : 'register', name: username, username, password: randomUUID(),
    });
    if (account !== owner && account !== pending)
      await api(owner, { op: 'grantAccount', id: account.id, grant: 'member', previous: 'pending', version: 1 });
  }
  await api(owner, { op: 'saveUser', id: disabled.id, version: 1, disabled: true });
  const phone = (n) => ({
    endpoint: 'https://web.push.apple.com/test-' + n,
    keys: { p256dh: Buffer.alloc(65, n).toString('base64url'), auth: Buffer.alloc(16, n).toString('base64url') },
  });
  for (const [n, account] of [[1, owner], [2, coordinator], [3, coordinator], [4, helper]])
    await api(account, { op: 'subscribe', subscription: phone(n) });
  const item = {
    kind: 'task', title: 'Chuẩn bị sinh hoạt', everyone: true, pinned: false, date: '', status: 'todo',
    teams: [], assignees: [coordinator.id],
  };
  const { items: [created] } = await api(owner, { op: 'create', item });
  const taskId = created.id;
  const inbox = async (account) => (await api(account)).notifications.filter((n) => n.taskId === taskId);
  assert.deepEqual(created.assignees, [coordinator.id]);
  assert.ok(!('assignedAt' in created));
  const [saved] = stored();
  assert.deepEqual(Object.keys(saved.assignedAt).sort(), [owner, coordinator, helper, webOnly].map((a) => a.id).sort());
  for (const account of [owner, coordinator, helper, webOnly]) {
    const { notifications, pushAudience } = await api(account);
    assert.equal(notifications.length, 1);
    const [notice] = notifications;
    assert.equal(notice.taskId, taskId);
    assert.ok(notice.title.includes(item.title));
    assert.match(notice.body, /toàn giới trẻ/);
    const copies = pushes.filter((p) => p.notice.audience === pushAudience);
    assert.equal(copies.length, account === coordinator ? 2 : account === webOnly ? 0 : 1);
    for (const { notice: push } of copies) {
      assert.equal(push.id, notice.id);
      assert.equal(push.taskId, taskId);
      assert.ok(!('recipient' in push));
    }
  }
  assert.equal((await api(pending)).notifications, undefined);
  assert.equal((await api({})).notifications, undefined);
  assert.deepEqual(pushes.map((p) => p.endpoint).sort(), [1, 2, 3, 4].map((n) => phone(n).endpoint));

  const edit = async (changes) => {
    const { items: [task] } = await api(owner);
    await api(owner, { op: 'update', id: task.id, version: task.version, item: { ...task, ...changes } });
  };
  await edit({ pinned: true, note: 'Ghi chú' });
  await edit({ pinned: false, status: 'doing', title: 'Cập nhật' });
  await dispatchReminders(stored());
  assert.equal(pushes.length, 4);
  assert.equal((await inbox(webOnly)).length, 1);
  assert.match((await inbox(webOnly))[0].title, /Cập nhật/);
  assert.deepEqual(stored()[0].assignedAt, saved.assignedAt);

  const dated = { ...saved, date: '2035-05-20' };
  for (const days of [6, 3, 0]) {
    const morning = Date.parse('2035-05-20T06:00:00+07:00') - days * 86400000;
    const events = due([dated], morning);
    assert.equal(events.length, 4);
    assert.ok(events.every((e) => e.days === days && e.taskId === taskId));
  }
  await edit({ everyone: false, teams: ['media'] });
  assert.equal((await inbox(helper)).length, 0);
  assert.equal((await inbox(coordinator)).length, 1);
  await edit({ everyone: true, assignees: [] });
  assert.equal(pushes.length, 8);
  assert.equal((await inbox(helper)).length, 1);
  await edit({ status: 'done' });
  assert.equal((await inbox(helper)).length, 0);
  assert.equal(pushes.length, 8);
  await edit({ status: 'todo' });
  assert.equal(pushes.length, 12);
  assert.equal((await inbox(helper)).length, 1);

  await t.test('Editing an existing shared task after upgrade does not broadcast it retroactively', async () => {
    const state = JSON.parse(readFileSync(parishFile, 'utf8'));
    state.items[0].assignedAt = {};
    store(parishFile, state);
    await edit({ pinned: true });
    assert.equal(pushes.length, 12);
    assert.equal((await inbox(helper)).length, 0);
  });

  await t.test('Multiple batches of devices receive one push each, including after a repeated scheduler pass', async () => {
    for (let n = 5; n <= 13; n++) await api(helper, { op: 'subscribe', subscription: phone(n) });
    pushes.length = 0;
    const { items: [next] } = await api(owner, { op: 'create', item: { ...item, assignees: [] } });
    await dispatchReminders(stored());
    assert.equal(pushes.length, 13);
    assert.equal(new Set(pushes.map((p) => p.endpoint)).size, 13);
    assert.ok(pushes.every((p) => p.notice.taskId === next.id));
    assert.equal((await api(helper)).notifications.length, 1);
  });
});
