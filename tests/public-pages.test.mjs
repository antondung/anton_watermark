import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, get as httpGet } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const site = 'https://gioitrethuongthuy.duwn.id.vn';
const routes = ['/', '/lich-le', '/bai-doc', '/bang-tin', '/portfolio/'];

test('public pages are crawlable without a session or JavaScript', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'parish-pages-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  process.env.PARISH_DATA_DIR = folder;
  process.env.LOCAL_PREVIEW = '1';
  writeFileSync(join(folder, 'trial.json'), JSON.stringify({
    revision: 1,
    calendar2027: true,
    items: [
      { kind: 'mass', date: '2199-01-01', time: '20:00', title: 'A & B <C>', readers: 'PRIVATE_READER', note: 'PRIVATE_NOTE' },
      { kind: 'task', title: 'PRIVATE_TASK', date: '2199-01-01' },
    ],
    posts: [{ type: 'post', text: 'PRIVATE_POST' }],
  }));
  const { handleRequest } = await import('../server.mjs');
  const server = createServer(handleRequest).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const get = (path, opts) => fetch('http://127.0.0.1:' + server.address().port + path, { redirect: 'manual', ...opts });
  const robots = await get('/robots.txt');
  assert.match(robots.headers.get('content-type'), /^text\/plain/);
  assert.ok((await robots.text()).includes('Sitemap: ' + site + '/sitemap.xml'));
  const sitemap = await get('/sitemap.xml');
  assert.match(sitemap.headers.get('content-type'), /^application\/xml/);
  const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(urls.sort(), routes.map((path) => site + path).sort());
  const titles = new Set(), descriptions = new Set();
  for (const path of routes) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.doesNotMatch(response.headers.get('x-robots-tag') || '', /noindex/i);
    const html = await response.text();
    const head = await get(path, { method: 'HEAD' });
    assert.equal(Number(head.headers.get('content-length')), Buffer.byteLength(html));
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.equal((html.match(/rel="canonical"/g) || []).length, 1);
    assert.ok(html.includes('rel="canonical" href="' + site + path + '"'));
    assert.ok(html.includes('property="og:url" content="' + site + path + '"'));
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(data['@context'], 'https://schema.org');
    assert.doesNotMatch(html, /PRIVATE_|<C>/);
    titles.add(html.match(/<title>([^<]+)<\/title>/)[1]);
    descriptions.add(html.match(/<meta\s+name="description"\s+content="([^"]+)"/)[1]);
    if (path === '/') {
      const body = html.split('<body>')[1];
      const heading = body.match(/<h1>(.*?)<\/h1>/)[1].replace(/<[^>]*>/g, '');
      assert.equal(heading, 'Giới Trẻ Cecilia Giáo Xứ Thượng Thụy');
      for (const text of ['Giới trẻ Thượng Thụy', 'Giới trẻ Cecilia'])
        assert.ok(body.includes(text));
      assert.match(body, /<a class="album-feature" href="\/portfolio\/"[^>]*>[\s\S]*?Xem Album/);
      const previews = [...body.matchAll(/<img src="(\/portfolio\/album\/[\w-]+-sm\.webp)"/g)];
      assert.equal(previews.length, 3);
      for (const [, src] of previews) assert.equal((await get(src)).status, 200);
      for (const dest of routes.slice(1)) assert.ok(body.includes('href="' + dest + '"'));
    }
    if (path === '/lich-le') assert.match(html, /A &amp; B &lt;C&gt;/);
  }
  assert.equal(titles.size, routes.length);
  assert.equal(descriptions.size, routes.length);
  assert.equal((await get('/lich-le/?ref=test')).headers.get('location'), '/lich-le?ref=test');
  assert.equal((await get('/video.html')).status, 403);
  // Board editors load the album modules without access to the media studio.
  for (const module of ['portfolio', 'catalog', 'editor', 'preview', 'crop']) {
    const response = await get('/portfolio/' + module + '.js', { method: 'HEAD' });
    assert.equal(response.status, 200, module);
    assert.match(response.headers.get('content-type'), /^text\/javascript/);
  }
  const api = await get('/api/parish');
  assert.equal(api.status, 200);
  assert.equal(api.headers.get('x-robots-tag'), 'noindex');
  const token = 'google4992ad6ad32ec7b5.html';
  assert.equal(await (await get('/' + token)).text(), readFileSync(new URL('../webapp/' + token, import.meta.url), 'utf8'));
});

test('public HTTP links upgrade to HTTPS without looping or relaxing API checks', async (t) => {
  const { handleRequest } = await import('../server.mjs');
  const server = createServer(handleRequest).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const host = new URL(site).host;
  const get = (path, headers, method = 'GET') => new Promise((resolve, reject) => {
    httpGet({ hostname: '127.0.0.1', port: server.address().port, path, method, headers }, (res) => {
      res.resume();
      resolve(res);
    }).on('error', reject);
  });
  for (const path of ['/', '/lich-le?ref=google&day=1', '/portfolio/', '//example.org/path']) {
    const r = await get(path, { host, 'x-forwarded-proto': 'http' });
    assert.equal(r.statusCode, 308);
    assert.equal(r.headers.location, site + path);
  }
  assert.equal((await get('/', { host: host + ':80' }, 'HEAD')).statusCode, 308);
  assert.equal((await get('/', { host, 'x-forwarded-proto': 'https' })).statusCode, 200);
  assert.equal((await get('/', { host: 'localhost' })).statusCode, 200);
  assert.equal((await get('/api/parish', { host })).statusCode, 403);
  assert.equal((await get('/api/parish', { host }, 'POST')).statusCode, 403);
});
