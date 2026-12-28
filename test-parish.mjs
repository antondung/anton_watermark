import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { move, shiftMonth, filterItem } from './webapp/parish/views.js';
const dir = await mkdtemp(join(tmpdir(), 'gxtt-parish-'));
process.env.PARISH_DATA_DIR = dir;
delete process.env.LOCAL_PREVIEW;
const { deviceSettings, dispatchReminders, due, reminderView } = await import('./parish-push/index.mjs');
const { parishApi } = await import('./parish.mjs');
const server = http.createServer(parishApi).listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  let cookie = '',
    actor;
  const post = (data, headers = {}) =>
    fetch(origin, {
      method: 'POST',
      headers: { origin, cookie, 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ actor, ...data }),
    });
  const account = async () => await (await fetch(origin, { headers: { cookie } })).json();
  const list = async () => (await account()).items;
  const password = randomUUID();
  const login = async (username, op = 'login', pass = password) => {
    cookie = '';
    actor = undefined;
    const res = await post({ op, username, password: pass, name: username, team: 'board' });
    assert.equal(res.status, 200);
    cookie = res.headers.get('set-cookie').split(';')[0];
    assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    const data = await res.json();
    assert(!JSON.stringify(data).includes('digest'));
    actor = data.user.id;
    return data;
  };
  const proxy = { 'X-Forwarded-Proto': 'https', origin: origin.replace('http:', 'https:') };
  assert.equal((await account()).setup, true);
  const initialSignup = { op: 'register', username: 'newmember', name: 'New member', password, team: 'board' };
  assert.equal((await post(initialSignup, proxy)).status, 403);
  assert.equal((await post({ op: 'setup', username: 'setup', password }, proxy)).status, 403);
  assert.equal((await post({ op: 'create' })).status, 401);
  const board = await login('board', 'setup');
  assert.equal(board.user.team, 'board');
  assert.equal((await post(initialSignup)).status, 403);
  assert.equal((await post({ op: 'setup' })).status, 403);
  const admin = cookie;
  const task = {
    title: 'Kiểm tra âm thanh',
    kind: 'task',
    owner: 'Anh',
    teams: ['board', 'media'],
    status: 'todo',
    date: '2028-02-29',
  };
  assert.equal(move(task.date, 1), '2028-03-01');
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  assert(filterItem(task, 'dieu hanh'));
  assert.deepEqual(await list(), []);
  for (const invalid of [
    { teams: [] },
    { teams: ['other'] },
    { date: '2026-02-29' },
    { title: '  ' },
    { status: 'other' },
  ]) {
    assert.equal((await post({ op: 'create', item: { ...task, ...invalid } })).status, 400);
  }
  assert.equal((await post({ op: 'create', item: task }, { origin: 'https://unrelated.invalid' })).status, 403);
  assert.equal((await post({ op: 'create', item: task })).status, 200);
  const [saved] = await list();
  const edit = { op: 'update', id: saved.id, version: saved.version, item: { ...task, status: 'done' } };
  const results = await Promise.all([post(edit), post(edit)]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const mass = {
    title: 'Lễ chiều',
    kind: 'mass',
    date: task.date,
    time: '18:30',
    songs: ['Một', 'Hai', 'Ba', 'Bốn', 'Năm', 'Sáu'],
    service: 'A',
    readers: 'B',
    choir: 'C',
  };
  for (const field of [{ time: '25:00' }, { date: '' }, { songs: [] }])
    assert.equal((await post({ op: 'create', item: { ...mass, ...field } })).status, 400);
  await post({ op: 'create', item: mass });
  await post({ op: 'create', item: { ...mass, time: '19:00' } });
  assert.equal((await list()).length, 3);
  assert.deepEqual((await list())[1].songs, mass.songs);
  assert.equal((await post({ op: 'delete', id: saved.id, version: 2 })).status, 200);
  assert.equal((await list()).length, 2);
  assert.equal((await post({ op: 'clearExamples' })).status, 400);
  for (const team of ['liturgy', 'charity', 'media']) {
    assert.equal((await post({ op: 'addUser', team, name: team, username: team, password })).status, 200);
  }
  assert.equal((await post({ op: 'saveUser', id: actor, disabled: true })).status, 403);
  await post({ op: 'create', item: task });
  await post({ op: 'create', item: { ...task, teams: ['charity'] } });
  const [charityTask, shared] = await list();
  const media = await login('media');
  assert(!media.accounts);
  assert.equal(media.items.length, 4);
  assert.equal((await post({ op: 'addUser', username: 'other' })).status, 403);
  assert.equal((await post({ op: 'create', item: mass })).status, 403);
  assert.equal((await post({ op: 'create', item: task })).status, 403);
  assert.equal(
    (await post({ op: 'update', id: shared.id, version: 1, item: { ...task, teams: ['media'] } })).status,
    403,
  );
  assert.equal((await post({ op: 'delete', id: shared.id, version: 1 })).status, 403);
  assert.equal(
    (await post({ op: 'update', id: shared.id, version: 1, item: { ...task, status: 'doing' } })).status,
    403,
  );
  assert.equal((await post({ op: 'delete', id: charityTask.id, version: 1 })).status, 403);
  assert.equal((await post({ op: 'create', item: { ...task, teams: ['media'] } })).status, 403);
  const mediaCookie = cookie;
  await login('charity');
  assert.equal((await list()).filter((x) => x.kind === 'task').length, 2);
  assert.equal((await post({ op: 'delete', id: charityTask.id, version: 1 })).status, 403);
  await login('liturgy');
  assert.equal(
    (await post({ op: 'create', item: { ...mass, psalm: 'A', reader2: 'B', prayer: 'C', time: '' } })).status,
    403,
  );
  const updated = randomUUID();
  assert.equal((await post({ op: 'password', password: updated, previous: password })).status, 200);
  assert.equal((await account()).user, null);
  assert.equal((await post({ op: 'login', username: 'liturgy', password })).status, 401);
  await login('liturgy', 'login', updated);
  await post({ op: 'logout' });
  assert.equal((await list()).length, 2);
  assert.equal((await account()).user, null);
  assert.equal((await post({ op: 'publish', type: 'post', text: 'test' })).status, 401);
  const member = await login('reader', 'register');
  const readerCookie = cookie;
  assert.equal(member.user.team, 'member');
  assert(!member.accounts && !member.directory);
  cookie = '';
  assert.equal((await post({ ...initialSignup, username: 'READER' })).status, 409);
  assert.equal((await post({ op: 'setup', username: 'other', password }, proxy)).status, 403);
  cookie = readerCookie;
  assert.equal((await post({ op: 'addUser', team: 'board' })).status, 403);
  assert.equal((await post({ op: 'update', id: shared.id, version: 1, item: task })).status, 403);
  const ok = async (data) => {
    const res = await post(data);
    const value = await res.json();
    assert.equal(res.status, 200, value.error);
    return value;
  };
  for (const type of ['proposal', 'complaint']) {
    const response = await ok({ op: 'publish', type, text: 'Board only', author: actor, name: 'forged' });
    assert.deepEqual(response.posts, []);
  }
  const storedFile = join(dir, 'parish.json');
  const state = JSON.parse(await readFile(storedFile, 'utf8'));
  for (const post of state.posts) assert(!('author' in post) && !('name' in post));
  const secret = state.posts[0];
  // Upgrade a legacy entry without exposing the former sender in either channel.
  secret.author = actor;
  secret.name = 'reader';
  secret.replies.push({ author: actor, name: 'reader', text: 'old message', created: 1 });
  await writeFile(storedFile, JSON.stringify(state));
  const general = (await ok({ op: 'publish', type: 'post', text: 'Group' })).posts[0];
  const helper = await login('cantor', 'register');
  const helperCookie = cookie;
  assert.equal(helper.posts.length, 1);
  assert.equal((await post({ op: 'reply', post: secret.id, text: 'test' })).status, 404);
  assert.equal((await post({ op: 'removePost', post: general.id })).status, 403);
  await ok({ op: 'reply', post: general.id, text: 'yes' });
  const as = (c, u) => {
    cookie = c;
    actor = u.user.id;
  };
  as(admin, board);
  assert.equal((await account()).accounts.length, 6);
  const inbox = (await account()).posts.filter((p) => ['proposal', 'complaint'].includes(p.type));
  assert.equal(inbox.length, 2);
  for (const entry of inbox) {
    assert(!JSON.stringify(entry).includes('reader') && !JSON.stringify(entry).includes(member.user.id));
  }
  assert(
    !JSON.stringify(
      JSON.parse(await readFile(storedFile, 'utf8')).posts.filter((p) => p.type === 'complaint'),
    ).includes('reader'),
  );
  await ok({ op: 'reply', post: secret.id, text: 'Reply' });
  const event = { ...mass, date: '2090-10-07', links: { readers: member.user.id }, reader2: 'Another reader' };
  assert.equal((await fetch(origin + '/api/parish/events')).status, 401);
  const client = await fetch(origin + '/api/parish/events', {
    headers: { cookie: readerCookie },
    signal: AbortSignal.timeout(7000),
  });
  assert.equal(client.status, 200);
  const stream = client.body.pipeThrough(new TextDecoderStream()).getReader();
  assert.match((await stream.read()).value, /connected/);
  const one = (await ok({ op: 'create', item: event })).items[0];
  assert.match((await stream.read()).value, /data: refresh/);
  await stream.cancel();
  assert.equal((await account()).notifications.length, 0);
  const two = (
    await ok({ op: 'create', item: { ...event, date: '2090-10-08', links: { psalm: helper.user.id } } })
  ).items[0];
  cookie = '';
  const publicPage = await account();
  assert.deepEqual(publicPage.posts, []);
  assert(
    !publicPage.user &&
      !publicPage.accounts &&
      !publicPage.notifications &&
      !publicPage.items.some((r) => r.links),
  );
  as(readerCookie, member);
  assert(!(await account()).posts.find((p) => p.id === secret.id));
  assert.equal((await post({ op: 'removePost', post: secret.id })).status, 404);
  assert(!publicPage.items.some((item) => item.kind === 'task'));
  assert(publicPage.items.every((item) => !item.readingAt));
  const immediate = (await account()).notifications.filter((n) => n.massId === one.id);
  assert.equal(immediate.length, 1);
  assert.match(immediate[0].title, /phân công đọc sách/);
  assert.match(immediate[0].body, /Bài đọc 1/);
  assert.equal(
    (await post({ op: 'publish', type: 'swap', massId: two.id, field: 'psalm', text: '' })).status,
    403,
  );
  const ask = { op: 'publish', type: 'swap', massId: one.id, field: 'readers', text: '' };
  const swap = (await ok(ask)).posts[0];
  assert.equal((await post(ask)).status, 409);
  assert.equal((await post({ op: 'volunteer', post: swap.id, version: 1 })).status, 403);
  as(helperCookie, helper);
  await ok({ op: 'volunteer', post: swap.id, version: 1, massId: two.id, field: 'psalm' });
  const approve = { op: 'approve', post: swap.id, version: 2 };
  assert.equal((await post(approve)).status, 403);
  as(admin, board);
  assert.equal((await post({ ...approve, version: 1 })).status, 409);
  const after = await ok(approve);
  assert.equal(after.items[0].links.psalm, member.user.id);
  assert.equal(after.items[1].links.readers, helper.user.id);
  assert.equal(after.posts[0].status, 'approved');
  as(helperCookie, helper);
  assert.equal((await account()).notifications.filter((n) => n.massId === one.id).length, 1);
  as(readerCookie, member);
  assert.equal((await account()).notifications.filter((n) => n.massId === one.id).length, 0);
  as(admin, board);
  const change = (await ok({ ...ask, field: 'reader2' })).posts[0];
  as(readerCookie, member);
  await ok({ op: 'volunteer', post: change.id, version: 1 });
  as(admin, board);
  const fixed = await ok({
    op: 'update',
    item: { ...after.items[1], reader2: 'Corrected' },
    version: 2,
    id: one.id,
  });
  assert.equal(fixed.posts[0].status, 'changed');
  assert.equal((await post({ ...approve, post: change.id })).status, 409);

  const assign = { ...task, assignees: [member.user.id, helper.user.id, member.user.id], owner: 'wrong' };
  assert.equal((await post({ op: 'create', item: { ...assign, assignees: ['unknown'] } })).status, 400);
  const taskInfo = (await ok({ op: 'create', item: assign })).items[0];
  assert.equal(taskInfo.owner, 'reader, cantor');
  assert.equal(taskInfo.assignees.length, 2);
  as(readerCookie, member);
  const assigned = await account();
  assert.deepEqual(assigned.items[0].assignees, [member.user.id]);
  assert.equal(assigned.notifications.filter((n) => n.taskId === taskInfo.id).length, 1);
  as(admin, board);
  assert.equal((await account()).notifications.filter((n) => n.taskId === taskInfo.id).length, 0);
  await ok({ op: 'delete', id: taskInfo.id, version: 1 });
  const person = 'person-' + randomUUID(),
    other = 'person-' + randomUUID();
  const roster = [
    { id: person, name: 'Music', kind: 'music', positions: { liturgy: '' }, privateField: 'excluded' },
    { id: other, name: 'Office', kind: 'member', positions: { media: 'Lead', board: 'Deputy' } },
  ];
  const upload = { op: 'importDirectory', rows: roster };
  as(readerCookie, member);
  assert.equal((await post(upload)).status, 403);
  as(admin, board);
  assert.equal((await post({ ...upload, rows: [roster[0], roster[0]] })).status, 400);
  await ok(upload);
  assert.equal((await post(upload)).status, 409);
  assert.equal((await account()).directory.length, 2);
  assert(!JSON.stringify((await account()).directory).includes('excluded'));
  const job = (await ok({ op: 'create', item: { ...task, assignees: [person] } })).items[0];
  const service = (await ok({ op: 'create', item: { ...event, links: { psalm: person, reader2: person } } }))
    .items[0];
  assert.equal(job.owner, 'Music');
  assert.equal(service.psalm, 'Music');
  const link = { op: 'linkMember', person, accountId: member.user.id, previous: '' };
  cookie = '';
  assert(!(await account()).directory);
  as(readerCookie, member);
  assert(!(await account()).directory);
  assert.equal((await post(link)).status, 403);
  assert(!(await account()).notifications.some((n) => n.taskId === job.id));
  as(admin, board);
  const linked = await ok(link);
  assert.equal(linked.items[0].links.psalm, member.user.id);
  assert.deepEqual(linked.items[1].assignees, [member.user.id]);
  assert.equal((await post(link)).status, 409);
  assert.equal((await post({ ...link, person: other })).status, 409);
  as(readerCookie, member);
  assert.equal((await account()).user.team, 'member');
  assert((await account()).notifications.some((n) => n.taskId === job.id));
  assert((await account()).notifications.some((n) => n.massId === service.id && n.body.includes('Bài đọc 2')));
  as(admin, board);
  const detached = await ok({ ...link, accountId: '', previous: member.user.id });
  assert.equal(detached.items[0].links.psalm, person);
  await ok({ op: 'delete', id: service.id, version: 3 });
  await ok({ op: 'delete', id: job.id, version: 3 });
  const sub = {
    endpoint: 'https://fcm.googleapis.com/test-only',
    keys: { p256dh: member.publicKey, auth: Buffer.alloc(16).toString('base64url') },
  };
  assert.equal((await post({ op: 'subscribe', subscription: { ...sub, endpoint: origin } })).status, 400);
  const when = (day, time = '06:00') => Date.parse('2090-10-0' + day + 'T' + time + ':00+07:00');
  const events = [one, { ...one, id: 'empty', readers: '', reader2: '', psalm: '' }];
  assert.equal(due(events, when(1, '05:59')).length, 0);
  assert.equal(due(events, when(2)).length, 0);
  assert.equal(due(events, when(7, '19:00')).length, 0);
  assert.equal(due([{ ...one, time: '05:00' }], when(7, '04:00')).length, 1);
  const delivered = [];
  const send = async (_, event) => delivered.push(event.days);
  deviceSettings(member.user, { op: 'subscribe', subscription: sub });
  const sub2 = { ...sub, endpoint: sub.endpoint + '-second' };
  deviceSettings(helper.user, { op: 'subscribe', subscription: sub2 });
  const unrelated = { ...sub, endpoint: sub.endpoint + '-unrelated' };
  deviceSettings(board.user, { op: 'subscribe', subscription: unrelated });
  let expired = 0;
  const simulate = async (device, e) => {
    if (device.endpoint === sub2.endpoint) {
      expired++;
      throw { statusCode: 410 };
    }
    await send(device, e);
  };
  const combined = {
    ...one,
    prayer: 'reader',
    choir: 'cantor',
    links: { ...one.links, prayer: member.user.id, choir: helper.user.id },
  };
  const assignedNow = { ...one, date: '2090-10-09', readingAt: { readers: when(1, '10:00') } };
  const deliveredNow = [];
  const immediateMock = async (device, m) => deliveredNow.push([device.endpoint, m.days]);
  await dispatchReminders([assignedNow], when(1, '10:00'), immediateMock);
  await dispatchReminders([{ ...assignedNow, note: 'Only note changed' }], when(1, '12:00'), immediateMock);
  assert.deepEqual(deliveredNow, [[sub.endpoint, 'assigned']]);
  for (const day of [3, 6, 9]) await dispatchReminders([assignedNow], when(day), immediateMock);
  assert.deepEqual(
    deliveredNow.map((x) => x[1]),
    ['assigned', 6, 3, 0],
  );
  assert.equal(due([{ ...assignedNow, date: '2090-10-01', time: '09:00' }], when(1, '10:00')).length, 0);
  assert.equal(due([{ ...assignedNow, date: '2090-10-07' }], when(1, '10:00')).length, 1);
  const both = due([combined], when(1));
  assert.equal(both.length, 2);
  assert.match(both.find((e) => e.recipient === member.user.id).body, /Lời nguyện/);
  assert.doesNotMatch(both.find((e) => e.recipient === member.user.id).body, /cantor/);
  assert.equal(due([{ ...one, links: {} }], when(1)).length, 0);
  for (const day of [1, 1, 4, 4, 7, 7]) await dispatchReminders([combined], when(day), simulate);
  assert.equal(expired, 1);
  assert.deepEqual(delivered, [6, 3, 0]);
  assert.equal(reminderView(board.user).notifications.length, 0);
  const bell = reminderView(member.user);
  assert.equal(bell.notifications.length, 3);
  assert(
    bell.notifications.every(
      (n) => n.body.includes('reader') && !n.body.includes('Another reader') && !n.body.includes('cantor'),
    ),
  );
  assert.deepEqual(reminderView(helper.user).pushKeys, []);
  const reassigned = { ...one, readers: 'cantor', links: { readers: helper.user.id } };
  await dispatchReminders([reassigned], when(7), simulate);
  assert.equal(reminderView(member.user).notifications.length, 0);
  assert.equal(reminderView(helper.user).notifications.length, 1);
  const deadline = { ...assign, id: 'due-test', date: '2090-10-07', assignees: [member.user.id] };
  await dispatchReminders([deadline], when(4), simulate);
  assert.equal(reminderView(member.user).notifications[0].taskId, 'due-test');
  assert.equal(reminderView(board.user).notifications.length, 0);
  assert.deepEqual(delivered, [6, 3, 0, 3]);
  await dispatchReminders([{ ...deadline, status: 'done' }], when(4), simulate);
  assert.equal(reminderView(member.user).notifications.length, 0);
  assert.deepEqual(reminderView(member.user).pushKeys, [member.publicKey]);
  deviceSettings(member.user, { op: 'logout', endpoint: sub.endpoint });
  assert.deepEqual(reminderView(member.user).pushKeys, []);
  await dispatchReminders([], when(7), simulate);
  assert.deepEqual(reminderView(member.user).notifications, []);
  as(admin, board);
  assert.equal((await post({ op: 'saveUser', ...media.user, disabled: true })).status, 200);
  cookie = mediaCookie;
  assert.equal((await account()).user, null);
  assert.equal((await list()).length, 4);
  assert.equal((await post({ op: 'login', username: 'media', password })).status, 401);
  const remote = await post({ op: 'login', username: 'board', password }, proxy);
  assert.equal(remote.status, 200);
  assert.match(remote.headers.get('set-cookie'), /; Secure/);
  console.log(
    'Public access, role checks, private posts, swaps, sessions, conflicts and simulated reminders passed.',
  );
} finally {
  server.close();
  await rm(dir, { recursive: true, force: true });
}
