import { esc, icon, action, empty, shortDate, teams, states } from './views.js';
export const slots = { readers: 'Bài đọc 1', reader2: 'Bài đọc 2', psalm: 'Hát đáp ca' };
export const isInbox = (type) => ['complaint', 'proposal'].includes(type);
const kinds = { post: 'Bài viết', swap: 'Đổi lịch', proposal: 'Đề xuất', complaint: 'Khiếu nại' };
const statuses = {
  open: 'Tìm người nhận',
  pending: 'Chờ Điều hành duyệt',
  approved: 'Đã đổi lịch',
  rejected: 'Không duyệt',
  closed: 'Đã đóng',
  changed: 'Lịch đã thay đổi',
  expired: 'Đã qua giờ lễ',
};
const fmt = (ms) =>
  new Date(ms).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
const open = (p) => ['open', 'pending'].includes(p.status);
const label = (r) => r.date.split('-').reverse().join('/') + (r.time ? ' · ' + r.time : '') + ' · ' + r.title;
const slotText = (x) =>
  `<div class="duty"><strong>${esc(label(x))}</strong>${slots[x.field]} · ${esc(x.name)}</div>`;
const end = (title, disabled = false) =>
  `<footer>${action('close', 'Hủy', '', 'white-btn')}<button type="submit" class="solid" ${disabled ? 'disabled' : ''}>${title}</button></footer>`;

export function taskDetail(r) {
  return `<div class="sheet task-info"><div class="tags">${r.teams.map((id) => `<span class="team ${id}">${teams[id][0]}</span>`).join(' ')}</div><p>${states[r.status]} · ${shortDate(r.date)}</p>
 <div><b>Người phụ trách</b><p>${esc(r.owner || 'Chưa phân công')}</p></div>
 <div><b>Ghi chú</b><p>${esc(r.note || 'Chưa có ghi chú')}</p></div></div>`;
}
export const signInPrompt = () =>
  empty(
    'lock-keyhole',
    'Đăng nhập để trao đổi với các thành viên và đăng ký đổi lịch.',
    `<button data-page="auth" class="solid">Đăng nhập hoặc đăng ký</button>`,
  );
export function communityPage(s) {
  const head = `<div class="page-heading"><div><h2>Bảng tin chung</h2><p>Trao đổi, đề xuất và tìm người đổi lịch phục vụ</p></div>${s.user ? action('compose', 'Viết bài', 'plus', 'solid', 'data-type="post"') : ''}</div>`;
  if (!s.user) return head + `<section class="panel">${signInPrompt()}</section>`;
  const filters = {
    all: 'Bảng tin',
    swap: 'Đổi lịch',
    ...(s.user.team === 'board' ? { proposal: 'Đề xuất ẩn danh', complaint: 'Khiếu nại ẩn danh' } : {}),
    mine: 'Của tôi',
  };
  const list = s.posts.filter((p) =>
    s.channel === 'mine'
      ? p.author === s.user.id || p.helper?.id === s.user.id
      : s.channel === 'all'
        ? !isInbox(p.type)
        : p.type === s.channel,
  );
  const own = upcoming(s).filter((r) => Object.values(r.links || {}).includes(s.user.id));
  return (
    head +
    `<div class="tabs forum-tabs">${Object.entries(filters)
      .map(([k, v]) => action('channel', v, '', '', `data-mode="${k}" aria-pressed="${s.channel === k}"`))
      .join('')}</div>
 <div class="forum-layout">
 <aside><section class="panel shortcuts"><h3>${icon('send')}Gửi yêu cầu</h3>
 ${action('compose', 'Đăng ký đổi lịch', 'calendar-clock', 'soft', 'data-type="swap"')}
 ${action('compose', 'Đề xuất ẩn danh', 'speech', 'white-btn', 'data-type="proposal"')}
 ${action('compose', 'Khiếu nại ẩn danh', 'lock-keyhole', 'white-btn', 'data-type="complaint"')}</section>
 <section class="panel shortcuts"><h3>${icon('calendar-days')}Lịch của tôi</h3>
 ${
   own
     .slice(0, 6)
     .map((m) => action('view-mass', esc(label(m)), '', 'text-link', `data-id="${m.id}"`))
     .join('') || '<p>Chưa có lịch gắn với tài khoản của bạn.</p>'
 }</section></aside>
 <div class="posts">${isInbox(s.channel) ? '<p class="notice">Hộp thư ẩn danh chỉ dành cho Ban Điều hành. Ghi chú chỉ lưu trong nội bộ ban.</p>' : ''}
 ${list.map((p) => postCard(p, s.user)).join('') || `<section class="panel">${empty('speech', 'Chưa có nội dung trong mục này.')}</section>`}</div></div>`
  );
}
function postCard(p, u) {
  const btn = (id, title, style = 'text-link') => action(id, title, '', style, `data-post="${p.id}"`);
  const author = p.author === u.id,
    board = u.team === 'board',
    pending = p.status === 'pending';
  return `<article class="panel post">
 <div class="post-meta"><strong>${esc(p.name || 'Ẩn danh')}</strong><span>${kinds[p.type]}</span><small>${fmt(p.created)}</small></div>
 ${p.slot ? slotText(p.slot) : ''}${p.text ? `<p>${esc(p.text)}</p>` : ''}
 ${p.helper ? `<p>Người nhận thay <strong>${esc(p.helper.name)}</strong></p>` : ''}
 ${p.exchange ? 'Lịch đổi lại' + slotText(p.exchange) : ''}
 ${p.slot || !open(p) ? `<div class="post-state">${statuses[p.status]}${p.approvedBy ? ' · ' + esc(p.approvedBy) : ''}</div>` : ''}
 ${p.replies.length ? `<div class="reply-preview"><b>${esc(p.replies.at(-1).name || 'Ghi chú nội bộ')}</b> ${esc(p.replies.at(-1).text)}</div>` : ''}
 <div class="actions">
 ${btn('thread', (isInbox(p.type) ? 'Ghi chú nội bộ (' : 'Trao đổi (') + p.replies.length + ')')}
 ${p.slot && p.status === 'open' && !author && u.id !== p.slot.account ? btn('offer', 'Nhận thay', 'solid') : ''}
 ${pending && p.helper?.id === u.id ? btn('withdraw', 'Rút đề nghị') : ''}
 ${pending && board ? btn('approve', 'Duyệt đổi lịch', 'solid') + btn('reject', 'Từ chối', 'danger-link') : ''}
 ${open(p) && (author || board) ? btn('closePost', p.slot ? 'Hủy yêu cầu' : isInbox(p.type) ? 'Đánh dấu đã xử lý' : 'Đóng trao đổi') : ''}
 ${(board || author) && p.status !== 'approved' ? btn('removePost', 'Xóa', 'danger-link') : ''}
 </div></article>`;
}
const upcoming = (s) =>
  s.masses.filter((m) => Date.parse(m.date + 'T' + (m.time || '23:59') + ':00+07:00') > Date.now());
function dutyOptions(s, onlyMine, initial, exclude) {
  return upcoming(s)
    .filter((m) => m.id !== exclude && (!initial || m.id === initial))
    .flatMap((m) =>
      Object.entries(slots)
        .filter(
          ([f]) =>
            m[f] &&
            (onlyMine
              ? m.links?.[f] === s.user.id
              : s.user.team === 'board' || !m.assigned?.includes(f) || m.links?.[f] === s.user.id),
        )
        .map(
          ([field, title]) =>
            `<option value="${m.id}/${field}" ${initial === m.id ? 'selected' : ''}>${esc(label(m))} · ${title} · ${esc(m[field])}</option>`,
        ),
    )
    .join('');
}
export function compose(s, type, initial) {
  const swap = type === 'swap',
    options = swap ? dutyOptions(s, false, initial) : '';
  return `<form id="postForm" data-type="${type}"><div class="sheet">
 ${isInbox(type) ? '<p class="notice">Chỉ Ban Điều hành xem được nội dung sau khi gửi. Hệ thống không lưu tên hay tài khoản người gửi cùng lời nhắn. Hãy bỏ thông tin có thể nhận ra bạn trong nội dung.</p>' : ''}
 ${
   swap
     ? options
       ? `<label>Phần phục vụ cần đổi<select required name="duty"><option value="">Chọn ngày lễ và phần phục vụ</option>${options}</select></label>
 <p>Lịch chỉ thay đổi khi Ban Điều hành duyệt người nhận.</p>`
       : '<p class="notice">Chưa có lịch đọc sách hoặc hát đáp ca phù hợp. Bạn có thể viết bài trên bảng tin hoặc liên hệ Điều hành để được phân công.</p>'
     : ''
 }
 ${!swap || options ? `<label>${swap ? 'Lời nhắn (nếu có)' : 'Nội dung'}<textarea rows="5" maxlength="3000" name="text" ${swap ? '' : 'required'}></textarea></label>` : ''}
 </div>${swap && !options ? '<footer>' + action('close', 'Đóng', '', 'white-btn') + '</footer>' : end(isInbox(type) ? 'Gửi ẩn danh' : swap ? 'Đăng ký đổi lịch' : 'Đăng lên bảng tin')}</form>`;
}
export function offer(s, p) {
  return `<form id="offerForm"><div class="sheet">${slotText(p.slot)}<label>Bạn muốn<select name="duty"><option value="">Nhận thay buổi này</option>${dutyOptions(s, true, null, p.slot.massId)}</select></label><p>Nếu có buổi khác gắn với tài khoản, bạn có thể chọn để đổi hai buổi. Ban Điều hành sẽ xem xét trước khi cập nhật lịch.</p></div>${end('Gửi đề nghị')}</form>`;
}
export function messages(p) {
  return (
    p.replies
      .map(
        (r) =>
          `<article><b>${esc(r.name || 'Ghi chú nội bộ')}</b> <small>${fmt(r.created)}</small><p>${esc(r.text)}</p></article>`,
      )
      .join('') || '<p>Chưa có phản hồi.</p>'
  );
}
export function thread(p) {
  return `<div class="sheet thread"><div><b>${esc(p.name || 'Ẩn danh')}</b><p>${esc(p.text)}</p>${p.slot ? slotText(p.slot) : ''}</div><div id="threadMessages">${messages(p)}</div></div>
 ${open(p) ? `<form id="replyForm"><footer><textarea rows="2" name="text" required maxlength="1500" placeholder="Viết phản hồi…" aria-label="Phản hồi"></textarea><button class="solid" type="submit">Gửi</button></footer></form>` : '<footer>Trao đổi đã đóng</footer>'}`;
}
export function reminders(s) {
  return `<div class="sheet reminders"><h3>Phân công của bạn</h3><p>Bạn nhận thông báo ngay khi được phân công đọc sách hoặc giao việc. Lời nhắc được gửi trước 6 ngày, 3 ngày và sáng ngày lễ hoặc ngày đến hạn, lúc 6 giờ theo giờ Việt Nam. Với lễ trước 7 giờ, lời nhắc trong ngày đến trước lễ một giờ.</p>
 ${action('push', 'Bật thông báo trên thiết bị', 'bell', 'soft', 'id="pushToggle"')}
 <small id="pushStatus" role="status"></small>
 ${s.notifications.map((n) => `<button data-action="${n.taskId ? 'view-task' : 'view-mass'}" data-id="${n.taskId || n.massId}"><small>${fmt(n.at)}</small><strong>${esc(n.title)}</strong>${esc(n.body)}</button>`).join('') || '<p>Chưa có nhắc lịch.</p>'}</div>`;
}
export async function device() {
  if (!('Notification' in window) || !('PushManager' in window) || !navigator.serviceWorker) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg?.active) return reg.pushManager;
  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ]);
  return ready?.pushManager || null;
}
export async function subscribe(manager, key) {
  if ((await Notification.requestPermission()) !== 'granted')
    throw new Error('Bạn cần cho phép thông báo trong trình duyệt.');
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return manager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
}
