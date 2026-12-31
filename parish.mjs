import { photoRequest, cleanPhotos } from './parish-photos.mjs';
import { albumCards } from './webapp/parish/public.js';
import { assignmentPeople, detachLogin, linkMember, memberOps, directoryView } from './parish-directory.mjs';
import { importDirectory, parishFile as file } from './parish-records.mjs';
import { accountList, activeMembers, deleteLogin } from './parish-auth.mjs';
import {
  changeCommunity,
  memberTags,
  communityAlerts,
  communityView,
  communityOps,
  markChanged,
  anonymizeInbox,
} from './parish-community.mjs';
import {
  reminderView,
  pushDeviceCounts,
  dispatchReminders,
  deviceSettings,
  deviceOps,
  labels,
  instantDuties,
  watchReminders,
  closeAccountStreams,
} from './parish-push/index.mjs';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { authorize, folder, preview, connection, denied, store, error, trim } from './parish-auth.mjs';

const catalog = join(folder, 'calendar-2027.json');
const massDefaults = { time: '20:00', place: 'Nhà Thờ Giáo Xứ Thượng Thụy' };
const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
export function validateItem(data) {
  if (!data || !['task', 'mass'].includes(data.kind)) throw error(400, 'Loại dữ liệu không hợp lệ.');
  const item = {
    kind: data.kind,
    title: trim(data.title, 150, true),
    date: trim(data.date, 10),
    note: trim(data.note ?? '', 3000),
  };
  if (item.date || data.kind === 'mass') {
    const d = new Date(item.date + 'T00:00:00Z');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      !Number.isFinite(+d) ||
      d.toISOString().slice(0, 10) !== item.date
    )
      throw error(400, 'Ngày không hợp lệ.');
  }
  if (item.kind === 'task') {
    const everyone = data.everyone === true;
    if (
      !Array.isArray(data.teams) ||
      (!everyone && data.teams.length < 1) ||
      data.teams.length > 4 ||
      !data.teams.every((t) => ['media', 'liturgy', 'charity', 'board'].includes(t))
    )
      throw error(400, 'Chọn ít nhất một ban phụ trách.');
    if (!['todo', 'doing', 'done'].includes(data.status)) throw error(400, 'Trạng thái không hợp lệ.');
    if (data.pinned === true && !everyone) throw error(400, 'Chỉ ghim được công việc của toàn giới trẻ.');
    Object.assign(item, {
      everyone,
      pinned: everyone && data.pinned === true && data.status !== 'done',
      teams: [...new Set(data.teams)],
      status: data.status,
      owner: data.assignees?.length ? '' : trim(data.owner ?? '', 200),
    });
  } else {
    const time = trim(data.time ?? '', 5) || massDefaults.time;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      throw error(400, 'Chọn giờ lễ hợp lệ.');
    item.time = time;
    item.place = trim(data.place ?? '', 300) || massDefaults.place;
    item.solemn = data.solemn === true;
    for (const field of ['service', 'readers', 'reader2', 'psalm', 'prayer'])
      item[field] = trim(data[field] ?? '', 300);
    if (!Array.isArray(data.songs) || data.songs.length !== 6) throw error(400, 'Cần đủ sáu mục thánh ca.');
    item.songs = data.songs.map((s) => trim(s, 500));
  }
  return item;
}

function fillMassDefaults(state) {
  const timed = new Set();
  for (const mass of state.items) {
    if (mass.kind !== 'mass') continue;
    if (!mass.time) {
      mass.time = massDefaults.time;
      timed.add(mass.id);
    }
    if (!mass.place?.trim()) mass.place = massDefaults.place;
  }
  // Keep open swaps tied to the same Mass when its previously empty time is filled.
  for (const post of state.posts || []) {
    if (!['open', 'pending'].includes(post.status)) continue;
    for (const slot of [post.slot, post.exchange]) {
      if (slot && !slot.time && timed.has(slot.massId)) slot.time = massDefaults.time;
    }
  }
  state.massDefaultsApplied = true;
}
function read() {
  let state;
  if (existsSync(file)) state = load(file);
  else {
    const old = join(folder, 'preview.json');
    const items = preview && existsSync(old) ? load(old).items.filter((i) => !i.sample) : [];
    state = { revision: 0, items };
  }
  let changed = anonymizeInbox(state);
  if (!state.calendar2027 && existsSync(catalog)) {
    const rows = load(catalog);
    if (rows.length !== 497) throw new Error('Incomplete 2027 calendar');
    state.items.push(
      ...rows.map((r) => ({
        ...validateItem(r),
        id: r.id,
        version: 1,
        sourceRow: r.sourceRow,
        provisional: r.provisional,
      })),
    );
    state.calendar2027 = true;
    changed = true;
  }
  if (!state.massDefaultsApplied) {
    fillMassDefaults(state);
    changed = true;
  }
  if (changed) {
    state.revision++;
    store(file, state);
  }
  return state;
}
// Only the published thumbnails and the two title lines belong on the home page.
export function albumHighlights(state) {
  const entries = (state || read()).album || {};
  return albumCards.map(({ key, source, title, accent }) => {
    const saved = entries[key];
    return {
      url: saved?.photos ? '/api/parish/photos/' + saved.photos[1]
        : '/portfolio/album/' + (saved?.source || source) + '-sm.webp',
      title: saved?.title ?? title,
      accent: saved?.accent ?? accent,
    };
  });
}
// Only these public fields may appear in the initial HTML, even for a signed-in request.
export function upcomingMasses() {
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  return read().items
    .filter((m) => m.kind === 'mass' && m.date >= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, 7)
    .map(({ date, time, title, place }) => ({ date, time, title, place }));
}
function change(state, command, user) {
  const { op, id, version, item } = command;
  if (user?.team !== 'board') throw denied();
  const i = op === 'create' ? -1 : state.items.findIndex((r) => r.id === id);
  const saved = state.items[i];
  if (op !== 'create') {
    if (!saved) throw error(404, 'Không tìm thấy mục này.');
    if (saved.version !== version)
      throw error(409, 'Mục này vừa được sửa. Sao chép thay đổi của bạn, sau đó đóng và mở lại.');
  }
  const next = op === 'delete' ? null : validateItem(item);
  if (saved && next && saved.kind !== next.kind) throw error(400, 'Sai loại dữ liệu.');
  if (next?.kind === 'task') {
    const ids = item.assignees ?? [];
    if (!Array.isArray(ids)) throw error(400, 'Danh sách người phụ trách không hợp lệ.');
    const entries = new Map(assignmentPeople(state).map((u) => [u.id, u.name]));
    next.assignees = [...new Set(ids)];
    if (next.assignees.some((id) => !entries.has(id)))
      throw error(400, 'Người phụ trách không còn hoạt động. Vui lòng chọn lại.');
    if (next.assignees.length) next.owner = next.assignees.map((id) => entries.get(id)).join(', ');
    // Keep the broadcast audience private and separate from the named coordinators.
    // A pin or an ordinary edit must not broadcast again, including for pre-upgrade tasks.
    const now = Date.now();
    const continuing = saved && saved.status !== 'done';
    const notify = new Set(next.assignees);
    const newBroadcast = next.everyone && !(continuing && saved.everyone);
    if (next.everyone && next.status !== 'done') {
      if (newBroadcast) {
        for (const { id } of activeMembers()) notify.add(id);
      } else {
        for (const id of Object.keys(saved.assignedAt || {})) notify.add(id);
      }
    }
    next.assignedAt = Object.fromEntries([...notify].map((id) => {
      const keep = continuing && !newBroadcast && (next.everyone || saved.assignees?.includes(id));
      return [id, (keep && saved.assignedAt?.[id]) || now];
    }));
  }
  if (next?.kind === 'mass') {
    next.links = {};
    const entries = assignmentPeople(state);
    for (const f of Object.keys(labels)) {
      const account = item.links?.[f];
      if (!account) continue;
      const member = entries.find((u) => u.id === account);
      if (!member) throw error(400, 'Thành viên không còn hoạt động. Chọn người khác.');
      next[f] = member.name;
      next.links[f] = member.id;
    }
  }
  if (op === 'create') state.items.unshift({ ...next, id: randomUUID(), version: 1 });
  else if (op === 'delete') {
    state.items.splice(i, 1);
    if (state.readingMentions) delete state.readingMentions[id];
  }
  else state.items[i] = { ...saved, ...next, version: version + 1 };
  markChanged(state);
}
async function body(req, album = false) {
  if ((req.headers['content-type'] || '').split(';')[0] !== 'application/json')
    throw error(415, 'Cần dữ liệu JSON.');
  const chunks = [];
  let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    if (bytes > 48000) throw error(413, 'Nội dung quá dài.');
    chunks.push(part);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {}
  if (album) {
    if (data?.op !== 'saveAlbum') throw error(400, 'Thao tác không hợp lệ.');
    return data;
  }
  if (
    ![
      'setup',
      'register',
      ...communityOps,
      ...deviceOps,
      'login',
      'logout',
      'addUser',
      'saveUser',
      'deleteUser',
      ...memberOps,
      'importDirectory',
      'password',
      'create',
      'update',
      'delete',
    ].includes(data?.op)
  )
    throw error(400, 'Thao tác không hợp lệ.');
  return data;
}
// Compare the final assignments, including approved swaps and newly linked profiles.
function trackReadings(items) {
  const previous = new Map(items.filter((r) => r.kind === 'mass').map((r) => [r.id, { ...r.links }]));
  return (swap = false) => {
    const now = Date.now();
    for (const mass of items) {
      if (mass.kind !== 'mass') continue;
      for (const field of instantDuties) {
        const account = mass.links?.[field];
        if (previous.get(mass.id)?.[field] === account) continue;
        // Swaps have their own immediate receipt. Scheduled reminders still follow the new links.
        if (!swap && account && !account.startsWith('person-')) (mass.readingAt ??= {})[field] = now;
        else if (mass.readingAt) delete mass.readingAt[field];
      }
    }
  };
}
export async function parishApi(req, res) {
  const respond = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    res.end(JSON.stringify(data));
  };
  try {
    const ctx = connection(req, res);
    if (req.url.startsWith('/api/parish/readings/')) {
      const { readingRequest } = await import('./parish-readings.mjs');
      return await readingRequest(req, res, ctx, read, respond, schedule);
    }
    if (req.url.startsWith('/api/parish/photos')) {
      const { user } = await authorize(ctx, null);
      await photoRequest(req, res, user, req.method === 'POST' ? null : read());
      return;
    }
    if (req.url === '/api/parish/events') {
      if (req.method !== 'GET') throw error(405, 'Phương thức không hỗ trợ.');
      return watchReminders(res, (await authorize(ctx, null)).user);
    }
    if (!['GET', 'POST'].includes(req.method)) throw error(405, 'Phương thức không hỗ trợ.');
    const album = req.url === '/api/parish/album';
    const cmd = req.method === 'POST' ? await body(req, album) : null;
    // Keep the main site available during a partial rollout of the album.
    // Load before reading state so concurrent edits cannot race across an await.
    const albumApi = album ? await import('./parish-album.mjs') : null;
    const readingsApi = cmd?.op === 'delete' ? await import('./parish-readings.mjs') : null;
    const auth = await authorize(ctx, cmd);
    const state = read();
    let user = auth.user;
    if (albumApi) {
      if (cmd) albumApi.updateAlbum(state, cmd, user);
      respond(200, albumApi.albumView(state, user));
      return;
    }
    if (deviceOps.includes(cmd?.op) && !user?.verified) throw denied();
    if (cmd?.op === 'importDirectory') {
      importDirectory(cmd.rows, user);
    } else if (['create', 'update', 'delete', 'deleteUser', ...memberOps].includes(cmd?.op) || communityOps.includes(cmd?.op)) {
      const recordAssignments = trackReadings(state.items);
      const deletedPages = readingsApi && state.items.find(r => r.id === cmd.id)?.passages;
      const oldPhotos = ['editPost', 'removePost'].includes(cmd.op)
        ? state.posts?.find((p) => p.id === cmd.post)?.photos || []
        : [];
      if (memberOps.includes(cmd.op) || cmd.op === 'deleteUser') {
        if (cmd.op === 'deleteUser') detachLogin(state, cmd, user);
        else linkMember(state, cmd, user);
        markChanged(state);
      } else if (communityOps.includes(cmd.op)) changeCommunity(state, cmd, user);
      else change(state, cmd, user);
      recordAssignments(cmd.op === 'volunteer');
      state.revision++;
      if (cmd.op === 'deleteUser') {
        deleteLogin(ctx, cmd, () => store(file, state));
        closeAccountStreams(cmd.id);
      } else store(file, state);
      if (deletedPages) readingsApi.discardFiles(deletedPages);
      if (['publish', 'editPost', 'removePost'].includes(cmd.op)) {
        const after = cmd.op === 'publish' ? state.posts[0] : state.posts.find((p) => p.id === cmd.post);
        cleanPhotos(oldPhotos, after?.photos || []);
      }
      schedule(state);
      if (memberOps.includes(cmd.op)) {
        user = auth.user = accountList().find((a) => a.id === user.id);
      }
    }
    if (cmd?.op === 'saveUser') schedule(state);
    if (deviceOps.includes(cmd?.op) || cmd?.op === 'logout' || cmd?.op === 'saveUser')
      Object.assign(auth, deviceSettings(auth.signedOut || user, cmd));
    delete auth.signedOut;
    const revision = state.revision;
    const tag = (user?.id || 'public') + '-' + revision;
    const unchanged = !cmd && req.headers['x-parish-revision'] === tag;
    const items = unchanged
      ? undefined
      : state.items
          .filter((r) => user?.verified || r.kind === 'mass')
          .map((r) => {
            if (r.kind === 'task') {
              const { assignees = [], assignedAt, ...row } = r;
              row.assignees = user.team === 'board' ? assignees : assignees.filter((id) => id === user.id);
              return row;
            }
            const { links: raw, readingAt, choir, ...row } = r;
            // The calendar and files are public. Only board accounts can manage the recipient list.
            const mentions = state.readingMentions?.[r.id];
            if (mentions && user?.team === 'board') {
              row.readingTags = Object.fromEntries(
                Object.entries(mentions).map(([key, tags]) => [key, tags.map((tag) => tag.recipient)]),
              );
            }
            if (!raw) return row;
            const { choir: oldChoir, ...links } = raw;
            if (user?.team === 'board') return { ...row, links };
            if (user?.verified) {
              row.links = Object.fromEntries(Object.entries(links).filter(([, id]) => id === user.id));
              row.assigned = Object.keys(links).filter((f) => links[f]);
            }
            return row;
          });
    const devices = user?.primary ? pushDeviceCounts() : null;
    respond(200, {
      ...auth,
      ...(user?.verified ? { directory: directoryView(state, user) } : {}),
      ...(user?.primary ? { accounts: accountList().map((a) => ({
        ...a, pushDevices: a.verified && !a.disabled ? devices.get(a.id) || 0 : 0,
      })) } : {}),
      ...(user?.team === 'board' ? { candidates: assignmentPeople(state), massDefaults } : {}),
      ...(user?.verified ? { tagPeople: memberTags(user) } : {}),
      revision,
      albumHighlights: albumHighlights(state),
      items,
      posts: communityView(state, user),
      ...(user?.verified ? reminderView(user) : {}),
    });
  } catch (err) {
    respond(err.status || 500, {
      error: err.status ? err.message : 'Không thể đọc hoặc ghi dữ liệu. Kiểm tra bộ nhớ máy chủ.',
    });
  }
}
function schedule(state) {
  dispatchReminders(state.items, Date.now(), undefined, communityAlerts(state.posts), state.readingMentions).catch(() =>
    console.error('Không thể xử lý nhắc lịch.'),
  );
}
export function startReminders() {
  const tick = () => {
    try {
      schedule(read());
    } catch {
      console.error('Không thể đọc lịch phục vụ.');
    }
  };
  tick();
  setInterval(tick, 60000).unref();
}
