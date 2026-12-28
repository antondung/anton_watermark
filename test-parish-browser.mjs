import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm, copyFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { today, isMajor } from './webapp/parish/views.js';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const dir = await mkdtemp(join(tmpdir(), 'gxtt-ui-'));
await copyFile('parish-data/calendar-2027.json', join(dir, 'calendar-2027.json'));
const directory = process.env.PARISH_ROSTER_TEST
  ? JSON.parse(await readFile('parish-data/member-directory.json', 'utf8'))
  : [];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
const testPort = http.createServer().listen(0, '127.0.0.1');
await once(testPort, 'listening');
const port = testPort.address().port;
testPort.close();
const server = spawn(process.execPath, ['server.mjs'], {
  windowsHide: true,
  env: {
    ...process.env,
    PARISH_DATA_DIR: dir,
    LOCAL_PREVIEW: '1',
    VIDEO_AI_KEY: randomUUID(),
    PORT: String(port),
  },
});
const origin = 'http://127.0.0.1:' + port;
try {
  await once(server.stdout, 'data');
  const p = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  await p.clock.setFixedTime(new Date('2027-01-01T05:00:00Z'));
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on('dialog', (d) => d.accept());
  p.setDefaultTimeout(11000);
  await p.goto(origin);
  const f = (s) => p.locator(s);
  const click = async (s) => f(s).first().click();
  const save = async () => {
    await click('#hubDialog [type=submit]');
    await f('#hubDialog').waitFor({ state: 'hidden' });
  };
  const fill = (name, value) => f('#hubDialog [name=' + name + ']').fill(value);
  const password = randomUUID();
  const capture = async (name) => {
    if (process.env.PARISH_PROOF) await p.screenshot({ path: '.tmp-ai/coord-' + name + '.png' });
  };
  const account = async (username, setup = false) => {
    await f('#loginForm').waitFor();
    if (setup) {
      await f('#loginForm [name=name]').fill('Điều hành');
      await f('#loginForm [name=confirm]').fill(password);
    }
    await f('#loginForm [name=username]').fill(username);
    await f('#loginForm [name=password]').fill(password);
    await click('#loginForm [type=submit]');
    await f('#myAccount').waitFor();
  };
  await f('.welcome').waitFor();
  await capture('guest');
  assert.equal(await f('[data-action=new-task],[data-action=new-mass]').count(), 0);
  await click('.media-link');
  await f('.locked').waitFor();
  for (const path of ['video.html', 'app.js', 'api/video-ai'])
    assert.equal((await p.request.get(origin + '/' + path)).status(), 403);
  await click('#signIn');
  await f('#loginForm').waitFor();
  assert.equal(await f('#signUp:visible, [data-mode=register]').count(), 0);
  await p.evaluate(() => document.fonts.ready);
  await capture('setup');
  await account('board', true);
  const initial = await (await p.request.get(origin + '/api/parish')).json();
  const catalog = JSON.parse(await readFile(join(dir, 'calendar-2027.json'), 'utf8'));
  assert.deepEqual(initial.items, catalog);
  assert.equal(initial.items.length, 497);
  assert.equal(new Set(initial.items.map((row) => row.date)).size, 365);
  assert.equal(initial.items.filter(isMajor).length, 76);
  assert.equal(new Set(initial.items.filter(isMajor).map((row) => row.date)).size, 70);
  for (const item of initial.items) {
    assert.equal(item.songs.length, 6);
    for (const key of ['service', 'readers', 'reader2', 'psalm', 'prayer', 'choir', 'time', 'place'])
      assert.equal(item[key], '');
  }
  await f('.welcome').waitFor();
  await capture('home');
  await click('#membersLink');
  if (directory.length) {
    await click('[data-action=import-directory]');
    await f('#directoryForm input').setInputFiles('parish-data/member-directory.json');
    await save();
    await f('.musicians-panel').waitFor();
  }
  await capture('members');
  if (directory.length) {
    assert.deepEqual(
      (await (await p.request.get(origin + '/api/parish')).json()).directory,
      directory.map((p) => ({ ...p, accountId: '' })),
    );
    for (const team of ['board', 'media', 'liturgy', 'charity']) {
      const expected = directory.filter((d) => team in d.positions);
      const dept = f('[data-department=' + team + ']');
      assert.deepEqual(
        await dept.locator('strong').allTextContents(),
        expected.map((d) => d.name),
      );
      assert.deepEqual(
        await dept.locator('small').allTextContents(),
        expected.map((d) => d.positions[team]).filter(Boolean),
      );
    }
    const names = (kind) => directory.filter((d) => d.kind === kind).map((d) => d.name);
    const regular = directory.filter((p) => p.kind === 'member' && !Object.keys(p.positions).length);
    assert.deepEqual(
      await f('#rosterRows strong').allTextContents(),
      regular.map((p) => p.name),
    );
    assert.equal(regular.length, 23);
    assert.equal(await f('.council + .musicians-panel + .roster').count(), 1);
    assert.equal(await f('[data-mode=music]').count(), 0);
    assert.deepEqual(await f('.advisers strong').allTextContents(), names('adviser'));
    await f('#rosterQuery').fill('thanh vien ban truyen thong');
    assert.equal(await f('#rosterRows strong').count(), 1);

    await f('#rosterQuery').fill('');
    assert.deepEqual(await f('#musicians strong').allTextContents(), names('music'));
    assert.equal(await f('#musicians strong').count(), 4);
    await capture('musicians');
    for (const width of [320, 390, 768, 1000, 1360]) {
      await p.setViewportSize({ width, height: 860 });
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'Directory overflow ' + width);
      if (width === 390) await capture('roster-mobile');
    }
    await click('#musicians .roster-person');
    await f('#profileForm').waitFor();
    assert.equal(await f('.profile-roles span').count(), 2);
    await click('#hubDialog [data-action=close]');
    await click('[data-mode=accounts]');
  }
  assert.equal(await f('.council .members-grid>section').count(), 4);
  assert.equal((await p.request.get(origin + '/video.html')).status(), 403);
  assert.equal((await p.request.get(origin + '/api/video-ai')).status(), 403);
  await click('[data-action=new-user][data-team=media]');
  await fill('name', 'Truyền thông');
  await fill('username', 'media');
  await fill('password', password);
  await fill('confirm', password);
  await save();
  await f('.member-row').first().waitFor();
  assert.equal(await f('.member-row').count(), 2);
  // A signed-in reader with an open bell sees a new assignment without reloading.
  const reader = await browser.newPage();
  const login = await reader.request.post(origin + '/api/parish', {
    headers: { origin },
    data: { op: 'login', username: 'media', password },
  });
  const readerId = (await login.json()).user.id;
  const streamReady = reader.waitForResponse(
    (r) => r.url() === origin + '/api/parish/events' && r.status() === 200,
  );
  await reader.goto(origin);
  await reader.click('#newsBtn');
  await streamReady;
  const item = {
    kind: 'mass',
    title: 'Live assignment',
    date: '2090-08-01',
    time: '08:00',
    songs: Array(6).fill(''),
    links: { reader2: readerId },
  };
  const adminPost = (data) =>
    p.request.post(origin + '/api/parish', { headers: { origin }, data: { ...data, actor: initial.user.id } });
  const live = await adminPost({ op: 'create', item });
  const assigned = (await live.json()).items[0];
  const message = reader.locator('.reminders [data-action=view-mass]').filter({ hasText: 'Live assignment' });
  await message.waitFor({ timeout: 5000 });
  assert.match(await message.innerText(), /Bài đọc 2/);
  await adminPost({ op: 'update', item: { ...item, note: 'No reassignment' }, id: assigned.id, version: 1 });
  const inbox = (await (await reader.request.get(origin + '/api/parish')).json()).notifications;
  assert.equal(inbox.filter((n) => n.massId === assigned.id).length, 1);
  await adminPost({ op: 'delete', id: assigned.id, version: 2 });
  await message.waitFor({ state: 'hidden', timeout: 5000 });
  await reader.close();
  await p.bringToFront();
  if (directory.length) {
    await click('[data-mode=member]');

    await click('#musicians .roster-person');
    await f('#profileForm select').selectOption({ index: 2 });
    await save();
    await f('#musicians .person-linked').first().waitFor();
    await click('#musicians .roster-person');
    await f('#profileForm select').selectOption({ index: 0 });
    await save();
    await f('#musicians .person-linked').waitFor({ state: 'hidden' });
  }
  await click('[data-page=home]');
  await click('[data-action=new-task]');
  await fill('title', 'Thử <ghi chú> & kiểm tra');
  await fill('note', 'Dòng một\nDòng hai');
  await fill('owner', 'Nhóm An');
  await fill('date', today());
  await click('#taskForm [type=submit]');
  await f('#formError').waitFor();
  await click('[value=media]');
  await click('[value=charity]');
  await save();
  await click('[data-page=tasks]');
  await f('#filterQuery').fill('nhom an');
  assert.equal(await f('.task-row .team').count(), 2);
  await click('.check');
  await f('.finished').waitFor();
  await click('.row-open');
  assert.equal(await f('#hubDialog textarea').inputValue(), 'Dòng một\nDòng hai');
  await fill('title', 'Việc mới');
  await f('#findAssignee').fill('truyen thong');
  await click('.assignee-options label:visible');
  assert.equal(await f('[name=owner]').inputValue(), 'Truyền thông');
  await capture('assign');
  await save();
  await f('#filterQuery').fill('');
  await click('[data-mode=board]');
  await f('.ticket').dragTo(f('[data-lane=doing]'));
  await f('[data-lane=doing] .ticket').waitFor();
  await p.reload();
  await f('.task-row').waitFor();
  assert.equal(await f('.task-row').count(), 1);
  assert.match(await f('.task-row').textContent(), /Việc mới/);
  await click('[data-page=masses]');
  await f('[data-day="2027-01-01"]').waitFor();
  await capture('calendar');
  assert.match(await f('.selected-day').textContent(), /Hoan ca Maria/);
  assert.match(await f('.selected-day').textContent(), /Chưa có giờ lễ/);
  await click('[data-action=scope][data-scope=major]');
  assert.equal(await f('[data-day="2027-01-25"] span').count(), 0);
  assert.equal(await f('[data-day="2027-01-03"] span').count(), 1);
  await click('[data-mode=agenda]');
  assert.equal(await f('.agenda-row').count(), 6);
  await capture('agenda');
  await click('[data-scope=all]');
  assert((await f('.agenda-row').count()) > 30);
  await click('[data-mode=month]');
  await click('.selected-day [data-action=edit-mass]');
  assert.equal(await f('[name=time]').inputValue(), '');
  for (const [name, value] of Object.entries({ readers: 'A1', reader2: 'A2', psalm: 'A3', prayer: 'A4' })) {
    assert.equal(await f('[name=' + name + ']').inputValue(), '');
    await fill(name, value);
  }
  await save();
  for (const key of ['A1', 'A2', 'A3', 'A4']) assert((await f('.selected-day').innerText()).includes(key));
  await click('[data-action=new-mass]');
  await fill('date', '2090-02-01');
  await fill('title', 'Thánh lễ thử');
  assert.equal(await f('#massForm [data-link]').count(), 6);
  await f('[data-link=psalm]').selectOption({ index: 2 });
  assert.equal(await f('[name=psalm]').inputValue(), 'Truyền thông');
  await fill('time', '18:30');
  for (const [name, value] of Object.entries({
    service: 'Ban Phụng vụ',
    readers: 'Người đọc 1, Người đọc 2',
    choir: 'Ca đoàn A',
  }))
    await fill(name, value);
  for (let i = 0; i < 6; i++)
    await f('[name=song]')
      .nth(i)
      .fill('Bài hát ' + i);
  await save();
  await click('.selected-day [data-action=view-mass]');
  assert.equal(await f('#hubDialog .hymns li').count(), 6);
  assert.match(await f('#hubDialog .hymns').textContent(), /Bài hát 5/);
  await click('#hubDialog [data-action=duplicate]');
  await fill('date', '2090-02-01');
  await fill('time', '20:00');
  await save();
  assert.equal(await f('.selected-day .mass-info').count(), 2);
  await p.setViewportSize({ width: 390, height: 844 });
  await click('[data-mode=agenda]');
  await f('#filterQuery').fill('bai hat 5');
  assert.equal(await f('.agenda-row').count(), 2);
  await click('.agenda-title');
  await click('#hubDialog [data-action=edit-mass]');
  await click('[data-action=remove]');
  await f('#hubDialog').waitFor({ state: 'hidden' });
  assert.equal(await f('.agenda-row').count(), 1);
  assert.equal(await f('#mediaMobile').isVisible(), false);
  await click('#mobileBar [data-page=home]');
  await p.keyboard.press('Control+k');
  await f('#query').fill('nguoi doc');
  await click('#searchList [data-action=view-mass]');
  assert.match(await f('#hubDialog').textContent(), /Ca đoàn A/);
  await p.keyboard.press('Escape');
  for (const width of [320, 390, 768, 940, 1024, 1280, 1440]) {
    await p.setViewportSize({ width, height: 830 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'Overflow ' + width);
  }
  await click('#myAccount');
  await click('[data-action=logout]');
  await f('#signIn').waitFor();
  assert.equal(await f('[data-page=tasks]:visible').count(), 0);
  await p.goto(origin + '/#tasks');
  await f('.guest-overview').waitFor();
  assert.doesNotMatch(await f('#entryScreen').innerText(), /Công việc|Việc mới/);
  assert.equal(
    (await (await p.request.get(origin + '/api/parish')).json()).items.some((r) => r.kind === 'task'),
    false,
  );
  await click('#hubTop [data-action=search]');
  await f('#query').fill('Việc mới');
  assert.equal(await f('#searchList button').count(), 0);
  await click('#hubDialog [data-action=close]');
  await f('#signUp').waitFor();
  for (const width of [320, 390, 768, 1360]) {
    await p.setViewportSize({ width, height: 850 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'Guest header overflow ' + width);
    if (width === 390) await capture('signup-mobile-header');
  }
  await click('#signUp');
  assert.equal(new URL(p.url()).hash, '#register');
  await p.reload();
  await f('#loginForm [name=confirm]').waitFor();
  await click('[data-action=access][data-mode=login]');
  assert.equal(new URL(p.url()).hash, '#auth');
  await p.goBack();
  await f('#loginForm [name=confirm]').waitFor();
  await click('#brandHomeTrigger');
  await click('#signIn');
  await capture('login');
  await click('[data-action=access][data-mode=register]');
  assert.equal(new URL(p.url()).hash, '#register');
  await p.setViewportSize({ width: 390, height: 844 });
  await capture('signup-mobile');
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.setViewportSize({ width: 1360, height: 860 });
  await capture('register');
  await f('#loginForm [name=name]').fill('Thành viên');
  await f('#loginForm [name=username]').fill('member');
  await f('#loginForm [name=password]').fill(password);
  await f('#loginForm [name=confirm]').fill(password + '1');
  await click('#loginForm [type=submit]');
  assert.match(await f('#loginError').innerText(), /không khớp/);
  await f('#loginForm [name=confirm]').fill(password);
  await click('#loginForm [type=submit]');
  await f('#myAccount').waitFor();
  assert(await p.evaluate(async () => !!(await navigator.serviceWorker.ready).active));
  // Mock the browser push service and intercept subscription writes. Never register a real device in tests.
  const memberData = await (await p.request.get(origin + '/api/parish')).json();
  assert.equal(memberData.user.team, 'member');
  assert(!memberData.directory && !memberData.accounts);
  assert.equal(await f('#signUp:visible').count(), 0);
  const calls = [];
  await p.route('**/api/parish', async (route) => {
    const req = route.request();
    const command = req.method() === 'POST' ? req.postDataJSON() : null;
    if (!['subscribe', 'unsubscribe'].includes(command?.op)) return route.continue();
    calls.push(command.op);
    await route.fulfill({
      json: { ...memberData, pushKeys: command.op === 'subscribe' ? [memberData.publicKey] : [] },
    });
  });
  await p.evaluate((key) => {
    let current = null;
    const manager = {
      getSubscription: async () => current,
      subscribe: async (options) => {
        if (!options.userVisibleOnly || options.applicationServerKey.length !== 65)
          throw Error('Invalid VAPID key');
        current = {
          endpoint: 'https://example.invalid/test',
          toJSON() {
            return { endpoint: this.endpoint, keys: { p256dh: key } };
          },
          async unsubscribe() {
            current = null;
          },
        };
        return current;
      },
    };
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { requestPermission: async () => 'granted' },
    });
    Object.defineProperty(window, 'PushManager', { configurable: true, value: function () {} });
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
      configurable: true,
      value: async () => ({ active: true, pushManager: manager }),
    });
  }, memberData.publicKey);
  await click('#newsBtn');
  await click('#pushToggle');
  await f('#hubDialog').waitFor({ state: 'hidden' });
  await click('#newsBtn');
  await f('#pushToggle').filter({ hasText: 'Tắt thông báo' }).waitFor();
  await click('#pushToggle');
  await f('#hubDialog').waitFor({ state: 'hidden' });
  assert.deepEqual(calls, ['subscribe', 'unsubscribe']);
  await p.unroute('**/api/parish');
  const firstMass = initial.items[0];
  await p.evaluate(
    (id) =>
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'show-mass', id } })),
    firstMass.id,
  );
  await f('#hubDialog .hymns').waitFor();
  assert.equal(await f('#sheetTitle').textContent(), firstMass.title);
  await p.keyboard.press('Escape');
  await click('#railNav [data-page=community]');
  await click('[data-type=proposal]');
  await fill('text', 'Đề xuất <thử>');
  await save();
  assert.equal(await f('[data-action=channel][data-mode=proposal]').count(), 0);
  assert.doesNotMatch(await f('.posts').textContent(), /Đề xuất <thử>/);
  await click('[data-type=post]');
  await fill('text', 'Bài viết chung');
  await save();
  await click('[data-action=thread]');
  await fill('text', 'Đã xem');
  await click('#replyForm [type=submit]');
  await f('#threadMessages article').waitFor();
  await p.keyboard.press('Escape');
  await click('[data-type=complaint]');
  await fill('text', 'Khiếu nại riêng tư');
  await save();
  assert.equal(await f('[data-action=channel][data-mode=complaint]').count(), 0);
  assert.doesNotMatch(await f('.posts').textContent(), /riêng tư/);
  await click('[data-action=channel][data-mode=all]');
  assert.doesNotMatch(await f('.posts').textContent(), /riêng tư/);
  await click('[data-type=swap]');
  const duty = await f('#postForm select option')
    .filter({ hasText: 'Thánh lễ thử' })
    .first()
    .getAttribute('value');
  await f('#postForm select').selectOption(duty);
  await fill('text', 'Xin đổi lịch');
  await save();
  await click('[data-action=channel][data-mode=all]');
  await capture('posts');
  for (const width of [320, 390, 768, 940, 1440]) {
    await p.setViewportSize({ width, height: 840 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'Posts overflow ' + width);
    if (width === 390) await capture('posts-mobile');
  }
  await click('#myAccount');
  await click('[data-action=logout]');
  await click('#signIn');
  await account('media');
  assert(!(await (await p.request.get(origin + '/api/parish')).json()).directory);
  await click('#newsBtn');
  await click('.reminders [data-action=view-task]');
  await f('.task-info').waitFor();
  assert.match(await f('#sheetTitle').textContent(), /Việc mới/);
  await p.keyboard.press('Escape');
  await click('#railNav [data-page=tasks]');
  assert.equal(await f('.check,[data-action=new-task],[data-action=edit-task]').count(), 0);
  await click('#railNav [data-page=community]');
  await click('[data-action=offer]');
  await save();
  await f('.post-state').filter({ hasText: 'Chờ Điều hành duyệt' }).waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await click('#mobileBar [data-page=tools]');
  await click('[data-action=studio][data-mode=logo]');
  await f('#btnPickPhotos').waitFor();
  await f('#inputPhotos').setInputFiles('webapp/assets/icon-192.png');
  await f('#statusBar').waitFor();
  await click('#mobileBar [data-page=home]');
  await p.setViewportSize({ width: 1360, height: 860 });
  await f('.welcome').waitFor();
  assert(!(await f('#membersLink').isVisible()));
  assert(!(await f('[data-action=new-mass]').count()));
  await click('#railNav [data-page=masses]');
  await f('.selected-day').waitFor();
  assert(!(await f('[data-action=edit-mass]').count()));
  for (const width of [320, 390, 768, 940, 1024, 1280, 1440]) {
    await p.setViewportSize({ width, height: 830 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'Calendar overflow ' + width);
    if (width === 390) await capture('mobile');
  }
  await click('[data-mode=agenda]');
  for (const width of [320, 390, 768, 940, 1024, 1280, 1440]) {
    await p.setViewportSize({ width, height: 830 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), 'List overflow ' + width);
    if (width === 390) await capture('list');
  }
  await click('.agenda-title');
  assert.equal(await f('#hubDialog [data-action=edit-mass]').count(), 0);
  await p.keyboard.press('Escape');
  await click('#myAccount');
  await click('[data-action=logout]');
  await p.waitForURL(origin + '/');
  await f('#signIn').waitFor();
  await click('#signIn');
  await account('board');
  await click('#railNav [data-page=community]');
  await click('[data-action=approve]');
  await f('.post-state').filter({ hasText: 'Đã đổi lịch' }).waitFor();
  await click('[data-mode=proposal]');
  assert.match(await f('.posts').textContent(), /Đề xuất <thử>/);
  assert.equal(await f('.post-meta strong').textContent(), 'Ẩn danh');
  await capture('inbox');
  await click('[data-mode=complaint]');
  assert.equal(await f('.post-meta strong').textContent(), 'Ẩn danh');
  assert.match(await f('.posts').textContent(), /riêng tư/);
  if (directory.length) {
    await click('#membersLink');

    await click('#musicians .roster-person');
    await click('#profileForm [data-action=new-user]');
    assert.equal(await f('#memberForm [name=name]').inputValue(), directory.find((p) => p.kind === 'music').name);
    await fill('username', 'musicuser');
    await fill('password', password);
    await fill('confirm', password);
    await save();
    await f('#musicians .person-linked').first().waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(
    '497 source rows, 76 filtered rows, empty assignments, login, team access, tasks, calendar and mobile checks passed.',
  );
} finally {
  await browser.close();
  server.kill();
  if (server.exitCode === null) await once(server, 'close');
  await rm(dir, { recursive: true, force: true });
}
