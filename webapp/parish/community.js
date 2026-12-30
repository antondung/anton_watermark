import { wallHeader, publicPage, postText, attachment, tagPicker, tagged } from './wall.js';
import {
  esc, icon, action, empty, shortDate, teamTags, states, readingLink, taskActions, canManageTasks, openSwapFor,
} from './views.js';
export const slots = { readers: 'Bài đọc 1', reader2: 'Bài đọc 2', psalm: 'Hát đáp ca' };
export const isInbox = (type) => ['complaint', 'proposal'].includes(type);
const kinds = { post: 'Bài viết', swap: 'Đổi lịch', proposal: 'Đề xuất', complaint: 'Khiếu nại' };
const statuses = {
  open: 'Tìm người nhận',
  pending: 'Chờ người nhận xác nhận lại',
  approved: 'Đã đổi lịch',
  rejected: 'Đề nghị cũ đã đóng',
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
const slotText = (x, next) =>
  `<div class="duty"><strong>${esc(label(x))}</strong><span>${readingLink(x.date, x.field, slots[x.field], x.massId)} · ${esc(x.name)}${next ? ' → <b>' + esc(next) + '</b>' : ''}</span></div>`;
function swapSummary(p) {
  const change = p.helper && ['pending', 'approved'].includes(p.status);
  return (
    (change
      ? '<b>' + (p.status === 'approved' ? 'Phân công mới' : 'Đề nghị trước đây · Chưa đổi lịch') + '</b>'
      : '') +
    slotText(p.slot, change && p.helper.name) +
    (p.exchange ? 'Lịch đổi lại' + slotText(p.exchange, change && p.slot.name) : '')
  );
}
export function confirmSwap(p) {
  const line = (slot, next) => label(slot) + ' · ' + slots[slot.field] + '\n' + slot.name + ' → ' + next;
  return [
    p.exchange ? 'Xác nhận đổi hai buổi?' : 'Xác nhận nhận thay?',
    line(p.slot, p.helper.name),
    p.exchange && line(p.exchange, p.slot.name),
    'Lịch và thông báo sẽ chuyển sang người mới.',
  ]
    .filter(Boolean)
    .join('\n\n');
}
const end = (title, disabled = false) =>
  `<footer>${action('close', 'Hủy', '', 'white-btn')}<button type="submit" class="solid" ${disabled ? 'disabled' : ''}>${title}</button></footer>`;

export function taskDetail(r, user) {
  return `<div class="sheet task-info">${teamTags(r)}<p>${states[r.status]} · ${shortDate(r.date)}</p>
 <div><b>Người phụ trách</b><p>${esc(r.owner || (r.everyone ? 'Tất cả thành viên' : 'Chưa phân công'))}</p></div>
 <div><b>Ghi chú</b><p>${esc(r.note || 'Chưa có ghi chú')}</p></div></div>
 ${canManageTasks(user) ? '<footer>' + taskActions(r) + '</footer>' : ''}`;
}
export const signInPrompt = () =>
  empty(
    'lock-keyhole',
    'Đăng nhập bằng tài khoản đã gắn hồ sơ hoặc được duyệt để vào bảng tin nội bộ.',
    `<button data-page="auth" class="solid">Đăng nhập hoặc đăng ký</button>`,
  );
export function communityPage(s) {
  const head = wallHeader(s);
  if (s.wall === 'public') return head + publicPage(s, postCard);
  if (!s.user?.verified)
    return (
      head +
      '<section class="panel">' +
      (s.user
        ? empty(
            'lock-keyhole',
            'Tài khoản đang chờ duyệt',
            '<p>Gửi tên đăng nhập cho quản trị viên để được gắn hồ sơ hoặc duyệt vào nhóm.</p>',
          )
        : signInPrompt()) +
      '</section>'
    );
  const filters = {
    all: 'Bảng tin',
    swap: 'Đổi lịch',
    ...(s.user.team === 'board' ? { proposal: 'Đề xuất ẩn danh', complaint: 'Khiếu nại ẩn danh' } : {}),
    mine: 'Của tôi',
  };
  const list = s.posts
    .filter((p) => p.type !== 'public')
    .filter((p) =>
      s.channel === 'mine'
        ? p.author === s.user.id ||
          p.slot?.account === s.user.id ||
          p.helper?.id === s.user.id ||
          (p.slot && p.tags?.some((t) => t.id === s.user.id))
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
 ${s.channel === 'swap' ? swapGuide() : ''}
 <div class="forum-layout${s.channel === 'swap' ? ' swap-layout' : ''}">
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
export function postCard(p, u) {
  const btn = (id, title, style = 'text-link') => action(id, title, '', style, `data-post="${p.id}"`);
  const pub = p.type === 'public',
    story = pub || p.type === 'post',
    author = p.author === u?.id && !pub,
    board = u?.team === 'board',
    legacy = p.status === 'pending' && p.helper?.id === u?.id,
    canHelp = p.slot && p.status === 'open' && !author && u?.id !== p.slot.account,
    invited = canHelp && p.tags?.some((t) => t.id === u.id),
    manage = pub ? u?.media : author || board;
  const manageStory = pub ? u?.media : author || u?.primary;
  const canReply = u?.verified || p.replies.length;
  return `<article class="panel post ${story ? 'social-post' : ''}" id="post-${p.id}">
 <div class="post-meta">${pub ? '<img class="wall-avatar" src="./assets/icon-192.png" alt="">' : `<span class="person-icon">${icon(isInbox(p.type) ? 'lock-keyhole' : 'user-round')}</span>`}
 <div class="post-author"><strong>${esc(p.name || 'Ẩn danh')}</strong><small>${fmt(p.created)}${p.updated ? ' · Đã sửa' : ''}</small></div>
 <span>${pub ? (p.event ? 'Sự kiện' : 'Công khai') : kinds[p.type]}</span></div>
 ${p.slot ? swapSummary(p) : ''}${pub ? postText(p) : p.text ? `<p>${esc(p.text)}</p>` : ''}
 ${tagged(p.tags)}${attachment(p)}
 ${p.slot || !open(p) ? `<div class="post-state ${p.status === 'approved' ? 'swap-complete' : ''}">${invited ? (p.declinedByMe ? 'Bạn đã từ chối · Vẫn tìm người nhận' : 'Bạn được nhờ đổi lịch') : statuses[p.status]}${p.approvedBy ? ' · ' + esc(p.approvedBy) : ''}</div>` : ''}
 ${p.replies.length ? `<div class="reply-preview"><b>${esc(p.replies.at(-1).name || 'Ghi chú nội bộ')}</b> ${esc(p.replies.at(-1).text)}</div>` : ''}
 <div class="actions">
 ${story ? (u?.verified ? action('reaction', String(p.likes || 0) + ' Thích', 'hand-heart', 'text-link', `data-post="${p.id}" aria-pressed="${!!p.liked}"`) : `<small>${p.likes || 0} lượt thích</small>`) : ''}
 ${canReply ? action('thread', (isInbox(p.type) ? 'Ghi chú' : story ? 'Bình luận' : 'Trao đổi') + ' (' + p.replies.length + ')', 'speech', 'text-link', `data-post="${p.id}"`) : ''}
 ${pub ? action('share-post', 'Chia sẻ', 'share-2', 'text-link', `data-post="${p.id}"`) : ''}
 ${story && manageStory && open(p) ? btn('edit-post', 'Sửa') : ''}
 ${canHelp ? btn('offer', invited && !p.declinedByMe ? 'Đồng ý' : 'Nhận thay / Đổi buổi', 'solid') : ''}
 ${legacy ? btn('confirm-offer', 'Xác nhận đổi lịch', 'solid') : ''}
 ${legacy || (invited && !p.declinedByMe) ? btn('decline', 'Từ chối', 'danger-link') : ''}
 ${!story && open(p) && (manage || p.slot?.account === u?.id) ? btn('closePost', p.slot ? 'Hủy yêu cầu' : 'Đánh dấu đã xử lý') : ''}
 ${manage && p.status !== 'approved' ? btn('removePost', 'Xóa', 'danger-link') : ''}
 </div></article>`;
}
function swapGuide() {
  return `<details class="panel swap-guide" ${matchMedia('(min-width: 1011px)').matches ? 'open' : ''}><summary>Cách đổi lịch đọc sách và đáp ca</summary>
 <div class="swap-steps"><div><b>1 · Chọn phần cần đổi</b><p>Chọn Bài đọc 1, Bài đọc 2 hoặc Hát đáp ca trong lịch của bạn. Có thể nhắc tên người bạn muốn nhờ.</p></div>
 <div><b>2 · Nhận thay hoặc đổi buổi</b><p>Thành viên có thể nhận thay hoặc đổi với phần phục vụ của mình ở lễ khác.</p></div>
 <div><b>3 · Cập nhật ngay</b><p>Khi có người xác nhận, lịch và lời nhắc đổi ngay. Nếu người được nhờ từ chối, yêu cầu vẫn mở.</p></div></div></details>`;
}
const upcoming = (s) =>
  s.masses.filter((m) => Date.parse(m.date + 'T' + (m.time || '23:59') + ':00+07:00') > Date.now());
function availableDuties(s, onlyMine, initial, exclude) {
  return upcoming(s)
    .filter((m) => m.id !== exclude && (!initial || m.id === initial))
    .flatMap((m) =>
      Object.entries(slots)
        .filter(
          ([f]) =>
            !openSwapFor(s.posts, m.id, f) &&
            m[f] &&
            (onlyMine
              ? m.links?.[f] === s.user.id
              : m.links?.[f] &&
                !m.links[f].startsWith('person-') &&
                (s.user.team === 'board' || m.links[f] === s.user.id)),
        )
        .map(([field, title]) => ({ mass: m, field, title })),
    );
}
function dutyOptions(duties, onlyMine = false) {
  return duties.map(({ mass: m, field, title }) =>
    `<option value="${m.id}/${field}" data-version="${m.version}" data-account="${m.links[field]}">${title} · ${esc(label(m))}${onlyMine ? '' : ' · ' + esc(m[field])}</option>`
  ).join('');
}
function dutyChoice(s, initial, field) {
  const duties = availableDuties(s, !!field, initial);
  if (field) {
    // A shortcut must never fall back to a different duty, even for a board member.
    const selected = duties.find((d) => d.mass.id === initial && d.field === field);
    if (!selected) return '';
    const { mass, title } = selected;
    return `<input type="hidden" name="duty" value="${esc(mass.id)}/${field}" data-version="${mass.version}">
      <div class="duty" id="dutyPreview"><strong>${title}</strong><span>${esc(label(mass))}</span></div>`;
  }
  return duties.length
    ? `<label>Phần phục vụ cần đổi<select required name="duty"><option value="">Chọn ngày và phần phục vụ</option>${dutyOptions(duties)}</select></label><p id="dutyPreview" class="notice" hidden></p>`
    : '';
}
export function compose(s, type, initial, field) {
  const swap = type === 'swap',
    options = swap ? dutyChoice(s, initial, field) : '';
  return `<form id="postForm" data-type="${type}"><div class="sheet">
 ${isInbox(type) ? '<p class="notice">Chỉ Ban Điều hành xem được nội dung sau khi gửi. Hệ thống không lưu tên hay tài khoản người gửi cùng lời nhắn. Hãy bỏ thông tin có thể nhận ra bạn trong nội dung.</p>' : ''}
 ${
   swap
     ? options
       ? `${options}
 <p>Bạn có thể nhờ đích danh hoặc để mọi thành viên nhận thay. Người xác nhận đầu tiên sẽ nhận phần này ngay và có thể đổi lại một buổi của họ. Bạn sẽ được báo khi có người đồng ý hoặc từ chối.</p>${tagPicker(s, [], true)}`
       : '<p class="notice">Không có phần đọc hoặc đáp ca khả dụng. Kiểm tra liên kết tài khoản hoặc xem yêu cầu đã đăng trong mục Đổi lịch.</p>'
     : ''
 }
 ${!swap || options ? `<label>${swap ? 'Lời nhắn (nếu có)' : 'Nội dung'}<textarea rows="5" maxlength="3000" name="text" ${swap ? '' : 'required'}></textarea></label>` : ''}
 </div>${swap && !options ? '<footer>' + action('close', 'Đóng', '', 'white-btn') + '</footer>' : end(isInbox(type) ? 'Gửi ẩn danh' : swap ? 'Đăng ký đổi lịch' : 'Đăng lên bảng tin')}</form>`;
}
export function offer(s, p) {
  return `<form id="offerForm"><div class="sheet">${slotText(p.slot, s.user.name)}<label>Bạn muốn<select name="duty"><option value="">Nhận thay buổi này</option>${dutyOptions(availableDuties(s, true, null, p.slot.massId), true)}</select></label><p id="exchangePreview" class="notice" hidden></p><p>Lịch và lời nhắc sẽ cập nhật ngay khi bạn xác nhận. Cả hai bên đều nhận được thông báo.</p></div>${end('Xác nhận nhận thay')}</form>`;
}
export function messages(p) {
  return (
    p.replies
      .map(
        (r) =>
          `<article><b>${esc(r.name || 'Ghi chú nội bộ')}</b> <small>${fmt(r.created)}</small><p>${esc(r.text)}</p>${tagged(r.tags)}</article>`,
      )
      .join('') || '<p>Chưa có phản hồi.</p>'
  );
}
export function thread(p, s) {
  return `<div class="sheet thread"><div><b>${esc(p.name || 'Ẩn danh')}</b><p>${esc(p.text)}</p>${p.slot ? swapSummary(p) : ''}</div><div id="threadMessages">${messages(p)}</div></div>
 ${open(p) && s.user?.verified ? `<form id="replyForm">${['post', 'swap'].includes(p.type) ? tagPicker(s) : p.type === 'public' ? '<p class="public-reply">Bình luận và tên của bạn sẽ hiển thị công khai.</p>' : ''}<footer><textarea rows="2" name="text" required maxlength="1500" placeholder="Viết phản hồi…" aria-label="Phản hồi"></textarea><button class="solid" type="submit">Gửi</button></footer></form>` : open(p) ? '<footer>Chỉ thành viên đã duyệt mới có thể bình luận.</footer>' : '<footer>Trao đổi đã đóng</footer>'}`;
}
function noticeButton(n) {
  const attrs = n.readingKey
    ? `data-action="read-section" data-id="${n.massId}" data-mass="${n.massId}" data-section="${n.readingKey}"`
    : n.postId
      ? `data-action="jump-post" data-post="${n.postId}"`
      : `data-action="${n.taskId ? 'view-task' : 'view-mass'}" data-id="${n.taskId || n.massId}"`;
  return `<button ${attrs}><small>${fmt(n.at)}</small><strong>${esc(n.title)}</strong>${esc(n.body)}</button>`;
}
export function reminders(s) {
  const waiting = s.user?.verified === false;
  return `<div class="sheet reminders">${waiting
    ? `<h3>Chờ xác nhận thành viên</h3>
      <p>Nhờ Ban Điều hành gắn tài khoản <strong>@${esc(s.user.username)}</strong> với hồ sơ của bạn hoặc duyệt tài khoản để nhận nhắc lịch.</p>
      ${action('check-membership', 'Kiểm tra trạng thái', 'refresh-cw', 'white-btn')}`
    : `<h3>Phân công của bạn</h3>
 <details><summary>Lịch nhắc và thông báo</summary>
 <p>Chuông trên web báo khi bạn được nhắc tên, phân công hoặc khi Ban Điều hành giao việc cho toàn giới trẻ. Lịch nhắc trước 6 ngày, 3 ngày và lúc 6 giờ sáng ngày lễ hoặc ngày đến hạn (giờ Việt Nam). Với lễ trước 7 giờ, web nhắc trước lễ một giờ.</p></details>`}
 <div class="push-panel">
 <small id="pushStatus" role="status">Đang kiểm tra thông báo trên thiết bị…</small>
 ${action('push', 'Bật thông báo trên thiết bị', 'bell', 'soft', 'id="pushToggle" hidden')}
 <div id="pushHelp" hidden>${action('retry-push', 'Kiểm tra lại', 'refresh-cw', 'white-btn')}
 ${action('copy-site', 'Sao chép liên kết', '', 'text-link', 'id="copySite"')}</div>
 </div>
 ${waiting ? '' : s.notifications.map(noticeButton).join('') || '<p>Chưa có nhắc lịch.</p>'}</div>`;
}
export function pushAdvice(reason, ua = navigator.userAgent, installed = false, touch = navigator.maxTouchPoints) {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && touch > 1);
  const android = /Android/i.test(ua);
  const browser = ios ? 'Safari' : android ? 'Chrome' : 'Chrome hoặc Firefox';
  if (reason === 'insecure') return 'Hãy mở liên kết HTTPS của website trong ' + browser + '.';
  if (/Zalo|FBAN|FBAV|Instagram|Messenger|; wv\)/i.test(ua))
    return 'Trình duyệt trong ứng dụng có thể chặn thông báo. Chọn Mở bằng trình duyệt hoặc sao chép liên kết sang ' +
      browser + (ios ? ', thêm vào Màn hình chính rồi mở từ biểu tượng đó.' : ', đăng nhập và mở lại chuông.');
  if (ios && !installed) return 'Trên iPhone hoặc iPad từ 16.4, mở trang bằng Safari, chọn Chia sẻ → Thêm vào Màn hình chính. Mở từ biểu tượng vừa thêm, đăng nhập và bật thông báo ở chuông.';
  if (reason === 'denied') {
    if (ios) return 'Trong Cài đặt → Thông báo, chọn ứng dụng Giới trẻ và bật Cho phép thông báo.';
    if (android) return 'Cho phép thông báo cho trang trong trình duyệt. Trong Cài đặt Android → Ứng dụng, chọn trình duyệt đang dùng và bật Thông báo.';
    return 'Hãy cho phép thông báo trong phần quyền của trang cạnh thanh địa chỉ và trong cài đặt hệ thống.';
  }
  if (reason === 'delay') return 'Dịch vụ thông báo chưa khởi động xong. Kiểm tra kết nối mạng rồi thử lại.';
  if (reason === 'dismissed') return 'Chưa cấp quyền. Chọn Bật thông báo và nhấn Cho phép khi trình duyệt hỏi.';
  if (ios) return 'Hãy kiểm tra phiên bản iOS hoặc iPadOS từ 16.4 và quyền thông báo của ứng dụng trên Màn hình chính.';
  return 'Chưa dùng được thông báo đẩy tại đây. Mở liên kết trong cửa sổ thông thường của ' + browser +
    (android ? ' đã cập nhật, kiểm tra quyền thông báo trong Android rồi thử lại.' : ' đã cập nhật rồi thử lại.');
}
async function resolveDevice() {
  if (!window.isSecureContext || !navigator.serviceWorker) return null;
  const sw = navigator.serviceWorker;
  // Some browsers expose pushManager on the registration but no global PushManager.
  let reg = await sw.getRegistration?.();
  if (!reg) reg = await sw.register('/sw.js');
  if (!reg.active) reg = await sw.ready;
  const manager = reg?.pushManager;
  if (!manager?.getSubscription || !manager.subscribe) return null;
  return { manager, subscription: await manager.getSubscription() };
}
export async function device(timeout = 10000) {
  let timer;
  try {
    return await Promise.race([
      resolveDevice(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new DOMException('Chưa sẵn sàng.', 'TimeoutError')), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
export async function allowNotifications() {
  const api = window.Notification;
  if (api?.requestPermission && api.permission !== 'granted') {
    const permission = await api.requestPermission();
    if (permission !== 'granted') throw new DOMException('Chưa cấp quyền.', 'NotAllowedError');
  }
}
export async function subscribe(manager, key) {
  const bytes = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  await allowNotifications();
  return manager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
}
