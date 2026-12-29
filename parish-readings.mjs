import { randomUUID } from 'node:crypto';
import { createReadStream, mkdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { authorize } from './parish-auth.mjs';
import { tagged } from './parish-community.mjs';
import { folder, preview, parishFile, store, denied, error, trim } from './parish-records.mjs';

const directory = join(folder, preview ? 'trial-readings' : 'readings');
const hymns = ['entrance', 'psalm', 'alleluia', 'offertory', 'communion', 'closing'];
const sections = ['readers', 'reader2', 'gospel', ...hymns];
const MB = 1024 * 1024;
const fields = ['text', 'sheet', 'audio'];
const pathFor = (id) => join(directory, id);
const attachments = (section) => fields.map((k) => section?.[k]).filter(Boolean);
export function discardFiles(pages, retained = {}) {
  const keep = new Set(
    Object.values(retained)
      .flatMap(attachments)
      .map((f) => f.id),
  );
  for (const file of Object.values(pages || {}).flatMap(attachments)) {
    if (keep.has(file.id) || !/^[a-f0-9-]{36}$/.test(file.id)) continue;
    try {
      unlinkSync(pathFor(file.id));
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Không thể dọn tệp bài đọc.');
    }
  }
}

function fileType(data, field) {
  const at = (i, s) => data.subarray(i, i + s.length).equals(Buffer.from(s, 'latin1'));
  if (field === 'sheet') {
    if (at(0, '%PDF-') && data.subarray(-2048).includes('%%EOF')) return 'application/pdf';
    if (at(0, '\xff\xd8\xff') && at(data.length - 2, '\xff\xd9')) return 'image/jpeg';
    if (at(0, '\x89PNG\r\n\x1a\n') && at(12, 'IHDR')) return 'image/png';
    if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  } else {
    if (at(0, 'RIFF') && at(8, 'WAVE')) return 'audio/wav';
    if (at(0, 'ID3') || (data[0] === 255 && (data[1] & 0xe6) === 0xe2)) return 'audio/mpeg';
    if (at(4, 'ftyp') && ['M4A ', 'isom', 'mp42'].some((t) => at(8, t))) return 'audio/mp4';
    if (at(0, 'OggS')) return 'audio/ogg';
  }
  throw error(
    415,
    field === 'sheet'
      ? 'Chọn bản PDF hoặc ảnh JPG, PNG, WebP hợp lệ.'
      : 'Chọn bản thu MP3, WAV, M4A hoặc OGG hợp lệ.',
  );
}
async function getForm(req) {
  const type = req.headers['content-type'] || '';
  if (!/^multipart\/form-data;/i.test(type)) throw error(415, 'Cần gửi biểu mẫu bài đọc.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 29 * MB) throw error(413, 'Tệp gửi lên quá lớn.');
    chunks.push(chunk);
  }
  try {
    return await new Response(Buffer.concat(chunks), { headers: { 'content-type': type } }).formData();
  } catch {
    throw error(400, 'Không đọc được biểu mẫu bài đọc.');
  }
}
function serve(req, res, state, id) {
  const file = state.items
    .filter((r) => r.passages)
    .flatMap((r) => Object.values(r.passages))
    .flatMap(attachments)
    .find((f) => f.id === id);
  const size = file && statSync(pathFor(id), { throwIfNoEntry: false })?.size;
  if (!size) throw error(404, 'Tệp đã được gỡ.');
  const headers = {
    'Content-Type': file.type,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Accept-Ranges': 'bytes',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start = 0,
    end = size - 1;
  if (range && (range[1] || range[2])) {
    start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    if (range[1] && range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size });
      res.end();
      return;
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size;
  }
  res.writeHead(headers['Content-Range'] ? 206 : 200, { ...headers, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(pathFor(id), { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

function updateMentions(state, massId, key, ids, user) {
  const mentions = (state.readingMentions ??= {});
  const byPart = (mentions[massId] ??= {});
  const previous = new Map((byPart[key] || []).map((tag) => [tag.recipient, tag]));
  const next = [];
  let added = 0;
  for (const { id } of tagged(ids)) {
    if (previous.has(id)) {
      next.push(previous.get(id));
    } else if (id !== user.id) {
      next.push({ id: randomUUID(), recipient: id, by: user.name, at: Date.now() });
      added++;
    }
  }
  if (next.length) byPart[key] = next;
  else delete byPart[key];
  if (!Object.keys(byPart).length) delete mentions[massId];
  return added;
}

export async function readingRequest(req, res, ctx, read, respond, schedule) {
  const route = req.url.slice('/api/parish/readings/'.length);
  const file = /^file\/([a-f0-9-]{36})$/.exec(route);
  if (file && ['GET', 'HEAD'].includes(req.method)) return serve(req, res, read(), file[1]);
  const source = /^kpv\/(\d{4}-\d\d-\d\d)$/.exec(route);
  if (source && req.method === 'GET') {
    const { fromKpv } = await import('./parish-kpv.mjs');
    return respond(200, await fromKpv(source[1], read));
  }
  const target = /^([a-z0-9-]{1,64})\/([a-z0-9]+)$/.exec(route);
  if (req.method !== 'POST' || !target || !sections.includes(target[2]))
    throw error(404, 'Không tìm thấy mục bài đọc.');
  const [, massId, key] = target;
  const requireBoard = async () => {
    const { user } = await authorize(ctx, { op: 'savePassage', actor: req.headers['x-parish-actor'] });
    if (!user?.verified || user.team !== 'board') throw denied();
    return user;
  };
  await requireBoard();
  const form = await getForm(req);
  const tagsOnly = form.get('mode') === 'tags';
  const remove = form.get('remove') === 'yes';
  if (tagsOnly && remove) throw error(400, 'Yêu cầu không hợp lệ.');
  const title = remove ? '' : trim(form.get('title') || '', 500);
  const text = remove ? '' : trim(form.get('text') || '', 35000).replace(/\r\n?/g, '\n');
  const incoming = {};
  if (text) incoming.text = { data: Buffer.from(text), type: 'text/plain; charset=utf-8' };
  for (const field of ['sheet', 'audio']) {
    const part = form.get(field);
    if (tagsOnly || remove || !part?.size) continue;
    const max = field === 'sheet' ? 8 : 20;
    if (part.size > max * MB) throw error(413, 'Tệp vượt quá ' + max + ' MB.');
    const data = Buffer.from(await part.arrayBuffer());
    incoming[field] = { data, type: fileType(data, field), name: part.name.slice(-160) };
  }
  // Recheck permissions after upload, then perform the version check and commit without yielding.
  const user = await requireBoard();
  const state = read();
  const mass = state.items.find((m) => m.kind === 'mass' && m.id === massId);
  if (!mass) throw error(404, 'Lễ này đã bị xóa.');
  if (form.get('version') !== String(mass.version))
    throw error(409, 'Lễ vừa thay đổi. Hãy giữ lại nội dung, đóng và mở lại trước khi lưu.');
  // A client without a tag picker must not accidentally clear another editor's mentions.
  const syncTags = remove || tagsOnly || form.has('syncTags');
  const added = syncTags ? updateMentions(state, massId, key, remove ? [] : form.getAll('tags'), user) : 0;
  function save() {
    mass.version++;
    state.revision++;
    store(parishFile, state);
  }
  if (tagsOnly) {
    save();
    schedule(state);
    return respond(200, { version: mass.version, added });
  }
  const pages = (mass.passages ??= {});
  const old = pages[key] || {};
  const entry = { title };
  for (const field of ['sheet', 'audio']) {
    if (!remove && old[field] && !form.has('clear_' + field)) entry[field] = old[field];
  }
  if (!remove && !title && !attachments(entry).length && !Object.keys(incoming).length)
    throw error(400, 'Nhập nội dung hoặc chọn tệp để đăng.');
  const created = {};
  try {
    if (Object.keys(incoming).length) mkdirSync(directory, { recursive: true, mode: 0o700 });
    for (const [field, { data, ...meta }] of Object.entries(incoming)) {
      const id = randomUUID();
      writeFileSync(pathFor(id), data, { mode: 0o600, flag: 'wx' });
      created[field] = entry[field] = { id, ...meta };
    }
    if (remove) delete pages[key];
    else pages[key] = entry;
    const slot = hymns.indexOf(key);
    if (slot >= 0 && !remove) mass.songs[slot] = title;
    save();
  } catch (e) {
    discardFiles({ created });
    throw e;
  }
  discardFiles({ old }, { entry });
  if (syncTags) schedule(state);
  respond(200, { version: mass.version, added });
}
