import {
  communityPage,
  isInbox,
  compose,
  offer,
  thread,
  messages,
  reminders,
  device,
  subscribe,
  taskDetail,
} from './community.js';
import {
  loginView,
  membersPage,
  directoryForm,
  rosterList,
  profileForm,
  peopleForAssignment,
  memberForm,
  accountView,
  passwordView,
} from './members.js';
import {
  action,
  groups,
  canEditMass,
  focusDate,
  isMajor,
  icon,
  esc,
  overview,
  tasksPage,
  taskResults,
  massPage,
  agenda,
  studioPage,
  move,
  shiftMonth,
  today,
  filterItem,
  findText,
  empty,
} from './views.js';
import { formTask, formMass, formData, detail, textMass, resultRows } from './forms.js';

const $ = (id) => document.getElementById(id);
const pages = {
  home: 'Tổng quan',
  tasks: 'Công việc',
  masses: 'Lịch lễ',
  tools: 'Ban Truyền thông',
  auth: 'Tài khoản',
  community: 'Bảng tin chung',
  members: 'Thành viên',
};
const studioButtons = Array.from(document.querySelectorAll('#railNav [data-enter-mode]'));
const studios = Object.fromEntries(studioButtons.map((b) => [b.dataset.enterMode, b.textContent.trim()]));
const main = $('entryScreen'),
  dialog = $('hubDialog');
const s = {
  day: today(),
  tasks: [],
  masses: [],
  mode: 'rows',
  calendar: 'month',
  scope: 'all',
  user: null,
  access: 'login',
  channel: 'all',
  posts: [],
  notifications: [],
  publicKey: null,
  pushKeys: [],
  accounts: [],
  directory: [],
  rosterQuery: '',
  ready: false,
  filter: '',
  status: '',
  q: '',
  error: '',
  revision: -1,
};
const cmp = (a, b) => a.localeCompare(b);
const current = (id) => [...s.tasks, ...s.masses].find((r) => r.id === id);
let busy = false,
  serial = 0,
  editing,
  stale = false,
  notify,
  openStudio;
const todayAtLaunch = today();
let inboxStream;
function watchInbox() {
  inboxStream?.close();
  inboxStream = null;
  if (!s.user || !window.EventSource || document.hidden) return;
  inboxStream = new EventSource('/api/parish/events');
  inboxStream.onmessage = () => {
    if (!busy) refresh();
  };
}

function request(command) {
  const headers = { 'Content-Type': 'application/json' };
  if (!command && s.ready) headers['X-Parish-Revision'] = (s.user?.id || 'public') + '-' + s.revision;
  return fetch('/api/parish', {
    method: command ? 'POST' : 'GET',
    headers,
    cache: 'no-store',
    body: command ? JSON.stringify({ ...command, actor: s.user?.id }) : undefined,
  }).then(async (response) => {
    const result = await response.json().catch(() => ({ error: 'Máy chủ chưa hỗ trợ dữ liệu các ban.' }));
    if (!response.ok || result.error)
      throw Object.assign(new Error(result.error || 'Không thể tải dữ liệu.'), { code: response.status });
    return result;
  });
}
function apply(result) {
  const first = !s.ready;
  const swapped =
    result.user?.id !== s.user?.id ||
    result.user?.team !== s.user?.team ||
    !!result.user?.media !== !!s.user?.media;
  const reload = swapped && !!s.user?.media;
  const notices = JSON.stringify(s.notifications) !== JSON.stringify(result.notifications || []);
  const newNotice =
    !first &&
    !swapped &&
    notices &&
    result.notifications?.find((n) => !s.notifications.some((old) => old.id === n.id));
  const discussion = JSON.stringify(s.posts) !== JSON.stringify(result.posts || []);
  const changed =
    first ||
    (s.page === 'community' && discussion) ||
    swapped ||
    s.error ||
    result.user?.name !== s.user?.name ||
    result.revision !== s.revision ||
    result.setup !== s.setup ||
    result.uninitialized !== s.uninitialized ||
    JSON.stringify(result.directory || []) !== JSON.stringify(s.directory) ||
    JSON.stringify(result.accounts || []) !== JSON.stringify(s.accounts);
  if (swapped) {
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
    editing = null;
    subscription = null;
    Object.assign(s, { filter: '', status: '', scope: 'all', q: '', day: today(), tasks: [], masses: [] });
    s.channel = 'all';
    s.rosterQuery = '';
    s.access = 'login';
  }
  s.ready = true;
  s.error = '';
  s.user = result.user;
  if (swapped) watchInbox();
  s.posts = result.posts || [];
  s.notifications = result.notifications || [];
  s.publicKey = result.publicKey;
  s.pushKeys = result.pushKeys || [];
  if (reload) {
    $('videoStudio').close();
    $('videoStudio').replaceChildren();
    $('workspaceView').hidden = true;
    history.replaceState({}, '', location.pathname + location.search);
    location.reload();
    return;
  }
  s.setup = result.setup;
  s.uninitialized = result.uninitialized;
  s.accounts = result.accounts || [];
  s.directory = result.directory || [];
  s.revision = result.revision;
  if (result.items) {
    s.tasks = result.items
      .filter((r) => r.kind === 'task')
      .sort(
        (a, b) => Number(a.status === 'done') - Number(b.status === 'done') || cmp(a.date || 'z', b.date || 'z'),
      );
    s.masses = result.items
      .filter((r) => r.kind === 'mass')
      .sort((a, b) => cmp(a.date + a.time, b.date + b.time));
    if (swapped || first) s.day = defaultDay();
  }
  if (first) return followLocation();
  if (s.page === 'tasks' && !s.user) return route('home');
  if ((s.page === 'auth' && s.user) || (s.page === 'members' && s.user?.team !== 'board')) return route('home');
  if (notices) {
    updateBell();
    if (dialog.open && $('pushToggle')) openBell();
    else if (newNotice && !busy) notify(newNotice.title);
  }
  if (discussion && dialog.open && editing?.type) {
    const p = s.posts.find((p) => p.id === editing.id);
    if (!p) dialog.close();
    else if ($('threadMessages')) {
      if (p.status !== editing.status) modal(isInbox(p.type) ? 'Ghi chú nội bộ' : 'Trao đổi', thread(p), p);
      else if (p.replies.length !== editing.replies.length) {
        const area = $('threadMessages');
        area.innerHTML = messages(p);
        area.scrollTop = area.scrollHeight;
        editing = p;
      }
    }
  }
  if (changed && !(s.page === 'auth' && !swapped && $('loginForm'))) draw();
}
function defaultDay() {
  const now = today();
  const next = s.masses.find((m) => m.date >= now);
  return next && !s.masses.some((m) => m.date.startsWith(now.slice(0, 7))) ? next.date : now;
}
function statusError(err) {
  s.error = err.code ? err.message : 'Chưa thể kết nối máy chủ. Kiểm tra mạng và thử lại.';
  if (err.code === 403) {
    if (!!s.user?.media) location.reload();
    if (dialog.open) dialog.close();
    s.posts = [];
    s.notifications = [];
    s.user = null;
    watchInbox();
    s.accounts = [];
    s.directory = [];
    s.tasks = [];
    s.masses = [];
    s.revision = -1;
  }
  draw();
}
async function refresh() {
  if (busy) return;
  const call = ++serial;
  try {
    const next = await request();
    if (call === serial) apply(next);
  } catch (err) {
    if (call === serial) statusError(err);
  }
}
async function mutate(command, message) {
  if (busy) return;
  busy = true;
  serial++;
  main.inert = true;
  dialog.querySelectorAll('button').forEach((b) => (b.disabled = true));
  try {
    const result = await request(command);
    if (dialog.open && command.op !== 'reply') dialog.close();
    if (command.op === 'reply') $('replyForm')?.reset();
    if (command.op === 'publish')
      s.channel =
        isInbox(command.type) && s.user.team === 'board'
          ? command.type
          : command.type === 'swap'
            ? 'swap'
            : 'all';
    if (command.item?.kind === 'mass') {
      s.day = command.item.date;
      if (!isMajor(command.item)) s.scope = 'all';
      s.q = '';
    } else if (command.item && command.op === 'create') {
      s.status = '';
      s.q = '';
      if (!command.item.teams.includes(s.filter)) s.filter = '';
    }
    apply(result);
    if (command.op === 'publish' && s.page !== 'community') route('community');
    notify(message);
    return true;
  } catch (err) {
    const message = err.code ? err.message : 'Chưa lưu được. Kiểm tra kết nối rồi thử lại.';
    if (dialog.open) showError(message);
    else if ($('loginForm')) {
      const box = $('loginError');
      box.hidden = false;
      box.textContent = message;
    } else notify(message);
    if (err.code === 401 && s.user) dialog.close();
    stale = !$('loginForm') || err.code === 403;
  } finally {
    busy = false;
    main.inert = false;
    dialog.querySelectorAll('button').forEach((b) => (b.disabled = false));
    if (!dialog.open && stale) {
      stale = false;
      refresh();
    }
  }
}
const alerts = () =>
  s.tasks.filter((t) => t.status !== 'done' && t.date && t.date < today() && t.assignees?.includes(s.user?.id));

function updateBell(seen = false) {
  const ids = [...s.notifications, ...alerts()].map((n) => n.id).join(',');
  const key = 'seen-notices-' + s.user?.id;
  let last;
  try {
    if (seen) localStorage.setItem(key, ids);
    last = localStorage.getItem(key);
  } catch {}
  $('newsBtn').classList.toggle('unread', !!ids && ids !== last && !seen);
}
let pushManager, subscription;
const enabled = () => subscription && s.pushKeys.includes(subscription.toJSON().keys?.p256dh);
async function openBell() {
  if (!s.user) return;
  updateBell(true);
  modal(
    'Thông báo',
    reminders(s) +
      '<div class="result-list">' +
      (alerts().length ? '<h3>Việc quá hạn của bạn</h3>' + resultRows(alerts(), canEditMass(s.user)) : '') +
      '</div>',
  );
  const b = $('pushToggle');
  b.disabled = true;
  try {
    pushManager = await device();
    subscription = await pushManager?.getSubscription();
    if (!pushManager) throw Error();
    if (enabled()) b.textContent = 'Tắt thông báo trên thiết bị';
    b.disabled = false;
    if (b.isConnected)
      $('pushStatus').textContent = enabled()
        ? 'Đang nhận thông báo đẩy trên thiết bị này.'
        : 'Bật để nhận nhắc lịch cả khi đã đóng trang.';
  } catch {
    if (b.isConnected)
      $('pushStatus').textContent =
        'Cần trình duyệt hỗ trợ thông báo trên HTTPS hoặc localhost. Trên iPhone, thêm trang vào Màn hình chính và mở từ đó.';
  }
}
async function togglePush() {
  const b = $('pushToggle');
  if (!b || b.disabled || !pushManager) return;
  b.disabled = true;
  try {
    if (enabled()) {
      if (await mutate({ op: 'unsubscribe', endpoint: subscription.endpoint }, 'Đã tắt thông báo trên thiết bị.'))
        await subscription.unsubscribe();
    } else {
      const sub = await subscribe(pushManager, s.publicKey);
      if (!b.isConnected) return;
      subscription = sub;
      await mutate({ op: 'subscribe', subscription: sub.toJSON() }, 'Đã bật thông báo trên thiết bị.');
    }
  } catch (err) {
    if (b.isConnected) showError(err.message || 'Chưa thể đăng ký thông báo trên thiết bị này.');
  } finally {
    b.disabled = false;
  }
}
async function signOut() {
  const manager = await device().catch(() => null);
  const sub = await manager?.getSubscription().catch(() => null);
  if (await mutate({ op: 'logout', endpoint: sub?.endpoint }, 'Đã đăng xuất.'))
    await sub?.unsubscribe().catch(() => {});
}
function draw() {
  document
    .querySelectorAll('#railNav [data-page=tasks],#mobileBar [data-page=tasks]')
    .forEach((b) => (b.hidden = !s.user));
  const count = s.tasks.filter((x) => x.status !== 'done').length;
  $('taskCount').textContent = count;
  $('taskCount').hidden = !count;
  updateBell();
  const media = !!s.user?.media;
  $('mediaTools').hidden = $('mediaMobile').hidden = !media;
  document
    .querySelector('.media-link use')
    .setAttribute('href', './parish/icons.svg#' + (media ? 'layout-grid' : 'lock-keyhole'));
  $('guestActions').hidden = !s.ready || !!s.user || s.page === 'auth';
  $('signUp').hidden = !!s.setup || !!s.uninitialized;
  $('signIn').textContent = s.setup ? 'Khởi tạo' : 'Đăng nhập';
  $('membersLink').hidden = s.user?.team !== 'board';
  const account = $('myAccount');
  account.hidden = !s.user;
  account.textContent = s.user
    ? s.user.name
        .split(/\s+/)
        .slice(-2)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
    : '';
  account.title = s.user ? s.user.name + ' · ' + groups[s.user.team][0] : '';
  $('newsBtn').hidden = !s.user;
  if (!Object.hasOwn(pages, s.page)) return;

  if (s.error) {
    main.innerHTML = `<section class="panel">${empty('circle-alert', esc(s.error), action('retry', 'Thử lại', 'refresh-cw', 'solid'))}</section>`;
    return;
  }
  if (!s.ready) {
    main.innerHTML = '<p class="void" role="status">Đang mở không gian chung…</p>';
    return;
  }
  if (s.page === 'tools') {
    main.innerHTML = media
      ? studioPage(studioButtons)
      : `<section class="panel locked">${empty('lock-keyhole', 'Khu vực làm việc Ban Truyền thông', `<p>Chỉ tài khoản thuộc Ban Truyền thông được sử dụng công cụ ảnh và video.</p>${s.user ? '' : '<button data-page="auth" class="solid">Đăng nhập</button>'}`)}</section>`;
    return;
  }
  if (s.page === 'auth') {
    main.innerHTML = loginView(s);
    return;
  }
  if (s.page === 'members' && s.user?.team !== 'board') {
    route('home');
    return;
  }
  const active = document.activeElement;
  const focus = active?.id === 'filterQuery' ? [active.selectionStart, active.selectionEnd] : null;
  main.innerHTML = {
    home: overview,
    tasks: tasksPage,
    masses: massPage,
    members: membersPage,
    community: communityPage,
  }[s.page](s);
  if (focus && $('filterQuery')) {
    $('filterQuery').focus({ preventScroll: true });
    $('filterQuery').setSelectionRange(...focus);
  }
}
function setSidebar(visible) {
  document.body.classList.toggle('nav-open', visible);
  $('dismissNav').hidden = !visible;
}
function showMass(id) {
  const r = s.masses.find((m) => m.id === id);
  s.scope = 'all';
  s.q = '';
  s.calendar = 'month';
  if (r) s.day = r.date;
  route('masses', false);
  if (r) modal(r.title, detail(r, canEditMass(s.user), s.user), r);
  else notify('Lịch này không còn trong danh sách.');
}
function followLocation() {
  const [page, id] = location.hash.slice(1).split('/');
  if (page === 'tasks' && id && s.ready && s.user) {
    route('tasks', false);
    const task = s.tasks.find((t) => t.id === id && t.assignees?.includes(s.user.id));
    if (task) modal(task.title, taskDetail(task), task);
    return;
  }
  if (page === 'masses' && id && s.ready) return showMass(id);
  route(page || 'home', false);
}
function launch(page) {
  const permitted = () => !!s.user?.media && (page === 'video' || s.page === page);
  openStudio(page, permitted).catch(() => {
    route('tools');
    notify('Không thể mở công cụ. Kiểm tra kết nối và quyền Truyền thông.');
    refresh();
  });
}
function route(page, record = true) {
  setSidebar(false);
  const registering = page === 'register';
  const previousAccess = s.access;
  if (registering) page = 'auth';
  if (page === 'auth') s.access = registering && !s.setup ? 'register' : 'login';
  if (page === 'tasks' && !s.user) page = 'home';
  if (s.ready) {
    if (Object.hasOwn(studios, page) && !s.user?.media) page = 'tools';
    if ((page === 'auth' && s.user) || (page === 'members' && s.user?.team !== 'board')) page = 'home';
    if (page === 'video') {
      if (!s.page || s.page === 'video') route('tools', false);
      if (dialog.open) dialog.close();
      if (!$('videoStudio').open) launch(page);
      return;
    }
  }
  if (!Object.hasOwn(pages, page) && !Object.hasOwn(studios, page)) page = 'home';
  if (record && (page !== s.page || previousAccess !== s.access)) {
    const path = page === 'auth' && s.access === 'register' ? 'register' : page;
    history.pushState({}, '', path === 'home' ? location.pathname + location.search : '#' + path);
  }
  if (dialog.open) dialog.close();
  if (s.page !== page) s.q = '';
  if (page === 'home' && s.page !== 'home') s.day = defaultDay();
  if (page === 'masses' && s.page !== 'masses') s.day = focusDate(s, s.day, true);
  s.page = page;
  $('sectionTitle').textContent = pages[page] || studios[page];
  document.title = $('sectionTitle').textContent + ' · Giới trẻ Thượng Thụy';
  document.querySelectorAll('#railNav nav button,#mobileBar button').forEach((button) => {
    const item = button.dataset.page || button.dataset.enterMode;
    const on = item === page || (item === 'tools' && Object.hasOwn(studios, page));
    if (on) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (Object.hasOwn(studios, page)) {
    if (!s.ready) return;
    launch(page);
    $('dropzoneIcon').innerHTML = icon('image-up');
  } else {
    $('workspaceView').hidden = true;
    main.hidden = false;
    draw();
  }
  window.scrollTo(0, 0);
}
function showError(msg) {
  const error = $('formError');
  error.hidden = false;
  error.textContent = msg;
  dialog.scrollTop = 0;
}
function modal(title, html, r) {
  editing = r;
  dialog.innerHTML = `<header><h2 id="sheetTitle">${esc(title)}</h2>${action('close', '', 'x', 'bare', 'aria-label="Đóng"')}</header>
 <div role="alert" id="formError" hidden></div>${html}`;
  dialog.setAttribute('aria-labelledby', 'sheetTitle');
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  dialog.querySelector('input:not([type=checkbox])')?.focus({ preventScroll: true });
}
function editTask(r, status) {
  modal(
    r ? 'Chỉnh sửa công việc' : 'Tạo công việc',
    formTask(r, s.page === 'tasks' ? s.filter : '', status, s.user, peopleForAssignment(s)),
    r,
  );
}
function editMass(r, copy = false) {
  let initial = r;
  if (copy) initial = { ...r, date: move(r.date, 7), id: undefined, solemn: false };
  modal(
    copy ? 'Nhân bản lịch lễ' : r ? 'Chỉnh sửa lịch lễ' : 'Thêm lịch lễ',
    formMass(initial, s.day, peopleForAssignment(s)),
    copy ? undefined : r,
  );
}
function searchResults(q) {
  const found = [...s.tasks, ...s.masses].filter((r) => filterItem(r, q)).slice(0, 50);
  const tools = (!!s.user?.media ? studioButtons : []).filter((b) => filterItem({ title: b.textContent }, q));
  $('searchList').innerHTML =
    (found.length || !tools.length ? resultRows(found, canEditMass(s.user)) : '') +
    tools
      .map((b) =>
        action('studio', esc(b.textContent), b.dataset.symbol, '', `data-mode="${b.dataset.enterMode}"`),
      )
      .join('');
}
function handleAction(b) {
  const { action: a, id, mode, team, day, dir, status } = b.dataset;
  const r = id ? current(id) : null;
  if (id && !r) {
    if (dialog.open) dialog.close();
    return notify('Mục này không còn trong danh sách.');
  }
  const p = s.posts.find((post) => post.id === b.dataset.post);
  if (b.dataset.post && !p) return notify('Không tìm thấy bài viết.');
  if (a === 'view-task' || (a === 'edit-task' && !canEditMass(s.user))) return modal(r.title, taskDetail(r), r);
  if (
    ['new-task', 'check', 'new-mass', 'edit-mass', 'duplicate', 'remove', 'new-user', 'edit-user'].includes(a) &&
    !canEditMass(s.user)
  )
    return;
  switch (a) {
    case 'access':
      if (mode !== s.access) route(mode === 'register' ? 'register' : 'auth');
      break;
    case 'channel':
      s.channel = mode;
      draw();
      break;
    case 'compose': {
      const type = b.dataset.type;
      modal(
        {
          post: 'Viết bài',
          complaint: 'Khiếu nại ẩn danh',
          proposal: 'Đề xuất ẩn danh',
          swap: 'Đăng ký đổi lịch',
        }[type],
        compose(s, type, b.dataset.mass),
      );
      break;
    }
    case 'thread':
      modal(isInbox(p.type) ? 'Ghi chú nội bộ' : 'Trao đổi', thread(p), p);
      $('threadMessages').scrollTop = $('threadMessages').scrollHeight;
      break;
    case 'offer':
      modal('Nhận thay hoặc đổi lịch', offer(s, p), p);
      break;
    case 'closePost':
    case 'removePost':
    case 'withdraw':
    case 'approve':
    case 'reject': {
      const question = {
        closePost: 'Đóng trao đổi này?',
        removePost: 'Xóa bài và mọi phản hồi?',
        withdraw: 'Rút đề nghị này?',
        approve: 'Cập nhật lịch phục vụ theo đề nghị này?',
        reject: 'Từ chối đề nghị này?',
      };
      if (confirm(question[a]))
        mutate(
          { op: a, post: p.id, version: p.version },
          a === 'approve' ? 'Đã cập nhật lịch phục vụ.' : 'Đã cập nhật bảng tin.',
        );
      break;
    }
    case 'push':
      togglePush();
      break;
    case 'sidebar':
      if (matchMedia('(max-width: 880px)').matches) setSidebar(true);
      else document.body.classList.toggle('rail-hidden');
      break;
    case 'close':
      dialog.close();
      break;
    case 'retry':
      refresh();
      break;
    case 'account':
      if (s.user) modal('Tài khoản', accountView(s.user));
      break;
    case 'logout':
      signOut();
      break;
    case 'password':
      modal('Đổi mật khẩu', passwordView());
      break;
    case 'import-directory':
      if (s.user?.team === 'board' && !s.directory.length) modal('Nhập danh sách thành viên', directoryForm());
      break;
    case 'profile': {
      if (s.user?.team !== 'board') return;
      const person = s.directory.find((p) => p.id === b.dataset.person);
      if (person) {
        modal('Hồ sơ thành viên', profileForm(person, s), person);
        updateAccessHint();
      }
      break;
    }
    case 'new-user': {
      const form = $('profileForm');
      if (!form || editing?.id !== b.dataset.person || editing.accountId) return;
      const name = form.elements.namedItem('name').value.trim();
      if (!name) return showError('Vui lòng nhập họ và tên.');
      const access = form.querySelector('[name=access]:checked').value;
      const person = editing;
      modal('Tạo tài khoản', memberForm(null, { name }), { person, name, access });
      break;
    }
    case 'edit-user': {
      const u = s.accounts.find((u) => u.id === b.dataset.user);
      if (u && !u.primary && u.id !== s.user.id) modal('Cài đặt tài khoản', memberForm(u), u);
      break;
    }
    case 'scope':
      s.scope = b.dataset.scope;
      s.day = focusDate(s, s.day);
      draw();
      break;
    case 'guide':
      modal(
        'Giới trẻ Thượng Thụy',
        `<div class="sheet guide"><h3>Điều phối</h3>
 <p>Mọi người có thể xem Tổng quan và Lịch lễ. Đăng nhập để xem công việc. Ban Điều hành quản lý tài khoản, giao việc, cập nhật lịch lễ và duyệt đổi lịch.</p>
 <p>Đăng ký để tham gia bảng tin. Để nhận nhắc lịch trên thiết bị, mở chuông thông báo và chọn Bật thông báo. Bạn cũng có thể gửi khiếu nại hoặc đề xuất ẩn danh cho Ban Điều hành.</p>
 <p>Lịch hát 2027 được nhập từ Excel. Dấu * báo cần đối chiếu lễ riêng với lịch mới của giáo phận.</p>
 <h3>Khu vực làm việc Ban Truyền thông</h3><p>Ảnh và dự án video nằm trên thiết bị của bạn. Công việc và lịch lễ được lưu chung trên máy chủ của ứng dụng.</p>
 ${action('install', 'Cài ứng dụng', 'download')}</div>`,
      );
      break;
    case 'install':
      dialog.close();
      $('btnInstallPwa').click();
      break;
    case 'news':
      openBell();
      break;
    case 'search':
      modal(
        'Tìm kiếm',
        `<div class="sheet"><input id="query" type="search" placeholder="${s.user ? 'Tên việc, ban, ' : ''}Người phục vụ, bài hát…" aria-label="Tìm trong không gian chung">
 <div id="searchList" class="result-list"></div></div>`,
      );
      searchResults('');
      break;
    case 'studio':
      dialog.close();
      route(mode);
      break;
    case 'new-task':
      editTask(undefined, status);
      break;
    case 'edit-task':
      editTask(r);
      break;
    case 'new-mass':
      editMass();
      break;
    case 'edit-mass':
      editMass(r);
      break;
    case 'duplicate':
      editMass(r, true);
      break;
    case 'view-mass':
      modal(r.title, detail(r, canEditMass(s.user), s.user), r);
      break;
    case 'copy-text': {
      const text = textMass(editing);
      navigator.clipboard
        ?.writeText(text)
        .then(() => {
          b.textContent = 'Đã sao chép';
        })
        .catch(() => manualCopy(text));
      if (!navigator.clipboard) manualCopy(text);
      break;
    }
    case 'remove':
      if (confirm('Xóa “' + editing.title + '”?'))
        mutate({ op: 'delete', id: editing.id, version: editing.version }, 'Đã xóa.');
      break;
    case 'check':
      changeStatus(r, r.status === 'done' ? 'todo' : 'done');
      break;
    case 'filter-team':
      s.filter = team;
      s.status = '';
      s.q = '';
      route('tasks');
      break;
    case 'team':
      s.filter = team;
      draw();
      break;
    case 'view':
      if (s.page === 'masses') {
        s.calendar = mode;
        s.q = '';
      } else s.mode = mode;
      draw();
      break;
    case 'week':
      s.day = move(s.day, 7 * Number(dir));
      draw();
      break;
    case 'month':
      s.day = focusDate(s, shiftMonth(s.day, Number(dir)));
      draw();
      break;
    case 'today':
      s.day = today();
      draw();
      break;
    case 'day':
      s.day = day;
      draw();
      if (s.page === 'masses' && matchMedia('(max-width:1010px)').matches)
        main.querySelector('.selected-day')?.scrollIntoView({ block: 'start' });
      break;
  }
}
function manualCopy(text) {
  modal('Sao chép nội dung', `<div class="sheet"><textarea rows="14" readonly>${esc(text)}</textarea></div>`);
  dialog.querySelector('textarea').select();
}
function changeStatus(r, status) {
  if (canEditMass(s.user) && r.status !== status)
    mutate(
      { op: 'update', id: r.id, version: r.version, item: { ...r, status } },
      status === 'done' ? 'Đã hoàn thành công việc.' : 'Đã cập nhật trạng thái.',
    );
}
function updateAccessHint() {
  const form = $('profileForm');
  const selected = form.querySelector('[name=accountId]:checked')?.value;
  const account = s.accounts.find((u) => u.id === selected);
  const locked = !s.user.primary && (editing.accountId === s.user.id || account?.primary);
  const group = form.querySelector('.profile-access');
  group.disabled = locked || !!account?.primary;
  if (account?.primary) {
    form.querySelector('[name=access][value=board]').checked = true;
    group.dataset.primary = 'true';
  } else if (group.dataset.primary) {
    form.querySelector('[name=access][value=member]').checked = true;
    delete group.dataset.primary;
  }
  const manage = form.querySelector('[data-action=edit-user],[data-action=password]');
  if (manage) manage.hidden = selected !== editing.accountId;
  const level = form.querySelector('[name=access]:checked').value;
  const explanation =
    level === 'member'
      ? 'Xem công việc, tham gia bảng tin và nhận nhắc lịch.'
      : 'Quản lý thành viên, công việc, lịch lễ và hộp thư.' +
        (editing.mediaTeam ? ' Được sử dụng khu vực làm việc Ban Truyền thông.' : '');
  $('accessHint').textContent =
    (account?.primary
      ? 'Tài khoản Điều hành đầu tiên luôn giữ quyền quản lý. '
      : !selected
        ? 'Quyền có hiệu lực sau khi gắn tài khoản. '
        : '') + explanation;
  const create = form.querySelector('[data-action=new-user]');
  if (create) create.hidden = !!selected;
}
function linkCommand(person, accountId, name, access) {
  return {
    op: 'linkMember',
    person: person.id,
    previous: person.accountId,
    previousName: person.name,
    previousAccess: person.access,
    accountId,
    name,
    access,
  };
}
async function submit(event) {
  event.preventDefault();
  const form = event.target;
  if (busy) return;
  if (['postForm', 'replyForm', 'offerForm'].includes(form.id)) {
    const values = Object.fromEntries(new FormData(form));
    const [massId, field] = (values.duty || '').split('/');
    if (form.id === 'replyForm')
      return mutate({ op: 'reply', post: editing.id, text: values.text }, 'Đã gửi phản hồi.');
    if (form.id === 'offerForm')
      return mutate(
        { op: 'volunteer', post: editing.id, version: editing.version, massId, field },
        'Đã gửi đề nghị tới Ban Điều hành.',
      );
    return mutate(
      { op: 'publish', type: form.dataset.type, text: values.text, massId, field },
      isInbox(form.dataset.type) ? 'Đã gửi ẩn danh đến Ban Điều hành.' : 'Đã đăng lên bảng tin.',
    );
  }
  if (form.id === 'directoryForm') {
    const source = form.elements.source.files[0];
    if (!source || source.size > 44000) return showError('Chọn tệp danh sách JSON tối đa 44 KB.');
    const actor = s.user?.id;
    let rows;
    try {
      rows = JSON.parse(await source.text());
    } catch {
      return showError('Không đọc được tệp. Hãy chọn member-directory.json.');
    }
    if (!dialog.open || !form.isConnected || actor !== s.user?.id) return;
    return mutate({ op: 'importDirectory', rows }, 'Đã nhập danh sách thành viên.');
  }
  if (form.id === 'profileForm') {
    const accountId = form.querySelector('[name=accountId]:checked')?.value;
    const name = form.elements.namedItem('name').value.trim();
    const access = form.querySelector('[name=access]:checked').value;
    if (!name) return showError('Vui lòng nhập họ và tên.');
    const relink = accountId !== editing.accountId;
    if (!relink && name === editing.name && access === editing.access) {
      dialog.close();
      return;
    }
    if (relink || editing.access !== access) {
      const u = s.accounts.find((a) => a.id === accountId);
      const label =
        access === 'board'
          ? 'Ban Điều hành' + (editing.mediaTeam ? ' và khu vực Truyền thông' : '')
          : 'Thành viên';
      const question = u
        ? `Gắn @${u.username} với ${name} và cấp quyền ${label}?`
        : relink
          ? `Gỡ liên kết tài khoản của ${name}?`
          : `Lưu quyền ${label} cho hồ sơ ${name}?`;
      if (
        !confirm(
          question +
            (relink && editing.accountId
              ? ' Phân công chưa hoàn thành và lịch từ hôm nay sẽ chuyển theo liên kết mới.'
              : ''),
        )
      )
        return;
    }
    return mutate(linkCommand(editing, accountId, name, access), 'Đã cập nhật hồ sơ thành viên.');
  }
  if (['memberForm', 'passwordForm', 'loginForm'].includes(form.id)) {
    const values = Object.fromEntries(new FormData(form));
    if (Object.hasOwn(values, 'confirm') && values.password !== values.confirm) {
      const msg = 'Mật khẩu nhập lại không khớp.';
      if (form.id === 'loginForm') {
        $('loginError').hidden = false;
        $('loginError').textContent = msg;
      } else showError(msg);
      return;
    }
    delete values.confirm;
    if (form.id === 'loginForm') {
      const op = s.setup ? 'setup' : s.access;
      return mutate(
        { op, ...values },
        op === 'register' ? 'Đã tạo tài khoản thành viên và đăng nhập.' : 'Đã đăng nhập.',
      );
    }
    if (form.id === 'passwordForm') return mutate({ op: 'password', ...values }, 'Đã đổi mật khẩu.');
    if (editing?.person) {
      const { person, name, access } = editing;
      if (
        access === 'board' &&
        !confirm('Tạo tài khoản @' + values.username + ' cho ' + name + ' với quyền Ban Điều hành?')
      )
        return;
      if (!(await mutate({ op: 'addUser', ...values, name }, 'Đã tạo tài khoản.'))) return;
      const u = s.accounts.find((a) => a.username === values.username.trim().toLowerCase());
      if (!u) return notify('Đã tạo tài khoản. Vui lòng kiểm tra lại liên kết.');
      return mutate(linkCommand(person, u.id, name, access), 'Đã tạo và liên kết tài khoản.');
    }
    return mutate(
      {
        op: 'saveUser',
        ...values,
        id: editing?.id,
        version: editing?.version,
        disabled: values.status === 'disabled',
      },
      'Đã lưu tài khoản.',
    );
  }
  const item = formData(form);
  if (!item.title.trim()) return showError('Vui lòng nhập tên.');
  if (item.kind === 'task' && !item.teams.length) return showError('Chọn ít nhất một ban phụ trách.');
  const op = editing ? 'update' : 'create';
  mutate(
    { op, id: editing?.id, version: editing?.version, item },
    item.kind === 'mass' ? 'Đã lưu lịch lễ.' : 'Đã lưu công việc.',
  );
}
export function startParish({ enterWorkflow, showToast }) {
  openStudio = enterWorkflow;
  notify = showToast;
  document
    .querySelectorAll('[data-symbol]')
    .forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.symbol)));
  $('dismissNav').onclick = () => setSidebar(false);
  $('btnInstallPwa').addEventListener('click', () => setSidebar(false));
  document.addEventListener('click', (event) => {
    const b = event.target.closest('.hub button');
    if (!b || busy) return;
    if (b.dataset.page) {
      if (b.dataset.page === 'members') {
        s.rosterQuery = '';
      }
      if (b.dataset.page === 'tasks') {
        s.filter = '';
        s.status = '';
        s.q = '';
      }
      if (b.dataset.page === 'masses') {
        s.calendar = 'month';
        s.scope = 'all';
        s.q = '';
      }
      route(b.dataset.page);
    } else if (b.dataset.enterMode) route(b.dataset.enterMode);
    else if (b.dataset.action) handleAction(b);
  });
  dialog.onsubmit = submit;
  main.onsubmit = submit;
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  dialog.onclose = () => {
    if (!dialog.open) {
      editing = null;
      dialog.replaceChildren();
    }
    if (stale) {
      stale = false;
      refresh();
    }
  };
  dialog.onchange = (e) => {
    if (e.target.form?.id === 'profileForm' && ['access', 'accountId'].includes(e.target.name)) {
      updateAccessHint();
      return;
    }
    if (e.target.name === 'assignees') {
      const form = e.target.form;
      const ids = new FormData(form).getAll('assignees');
      const owner = form.elements.owner;
      if (!owner.readOnly) owner.dataset.manual = owner.value;
      owner.readOnly = ids.length > 0;
      owner.value = ids.length
        ? peopleForAssignment(s)
            .filter((u) => ids.includes(u.id))
            .map((u) => u.name)
            .join(', ')
        : owner.dataset.manual || '';
      return;
    }
    const field = e.target.dataset.link;
    if (field && e.target.value)
      e.target.form.elements[field].value =
        peopleForAssignment(s).find((u) => u.id === e.target.value)?.name || '';
  };
  dialog.oninput = (e) => {
    if (e.target.id === 'accountQuery') {
      let found = 0;
      for (const row of dialog.querySelectorAll('.account-choices label:not(.detach)')) {
        const matches = findText(row.textContent, e.target.value);
        row.hidden = !matches && !row.querySelector('input').checked;
        if (matches) found++;
      }
      $('noAccountMatch').hidden = found > 0;
    }
    if (e.target.id === 'findAssignee') {
      dialog
        .querySelectorAll('.assignee-options label')
        .forEach((l) => (l.hidden = !findText(l.textContent, e.target.value)));
    }
    if (e.target.form?.elements['link_' + e.target.name])
      e.target.form.elements['link_' + e.target.name].value = '';
    if (e.target.id === 'query') searchResults(e.target.value.trim());
  };
  main.onchange = (e) => {
    if (e.target.id === 'taskStatus') {
      s.status = e.target.value;
      draw();
    }
  };
  main.oninput = (e) => {
    if (e.target.id === 'rosterQuery') {
      s.rosterQuery = e.target.value;
      $('directoryGroups').innerHTML = rosterList(s);
    }
    if (e.target.id === 'filterQuery') {
      s.q = e.target.value;
      $('filtered').innerHTML = s.page === 'tasks' ? taskResults(s) : agenda(s);
    }
  };
  main.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.ticket');
    if (!item || !canEditMass(s.user)) return;
    e.dataTransfer.setData('application/x-parish-task', item.dataset.id);
  });
  main.addEventListener('dragover', (e) => {
    const lane = e.target.closest('[data-lane]');
    if (!lane || !e.dataTransfer.types.includes('application/x-parish-task')) return;
    e.preventDefault();
    lane.classList.add('drag-lane');
  });
  main.addEventListener('dragleave', (e) => {
    const lane = e.target.closest('[data-lane]');
    if (lane && !lane.contains(e.relatedTarget)) lane.classList.remove('drag-lane');
  });
  main.addEventListener('drop', (e) => {
    const lane = e.target.closest('[data-lane]');
    if (!lane) return;
    lane.classList.remove('drag-lane');
    const r = current(e.dataTransfer.getData('application/x-parish-task'));
    if (r?.kind === 'task') {
      e.preventDefault();
      changeStatus(r, lane.dataset.lane);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setSidebar(false);
    if (
      (e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === 'k' &&
      !document.querySelector('dialog[open],.modal-backdrop:not([hidden])')
    ) {
      e.preventDefault();
      handleAction({ dataset: { action: 'search' } });
    }
  });
  window.addEventListener('popstate', followLocation);
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'show-task' && e.data.id) {
      history.pushState({}, '', '#tasks/' + encodeURIComponent(e.data.id));
      followLocation();
    }
    if (e.data?.type === 'show-mass' && e.data.id) {
      history.pushState({}, '', '#masses/' + encodeURIComponent(e.data.id));
      if (s.ready) showMass(e.data.id);
    }
  });
  followLocation();
  refresh();
  let lastDay = todayAtLaunch;
  const poll = () => {
    if (document.hidden || busy) return;
    if (lastDay !== today()) {
      if (s.day === lastDay) s.day = today();
      lastDay = today();
      draw();
    }
    refresh();
  };
  setInterval(poll, 20000);
  document.addEventListener('visibilitychange', poll);
  document.addEventListener('visibilitychange', watchInbox);
  window.addEventListener('pagehide', () => inboxStream?.close());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      watchInbox();
      poll();
    }
  });
  window.addEventListener('focus', poll);
}
