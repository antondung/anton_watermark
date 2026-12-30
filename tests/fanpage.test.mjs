import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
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
    fail = false, rejectExpansion = false;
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
    return Response.json({ data, paging: { next: token } });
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
  data = [];
  assert.ok((await manage('sync')).ok);
  assert.deepEqual(await feed(), []);
  fail = true;
  const failed = await manage('sync');
  assert.equal(failed.status, 422);
  assert.ok(!(await failed.text()).includes(token));
  assert.ok((await manage('disconnect')).ok);
  assert.equal(existsSync(join(folder, 'trial-fanpage.json')), false);
  assert.equal((await request(check + config.verifyToken)).status, 404);
});
