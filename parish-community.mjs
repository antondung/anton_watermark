import { validatePhotos } from './parish-photos.mjs';
import { randomUUID } from 'node:crypto';
import { error, denied, trim, activeMembers } from './parish-auth.mjs';

export const fields = ['readers', 'reader2', 'psalm'];
export const communityOps = [
  'publish',
  'editPost',
  'likePost',
  'reply',
  'closePost',
  'volunteer',
  'decline',
  'removePost',
];
const open = (p) => ['open', 'pending'].includes(p.status);
const confidential = (type) => type === 'proposal' || type === 'complaint';
const canRead = (user, p) =>
  p.type === 'public' || (user?.verified && (!confidential(p.type) || user.team === 'board'));
const canModerate = (user, p) => (p.type === 'public' ? user.media : user.team === 'board');
export function memberTags(user) {
  const members = activeMembers();
  return members.map(({ id, name, username }) =>
    user?.team === 'board' || members.some((u) => u.id !== id && u.name === name)
      ? { id, name, username }
      : { id, name },
  );
}
export function tagged(ids = []) {
  if (!Array.isArray(ids) || ids.length > 20) throw error(400, 'Chọn tối đa 20 người.');
  const people = memberTags();
  return [...new Set(ids)].map((id) => {
    const person = people.find((p) => p.id === id);
    if (!person) throw error(400, 'Người được nhắc tên chưa được duyệt hoặc đã bị khóa.');
    return { id, name: person.name };
  });
}
function content(cmd, user, prev) {
  const type = prev?.type || cmd.type;
  if (type === 'public' && !user.media) throw denied();
  if (!['post', 'public'].includes(type)) throw denied();
  const text = trim(cmd.text ?? '', 5000);
  const photos = validatePhotos(cmd.photos ?? [], prev?.photos || [], user);
  const tags = type === 'post' ? tagged(cmd.tags) : [];
  const event =
    type === 'public' && cmd.event
      ? {
          title: trim(cmd.event.title, 150, true),
          date: trim(cmd.event.date, 10, true),
          time: trim(cmd.event.time ?? '', 5),
          place: trim(cmd.event.place ?? '', 200),
        }
      : undefined;
  if (
    event &&
    (!/^\d{4}-\d\d-\d\d$/.test(event.date) ||
      !Number.isFinite(Date.parse(event.date)) ||
      new Date(event.date).toISOString().slice(0, 10) !== event.date ||
      (event.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event.time)))
  )
    throw error(400, 'Ngày hoặc giờ sự kiện không hợp lệ.');
  if (!text && !photos.length && !event) throw error(400, 'Nhập nội dung hoặc chọn ảnh.');
  return { text, photos, tags, event };
}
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
function reserved(posts, slot) {
  return posts.some(
    (p) =>
      p.slot &&
      open(p) &&
      upcoming(p.slot) &&
      (!p.exchange || upcoming(p.exchange)) &&
      [p.slot, p.exchange].some((s) => s?.massId === slot.massId && s.field === slot.field),
  );
}
const mass = (state, id) => state.items.find((m) => m.id === id && m.kind === 'mass');
function snapshot(state, id, field, actor, version) {
  const m = mass(state, id);
  if (!upcoming(m) || !fields.includes(field) || !m[field])
    throw error(400, 'Chọn một phần đã phân công trong lễ sắp tới.');
  if (version !== undefined && version !== m.version)
    throw error(409, 'Lịch lễ vừa được cập nhật. Hãy mở lại để kiểm tra trước khi xác nhận.');
  const account = m.links?.[field] || '';
  if (!account || !activeMembers().some((u) => u.id === account))
    throw error(400, 'Cần gắn tài khoản với người được phân công trước khi đổi lịch.');
  if (account !== actor.id && actor.team !== 'board') throw denied();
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
  return (state.posts || [])
    .filter((p) => canRead(user, p))
    .map(({ alerts, declined = [], ...p }) => {
      if (p.slot) p.declinedByMe = declined.includes(user.id);
      if (p.type === 'public') {
        const { id, type, created, updated, text, photos, event, version, status } = p;
        return {
          id,
          type,
          created,
          updated,
          text,
          photos,
          event,
          version,
          status,
          name: 'Giới trẻ Thượng Thụy',
          likes: p.reactions?.length || 0,
          liked: !!user?.verified && !!p.reactions?.includes(user.id),
          replies: p.replies.map(({ name, text, created }) => ({ name, text, created })),
        };
      }
      if (p.type === 'post') {
        const { reactions, ...safe } = p;
        return { ...safe, likes: reactions?.length || 0, liked: !!reactions?.includes(user.id) };
      }
      if (
        p.slot &&
        open(p) &&
        (!upcoming(mass(state, p.slot.massId)) || (p.exchange && !upcoming(mass(state, p.exchange.massId))))
      )
        return { ...p, status: 'expired' };
      return p;
    });
}
const dutyNames = { readers: 'Bài đọc 1', reader2: 'Bài đọc 2', psalm: 'Hát đáp ca' };
function dutyLabel(slot) {
  return [dutyNames[slot.field], slot.date.split('-').reverse().join('/'), slot.time, slot.title]
    .filter(Boolean)
    .join(' · ');
}
function alert(p, people, title, actor, body) {
  const recipients = [...new Set(people.filter((id) => id && id !== actor?.id))];
  if (recipients.length)
    (p.alerts ??= []).push({ id: randomUUID(), recipients, title, body, at: Date.now() });
}
export function communityAlerts(posts, now = Date.now()) {
  return (posts || []).flatMap((p) =>
    (p.alerts || [])
      .filter((a) => a.at > now - 30 * 86400000)
      .flatMap((a) =>
        a.recipients.map((recipient) => ({
          id: a.id + '-' + recipient,
          recipient,
          postId: p.id,
          at: a.at,
          title: a.title,
          body: a.body || (p.slot ? dutyLabel(p.slot) : 'Mở bảng tin nội bộ để xem bài viết.'),
        })),
      ),
  );
}
export function changeCommunity(state, cmd, user) {
  if (!user?.verified) throw denied();
  const posts = (state.posts ??= []);
  const board = user.team === 'board';
  const stamp = (type) =>
    confidential(type) ? { created: Date.now() } : { author: user.id, name: user.name, created: Date.now() };
  if (cmd.op === 'publish') {
    const type = cmd.type;
    if (!['post', 'public', 'proposal', 'complaint', 'swap'].includes(type))
      throw error(400, 'Chọn loại bài viết.');
    const text = trim(cmd.text ?? '', 5000, confidential(type));
    const post = { id: randomUUID(), ...stamp(type), type, text, replies: [], status: 'open', version: 1 };
    if (type === 'post' || type === 'public') Object.assign(post, content(cmd, user));
    if (type === 'swap') {
      const slot = snapshot(state, cmd.massId, cmd.field, user, cmd.dutyVersion);
      post.tags = tagged(cmd.tags).filter((t) => t.id !== slot.account && t.id !== user.id);
      if (reserved(posts, slot)) throw error(409, 'Đã có yêu cầu đổi cho phần này.');
      post.slot = slot;
      alert(post, [slot.account], 'Điều hành đã đăng yêu cầu đổi lịch cho bạn', user);
    }
    alert(
      post,
      (post.tags || []).map((t) => t.id),
      user.name + (type === 'swap' ? ' nhờ bạn đổi lịch' : ' đã nhắc đến bạn'),
      user,
    );
    posts.unshift(post);
    return;
  }
  const p = posts.find((p) => p.id === cmd.post);
  if (!p || !canRead(user, p)) throw error(404, 'Không tìm thấy bài viết.');
  const author = p.author === user.id;
  const canEdit = canModerate(user, p) || (p.type !== 'public' && author);
  if (cmd.op === 'likePost') {
    if (!['public', 'post'].includes(p.type)) throw denied();
    const likes = new Set(p.reactions || []);
    if (cmd.like === true) likes.add(user.id);
    else likes.delete(user.id);
    p.reactions = [...likes];
    return;
  }
  if (cmd.op === 'editPost') {
    if (p.type === 'public' ? !user.media : !author && !user.primary) throw denied();
    if (p.version !== cmd.version || !open(p)) throw error(409, 'Không thể chỉnh sửa. Hãy tải lại bài viết.');
    const previous = new Set((p.tags || []).map((t) => t.id));
    Object.assign(p, content(cmd, user, p), { updated: Date.now(), version: p.version + 1 });
    alert(
      p,
      p.tags.filter((t) => !previous.has(t.id)).map((t) => t.id),
      user.name + ' đã nhắc đến bạn',
      user,
    );
    return;
  }
  if (cmd.op === 'removePost') {
    if (!canEdit) throw denied();
    if (p.version !== cmd.version) throw error(409, 'Bài đã thay đổi. Vui lòng mở lại.');
    if (p.status === 'approved') throw error(409, 'Lịch này đã đổi thành công.');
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
    p.replies.push({
      ...stamp(p.type),
      text: trim(cmd.text, 1500, true),
      ...(['swap', 'post'].includes(p.type) ? { tags: tagged(cmd.tags) } : {}),
    });
    alert(
      p,
      (p.replies.at(-1).tags || []).map((t) => t.id),
      user.name + ' đã nhắc bạn trong phản hồi',
      user,
    );
    return;
  }
  if (p.version !== cmd.version) throw error(409, 'Nội dung vừa thay đổi. Vui lòng mở lại.');
  if (cmd.op === 'closePost') {
    if (!canEdit && p.slot?.account !== user.id) throw denied();
    if (p.slot)
      alert(p, [p.slot.account, p.helper?.id], 'Yêu cầu đổi lịch đã hủy · Giữ nguyên phân công', user);
    p.status = 'closed';
    p.version++;
    return;
  }
  if (!p.slot) throw denied();
  const target = mass(state, p.slot.massId);
  if (!currentSlot(target, p.slot) || !upcoming(target))
    throw error(409, 'Lịch này đã thay đổi hoặc đã qua.');
  if (author || p.slot.account === user.id) throw denied();
  // Requests from the old approval flow require the original volunteer to confirm.
  const legacy = p.status === 'pending';
  if (legacy && p.helper?.id !== user.id) throw denied();
  const owners = [p.author, p.slot.account];
  if (cmd.op === 'decline') {
    if (!legacy && !p.tags?.some((t) => t.id === user.id)) throw denied();
    if (p.declined?.includes(user.id)) throw error(409, 'Bạn đã từ chối đổi lịch.');
    (p.declined ??= []).push(user.id);
    alert(p, owners, user.name + ' đã từ chối đổi lịch', user);
    alert(p, [user.id], 'Bạn đã từ chối đổi lịch');
    if (legacy) {
      delete p.helper;
      delete p.exchange;
      p.status = 'open';
      p.version++;
    }
    // Other invitees can still answer the same open request without a refresh.
    return;
  }
  if (cmd.op !== 'volunteer') throw denied();
  const active = activeMembers();
  const helper = active.find((u) => u.id === user.id);
  if (!helper || !active.some((u) => u.id === p.slot.account))
    throw error(409, 'Một tài khoản đã ngừng hoạt động.');
  let exchange = legacy ? p.exchange : undefined;
  if (!legacy && cmd.massId) {
    exchange = snapshot(state, cmd.massId, cmd.field, user, cmd.dutyVersion);
    if (exchange.account !== user.id || exchange.massId === target.id)
      throw error(400, 'Chỉ có thể đổi bằng lịch khác của chính bạn.');
    if (reserved(posts, exchange)) throw error(409, 'Phần này đang có một yêu cầu đổi lịch khác.');
  }
  if (exchange) {
    const other = mass(state, exchange.massId);
    if (
      exchange.account !== helper.id ||
      other === target ||
      !currentSlot(other, exchange) ||
      !upcoming(other)
    )
      throw error(409, 'Lịch đổi đã thay đổi hoặc đã qua.');
    other[exchange.field] = p.slot.name;
    (other.links ??= {})[exchange.field] = p.slot.account;
    other.version++;
    p.exchange = exchange;
  }
  target[p.slot.field] = helper.name;
  (target.links ??= {})[p.slot.field] = helper.id;
  target.version++;
  p.helper = { id: helper.id, name: helper.name };
  p.status = 'approved';
  p.version++;
  const details = dutyLabel(p.slot) + (exchange ? ' · Đổi với ' + dutyLabel(exchange) : '');
  alert(p, owners, helper.name + (exchange ? ' đã đồng ý đổi lịch' : ' đã đồng ý nhận thay'), user, details);
  alert(p, [helper.id], 'Đổi lịch thành công', null, details);
  markChanged(state);
}
