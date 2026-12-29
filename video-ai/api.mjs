import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';
import { isWeb, webJob, webStatus } from './jobs.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const python = join(here, '..', '.video-ai', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const modelRoot = join(here, '..', 'models', 'video-ai');
const models = JSON.parse(readFileSync(join(here, 'models.json'), 'utf8'));
const voicesPath = join(here, '..', 'models', 'video-ai', 'voices.json');
function voices() {
  let presets = [];
  try {
    presets = JSON.parse(readFileSync(voicesPath, 'utf8'));
  } catch {
    return presets;
  }
  // Only the server operator can add private, approved reference pairs.
  const dir = join(modelRoot, 'speakers');
  if (!existsSync(dir)) return presets;
  const custom = [];
  for (const file of readdirSync(dir).sort()) {
    if (!/^[a-zA-Z0-9_-]{1,64}\.json$/.test(file)) continue;
    try {
      const key = file.slice(0, -5);
      const info = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      if (info.consent !== true || !info.name?.trim() || !statSync(join(dir, key + '.wav')).isFile()) continue;
      custom.push({ id: 'sample:' + key, name: info.name, description: info.description || 'Giọng riêng' });
    } catch {
      /* Ignore incomplete installs. */
    }
  }
  return [...custom, ...presets];
}
const maxSeconds = 1200;
const pcmRate = 48000 * 4; // signed 16-bit stereo, two channels
const install = 'Chạy cai-ai-video.bat trong thư mục ứng dụng để cài hoặc sửa mô hình.';
let busy = false;

function ready() {
  return (
    existsSync(python) &&
    models.every((repo) =>
      Object.entries(repo.files).every(
        ([name, meta]) => statSync(join(modelRoot, name), { throwIfNoEntry: false })?.size === meta.size,
      ),
    )
  );
}

function local(req) {
  const host = req.headers.host;
  const scheme = req.socket.encrypted ? 'https' : 'http';
  return (
    ['127.0.0.1', '::ffff:127.0.0.1', '::1'].includes(req.socket.remoteAddress) &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(host) &&
    !req.headers['x-forwarded-proto'] &&
    !req.headers['x-forwarded-for'] &&
    !req.headers['cf-connecting-ip'] &&
    (!req.headers.origin || req.headers.origin === scheme + '://' + host) &&
    (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin')
  );
}

function parseOptions(req, seconds) {
  const options = JSON.parse(Buffer.from(req.headers['x-video-ai'], 'base64').toString('utf8'));
  if (!['separate', 'captions', 'clone', 'speak', 'denoise'].includes(options.task)) throw new Error();
  if (options.task === 'clone' || options.task === 'speak') {
    if (options.task === 'clone' && (options.consent !== true || seconds < 3 || seconds > 8)) throw new Error();
    if (options.task === 'speak' && (!voices().some((v) => v.id === options.voice) || seconds > 1))
      throw new Error();
    if (
      typeof options.text !== 'string' ||
      !options.text.trim() ||
      options.text.length > 800 ||
      !Number.isFinite(options.speed) ||
      options.speed < 0.7 ||
      options.speed > 1.4
    )
      throw new Error();
  }
  return options;
}

function run(dir, signal, onProgress) {
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-I', '-X', 'utf8', '-u', join(here, 'worker.py')], {
      cwd: dir,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        HF_HUB_OFFLINE: '1',
        HF_HUB_DISABLE_TELEMETRY: '1',
        GRADIO_ANALYTICS_ENABLED: 'False',
        OMP_NUM_THREADS: '4',
        OPENBLAS_NUM_THREADS: '1',
        TEMP: dir,
        TMP: dir,
        TMPDIR: dir,
      },
    });
    const stop = () => child.kill();
    signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 2 * 60 * 60 * 1000);
    const lines = createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      const match = /^progress (\d{1,3})$/.exec(line);
      if (match && !signal.aborted) onProgress(+match[1]);
    });
    // Do not log submitted transcripts or path names from model errors.
    let kind = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      const type = chunk.match(/(?:^|\n)(\w+(?:Error|Exception)):/);
      if (type) kind = type[1];
    });
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      if (code === 0) resolve();
      else reject(new Error(kind || 'AI process stopped'));
    });
    if (signal.aborted) stop();
  });
}

export async function handleVideoAI(req, res) {
  const fail = (code, error) => {
    if (res.destroyed || res.writableEnded) return;
    if (!res.headersSent) res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error }) + '\n');
  };
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const remote = isWeb(req);
  if (!remote && !local(req)) return fail(403, 'Hãy mở ứng dụng qua https://gioitrethuongthuy.duwn.id.vn hoặc localhost.');
  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(
      JSON.stringify({
        ready: ready(),
        busy,
        maxSeconds,
        install,
        voices: voices(),
        ...(remote ? webStatus() : {}),
      }),
    );
  }
  if (remote) {
    if (busy && req.headers['x-ai-op'] === 'start') return fail(409, 'Máy chủ đang bận. Hãy thử lại sau.');
    return webJob(req, res, { fail, parseOptions, run, ready, maxSeconds, pcmRate });
  }
  if (req.method !== 'POST' || !req.headers.origin || req.headers['content-type'] !== 'application/octet-stream')
    return fail(400, 'Yêu cầu không hợp lệ.');
  const bytes = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes % 4 || bytes > maxSeconds * pcmRate)
    return fail(413, 'Đoạn âm thanh phải dài tối đa 20 phút.');
  let options;
  try {
    options = parseOptions(req, bytes / pcmRate);
  } catch {
    return fail(400, 'Kiểm tra tác vụ, nội dung, xác nhận quyền dùng giọng và thời lượng mẫu.');
  }
  if (!ready()) return fail(503, install);
  if (busy || webStatus().busy) return fail(409, 'Máy đang xử lý một tác vụ AI. Hãy thử lại sau.');
  busy = true;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), 'gxtt-ai-'));
    await writeFile(join(dir, 'options.json'), JSON.stringify(options), { mode: 0o600 });
    await pipeline(req, createWriteStream(join(dir, 'input.pcm'), { mode: 0o600 }));
    if (res.destroyed) return;
    res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
    res.write('{"progress":0}\n');
    const cancel = new AbortController();
    res.once('close', () => cancel.abort());
    await run(dir, cancel.signal, (value) => res.write(JSON.stringify({ progress: value }) + '\n'));
    if (res.destroyed) return;
    const result = JSON.parse(await readFile(join(dir, 'result.json'), 'utf8'));
    if (result.error) return fail(422, result.error);
    const files = [];
    for (const id of result.files || []) {
      if (!['vocals', 'backing', 'speech', 'clean'].includes(id)) throw new Error('Unexpected output');
      const { size } = await stat(join(dir, id + '.wav'));
      files.push({ id, size });
    }
    // A small JSON line identifies the exact number of WAV bytes following it.
    res.write(JSON.stringify({ ...result, files, done: true }) + '\n');
    for (const { id } of files) await pipeline(createReadStream(join(dir, id + '.wav')), res, { end: false });
    res.end();
  } catch (err) {
    if (!res.destroyed) {
      console.warn('Video AI:', options.task, err.code || err.message);
      fail(500, 'Không xử lý được âm thanh. Thử đoạn ngắn hơn hoặc kiểm tra lại bộ cài AI.');
    }
  } finally {
    busy = false;
    if (dir)
      await rm(dir, { recursive: true, force: true, maxRetries: 4 }).catch(() =>
        console.warn('Chưa dọn được thư mục tạm AI.'),
      );
  }
}
