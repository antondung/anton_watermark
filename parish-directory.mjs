import { directory, denied, error, trim } from './parish-records.mjs';
import { activeMembers, accountList } from './parish-auth.mjs';

export function assignmentPeople(state) {
  const users = activeMembers();
  const people = directory(state);
  const linked = new Map(people.filter((p) => p.accountId).map((p) => [p.accountId, p]));
  return [
    ...users.map((u) => ({ id: u.id, name: linked.get(u.id)?.name || u.name })),
    ...people.filter((p) => !p.accountId),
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

export function linkMember(state, cmd, user) {
  if (user?.team !== 'board') throw denied();
  const people = directory(state);
  const person = people.find((p) => p.id === cmd.person);
  if (!person) throw error(404, 'Không tìm thấy thành viên.');
  if (cmd.previous !== person.accountId) throw error(409, 'Liên kết đã thay đổi. Vui lòng mở lại.');
  const relink = person.accountId !== cmd.accountId;
  const name = cmd.name === undefined ? person.name : trim(cmd.name, 100, true).normalize('NFC');
  if (cmd.name !== undefined && cmd.previousName !== person.name)
    throw error(409, 'Tên thành viên đã thay đổi. Vui lòng mở lại hồ sơ.');
  const accounts = accountList();
  const oldAccount = accounts.find((a) => a.id === person.accountId);
  const nextAccount = accounts.find((a) => a.id === cmd.accountId);
  if ((cmd.access !== undefined || person.access === 'board') && cmd.previousAccess !== person.access)
    throw error(409, 'Quyền của hồ sơ đã thay đổi. Vui lòng mở lại.');
  const access = cmd.access ?? person.access;
  if (!['member', 'board'].includes(access)) throw error(400, 'Chọn quyền Thành viên hoặc Ban Điều hành.');
  if (relink && (oldAccount?.primary || nextAccount?.primary) && !user.primary) throw denied();
  if (nextAccount?.primary && access !== 'board')
    throw error(400, 'Tài khoản Điều hành đầu tiên luôn giữ quyền quản lý.');
  if (
    !user.primary &&
    (person.accountId === user.id || cmd.accountId === user.id) &&
    (relink || access !== person.access)
  )
    throw denied();
  if (relink && cmd.accountId !== '') {
    if (!nextAccount || nextAccount.disabled) throw error(400, 'Tài khoản không còn hoạt động.');
    if (people.some((p) => p.id !== person.id && p.accountId === cmd.accountId))
      throw error(409, 'Tài khoản này đã gắn với thành viên khác.');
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
        item.assignedAt[newId] = Date.now();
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
