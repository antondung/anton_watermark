import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const folder = mkdtempSync(join(tmpdir(), 'gxtt-feed-'));
process.env.LOCAL_PREVIEW = '1';
process.env.PARISH_DATA_DIR = folder;
test.after(() => rmSync(folder, { recursive: true, force: true }));
const id = '580172608523614';
const publicProfileId = '61576388163787';
const post = {
  id: id + '_43',
  from: { id },
  message: 'A',
  created_time: '2025-10-01T20:00:00+0700',
  is_published: true,
  is_hidden: false,
  privacy: { value: 'EVERYONE' },
  permalink_url: 'https://www.facebook.com/' + id + '/posts/43',
  attachments: {
    data: [{ media_type: 'video', media: { image: { src: 'https://scontent.fbcdn.net/1.jpg' } } }],
  },
};
test('Only eligible Page posts, safe links and selected fields appear on the public wall', async () => {
  const { publicPosts } = await import('../parish-fanpage.mjs');
  const posts = publicPosts([post, post]);
  assert.equal(posts.length, 1);
  assert.equal(publicPosts(Array.from({ length: 66 }, (_, i) => ({ ...post, id: id + '_' + i }))).length, 66);
  assert.equal(posts[0].text, 'A');
  assert.equal(posts[0].link, 'https://www.facebook.com/' + publicProfileId + '/posts/43/');
  const longId = '122217361202879605';
  const alias = { ...post, id: id + '_' + longId, permalink_url: 'https://www.facebook.com/122217490106879605/posts/' + longId };
  assert.equal(publicPosts([alias])[0].link, 'https://www.facebook.com/' + publicProfileId + '/posts/' + longId + '/');
  for (const link of ['https://www.facebook.com/reel/123/', 'https://www.facebook.com/watch/?v=456'])
    assert.equal(publicPosts([{ ...post, permalink_url: link }])[0].link, link);
  assert.equal(posts[0].video, true);
  assert.deepEqual(posts[0].images, ['https://scontent.fbcdn.net/1.jpg']);
  assert.equal(posts[0].created, Date.parse('2025-10-01T13:00:00Z'));
  assert.equal(
    publicPosts([{ ...post, attachments: null, full_picture: 'https://fbcdn.net.evil.example/path' }])[0]
      .images.length,
    0,
  );
  for (const change of [
    { from: { id: 'other' } },
    { from: { id: publicProfileId }, id: publicProfileId + '_43' },
    { from: null },
    { id: '2_3' },
    { is_published: false },
    { is_hidden: true },
    { privacy: { value: 'CUSTOM' } },
    { privacy: null },
    { targeting: { countries: ['VN'] } },
    { permalink_url: 'javascript:alert(1)' },
    { permalink_url: 'https://www.facebook.com.evil.example/' },
    { permalink_url: 'https://www.facebook.com/posts/2?access_token=bad' },
    { created_time: 'bad' },
  ])
    assert.deepEqual(publicPosts([{ ...post, ...change }]), []);
});

test('Public stories retain all safe photos beyond the five-tile preview and the complete caption', async () => {
  const { publicPosts } = await import('../parish-fanpage.mjs');
  const { publicPage, attachment, postText } = await import('../webapp/parish/wall.js');
  const media = (src) => ({ media: { image: { src } } });
  const sources = Array.from({ length: 14 }, (_, i) => 'https://scontent.fbcdn.net/p' + i + '.jpg');
  const children = sources.slice(0, 12).map(media);
  children.push(media(sources[0]), media('https://other.example/post.jpg'),
    media('https://scontent.fbcdn.net/no.jpg?access_token=secret'));
  const text = '<script>bad()</script>' + 'Cecilia '.repeat(1050) + 'Kết thúc';
  const [item] = publicPosts([{ ...post, message: text, attachments: { data: [
    { ...media('https://scontent.fbcdn.net/cover.jpg'), subattachments: { data: children } },
    ...sources.slice(12).map(media),
  ] } }]);
  assert.deepEqual(item.images, sources);
  assert.equal(item.text, text);
  const html = publicPage({ posts: [], fanpagePosts: [item] });
  assert.match(html, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.match(html, /Kết thúc/);
  assert.match(html, /aria-expanded="false".*Xem thêm/);
  assert.doesNotMatch(html, /<script>|secret|<a[^>]*><img/);
  assert.match(html, /Xem bài gốc/);
  assert.equal(postText({ text: '' }), '');
  for (const count of [0, 1, 2, 3, 4, 5, 6, 14]) {
    const gallery = attachment({ id: 'story', images: sources.slice(0, count) });
    assert.equal((gallery.match(/data-action="show-photo"/g) || []).length, Math.min(count, 5));
    if (count > 5) assert.ok(gallery.includes('<span>+' + (count - 5) + '</span>'));
    else assert.doesNotMatch(gallery, /<span>\+/);
  }
  assert.match(attachment({ id: 'local', photos: ['sample'] }), /src="\/api\/parish\/photos\/sample"/);
});

test('The public timeline merges ten at a time without revealing internal posts or skipping local links', async () => {
  const { publicPage, publicStories, batchSize } = await import('../webapp/parish/wall.js');
  const remote = Array.from({ length: 12 }, (_, i) => ({
    id: 'fb-' + i, created: 100 - i, text: 'Photo', images: [], link: post.permalink_url,
  }));
  const s = {
    wallLimit: batchSize, feedReady: true, feedNext: 'cursor', fanpagePosts: remote.slice(0, 10),
    posts: [{ type: 'public', id: 'older', created: 50 }, { type: 'public', id: 'new', created: 101 },
      { type: 'post', id: 'private', created: 102 }],
  };
  const render = () => publicPage(s, (p) => '<article>' + p.id + '</article>');
  assert.equal(batchSize, 10);
  assert.equal((render().match(/<article/g) || []).length, 10);
  assert.equal(publicStories(s)[0].id, 'new');
  assert.doesNotMatch(render(), /<article>older|<article>private/);
  assert.match(render(), /Xem thêm bài viết/);
  s.focusPost = 'older';
  assert.match(render(), /<article>older/);
  s.feedError = true;
  assert.match(render(), /Thử tải lại bài viết/);
  Object.assign(s, { wallLimit: 20, fanpagePosts: remote, feedNext: null, feedError: false });
  assert.equal(publicStories(s).at(-1).id, 'older');
  assert.equal((render().match(/<article/g) || []).length, 14);
  assert.match(render(), /Bạn đã xem hết bài viết/);
});

test('Owner connects a single Page, verified hooks trigger a fresh snapshot, local posts stay separate', async (t) => {
  const { handleRequest } = await import('../server.mjs');
  const server = createServer(handleRequest).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const api = origin + '/api/parish';
  const base = api + '/fanpage',
    settings = base + '/settings';
  const request = globalThis.fetch;
  const send = (url, data, cookie = '') =>
    request(url, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(data),
    });
  const who = await send(api, { op: 'setup', username: 'owner', name: 'Test', password: randomUUID() });
  const cookie = who.headers.get('set-cookie').split(';')[0];
  const actor = (await who.json()).user.id;
  const member = await send(api, {
    op: 'register',
    username: 'member',
    name: 'Member',
    password: randomUUID(),
  });
  const other = member.headers.get('set-cookie').split(';')[0];
  const manage = (op, opts) => send(settings, { actor, op, ...opts }, cookie);
  const hook = base + '/webhook';
  const feed = async () => (await (await request(base)).json()).posts;
  assert.deepEqual(await feed(), []);
  assert.equal((await request(settings)).status, 403);
  assert.equal((await request(settings, { headers: { cookie: other } })).status, 403);
  assert.equal((await send(settings, { op: 'connect', actor }, other)).status, 403);
  assert.equal((await send(settings, { op: 'sync', actor: 'other' }, cookie)).status, 403);
  const token = randomUUID(),
    secret = randomUUID().replaceAll('-', '');
  let me = 'other',
    data = [post],
    registered = false,
    fail = false, rejectExpansion = false, history = false, failure = '';
  const older = Array.from({ length: 48 }, (_, i) => ({
    ...post, id: id + '_' + (100 + i), message: 'Item ' + i,
    created_time: new Date(Date.UTC(2024, 0, 31) - Math.floor(i / 3) * 86400000).toISOString(),
  }));
  const graphNext = (cursor) => ({ next: 'https://graph.facebook.com/v27.0/' + id +
    '/published_posts?after=' + cursor + '&access_token=' + token, cursors: { after: cursor } });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url.origin, 'https://graph.facebook.com');
    assert.equal(opts.headers.Authorization, 'Bearer ' + token);
    assert.ok(!url.href.includes(token));
    if (fail) return Response.json({ error: { code: 190, message: token } }, { status: 400 });
    if (url.pathname.endsWith('/me')) return Response.json({ id: me, name: 'Page' });
    if (url.pathname.endsWith('/subscribed_apps')) {
      assert.ok(url.pathname.endsWith('/' + id + '/subscribed_apps'));
      assert.equal(opts.method, 'POST');
      assert.equal(opts.body.get('subscribed_fields'), 'feed');
      registered = true;
      return Response.json({ success: true });
    }
    assert.ok(url.pathname.endsWith('/' + id + '/published_posts'));
    const expanded = url.searchParams.get('fields').includes('subattachments.limit(100)');
    if (rejectExpansion && expanded) return Response.json({ error: { code: 100 } }, { status: 400 });
    assert.equal(expanded, !rejectExpansion);
    assert.equal(
      url.searchParams.get('appsecret_proof'),
      createHmac('sha256', secret).update(token).digest('hex'),
    );
    if (history) {
      const after = url.searchParams.get('after');
      if (!after) return Response.json({ data: older.slice(0, 20), paging: graphNext('page2') });
      if (after === 'page2') {
        if (failure === 'network') throw Error('offline');
        if (failure === 'loop') return Response.json({ data: [], paging: graphNext(after) });
        return Response.json({ data: [], paging: graphNext('page3') });
      }
      if (after === 'page3') return Response.json({ data: older.slice(19, 38), paging: graphNext('last') });
      assert.equal(after, 'last');
      return Response.json({ data: older.slice(38), paging: { cursors: { after: token } } });
    }
    return Response.json({ data, paging: { cursors: { after: token } } });
  });
  assert.equal((await manage('connect', { token, secret })).status, 422);
  me = publicProfileId;
  assert.equal((await manage('connect', { token, secret })).status, 422);
  me = id;
  const config = await (await manage('connect', { token, secret })).json();
  assert.equal(config.page, id);
  assert.ok(config.connected && config.verifyToken);
  const response = JSON.stringify([config, await feed(), await (await request(api)).json()]);
  assert.ok(!response.includes(token) && !response.includes(secret));
  assert.equal((await feed())[0].text, 'A');
  rejectExpansion = true;
  assert.ok((await manage('sync')).ok);
  assert.equal((await feed())[0].text, 'A');
  rejectExpansion = false;
  assert.equal((await manage('subscribe')).status, 409);
  const check = hook + '?hub.mode=subscribe&hub.challenge=123&hub.verify_token=';
  assert.equal((await request(check + 'bad')).status, 403);
  assert.equal(await (await request(check + config.verifyToken)).text(), '123');
  assert.ok((await manage('subscribe')).ok && registered);
  data = [{ ...post, message: 'B' }];
  const event = JSON.stringify({
    object: 'page',
    entry: [{ id, changes: [{ field: 'feed', value: { message: 'not trusted' } }] }],
  });
  const notify = (sig) =>
    request(hook, {
      method: 'POST',
      headers: { origin, 'x-hub-signature-256': 'sha256=' + sig },
      body: event,
    });
  assert.equal((await notify('bad')).status, 403);
  assert.equal((await notify(createHmac('sha256', secret).update(event).digest('hex'))).status, 200);
  await new Promise((resolve) => setTimeout(resolve, 1800));
  assert.equal((await feed())[0].text, 'B');
  assert.equal((await (await request(api)).json()).posts.length, 0);
  const archive = join(folder, 'trial-fanpage-posts.json');
  const scan = async () => {
    assert.ok((await manage('sync')).ok);
    for (let i = 0; i < 100; i++) {
      const info = await (await request(settings, { headers: { cookie } })).json();
      if (!info.syncing) return info;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail('Backfill did not finish');
  };
  const page = async (after = '') => (await request(base + '?after=' + encodeURIComponent(after))).json();
  const all = async () => {
    const seen = [];
    let cursor = '';
    do {
      const part = await page(cursor);
      assert.ok(part.posts.length <= 10);
      assert.ok(!JSON.stringify(part).includes(token));
      seen.push(...part.posts);
      cursor = part.next;
    } while (cursor && seen.length < 100);
    return seen;
  };
  history = true;
  assert.equal((await scan()).count, 48);
  const first = await request(base);
  const etag = first.headers.get('etag');
  assert.ok(etag);
  assert.equal((await request(base, { headers: { 'If-None-Match': etag } })).status, 304);
  const cached = { headers: { 'If-None-Match': 'W/' + etag } };
  assert.equal((await request(base, cached)).status, 304);
  const head = await first.json();
  assert.equal((await request(base + '?after=' + encodeURIComponent(head.next), cached)).status, 200);
  assert.equal(head.posts.length, 10);
  assert.equal(head.total, 48);
  assert.equal(new Set((await all()).map((p) => p.id)).size, 48);
  assert.equal((await request(base + '?after=bad')).status, 400);
  const disk = readFileSync(archive, 'utf8');
  assert.equal(JSON.parse(disk).posts.length, 48);
  assert.ok(![token, secret, 'page2', 'paging'].some((value) => disk.includes(value)));
  const restarted = await import('../parish-fanpage.mjs?restore');
  let restored;
  await restarted.fanpageRequest({ method: 'GET', url: '/api/parish/fanpage', headers: { host: 'localhost' },
    socket: { remoteAddress: '127.0.0.1' } }, {
    setHeader() {}, writeHead() {}, end(value) { restored = JSON.parse(value); },
  });
  assert.deepEqual(restored, head);
  for (failure of ['network', 'loop']) {
    assert.ok((await scan()).lastError);
    assert.equal((await page()).total, 48);
  }
  failure = '';
  older[40].message = 'Edited older post';
  older[38].is_hidden = true;
  older[41].privacy = { value: 'CUSTOM' };
  older.splice(43, 1);
  older.unshift({ ...post, id: id + '_99' });
  assert.equal((await scan()).count, 46);
  assert.equal((await request(base, cached)).status, 200);
  const updated = await all();
  assert.ok(updated.some((p) => p.text === 'Edited older post'));
  assert.ok(!updated.some((p) => ['Item 38', 'Item 41', 'Item 43'].includes(p.text)));
  assert.deepEqual((await page(head.next)).posts.map((p) => p.id), updated.slice(11, 21).map((p) => p.id));
  history = false;
  data = [];
  assert.ok((await manage('sync')).ok);
  assert.deepEqual(await feed(), []);
  fail = true;
  const failed = await manage('sync');
  assert.equal(failed.status, 422);
  assert.ok(!(await failed.text()).includes(token));
  assert.ok((await manage('disconnect')).ok);
  assert.equal(existsSync(join(folder, 'trial-fanpage.json')), false);
  assert.equal(existsSync(archive), false);
  assert.equal((await request(check + config.verifyToken)).status, 404);
});
