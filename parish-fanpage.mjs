import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { authorize, connection, denied, error, folder, preview, store } from './parish-auth.mjs';
import { siteOrigin } from './webapp/parish/public.js';

// Graph /me/accounts returns the Page ID. Facebook redirects its public link to profile 61576388163787.
const pageId = '580172608523614';
const publicProfileId = '61576388163787';
const graph = 'https://graph.facebook.com/v27.0/';
const base = '/api/parish/fanpage';
const configFile = join(folder, preview ? 'trial-fanpage.json' : 'fanpage.json');
const archiveFile = join(folder, preview ? 'trial-fanpage-posts.json' : 'fanpage-posts.json');
const period = 5 * 60_000;
const auditPeriod = 60 * 60_000;
const pageSize = 10;
const fields =
  'id,from{id},message,created_time,permalink_url,is_published,is_hidden,privacy,targeting,full_picture,attachments{media_type,media,subattachments{media}}';
const galleryFields = fields.replace('subattachments{', 'subattachments.limit(100){');
const hmac = (key, value) => createHmac('sha256', key).update(value).digest('hex');
const equal = (a, b) => {
  const x = Buffer.from(a || ''),
    y = Buffer.from(b || '');
  return x.length === y.length && timingSafeEqual(x, y);
};

function mediaURL(raw) {
  if (typeof raw !== 'string' || raw.length > 4096) return;
  try {
    const u = new URL(raw);
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.hostname.endsWith('.fbcdn.net') &&
      !u.searchParams.has('access_token')
    )
      return u.href;
  } catch {}
}

export function publicPosts(data) {
  const posts = new Map();
  for (const p of data) {
    if (
      p?.from?.id !== pageId ||
      !p.id?.startsWith?.(pageId + '_') ||
      !/^\d+_\d+$/.test(p.id) ||
      p.is_published !== true ||
      p.is_hidden !== false ||
      p.privacy?.value !== 'EVERYONE' ||
      Object.keys(p.targeting || {}).length ||
      posts.has(p.id)
    )
      continue;
    const created = Date.parse(p.created_time);
    if (!Number.isFinite(created) || created > Date.now()) continue;
    let link;
    try {
      const u = new URL(p.permalink_url);
      if (
        !['facebook.com', 'www.facebook.com', 'm.facebook.com'].includes(u.hostname) ||
        u.protocol !== 'https:' ||
        u.port ||
        u.username ||
        u.password ||
        u.searchParams.has('access_token')
      )
        continue;
      // The Facebook app can misroute the numeric alias in Graph permalinks.
      // Match Facebook's og:url profile, preserving the exact post ID (too large for Number).
      const postPath = /^\/\d+\/posts\/(\d+)\/?$/.exec(u.pathname);
      link = postPath && p.id === pageId + '_' + postPath[1]
        ? 'https://www.facebook.com/' + publicProfileId + '/posts/' + postPath[1] + '/'
        : u.href;
    } catch {
      continue;
    }
    const images = new Set();
    const add = (src) => {
      const safe = mediaURL(src);
      if (safe) images.add(safe);
    };
    let video = false;
    for (const a of p.attachments?.data || []) {
      if (a.media_type === 'video') video = true;
      const parts = a.subattachments?.data || [];
      if (parts.length) {
        for (const part of parts) add(part.media?.image?.src);
      } else add(a.media?.image?.src);
    }
    if (!images.size) add(p.full_picture);
    posts.set(p.id, {
      id: 'fb-' + p.id,
      created,
      link,
      video,
      images: [...images],
      text: typeof p.message === 'string' ? p.message.slice(0, 64000) : '',
    });
  }
  return [...posts.values()].sort(newestFirst);
}

function newestFirst(a, b) {
  return b.created - a.created || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

async function api(config, path, params, post = false) {
  const url = new URL(graph + path);
  const args = new URLSearchParams(params);
  if (config.secret) args.set('appsecret_proof', hmac(config.secret, config.token));
  if (!post) url.search = args.toString();
  let data;
  try {
    const res = await fetch(url, {
      method: post ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + config.token },
      body: post ? args : undefined,
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    });
    data = await res.json();
    if (!res.ok && !data?.error) throw Error();
  } catch {
    throw error(502, 'Chưa kết nối được với Meta. Vui lòng thử lại sau.');
  }
  // Never echo Graph errors, request URLs, tokens or paging cursors to clients.
  const code = data?.error?.code;
  if (code === 190 || code === 102)
    throw error(422, 'Mã truy cập Trang đã hết hạn hoặc không hợp lệ. Hãy cấp lại mã.');
  if (data?.error || !data)
    throw Object.assign(error(
      502,
      'Meta từ chối yêu cầu' +
        (Number.isInteger(code) ? ' (mã ' + code + ')' : '') +
        '. Kiểm tra quyền của ứng dụng, mã Trang và App Secret.',
    ), { graphCode: code });
  return data;
}
// Never follow a URL from a Graph response, or save its query string. Carry only
// pagination parameters into a new request to the same fixed Page and edge.
function continuation(paging) {
  if (!paging?.next) return null;
  const next = {};
  try {
    const query = new URL(paging.next).searchParams;
    for (const key of ['after', 'until', '__paging_token'])
      if (query.get(key)) next[key] = query.get(key);
  } catch {}
  if (!Object.keys(next).length && typeof paging.cursors?.after === 'string')
    next.after = paging.cursors.after;
  if (!Object.values(next).some(Boolean)) throw error(502, 'Meta chưa trả đủ thông tin để đọc trang kế tiếp.');
  return next;
}

async function readBatch(source, params) {
  const load = (fields) => api(source, pageId + '/published_posts', { fields, limit: '20', ...params });
  const result = await load(galleryFields).catch((err) => {
    if (![1, 100, 2500].includes(err.graphCode)) throw err;
    return load(fields);
  });
  if (!Array.isArray(result.data)) throw error(502, 'Meta trả về danh sách không hợp lệ.');
  return { rows: result.data, next: continuation(result.paging) };
}

let config = null,
  snapshot,
  scan,
  lastError = '',
  task,
  timer,
  pending,
  lastSignal = 0;
if (existsSync(configFile)) {
  try {
    const saved = JSON.parse(readFileSync(configFile, 'utf8'));
    if (saved.page === pageId && saved.token) config = saved;
    else throw Error();
  } catch {
    lastError = 'Không đọc được cấu hình Fanpage. Hãy kết nối lại.';
  }
}
if (config && existsSync(archiveFile)) {
  try {
    const saved = JSON.parse(readFileSync(archiveFile, 'utf8'));
    if (saved.page === pageId && Array.isArray(saved.posts) && saved.revision) snapshot = saved;
  } catch {
    lastError = 'Chưa đọc được kho bài viết. Đang lấy lại từ Fanpage.';
  }
}
const available = () => config && snapshot?.at && Date.now() - snapshot.at < 6 * period;
const feed = () => available() ? snapshot.posts : [];
function publish(posts, checked, fullAt) {
  const revision = createHash('sha256').update(JSON.stringify(posts)).digest('hex');
  const next = { page: pageId, posts, checked, at: Date.now(), fullAt, revision };
  store(archiveFile, next);
  snapshot = next;
  lastError = '';
}
function failed(err) {
  lastError = err.status ? err.message : 'Không cập nhật được Fanpage.';
  if (err.status === 422 && snapshot?.at) {
    snapshot.at = snapshot.fullAt = 0;
    try {
      store(archiveFile, snapshot);
    } catch {
      lastError += ' Không lưu được trạng thái vào thư mục dữ liệu.';
    }
  }
}

// Build a complete replacement separately. Missing posts only count as removals
// when Meta has actually reached the end, never after a failed or repeated page.
async function backfill(job, next) {
  const seen = new Set();
  try {
    while (next && scan === job) {
      const key = JSON.stringify(next);
      if (seen.has(key)) throw error(502, 'Meta trả lại cùng một trang. Sẽ thử đồng bộ lại sau.');
      seen.add(key);
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (scan !== job) return;
      const batch = await readBatch(job.source, next);
      if (scan !== job) return;
      job.checked += batch.rows.length;
      for (const post of publicPosts(batch.rows))
        if (!job.posts.has(post.id)) job.posts.set(post.id, post);
      next = batch.next;
    }
    if (scan === job) publish([...job.posts.values()].sort(newestFirst), job.checked, Date.now());
  } catch (err) {
    if (scan === job) failed(err);
  } finally {
    if (scan === job) scan = null;
  }
}

async function syncPosts(source, full, reconnect = false) {
  const { rows, next } = await readBatch(source);
  const head = publicPosts(rows);
  if (reconnect) save(source);
  scan = null;
  if (!next) return publish(head, rows.length, Date.now());
  // Keep a completed archive intact on disk if its previous sync was interrupted.
  const old = snapshot?.at ? snapshot.posts : [];
  const ids = new Set(rows.map((row) => 'fb-' + row?.id));
  const overlap = old.some((p) => ids.has(p.id));
  const audit = full || !overlap || !available() || !snapshot.fullAt || Date.now() - snapshot.fullAt >= auditPeriod;
  const merged = head.concat(old.filter((p) => !ids.has(p.id))).sort(newestFirst);
  if (!old.length || available())
    publish(merged, Math.max(merged.length, snapshot?.checked || 0, rows.length), audit ? 0 : snapshot.fullAt);
  if (!audit) return;
  // Do not hold a login, settings request or server startup open for the archive.
  scan = { source, checked: rows.length, posts: new Map(head.map((p) => [p.id, p])) };
  void backfill(scan, next);
}

function readPage(url, req, res, send) {
  if (!available()) return send(200, { posts: [] });
  const { revision, posts } = snapshot;
  const cursor = url.searchParams.get('after') || '';
  let start = 0;
  if (cursor) {
    const match = /^(\d{1,15})\.(fb-\d+_\d+)$/.exec(cursor);
    if (!match) throw error(400, 'Vị trí bài viết không hợp lệ.');
    const position = { created: Number(match[1]), id: match[2] };
    let end = posts.length;
    while (start < end) {
      const mid = Math.floor((start + end) / 2);
      if (newestFirst(posts[mid], position) <= 0) start = mid + 1;
      else end = mid;
    }
  }
  const tag = '"' + revision + ':' + cursor + '"';
  res.setHeader('ETag', tag);
  // The CDN may weaken our ETag when it compresses a page of posts.
  const previous = req.headers['if-none-match'];
  if (previous === tag || previous === 'W/' + tag) return res.writeHead(304).end();
  const batch = posts.slice(start, start + pageSize);
  const last = batch.at(-1);
  const next = start + batch.length < posts.length ? last.created + '.' + last.id : null;
  return send(200, { posts: batch, next, total: posts.length });
}
function status() {
  return {
    page: pageId,
    name: config?.name,
    connected: !!config,
    lastError,
    lastSync: snapshot?.at,
    syncing: !!scan,
    scanned: scan?.checked,
    lastFullSync: snapshot?.fullAt,
    count: feed().length,
    checked: snapshot?.checked,
    callback: siteOrigin + base + '/webhook',
    webhook: !!config?.subscribed,
    verified: !!config?.verified,
    verifyToken: config?.secret ? config.verify : undefined,
  };
}
function save(next) {
  store(configFile, next);
  config = next;
}
async function operate(cmd) {
  if (cmd.op === 'disconnect') {
    scan = null;
    rmSync(archiveFile, { force: true });
    rmSync(configFile, { force: true });
    clearTimeout(pending);
    pending = null;
    snapshot = config = null;
    lastError = '';
    return;
  }
  if (cmd.op === 'connect') {
    const token = cmd.token || config?.token;
    const secret = cmd.secret || config?.secret || '';
    if (typeof token !== 'string' || !/^[\x21-\x7e]{16,4096}$/.test(token))
      throw error(400, 'Nhập Page Access Token của Fanpage.');
    if (secret && (typeof secret !== 'string' || !/^[a-f0-9]{32}$/i.test(secret)))
      throw error(400, 'App Secret cần có 32 ký tự hệ thập lục phân.');
    const next = { page: pageId, token, secret };
    const me = await api(next, 'me', { fields: 'id,name' });
    if (me.id !== pageId)
      throw error(422, 'Hãy chọn Fanpage Giới trẻ Thượng Thụy trong “Người dùng hoặc Trang” và dùng mã Trang có ID ' + pageId + '.');
    next.name = me.name;
    if (secret) {
      const same = secret === config?.secret;
      next.verify = same ? config.verify : randomBytes(24).toString('hex');
      next.verified = same && !!config.verified;
      next.subscribed = same && !!config.subscribed;
    }
    return syncPosts(next, true, true);
  }
  if (!config) throw error(409, 'Chưa kết nối Fanpage.');
  if (cmd.op === 'subscribe') {
    if (!config.secret || !config.verified) throw error(409, 'Xác minh địa chỉ Webhook trên Meta trước.');
    const result = await api(config, pageId + '/subscribed_apps', { subscribed_fields: 'feed' }, true);
    if (result.success !== true && result.success !== 'true') throw error(502, 'Meta chưa xác nhận đăng ký.');
    save({ ...config, subscribed: true });
    return;
  }
  if (cmd.op !== 'sync') throw error(400, 'Thao tác không hợp lệ.');
  if (scan) return;
  try {
    await syncPosts(config, cmd.full !== false);
  } catch (err) {
    failed(err);
    throw err;
  }
}
async function run(cmd) {
  if (task) throw error(409, 'Đang đồng bộ, hãy thử lại sau ít giây.');
  task = operate(cmd);
  try {
    await task;
  } finally {
    task = null;
  }
}
function background(full = false) {
  if (config && !task && !scan) run({ op: 'sync', full }).catch(() => {});
}
export function startFanpage() {
  if (timer) return;
  background();
  timer = setInterval(background, period);
  timer.unref();
}

async function body(req, limit) {
  const parts = [];
  let length = 0;
  for await (const part of req) {
    length += part.length;
    if (length > limit) throw error(413, 'Yêu cầu quá lớn.');
    parts.push(part);
  }
  return Buffer.concat(parts);
}
function json(raw) {
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw error(400, 'Dữ liệu không hợp lệ.');
  }
}
async function webhook(req, res, url) {
  if (!config?.secret || !config.verify) throw error(404, 'Webhook chưa được bật.');
  if (req.method === 'GET') {
    const query = url.searchParams,
      challenge = query.get('hub.challenge');
    if (
      query.get('hub.mode') !== 'subscribe' ||
      !challenge ||
      challenge.length > 512 ||
      !equal(query.get('hub.verify_token'), config.verify)
    )
      throw denied();
    if (!config.verified) save({ ...config, verified: true });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end(challenge);
  }
  if (req.method !== 'POST') throw error(405, 'Phương thức không hỗ trợ.');
  const signature = req.headers['x-hub-signature-256'];
  if (!signature) throw denied();
  const raw = await body(req, 1024 * 1024);
  if (!config?.secret || !equal(signature, 'sha256=' + hmac(config.secret, raw))) throw denied();
  const event = json(raw);
  // A signed event is only a wake-up signal. Never publish text from a webhook.
  if (
    event?.object === 'page' &&
    Array.isArray(event.entry) &&
    event.entry.some(
      (e) => String(e.id) === pageId && Array.isArray(e.changes) && e.changes.some((c) => c.field === 'feed'),
    ) &&
    !pending
  ) {
    pending = setTimeout(
      () => {
        pending = null;
        lastSignal = Date.now();
        background(true);
      },
      Math.max(1500, lastSignal + 15000 - Date.now()),
    );
    pending.unref();
  }
  res.end('OK');
}
export async function fanpageRequest(req, res) {
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  try {
    const url = new URL(req.url, siteOrigin);
    if (url.pathname === base + '/webhook') {
      if (preview) connection(req, res);
      else if (!req.socket.encrypted && req.headers['x-forwarded-proto'] !== 'https') throw denied();
      return await webhook(req, res, url);
    }
    const ctx = connection(req, res);
    if (url.pathname === base && req.method === 'GET') return readPage(url, req, res, send);
    if (url.pathname !== base + '/settings' || !['GET', 'POST'].includes(req.method)) throw denied();
    const { user } = await authorize(ctx, null);
    if (!user?.primary) throw denied();
    if (req.method === 'POST') {
      if (req.headers['content-type']?.split(';')[0] !== 'application/json')
        throw error(415, 'Cần dữ liệu JSON.');
      const cmd = json(await body(req, 8192));
      if (!cmd || cmd.actor !== user.id || !(await authorize(ctx, null)).user?.primary) throw denied();
      await run(cmd);
    }
    send(200, status());
  } catch (err) {
    send(err.status || 500, { error: err.status ? err.message : 'Không xử lý được kết nối Fanpage.' });
  }
}
