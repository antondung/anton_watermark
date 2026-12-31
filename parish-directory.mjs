import { randomUUID } from 'node:crypto';
import { directory, denied, error, trim, editProfile } from './parish-records.mjs';
import { activeMembers, accountList } from './parish-auth.mjs';

export function directoryView(state, user) {
  if (!user?.verified) throw denied();
  const people = directory(state);
  if (user.primary) return people;
  return people.map(({ name, kind, positions, note, id, version, accountId }) => ({
    name, kind, positions,
    ...(user.team === 'board' ? { id, version, note, linked: !!accountId }
      : { note: note.toLocaleLowerCase('vi') === 'thành viên ban truyền thông' ? note : '' }),
  }));
}

export function assignmentPeople(state) {
  const users = activeMembers();
  const people = directory(state);
  const linked = new Map(people.filter((p) => p.accountId).map((p) => [p.accountId, p]));
  return [
    ...users.map((u) => {
      const profile = linked.get(u.id);
      return { id: u.id, name: profile?.name || u.name, musician: profile?.kind === 'music' };
    }),
    ...people.filter((p) => !p.accountId).map((p) => ({ id: p.id, name: p.name, musician: p.kind === 'music' })),
  ];
}

// A spelling correction keeps pending swap requests valid for the same assignment.
function renameSwapSlots(posts, mass, field, account, name) {
  for (const post of posts || []) {
    if (!['open', 'pending'].includes(post.status)) continue;
    for (const slot of [post.slot, post.exchange]) {
      if (
        slot?.massId === mass.id &&
        slot.field === field &&
        slot.account === account &&
        slot.name === mass[field]
      ) {
        slot.name = name;
        post.version++;
      }
    }
  }
}

export const memberOps = ['linkMember', 'addProfile', 'updateProfile', 'removeProfile', 'grantAccount', 'setOwner'];
// Preserve the roster and visible names. A replacement login can be linked to the
// same person later, without inheriting any permissions from the deleted login.
export function detachLogin(state, cmd, user) {
  if (!user?.primary || cmd.id === user.id) throw denied();
  if (state.revision !== cmd.revision) throw error(409, 'Dữ liệu đã thay đổi. Hãy mở lại tài khoản để kiểm tra.');
  const person = directory(state).find((p) => p.accountId === cmd.id);
  if (person) {
    linkMember(state, {
      op: 'linkMember', person: person.id, version: person.version, previous: cmd.id, accountId: '',
      previousAccess: person.access, access: 'member',
    }, user);
  }
  if (state.directGrants) delete state.directGrants[cmd.id];
  // linkMember transfers outstanding work to the profile. Drop any remaining
  // delivery IDs, including broadcasts and assignments made without a profile.
  for (const item of state.items) {
    if (item.kind === 'task') {
      if (item.assignedAt) delete item.assignedAt[cmd.id];
      if (!item.assignees?.includes(cmd.id)) continue;
      item.assignees = item.assignees.filter((id) => id !== cmd.id);
    } else {
      const fields = Object.keys(item.links || {}).filter((f) => item.links[f] === cmd.id);
      if (!fields.length) continue;
      for (const field of fields) delete item.links[field];
    }
    item.version++;
  }
  for (const sections of Object.values(state.readingMentions || {})) {
    for (const [part, tags] of Object.entries(sections))
      sections[part] = tags.filter((t) => t.recipient !== cmd.id);
  }
}

export function linkMember(state, cmd, user) {
  if (!user?.verified || user.team !== 'board') throw denied();
  if (!user.primary && !['addProfile', 'updateProfile', 'removeProfile'].includes(cmd.op)) throw denied();
  if (cmd.op === 'setOwner') {
    if (!user.founder || cmd.id === user.id) throw denied();
    const account = accountList().find((a) => a.id === cmd.id);
    if (!account || account.founder || account.team !== 'board' || account.disabled) throw denied();
    if (typeof cmd.enabled !== 'boolean' || cmd.username !== account.username ||
        cmd.version !== account.version || cmd.enabled === account.primary)
      throw error(409, 'Thông tin hoặc quyền tài khoản đã thay đổi. Hãy kiểm tra lại.');
    // Keep the underlying profile and direct permissions intact for revocation.
    if (cmd.enabled) (state.ownerGrants ??= {})[account.id] = true;
    else delete state.ownerGrants[account.id];
    return;
  }
  if (cmd.op === 'grantAccount') {
    const account = accountList().find((a) => a.id === cmd.id);
    if (!account || account.primary || account.disabled) throw denied();
    if (directory(state).some((p) => p.accountId === account.id))
      throw error(409, 'Hãy chỉnh quyền trong hồ sơ đã gắn.');
    if (!['pending', 'member', 'board', 'media'].includes(cmd.grant))
      throw error(400, 'Quyền tài khoản không hợp lệ.');
    if ((state.directGrants?.[account.id] || 'pending') !== cmd.previous || cmd.version !== account.version)
      throw error(409, 'Tài khoản đã thay đổi. Hãy mở lại.');
    (state.directGrants ??= {})[account.id] = cmd.grant;
    return;
  }
  if (cmd.op === 'addProfile') {
    const id = 'person-' + randomUUID();
    editProfile(state, id, cmd.profile);
    return;
  }
  const people = directory(state);
  const person = people.find((p) => p.id === cmd.person);
  if (!person) throw error(404, 'Không tìm thấy thành viên.');
  if (cmd.version !== person.version) throw error(409, 'Hồ sơ đã thay đổi. Hãy mở lại.');
  if (cmd.op === 'removeProfile') {
    if (person.accountId) throw error(409, 'Gỡ liên kết tài khoản trước khi xóa hồ sơ.');
    if (
      state.items.some((r) =>
        r.kind === 'task'
          ? r.status !== 'done' && r.assignees?.includes(person.id)
          : r.date >= new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) &&
            Object.values(r.links || {}).includes(person.id),
      )
    )
      throw error(409, 'Hãy chuyển phân công còn hiệu lực trước khi xóa hồ sơ.');
    (state.profiles ??= {})[person.id] = null;
    return;
  }
  const profileOnly = cmd.op === 'updateProfile';
  if (profileOnly) {
    if (!cmd.profile || 'accountId' in cmd || 'access' in cmd) throw denied();
    // Roster changes never grant a login or change an account's permissions.
    cmd = {
      profile: cmd.profile, name: cmd.profile.name, previousName: person.name,
      accountId: person.accountId, previous: person.accountId, previousAccess: person.access,
    };
  }
  if (cmd.previous !== person.accountId) throw error(409, 'Liên kết đã thay đổi. Vui lòng mở lại.');
  const relink = person.accountId !== cmd.accountId;
  const name = cmd.name === undefined ? person.name : trim(cmd.name, 100, true).normalize('NFC');
  if (cmd.name !== undefined && cmd.previousName !== person.name)
    throw error(409, 'Tên thành viên đã thay đổi. Vui lòng mở lại hồ sơ.');
  const accounts = accountList();

  const nextAccount = accounts.find((a) => a.id === cmd.accountId);
  if ((cmd.access !== undefined || person.access === 'board') && cmd.previousAccess !== person.access)
    throw error(409, 'Quyền của hồ sơ đã thay đổi. Vui lòng mở lại.');
  const access = cmd.access ?? person.access;
  if (!['member', 'board'].includes(access)) throw error(400, 'Chọn quyền Thành viên hoặc Ban Điều hành.');
  if (nextAccount?.primary && access !== 'board')
    throw error(400, 'Tài khoản quản trị cao nhất luôn giữ quyền quản lý.');
  if (relink && cmd.accountId !== '') {
    if (!nextAccount || nextAccount.disabled) throw error(400, 'Tài khoản không còn hoạt động.');
    if (people.some((p) => p.id !== person.id && p.accountId === cmd.accountId))
      throw error(409, 'Tài khoản này đã gắn với thành viên khác.');
    if (cmd.expectedAccount && ['username', 'name', 'version', 'primary', 'verified', 'team', 'media']
      .some((key) => cmd.expectedAccount[key] !== nextAccount[key]))
      throw error(409, 'Tài khoản hoặc quyền đã thay đổi. Hãy mở lại danh sách gợi ý.');
  }
  if (cmd.profile) editProfile(state, person.id, { ...cmd.profile, name });
  // Media access used to follow department labels. Preserve the last approved
  // permission until the owner explicitly saves the access form again.
  if (profileOnly && person.accountId && person.access === 'board') {
    (state.memberMedia ??= {})[person.id] = person.mediaTeam;
  } else if (!profileOnly && state.memberMedia) {
    delete state.memberMedia[person.id];
  }
  (state.profileVersions ??= {})[person.id] = person.version + 1;
  if (relink && state.directGrants) {
    delete state.directGrants[person.accountId];
    delete state.directGrants[cmd.accountId];
  }
  if (access !== person.access) (state.memberAccess ??= {})[person.id] = access;
  if (!relink && name === person.name) return;
  const oldId = person.accountId || person.id;
  const newId = cmd.accountId || person.id;
  // Save name corrections with links and assignments in the same atomic write.
  if (name !== person.name) (state.memberNames ??= {})[person.id] = name;
  if (relink) {
    state.memberAccounts ??= {};
    if (cmd.accountId) state.memberAccounts[person.id] = cmd.accountId;
    else delete state.memberAccounts[person.id];
  }
  const names = new Map(assignmentPeople(state).map((p) => [p.id, p.name]));
  names.set(newId, name);
  // Transfer only outstanding assignments. Keep the historical display of completed duties.
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  for (const item of state.items) {
    if (item.kind === 'task') {
      if (item.status === 'done' || !item.assignees?.includes(oldId)) continue;
      if (relink) {
        item.assignees = [...new Set(item.assignees.map((id) => (id === oldId ? newId : id)))];
        item.assignedAt ??= {};
        delete item.assignedAt[oldId];
        // A new coordinator may already have received this group assignment.
        item.assignedAt[newId] ??= Date.now();
      }
      if (item.assignees.every((id) => names.has(id)))
        item.owner = item.assignees.map((id) => names.get(id)).join(', ');
    } else {
      if (item.date < today || !item.links) continue;
      const held = Object.keys(item.links).filter((f) => item.links[f] === oldId);
      if (!held.length) continue;
      for (const key of held) {
        item.links[key] = newId;
        if (!relink) renameSwapSlots(state.posts, item, key, oldId, name);
        item[key] = name;
      }
    }
    item.version++;
  }
}
