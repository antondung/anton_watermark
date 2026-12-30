import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const folder = process.env.PARISH_DATA_DIR || fileURLToPath(new URL('./parish-data/', import.meta.url));
export const preview = process.env.LOCAL_PREVIEW === '1';
export const parishFile = join(folder, preview ? 'trial.json' : 'parish.json');
export const error = (status, message) => Object.assign(new Error(message), { status });
export const denied = () => error(403, 'Tài khoản của bạn không có quyền thực hiện thao tác này.');
export const trim = (v, n, required = false) => {
  if (typeof v !== 'string' || v.length > n || (required && !v.trim()))
    throw error(400, 'Kiểm tra nội dung và độ dài các trường.');
  return v.trim();
};
export function store(path, state) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  writeFileSync(path + '.tmp', JSON.stringify(state), { mode: 0o600 });
  renameSync(path + '.tmp', path);
  if (path === parishFile || path === directoryFile) linkedIndex = undefined;
}

const directoryFile = join(folder, 'member-directory.json');
const teams = ['board', 'media', 'liturgy', 'charity'];

// Team membership comes from the private roster, never from a registration or display name.
function validateDirectory(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 200)
    throw error(400, 'Cần danh sách từ 1 đến 200 hồ sơ.');
  const ids = new Set();
  return rows.map((row) => {
    const { id, name, kind, positions, note } = row ?? {};
    if (
      typeof id !== 'string' ||
      !/^person-[a-f0-9-]{36}$/.test(id) ||
      ids.has(id) ||
      !['member', 'music', 'adviser'].includes(kind) ||
      !positions ||
      typeof positions !== 'object' ||
      Array.isArray(positions) ||
      Object.keys(positions).some((k) => !teams.includes(k))
    )
      throw error(400, 'Hồ sơ thành viên không hợp lệ hoặc trùng mã.');
    ids.add(id);
    const duties = Object.fromEntries(
      teams.filter((team) => Object.hasOwn(positions, team)).map((team) => [team, trim(positions[team], 160)]),
    );
    return { id, name: trim(name, 100, true), kind, positions: duties, note: trim(note ?? '', 160) };
  });
}

export function importDirectory(rows, user) {
  if (!user?.primary) throw denied();
  if (existsSync(directoryFile)) throw error(409, 'Máy chủ đã có danh sách thành viên.');
  store(directoryFile, validateDirectory(rows));
}

export function directory(state) {
  const base = existsSync(directoryFile)
    ? validateDirectory(JSON.parse(readFileSync(directoryFile, 'utf8')))
    : [];
  const profiles = new Map(base.map((p) => [p.id, p]));
  for (const [id, entry] of Object.entries(state.profiles || {})) {
    if (entry) profiles.set(id, entry);
    else profiles.delete(id);
  }
  return [...profiles.values()].map((p) => ({
    version: state.profileVersions?.[p.id] || 1,
    ...p,
    name: state.memberNames?.[p.id] ?? p.name,
    accountId: state.memberAccounts?.[p.id] || '',
    access: state.memberAccess?.[p.id] === 'board' ? 'board' : 'member',
    mediaTeam: state.memberMedia?.[p.id] ??
      (Object.hasOwn(p.positions, 'media') || p.note.toLocaleLowerCase('vi') === 'thành viên ban truyền thông'),
  }));
}

export function editProfile(state, id, data) {
  const [row] = validateDirectory([{ ...data, id }]);
  if (row.kind === 'adviser' && Object.keys(row.positions).length)
    throw error(400, 'Bỏ chọn các ban trước khi chuyển sang Sơ đồng hành.');
  (state.profiles ??= {})[id] = row;
  (state.memberNames ??= {})[id] = row.name;
}
export function accountGrant(id) {
  linkedProfiles();
  return directGrants[id] || 'pending';
}
export function hasOwnerGrant(id) {
  linkedProfiles();
  return ownerGrants[id] === true;
}
let directGrants = {};
let ownerGrants = {};
// Invalidate on every update, avoiding a calendar parse for each media asset.
let linkedIndex;
export function linkedProfiles() {
  if (!linkedIndex) {
    const state = existsSync(parishFile) ? JSON.parse(readFileSync(parishFile, 'utf8')) : {};
    directGrants = state.directGrants || {};
    ownerGrants = state.ownerGrants || {};
    linkedIndex = new Map(
      directory(state)
        .filter((p) => p.accountId)
        .map((p) => [p.accountId, p]),
    );
  }
  return linkedIndex;
}
