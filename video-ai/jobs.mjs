import { randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { rm, mkdtemp, stat, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const token = () => randomBytes(24).toString('hex');
const secret = process.env.VIDEO_AI_KEY || token();
const publicAccess = process.env.VIDEO_AI_PUBLIC === '1';
const origin = 'https://gioitrethuongthuy.duwn.id.vn';
const webHosts = new Set(['gioitrethuongthuy.duwn.id.vn', 'anton.duwn.id.vn']);
const chunk = 8 * 1024 * 1024;
let current;

export function webAIInfo() {
  if (!publicAccess && !process.env.VIDEO_AI_KEY)
    console.log('Mã AI cho ' + origin + ' (giữ riêng, đổi khi khởi động lại): ' + secret);
}

export function isWeb(req) {
  return (
    webHosts.has(req.headers.host) &&
    (req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https') &&
    (!req.headers.origin || req.headers.origin === `https://${req.headers.host}`) &&
    (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin')
  );
}

export function webStatus() {
  return { remote: true, locked: !publicAccess, busy: !!current };
}

async function dispose(job) {
  if (job.closed) return;
  job.closed = true;
  clearTimeout(job.expiry);
  job.abort.abort();
  if (current === job) current = null;
  await job.running?.catch(() => {});
  await rm(job.dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
}

function touch(job) {
  clearTimeout(job.expiry);
  job.expiry = setTimeout(() => dispose(job), 5 * 60 * 1000);
  job.expiry.unref();
}

export async function sweepAbandoned() {
  const root = tmpdir();
  const dirs = await readdir(root, { withFileTypes: true });
  for (const d of dirs) {
    if (!d.isDirectory() || !/^gxtt-ai-[a-zA-Z0-9]{6}$/.test(d.name)) continue;
    const path = join(root, d.name);
    const info = await stat(path).catch(() => null);
    if (info && Date.now() - info.mtimeMs > 24 * 3600 * 1000)
      await rm(path, { recursive: true, force: true }).catch(() => {});
  }
}

async function execute(job, run) {
  try {
    await run(job.dir, job.abort.signal, (value) => (job.progress = value));
    const result = JSON.parse(await readFile(join(job.dir, 'result.json'), 'utf8'));
    if (result.error) {
      job.error = result.error;
      return;
    }
    const files = [];
    for (const id of result.files || []) {
      if (!['vocals', 'backing', 'speech', 'clean'].includes(id)) throw new Error();
      const { size } = await stat(join(job.dir, id + '.wav'));
      files.push({ id, size });
    }
    job.result = { ...result, files, done: true };
  } catch {
    job.error = 'Không xử lý được âm thanh. Hãy kiểm tra bộ cài AI trên máy chủ.';
  }
}

export async function webJob(req, res, { fail, parseOptions, run, ready, maxSeconds, pcmRate }) {
  const reply = (data) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  };
  if (
    req.method !== 'POST' ||
    req.headers.origin !== `https://${req.headers.host}` ||
    req.headers['content-type'] !== 'application/octet-stream'
  )
    return fail(403, 'Yêu cầu không hợp lệ.');
  const op = req.headers['x-ai-op'];
  if (op === 'start') {
    if (!publicAccess) {
      const key = Buffer.from(req.headers['x-ai-key'] || '', 'base64');
      const expected = Buffer.from(secret);
      if (key.length !== expected.length || !timingSafeEqual(key, expected)) return fail(403, 'Mã AI chưa đúng.');
    }
    if (current) return fail(409, 'Máy chủ đang xử lý một yêu cầu khác. Hãy thử lại sau.');
    if (!ready()) return fail(503, 'Máy chủ chưa cài mô hình AI.');
    const bytes = Number(req.headers['x-ai-size']);
    if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes % 4 || bytes > maxSeconds * pcmRate)
      return fail(413, 'Đoạn âm thanh quá dài.');
    let options;
    try {
      options = parseOptions(req, bytes / pcmRate);
    } catch {
      return fail(400, 'Tham số AI không hợp lệ.');
    }
    const job = { id: token(), bytes, offset: 0, progress: 0, abort: new AbortController() };
    current = job;
    try {
      job.dir = await mkdtemp(join(tmpdir(), 'gxtt-ai-'));
      await writeFile(join(job.dir, 'options.json'), JSON.stringify(options), { mode: 0o600 });
      touch(job);
      return reply({ id: job.id, chunk });
    } catch (err) {
      current = null;
      if (job.dir) await dispose(job);
      throw err;
    }
  }
  const job = current;
  if (!job || req.headers['x-ai-id'] !== job.id) return fail(404, 'Phiên AI đã hết hạn. Hãy chạy lại.');
  touch(job);
  if (op === 'stop') {
    await dispose(job);
    return reply({ ok: true });
  }
  if (op === 'upload') {
    const count = Number(req.headers['x-ai-bytes'] ?? req.headers['content-length']);
    if (
      job.writing ||
      job.running ||
      Number(req.headers['x-ai-offset']) !== job.offset ||
      !Number.isInteger(count) ||
      count <= 0 ||
      count > chunk ||
      job.offset + count > job.bytes
    )
      return fail(400, 'Phần âm thanh không hợp lệ.');
    job.writing = true;
    try {
      let received = 0;
      const limit = new Transform({
        transform(data, encoding, callback) {
          received += data.length;
          if (received > count) return callback(new Error('Invalid chunk length'));
          callback(null, data);
        },
      });
      await pipeline(req, limit, createWriteStream(join(job.dir, 'input.pcm'), { flags: 'a', mode: 0o600 }));
      if (received !== count) throw new Error('Incomplete chunk');
      job.offset += count;
      if (!job.closed && job.offset === job.bytes) job.running = execute(job, run);
      return reply({ offset: job.offset });
    } catch (err) {
      await dispose(job);
      throw err;
    } finally {
      job.writing = false;
    }
  }
  if (op === 'status') return reply(job.result || { progress: job.progress, error: job.error });
  if (op === 'download') {
    const file = job.result?.files.find((f) => f.id === req.headers['x-ai-file']);
    const offset = Number(req.headers['x-ai-offset']);
    if (!file || !Number.isInteger(offset) || offset < 0 || offset >= file.size)
      return fail(400, 'Tệp không hợp lệ.');
    const end = Math.min(file.size, offset + chunk) - 1;
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': end - offset + 1 });
    return pipeline(createReadStream(join(job.dir, file.id + '.wav'), { start: offset, end }), res);
  }
  return fail(400, 'Thao tác không hợp lệ.');
}
