import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { startDirectory } from './directory-fixture.mjs';
import { personalAgenda, overview, today, move } from '../webapp/parish/views.js';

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
