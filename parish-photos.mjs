import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { folder, preview, denied, error } from './parish-records.mjs';

const root = join(folder, preview ? 'trial-photos' : 'photos');
const staged = new Map();
export const canEditAlbum = (user) => !!user?.verified && (user.media || user.team === 'board');
const valid = (id) => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id);
const filename = (id) => join(root, id + '.jpg');
function discard(id) {
  staged.delete(id);
  try {
    unlinkSync(filename(id));
  } catch {}
}
export function cleanPhotos(before, after) {
  for (const id of after) staged.delete(id);
  for (const id of before) if (valid(id) && !after.includes(id)) discard(id);
}
export function validatePhotos(ids, old, user) {
  if (!Array.isArray(ids) || ids.length > 8 || new Set(ids).size !== ids.length)
    throw error(400, 'Tối đa 8 ảnh khác nhau.');
  for (const id of ids) {
    if (!valid(id) || (!old.includes(id) && staged.get(id) !== user.id) || !existsSync(filename(id)))
      throw error(400, 'Ảnh không còn hợp lệ. Vui lòng chọn lại.');
  }
  return ids;
}
export async function photoRequest(req, res, user, state) {
  if (req.method === 'POST' && req.url === '/api/parish/photos') {
    if (!user?.verified) throw denied();
    if (req.headers['content-type'] !== 'image/jpeg') throw error(415, 'Ảnh cần định dạng JPEG.');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 2000000) throw error(413, 'Ảnh quá lớn.');
      chunks.push(chunk);
    }
    const data = Buffer.concat(chunks);
    if (data.length < 32 || data.readUInt16BE(0) !== 0xffd8 || data.readUInt16BE(size - 2) !== 0xffd9)
      throw error(400, 'Ảnh không hợp lệ.');
    // Up to 12 pictures, each with a full and small version before and after cropping.
    if ([...staged.values()].filter((owner) => owner === user.id).length >= (canEditAlbum(user) ? 48 : 24))
      throw error(429, 'Có quá nhiều ảnh đang chờ đăng.');
    const id = randomUUID();
    mkdirSync(root, { recursive: true, mode: 0o700 });
    writeFileSync(filename(id), data, { mode: 0o600, flag: 'wx' });
    staged.set(id, user.id);
    setTimeout(() => {
      if (staged.has(id)) discard(id);
    }, 30 * 60000).unref();
    res.writeHead(201, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ id }));
    return;
  }
  const id = req.url.slice('/api/parish/photos/'.length);
  if (
    !['GET', 'HEAD'].includes(req.method) ||
    !valid(id) ||
    (!Object.values(state.album || {}).some((entry) =>
      entry.photos?.includes(id) || (canEditAlbum(user) && entry.original?.photos?.includes(id))) &&
      !(state.posts || []).some(
        (p) => (p.type === 'public' || (p.type === 'post' && user?.verified)) && p.photos?.includes(id),
      )) ||
    !existsSync(filename(id))
  )
    throw error(404, 'Không tìm thấy ảnh.');
  const bytes = readFileSync(filename(id));
  res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': bytes.length,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'no-store',
  });
  res.end(req.method === 'HEAD' ? undefined : bytes);
}
