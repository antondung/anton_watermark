import { randomUUID } from 'node:crypto';
import { error, denied, trim, activeMembers } from './parish-auth.mjs';

export const fields = ['readers', 'reader2', 'psalm'];
export const communityOps = [
  'publish',
  'reply',
  'closePost',
  'volunteer',
  'withdraw',
  'approve',
  'reject',
  'removePost',
];
const open = (p) => ['open', 'pending'].includes(p.status);
const confidential = (type) => type === 'proposal' || type === 'complaint';
const canRead = (user, p) => !!user && (!confidential(p.type) || user.team === 'board');
// Older inbox entries may still contain the identity of a sender or commenter.
export function anonymizeInbox(state) {
  let changed = false;
  for (const p of state.posts || []) {
    if (!confidential(p.type)) continue;
    for (const record of [p, ...p.replies]) {
      for (const key of ['author', 'name']) {
        if (!Object.hasOwn(record, key)) continue;
        delete record[key];
        changed = true;
      }
    }
  }
  return changed;
}
const currentSlot = (m, slot) =>
  m &&
  m.date === slot.date &&
  m.time === slot.time &&
  m[slot.field] === slot.name &&
  (m.links?.[slot.field] || '') === slot.account;
function upcoming(m) {
  return !!m && Date.parse(m.date + 'T' + (m.time || '23:59') + ':00+07:00') > Date.now();
}
const mass = (state, id) => state.items.find((m) => m.id === id && m.kind === 'mass');
function snapshot(state, id, field, actor) {
  const m = mass(state, id);
  if (!upcoming(m) || !fields.includes(field) || !m[field])
    throw error(400, 'Chọn một phần đã phân công trong lễ sắp tới.');
  const account = m.links?.[field] || '';
  if (account && account !== actor.id && actor.team !== 'board') throw denied();
  return { massId: m.id, date: m.date, time: m.time, title: m.title, field, name: m[field], account };
}
export function markChanged(state) {
  for (const p of state.posts || []) {
    if (!open(p) || !p.slot) continue;
    const slots = [p.slot, p.exchange].filter(Boolean);
    if (slots.some((slot) => !currentSlot(mass(state, slot.massId), slot))) p.status = 'changed';
  }
}
export function communityView(state, user) {
  if (!user) return [];
  return (state.posts || [])
    .filter((p) => canRead(user, p))
    .map((p) => {
      if (
        p.slot &&
        open(p) &&
        (!upcoming(mass(state, p.slot.massId)) || (p.exchange && !upcoming(mass(state, p.exchange.massId))))
      )
        return { ...p, status: 'expired' };
      return p;
    });
}
export function changeCommunity(state, cmd, user) {
  if (!user) throw denied();
  const posts = (state.posts ??= []);
  const board = user.team === 'board';
  const stamp = (type) =>
    confidential(type) ? { created: Date.now() } : { author: user.id, name: user.name, created: Date.now() };
  if (cmd.op === 'publish') {
    const type = cmd.type;
    if (!['post', 'proposal', 'complaint', 'swap'].includes(type)) throw error(400, 'Chọn loại bài viết.');
    const text = trim(cmd.text, 3000, type !== 'swap');
    const post = { id: randomUUID(), ...stamp(type), type, text, replies: [], status: 'open', version: 1 };
    if (type === 'swap') {
      const slot = snapshot(state, cmd.massId, cmd.field, user);
      if (posts.some((p) => open(p) && p.slot?.massId === slot.massId && p.slot.field === slot.field))
        throw error(409, 'Đã có yêu cầu đổi cho phần này.');
      post.slot = slot;
    }
    posts.unshift(post);
    return;
  }
  const p = posts.find((p) => p.id === cmd.post);
  if (!p || !canRead(user, p)) throw error(404, 'Không tìm thấy bài viết.');
  const author = p.author === user.id;
  if (cmd.op === 'removePost') {
    if (!board && !author) throw denied();
    if (p.status === 'approved') throw error(409, 'Lịch này đã được duyệt.');
    posts.splice(posts.indexOf(p), 1);
    return;
  }
  if (!open(p)) throw error(409, 'Yêu cầu này đã đóng.');
  if (cmd.op === 'reply') {
    if (
      p.slot &&
      (!upcoming(mass(state, p.slot.massId)) || (p.exchange && !upcoming(mass(state, p.exchange.massId))))
    )
      throw error(409, 'Lịch này đã qua.');
    p.replies.push({ ...stamp(p.type), text: trim(cmd.text, 1500, true) });
    return;
  }
  if (p.version !== cmd.version) throw error(409, 'Nội dung vừa thay đổi. Vui lòng mở lại.');
  if (cmd.op === 'closePost') {
    if (!board && !author) throw denied();
    p.status = 'closed';
    p.version++;
    return;
  }
  if (!p.slot) throw denied();
  const target = mass(state, p.slot.massId);
  if (!currentSlot(target, p.slot) || !upcoming(target)) throw error(409, 'Lịch này đã thay đổi hoặc đã qua.');
  switch (cmd.op) {
    case 'volunteer': {
      if (p.status !== 'open' || author || p.slot.account === user.id) throw denied();
      if (cmd.massId) {
        const exchange = snapshot(state, cmd.massId, cmd.field, user);
        if (exchange.account !== user.id || exchange.massId === target.id)
          throw error(400, 'Chỉ có thể đề nghị đổi bằng lịch khác của chính bạn.');
        p.exchange = exchange;
      }
      p.helper = { id: user.id, name: user.name };
      p.status = 'pending';
      break;
    }
    case 'withdraw':
      if (p.helper?.id !== user.id) throw denied();
      delete p.helper;
      delete p.exchange;
      p.status = 'open';
      break;
    case 'reject':
      if (!board) throw denied();
      p.status = 'rejected';
      break;
    case 'approve': {
      if (!board || p.status !== 'pending') throw denied();
      const active = activeMembers();
      const helper = active.find((u) => u.id === p.helper.id);
      if (!helper) throw error(409, 'Người nhận đã ngừng hoạt động.');
      if (p.exchange) {
        if (p.slot.account && !active.some((u) => u.id === p.slot.account))
          throw error(409, 'Thành viên đổi lịch đã ngừng hoạt động.');
        const other = mass(state, p.exchange.massId);
        if (!currentSlot(other, p.exchange) || !upcoming(other))
          throw error(409, 'Lịch đổi đã thay đổi hoặc đã qua.');
        other[p.exchange.field] = p.slot.name;
        (other.links ??= {})[p.exchange.field] = p.slot.account;
        other.version++;
      }
      target[p.slot.field] = helper.name;
      (target.links ??= {})[p.slot.field] = helper.id;
      target.version++;
      p.status = 'approved';
      p.approvedBy = user.name;
      markChanged(state);
      break;
    }
    default:
      throw denied();
  }
  p.version++;
}
