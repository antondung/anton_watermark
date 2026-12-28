import { assignmentPeople, linkMember } from './parish-directory.mjs';
import { directory, importDirectory, parishFile as file } from './parish-records.mjs';
import { accountList } from './parish-auth.mjs';
import {
  changeCommunity,
  communityView,
  communityOps,
  markChanged,
  anonymizeInbox,
} from './parish-community.mjs';
import {
  reminderView,
  dispatchReminders,
  deviceSettings,
  deviceOps,
  labels,
  watchReminders,
} from './parish-push/index.mjs';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { authorize, folder, preview, connection, denied, store, error, trim } from './parish-auth.mjs';

const catalog = join(folder, 'calendar-2027.json');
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
    if (
      !Array.isArray(data.teams) ||
      data.teams.length < 1 ||
      data.teams.length > 4 ||
      !data.teams.every((t) => ['media', 'liturgy', 'charity', 'board'].includes(t))
    )
      throw error(400, 'Chọn ít nhất một ban phụ trách.');
    if (!['todo', 'doing', 'done'].includes(data.status)) throw error(400, 'Trạng thái không hợp lệ.');
    Object.assign(item, {
      teams: [...new Set(data.teams)],
      status: data.status,
      owner: data.assignees?.length ? '' : trim(data.owner ?? '', 200),
    });
  } else {
    if (data.time == null) data.time = '';
    if (data.time !== '' && (typeof data.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)))
      throw error(400, 'Chọn giờ lễ hợp lệ.');
    item.time = data.time;
    item.solemn = data.solemn === true;
    for (const field of ['place', 'service', 'readers', 'reader2', 'psalm', 'prayer', 'choir'])
      item[field] = trim(data[field] ?? '', 300);
    if (!Array.isArray(data.songs) || data.songs.length !== 6) throw error(400, 'Cần đủ sáu mục thánh ca.');
    item.songs = data.songs.map((s) => trim(s, 500));
  }
  return item;
}

function read() {
  let state;
  if (existsSync(file)) state = load(file);
  else {
    const old = join(folder, 'preview.json');
    const items = preview && existsSync(old) ? load(old).items.filter((i) => !i.sample) : [];
    state = { revision: 0, items };
  }
  if (anonymizeInbox(state)) {
    state.revision++;
    store(file, state);
  }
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
    state.revision++;
    store(file, state);
  }
  return state;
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
    next.assignedAt = Object.fromEntries(
      next.assignees.map((id) => [id, (saved?.status !== 'done' && saved?.assignedAt?.[id]) || Date.now()]),
    );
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
  else if (op === 'delete') state.items.splice(i, 1);
  else state.items[i] = { ...saved, ...next, version: version + 1 };
  markChanged(state);
}
async function body(req) {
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
      'linkMember',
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
  return () => {
    const now = Date.now();
    for (const mass of items) {
      if (mass.kind !== 'mass') continue;
      for (const field of ['readers', 'reader2']) {
        const account = mass.links?.[field];
        if (previous.get(mass.id)?.[field] === account) continue;
        if (account && !account.startsWith('person-')) (mass.readingAt ??= {})[field] = now;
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
    if (req.url === '/api/parish/events') {
      if (req.method !== 'GET') throw error(405, 'Phương thức không hỗ trợ.');
      return watchReminders(res, (await authorize(ctx, null)).user);
    }
    if (!['GET', 'POST'].includes(req.method)) throw error(405, 'Phương thức không hỗ trợ.');
    const cmd = req.method === 'POST' ? await body(req) : null;
    const auth = await authorize(ctx, cmd);
    const state = read();
    let user = auth.user;
    if (cmd?.op === 'importDirectory') {
      importDirectory(cmd.rows, user);
    } else if (['create', 'update', 'delete', 'linkMember'].includes(cmd?.op) || communityOps.includes(cmd?.op)) {
      const recordAssignments = trackReadings(state.items);
      if (cmd.op === 'linkMember') {
        linkMember(state, cmd, user);
        markChanged(state);
      } else if (communityOps.includes(cmd.op)) changeCommunity(state, cmd, user);
      else change(state, cmd, user);
      recordAssignments();
      state.revision++;
      store(file, state);
      schedule(state);
      if (cmd.op === 'linkMember') {
        user = auth.user = accountList().find((a) => a.id === user.id);
      }
    }
    if (deviceOps.includes(cmd?.op) || cmd?.op === 'logout' || cmd?.op === 'saveUser')
      deviceSettings(auth.signedOut || user, cmd);
    delete auth.signedOut;
    const revision = state.revision;
    const tag = (user?.id || 'public') + '-' + revision;
    const unchanged = !cmd && req.headers['x-parish-revision'] === tag;
    const items = unchanged
      ? undefined
      : state.items
          .filter((r) => user || r.kind === 'mass')
          .map((r) => {
            if (r.kind === 'task') {
              const { assignees = [], assignedAt, ...row } = r;
              row.assignees = user.team === 'board' ? assignees : assignees.filter((id) => id === user.id);
              return row;
            }
            if (!r.links) return r;
            const { links, readingAt, ...row } = r;
            if (user?.team === 'board') return { ...row, links };
            if (user) {
              row.links = Object.fromEntries(Object.entries(links).filter(([, id]) => id === user.id));
              row.assigned = Object.keys(links).filter((f) => links[f]);
            }
            return row;
          });
    respond(200, {
      ...auth,
      ...(user?.team === 'board' ? { directory: directory(state), accounts: accountList() } : {}),
      revision,
      items,
      posts: communityView(state, user),
      ...(user ? reminderView(user) : {}),
    });
  } catch (err) {
    respond(err.status || 500, {
      error: err.status ? err.message : 'Không thể đọc hoặc ghi dữ liệu. Kiểm tra bộ nhớ máy chủ.',
    });
  }
}
function schedule(state) {
  dispatchReminders(state.items).catch(() => console.error('Không thể xử lý nhắc lịch.'));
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
