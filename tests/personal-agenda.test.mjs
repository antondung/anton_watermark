import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { startDirectory } from './directory-fixture.mjs';
import { personalAgenda, overview, tasksPage, taskResults, today, move } from '../webapp/parish/views.js';
import { compose, offer } from '../webapp/parish/community.js';

const day = '2027-01-01';
const user = { verified: true, id: 'me', team: 'board', primary: true, name: 'A' };
const task = (id, date, ids = ['me']) => ({
  id, kind: 'task', title: id, owner: 'A', assignees: ids, teams: ['media'], date, status: 'todo',
});
const mass = (id, time, links, date = day) => ({
  id, kind: 'mass', title: id, date, time, links, songs: Array(6).fill(''),
});

test('Personal assignments follow IDs, Vietnamese dates and service start times for all account levels', () => {
  const state = {
    user,
    tasks: [
      task('undated', ''), task('late', '2026-12-31'), task('shared', day, ['other', 'me']),
      task('same name', day, []), task('other', day, ['other']), { ...task('closed', day), status: 'done' },
    ],
    masses: [
      mass('evening', '20:00', { service: 'me', prayer: 'me' }),
      mass('yesterday', '23:30', { readers: 'me' }, '2026-12-31'),
      mass('morning', '06:00', { psalm: 'me', reader2: 'me', readers: 'other' }),
      mass('started', '05:00', { readers: 'me' }),
      { ...mass('mention', '12:00', {}), readers: 'A', readingTags: { readers: ['me'] } },
    ],
  };
  const now = Date.parse('2026-12-31T22:00:00Z'); // 05:00 on 1 January in Viet Nam.
  const list = personalAgenda(state, now);
  assert.deepEqual(list.map((r) => r.item.id), ['late', 'shared', 'morning', 'evening', 'undated']);
  assert.ok(list[0].overdue && !list[1].overdue && !list.at(-1).overdue);
  assert.deepEqual(list[2].duties.map((d) => d[1]), ['Bài đọc 2', 'Hát đáp ca']);
  assert.deepEqual(list[3].duties.map((d) => d[1]), ['Đàn', 'Lời nguyện']);
  assert.deepEqual(personalAgenda({ ...state, user: { id: 'me', verified: true, team: 'member' } }, now), list);
  for (const viewer of [null, { id: 'me', verified: false }])
    assert.deepEqual(personalAgenda({ ...state, user: viewer }, now), []);
});

test('The personal overview keeps filters and expansion separate from the public week calendar', () => {
  const date = move(today(), 1);
  const state = {
    user, day: move(date, 3),
    tasks: Array.from({ length: 6 }, (_, i) => task('task-' + i, today())),
    masses: [mass('mass-1', '20:00', { readers: 'me', psalm: 'me', reader2: 'other' }, date)],
  };
  const html = overview(state);
  assert.match(html, /6 công việc/);
  assert.equal(html.match(/data-action="view-task"/g).length, 5);
  assert.match(html, /Xem tất cả/);
  const expanded = overview({ ...state, personalExpanded: true });
  assert.equal(expanded.match(/data-action="view-task"/g).length, 6);
  const filtered = overview({ ...state, personalFilter: 'mass' });
  assert.doesNotMatch(filtered, /data-action="view-task"|data-section="reader2"/);
  assert.match(filtered, /data-mass="mass-1" data-section="readers"/);
  assert.match(filtered, /data-mass="mass-1" data-section="psalm"/);
  assert.doesNotMatch(overview({ ...state, user: null }), /personal-panel|task-0/);
  assert.match(overview({ ...state, user: { id: 'none', verified: true } }), /chưa có phân công/i);
});

test('Swap shortcuts select the exact personal reading or psalm and link to existing requests', () => {
  const date = move(today(), 1);
  const service = {
    ...mass('early', '06:00', { readers: 'me', reader2: 'other', psalm: 'me', prayer: 'me' }, date),
    readers: 'A', reader2: 'B', psalm: 'A', prayer: 'A', version: 8,
  };
  const later = {
    ...mass('late', '20:00', { reader2: 'me', service: 'me' }, date),
    reader2: 'A', service: 'A', version: 3,
  };
  const state = { user, masses: [service, later], tasks: [], tagPeople: [], posts: [], day: today() };
  const html = overview(state);
  assert.equal(html.match(/class="duty-swap"/g).length, 3);
  assert.doesNotMatch(html, /data-field="(?:service|prayer)"|data-mass="early" data-field="reader2"/);
  for (const [m, field] of [[service, 'readers'], [service, 'psalm'], [later, 'reader2']]) {
    assert.ok(html.includes(`data-mass="${m.id}" data-field="${field}"`));
    const form = compose(state, 'swap', m.id, field);
    assert.ok(form.includes(`name="duty" value="${m.id}/${field}" data-version="${m.version}"`));
    assert.ok(form.includes(m.time) && form.includes('type="submit"'));
    assert.doesNotMatch(form, /<select/);
  }
  assert.doesNotMatch(compose(state, 'swap', service.id, 'reader2'), /type="submit"/);
  assert.match(compose(state, 'swap', service.id), /<select required name="duty">/);
  const post = { id: 'request', status: 'open', slot: { ...service, massId: 'early', field: 'readers' } };
  assert.match(offer(state, post), /value="late\/reader2"/);
  state.posts.push(post);
  const sent = overview(state);
  assert.match(sent, /data-post="request" aria-label="Xem yêu cầu đổi lịch Bài đọc 1"/);
  assert.doesNotMatch(sent, /data-field="readers"/);
  assert.match(sent, /data-field="psalm"/);
  assert.doesNotMatch(compose(state, 'swap', 'early', 'readers'), /type="submit"/);
  post.status = 'pending';
  post.exchange = { massId: 'late', field: 'reader2' };
  assert.doesNotMatch(overview(state), /data-field="reader2"/);
  post.status = 'closed';
  assert.match(overview(state), /data-field="reader2"/);
  assert.match(overview(state), /data-field="readers"/);
});

test('An accepted replacement moves only the requested duty to the new personal overview', async (t) => {
  const { api } = await startDirectory(t);
  const board = {}, first = {}, second = {};
  for (const [session, username] of [[board, 'admin'], [first, 'reader'], [second, 'singer']]) {
    await api(session, { op: session === board ? 'setup' : 'register', username, name: 'A', password: randomUUID() });
    if (session !== board)
      await api(board, { op: 'grantAccount', id: session.id, version: 1, previous: 'pending', grant: 'member' });
  }
  const date = move(today(), 1);
  const create = (item) => api(board, { op: 'create', item: { note: '', ...item } });
  await create(task('assigned', date, [second.id]));
  const { items: [service] } = await create(mass('service', '20:00', { readers: first.id, psalm: first.id }, date));
  const duties = async (session) => {
    const { user, items } = await api(session);
    return personalAgenda({
      user, tasks: items.filter((r) => r.kind === 'task'), masses: items.filter((r) => r.kind === 'mass'),
    }).flatMap((r) => r.duties?.map(([key]) => key) || r.item.title);
  };
  assert.deepEqual(await duties(first), ['readers', 'psalm']);
  assert.deepEqual(await duties(second), ['assigned']);
  assert.deepEqual(await duties(board), []);
  const { posts: [post] } = await api(first, {
    op: 'publish', type: 'swap', massId: service.id, field: 'readers', tags: [second.id],
  });
  assert.deepEqual(await duties(first), ['readers', 'psalm']);
  await api(second, { op: 'volunteer', post: post.id, version: post.version });
  assert.deepEqual(await duties(first), ['psalm']);
  assert.deepEqual(await duties(second), ['assigned', 'readers']);
});

test('Personal tasks and services share one timeline, with common pins first and no duplicates', () => {
  const tomorrow = move(today(), 1);
  const state = {
    taskScope: 'mine', mode: 'rows', q: '', day: today(), user: { ...user, team: 'member', primary: false },
    tasks: [
      ...Array.from({ length: 8 }, (_, i) => task('work-' + i, today())),
      task('another-assignee', tomorrow, ['other']),
      { ...task('closed-work', tomorrow), status: 'done' },
      { ...task('shared-pinned', '', []), everyone: true, pinned: true, teams: [] },
      { ...task('unmarked', tomorrow, []), everyone: true, teams: [] },
    ],
    masses: [mass('celebration', '20:00', { psalm: 'me', readers: 'other' }, tomorrow)],
  };
  const mine = tasksPage(state);
  assert.match(mine, /work-7/);
  assert.match(mine, /unmarked/);
  assert.match(mine, /data-mass="celebration" data-field="psalm"/);
  assert.doesNotMatch(mine, /another-assignee|closed-work|data-action="pin-task"|data-field="readers"/);
  assert.doesNotMatch(taskResults({ ...state, q: 'dap ca' }), /shared-pinned|work-0/);
  assert.match(taskResults({ ...state, q: 'dap ca' }), /celebration/);
  assert.doesNotMatch(taskResults({ ...state, taskKind: 'task' }), /celebration/);
  const all = { ...state, taskScope: 'all', user };
  for (const html of [overview(state), mine, tasksPage(all), tasksPage({ ...all, mode: 'board' })]) {
    assert.equal(html.match(/class="pin-open"/g).length, 1);
    assert.ok(html.indexOf('shared-pinned') < html.indexOf('work-0'));
  }
  assert.match(tasksPage(all), /closed-work/);
  assert.match(tasksPage(all), /data-action="pin-task"/);
  assert.doesNotMatch(taskResults({ ...all, filter: 'everyone' }), /work-0/);
  assert.doesNotMatch(taskResults({ ...all, status: 'done' }), /shared-pinned/);
  assert.equal(tasksPage({ ...state, user: null }), '');
});

test('Only the board can pin shared work, which stays internal and unpins on completion', async (t) => {
  const { api } = await startDirectory(t);
  const board = {}, reader = {}, pending = {};
  for (const [session, username] of [[board, 'admin'], [reader, 'reader'], [pending, 'pending']]) {
    await api(session, { op: session === board ? 'setup' : 'register', username, name: username, password: randomUUID() });
  }
  await api(board, { op: 'grantAccount', id: reader.id, version: 1, previous: 'pending', grant: 'member' });
  const item = { ...task('shared', today(), []), teams: [], everyone: true, pinned: true, owner: '' };
  await api(board, { op: 'create', item: { ...item, teams: ['board'], everyone: false } }, 400);
  await api(board, { op: 'create', item: { ...item, pinned: false, everyone: false } }, 400);
  await api(reader, { op: 'create', item }, 403);
  const { items: [created] } = await api(board, { op: 'create', item });
  const update = { op: 'update', id: created.id, version: created.version, item: { ...item, pinned: false } };
  await api(reader, update, 403);
  for (const session of [{}, pending]) {
    assert.ok(!(await api(session)).items.some((row) => row.kind === 'task'));
  }
  const view = await api(reader);
  assert.equal(view.items[0].pinned, true);
  assert.deepEqual(view.items[0].assignees, []);
  assert.equal(personalAgenda({ user: view.user, tasks: view.items, masses: [] }).length, 1);
  const result = await api(board, update);
  assert.equal(result.items[0].pinned, false);
  await api(board, update, 409);
  const rePinned = await api(board, { ...update, version: result.items[0].version, item });
  const done = await api(board, { ...update, version: rePinned.items[0].version, item: { ...item, status: 'done' } });
  assert.equal(done.items[0].pinned, false);
  assert.equal(personalAgenda({ user: view.user, tasks: done.items, masses: [] }).length, 0);
});
