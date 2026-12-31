import {
  storyForm, storyCommand, addImages, tagInput, mountWall, openPhoto, togglePostText,
  batchSize, publicStories, storyCards, feedFooter,
} from './wall.js';
import { pageAt, publicLinks, publicPages, siteOrigin } from './public.js';
import { bindDateFields, setDateField } from './dates.js';
import {
  accountsPage, accountRows, accountSettings, addProfileForm, profileData, grantOf, canDeleteAccount, deleteAccountForm,
  reviewLinkForm,
} from './admin.js';
import { accountMatcher } from './account-matches.js';
import {
  communityPage,
  postCard,
  confirmSwap,
  isInbox,
  compose,
  offer,
  thread,
  messages,
  reminders,
  pushAdvice,
  device,
  allowNotifications,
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
  massCandidates,
  memberForm,
  accountView,
  passwordView,
} from './members.js';
import {
  action,
  groups,
  canEditMass,
  canManageTasks,
  isMyTask,
  personalAgenda,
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
import {
  readingsPage,
  dailyReadings,
  dailyServices,
  sectionKey,
  selectedMass,
  mountReader,
  stopReader,
  passageForm,
  readingTagForm,
  prepareEditor,
  savePassage,
} from './readings.js?build=44';
import { formTask, formMass, formData, detail, textMass, resultRows, bindAssignments } from './forms.js';

const $ = (id) => document.getElementById(id);
const pages = {
  home: 'Tổng quan',
  tasks: 'Công việc',
  masses: 'Lịch lễ',
  readings: 'Bài đọc',
  tools: 'Ban Truyền thông',
  auth: 'Tài khoản',
  community: 'Bảng tin',
  accounts: 'Quản lý tài khoản',
  members: 'Thành viên',
};
const studioButtons = Array.from(document.querySelectorAll('#railNav [data-enter-mode]'));
const studios = Object.fromEntries(studioButtons.map((b) => [b.dataset.enterMode, b.textContent.trim()]));
const main = $('entryScreen'),
  dialog = $('hubDialog');
const accountDefaults = { accountFilter: 'all', pushFilter: 'all', profileFilter: 'all', accountQuery: '' };
const s = {
  day: today(),
  readingDay: today(),
  readingSection: 'readers',
  readingMass: '',
  tasks: [],
  masses: [],
  personalFilter: 'all',
  personalExpanded: false,
  taskScope: 'mine',
  taskKind: '',
  mode: 'rows',
  calendar: 'month',
  scope: 'all',
  user: null,
  access: 'login',
  channel: 'all',
  wall: 'public',
  tagPeople: [],
  candidates: [],
  ...accountDefaults,
  posts: [],
  fanpagePosts: [],
  wallLimit: batchSize,
  feedReady: false,
  feedNext: null,
  feedBusy: false,
  feedError: false,
  focusPost: '',
  notifications: [],
  publicKey: null,
  pushKeys: [],
  accounts: [],
  directory: [],
  rosterQuery: '',
  rosterUnlinked: false,
  ready: false,
  filter: '',
  status: '',
  q: '',
  error: '',
  revision: -1,
};
const cmp = (a, b) => a.localeCompare(b);
const current = (id) => [...s.tasks, ...s.masses].find((r) => r.id === id);
const blockedPage = (page) => (page === 'members' && !s.user?.verified) || (page === 'accounts' && !s.user?.primary);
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
  // Leave the current audio player and PDF page intact when unrelated posts or tasks change.
  const readingSnapshot = () => JSON.stringify(s.masses.filter((m) => m.date === s.readingDay));
  const previousReading = s.page === 'readings' && $('readingBody') && !s.error ? readingSnapshot() : null;
  const swapped =
    result.user?.id !== s.user?.id ||
    !!result.user?.primary !== !!s.user?.primary ||
    result.user?.team !== s.user?.team ||
    !!result.user?.media !== !!s.user?.media ||
    !!result.user?.verified !== !!s.user?.verified;
  const reload = swapped && !!s.user?.media;
  const approvedInBell = dialog.open && $('pushToggle') && !s.user?.verified &&
    result.user?.verified && result.user.id === s.user?.id;
  const notices = JSON.stringify(s.notifications) !== JSON.stringify(result.notifications || []);
  const newNotice =
    !first &&
    !swapped &&
    notices &&
    result.notifications?.find((n) => !s.notifications.some((old) => old.id === n.id));
  const discussion = JSON.stringify(s.posts) !== JSON.stringify(result.posts || []);
  const changed =
    first ||
    (s.page === 'home' && JSON.stringify(result.albumHighlights) !== JSON.stringify(s.albumHighlights)) ||
    (s.page === 'community' && discussion) ||
    JSON.stringify(result.tagPeople || []) !== JSON.stringify(s.tagPeople) ||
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
    s.wall = 'public';
    Object.assign(s, accountDefaults);
    s.rosterQuery = '';
    s.rosterUnlinked = false;
    s.personalFilter = 'all';
    s.personalExpanded = false;
    s.taskScope = 'mine';
    s.taskKind = '';
    s.access = 'login';
  }
  s.ready = true;
  s.error = '';
  s.user = result.user;
  if (swapped) watchInbox();
  s.posts = result.posts || [];
  s.tagPeople = result.tagPeople || [];
  s.candidates = result.candidates || [];
  s.albumHighlights = result.albumHighlights;
  s.massDefaults = result.massDefaults;
  s.notifications = result.notifications || [];
  s.publicKey = result.publicKey;
  s.pushKeys = result.pushKeys || [];
  syncPush(result.pausedPushKeys || [], result.pushAudience);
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
  if (s.page === 'tasks' && !s.user?.verified) return route('home');
  if ((s.page === 'auth' && s.user) || blockedPage(s.page))
    return route('home');
  if (approvedInBell) openBell();
  else if (notices) {
    updateBell();
    if (dialog.open && $('pushToggle')) openBell();
    else if (newNotice && !busy) notify(newNotice.title);
  }
  if (discussion && dialog.open && editing?.type && $('threadMessages')) {
    const p = s.posts.find((p) => p.id === editing.id);
    if (!p) dialog.close();
    else if ($('threadMessages')) {
      if (p.status !== editing.status) modal(isInbox(p.type) ? 'Ghi chú nội bộ' : 'Trao đổi', thread(p, s), p);
      else if (p.replies.length !== editing.replies.length) {
        const area = $('threadMessages');
        area.innerHTML = messages(p);
        area.scrollTop = area.scrollHeight;
        editing = p;
      }
    }
  }
  const keepReader = !swapped && previousReading !== null && previousReading === readingSnapshot();
  if (changed && !keepReader && !(s.page === 'auth' && !swapped && $('loginForm'))) draw();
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
    s.candidates = [];
    s.tagPeople = [];
    s.directory = [];
    s.tasks = [];
    s.masses = [];
    s.revision = -1;
  }
  draw();
}
let feedRequest = 0, feedChecked = 0, feedTag = '', feedObserver;
const onWall = () => s.page === 'community' && s.wall === 'public';
function watchFeed() {
  feedObserver?.disconnect();
  const footer = main.querySelector('.feed-footer');
  if (!onWall() || !footer) return;
  footer.innerHTML = feedFooter(s, publicStories(s).length);
  if (!s.feedReady || s.feedBusy || s.feedError || !footer.querySelector('button') || !window.IntersectionObserver) return;
  feedObserver = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && entry.target.isConnected && !document.hidden && !dialog.open && !s.feedError)
      loadOlder();
  }, { rootMargin: '0px 0px 400px' });
  feedObserver.observe(footer);
}
async function feedPage(after = '', tag = '') {
  const url = '/api/parish/fanpage' + (after ? '?after=' + encodeURIComponent(after) : '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      cache: 'no-store', signal: controller.signal, headers: tag ? { 'If-None-Match': tag } : {},
    });
    if (response.status === 304) return null;
    if (!response.ok) throw Error();
    const { posts, next } = await response.json();
    if (!Array.isArray(posts) || (next && (next === after || !posts.length))) throw Error();
    return { posts, next: next || null, tag: response.headers.get('ETag') || '' };
  } finally {
    clearTimeout(timeout);
  }
}
async function loadOlder() {
  if (!onWall() || s.feedBusy) return;
  if (!s.feedReady) return refreshFanpage(true);
  const footer = main.querySelector('.feed-footer');
  if (!footer) return;
  const current = ++feedRequest;
  s.feedBusy = true;
  s.feedError = false;
  watchFeed();
  try {
    const limit = s.wallLimit + batchSize;
    let items = publicStories(s);
    if (items.length < limit && s.feedNext) {
      const page = await feedPage(s.feedNext);
      if (current !== feedRequest) return;
      const ids = new Set(s.fanpagePosts.map((p) => p.id));
      s.fanpagePosts.push(...page.posts.filter((p) => !ids.has(p.id)));
      s.feedNext = page.next;
      items = publicStories(s);
    }
    s.wallLimit = limit;
    if (!onWall()) return;
    if (!footer.isConnected) return draw();
    const added = items.slice(0, limit).filter((p) => !$('post-' + p.id));
    footer.insertAdjacentHTML('beforebegin', storyCards(added, s, postCard));
    mountWall(main);
  } catch {
    if (current === feedRequest) s.feedError = true;
  } finally {
    if (current === feedRequest) {
      s.feedBusy = false;
      watchFeed();
    }
  }
}
async function refreshFanpage(force = false) {
  if (!onWall() || (!force && (s.feedBusy || Date.now() - feedChecked < 15000))) return;
  feedChecked = Date.now();
  const current = ++feedRequest;
  s.feedBusy = true;
  if (!s.feedReady) watchFeed();
  try {
    const head = await feedPage('', force ? '' : feedTag);
    if (!head || current !== feedRequest) return;
    const posts = new Map(head.posts.map((p) => [p.id, p]));
    let next = head.next;
    // Refresh the already opened portion only when the server archive changed.
    while (next && posts.size < s.wallLimit) {
      if (!onWall()) {
        feedChecked = 0;
        return;
      }
      const page = await feedPage(next);
      if (current !== feedRequest) return;
      for (const p of page.posts) posts.set(p.id, p);
      next = page.next;
    }
    if (current !== feedRequest) return;
    feedTag = head.tag;
    const updated = [...posts.values()];
    const changed = !s.feedReady || JSON.stringify(updated) !== JSON.stringify(s.fanpagePosts);
    s.feedReady = true;
    s.feedError = false;
    s.feedNext = next;
    s.fanpagePosts = updated;
    if (!onWall() || !changed) return;
    const anchor = [...main.querySelectorAll('.wall-stream article')].find((el) => el.getBoundingClientRect().bottom > 80);
    const top = anchor?.getBoundingClientRect().top;
    draw();
    if (top < 100 && $(anchor.id)) window.scrollBy(0, $(anchor.id).getBoundingClientRect().top - top);
  } catch {
    if (current === feedRequest && !s.feedReady) s.feedError = true;
  } finally {
    if (current === feedRequest) {
      s.feedBusy = false;
      watchFeed();
    }
  }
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
    if (command.op === 'logout' || command.op === 'unsubscribe') await setPushAudience('off');
    if (dialog.open && command.op !== 'reply') dialog.close();
    if (command.op === 'reply') $('replyForm')?.reset();
    if (command.op === 'publish') s.wall = command.type === 'public' ? 'public' : 'internal';
    if (command.op === 'publish')
      s.channel =
        isInbox(command.type) && s.user.team === 'board'
          ? command.type
          : command.type === 'swap'
            ? 'swap'
            : 'all';
    if (command.item?.kind === 'mass') {
      s.day = command.item.date;
      if (s.page === 'readings') {
        s.readingDay = s.day;
        s.readingMass = command.id || result.items[0].id;
        history.replaceState({}, '', readingHash());
      }
      if (!isMajor(command.item)) s.scope = 'all';
      s.q = '';
    } else if (command.item && command.op === 'create') {
      s.status = '';
      s.q = '';
      s.taskKind = '';
      if (command.item.status === 'done' || !isMyTask(command.item, s.user)) s.taskScope = 'all';
      if (s.filter === 'everyone' ? !command.item.everyone : !command.item.teams.includes(s.filter)) s.filter = '';
    }
    apply(result);
    if (command.op === 'publish' && s.page !== 'community' && !(command.type === 'swap' && ['home', 'tasks'].includes(s.page)))
      route('community');
    notify(message);
    return result;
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
  s.tasks.filter((t) => t.status !== 'done' && t.date && t.date < today() && isMyTask(t, s.user));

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
let pushManager, subscription, pushCheck = 0;
let pushSync = '';
// Hide details from deliveries already queued by the push service when accounts change.
async function setPushAudience(value) {
  try {
    const policy = await caches.open('gxtt-cache-policy-v1');
    await policy.put('/push-audience', new Response(value));
    if (value === 'off') clearShownNotifications();
  } catch {
    // Cache access can be restricted by the browser.
  }
}
async function clearShownNotifications() {
  try {
    const worker = await navigator.serviceWorker?.getRegistration?.();
    const shown = await worker?.getNotifications?.();
    for (const item of shown || []) if (item.tag.startsWith('gxtt-')) item.close();
  } catch {
    // Some browsers do not expose notification history.
  }
}
// Only remember the browser's public key, so a slow service worker need not block logout.
const deviceKey = 'gxtt-push-public-key';
function rememberDevice(sub) {
  const key = sub?.toJSON().keys?.p256dh;
  try {
    if (key) localStorage.setItem(deviceKey, key);
    return key || localStorage.getItem(deviceKey);
  } catch {
    return key;
  }
}
async function syncPush(paused, audience) {
  const permission = window.Notification?.permission;
  const target = s.user?.verified && (s.pushKeys.length || paused.length)
    ? JSON.stringify([s.user.id, s.pushKeys, paused, permission]) : '';
  if (pushSync === target) return;
  pushSync = target;
  if (!target || permission === 'denied') return;
  try {
    const sub = (await device())?.subscription;
    if (!sub || target !== pushSync) return;
    const key = rememberDevice(sub);
    if (s.pushKeys.includes(key)) {
      if (audience) await setPushAudience(audience);
      return;
    }
    if (!paused.includes(key) || window.Notification?.permission !== 'granted') return;
    if (busy) {
      pushSync = '';
      return;
    }
    // Resume an existing opt-in only. Never ask for permission during login.
    const call = ++serial;
    const result = await request({ op: 'resumePush', subscription: sub.toJSON() });
    if (call !== serial || target !== pushSync) return;
    apply(result);
    if (dialog.open && $('pushToggle')) checkPush();
  } catch (err) {
    // Retry transient failures on the next normal refresh, without interrupting login.
    if (target === pushSync && (!err.code || err.code >= 500 || err.name === 'TimeoutError')) pushSync = '';
  }
}
const installedApp = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const enabled = () => subscription && s.pushKeys.includes(subscription.toJSON().keys?.p256dh);
async function openBell() {
  if (!s.user) {
    modal('Thông báo', `<div class="sheet reminders"><p>Đăng nhập trên thiết bị này để xem phân công và bật nhắc lịch.</p>
      <button class="solid" data-page="auth">Đăng nhập</button>
      <button class="white-btn" data-page="register">Đăng ký thành viên</button></div>`);
    return;
  }
  updateBell(true);
  modal(
    'Thông báo',
    reminders(s) +
      '<div class="result-list">' +
      (alerts().length ? '<h3>Việc quá hạn của bạn</h3>' + resultRows(alerts(), canManageTasks(s.user)) : '') +
      '</div>',
  );
  await checkPush();
}
function pushHelp(reason) {
  $('pushStatus').textContent = pushAdvice(reason, navigator.userAgent, installedApp()) +
    (s.user?.verified ? ' Bạn vẫn nhận thông báo ở chuông trên web.' : '');
  $('pushHelp').hidden = false;
  $('pushToggle').hidden = reason !== 'dismissed';
  $('copySite').hidden = ['denied', 'dismissed', 'delay'].includes(reason);
}
async function checkPush() {
  const b = $('pushToggle');
  if (!b || !dialog.open) return;
  const check = ++pushCheck;
  b.hidden = $('pushHelp').hidden = true;
  $('pushStatus').textContent = 'Đang kiểm tra thông báo trên thiết bị…';
  if (!window.isSecureContext) return pushHelp('insecure');
  if (window.Notification?.permission === 'denied') return pushHelp('denied');
  try {
    const info = await device();
    if (!b.isConnected || check !== pushCheck) return;
    if (!info) return pushHelp('unsupported');
    pushManager = info.manager;
    subscription = info.subscription;
    if (subscription) rememberDevice(subscription);
    if (!s.user?.verified) {
      if (window.Notification?.permission === 'granted') {
        $('pushStatus').textContent = 'Máy đã cho phép thông báo. Sau khi tài khoản được duyệt, chọn “Bật thông báo trên thiết bị” trong chuông để nhận nhắc lịch.';
        return;
      }
      if (!window.Notification?.requestPermission) return pushHelp('unsupported');
      b.textContent = 'Cho phép thông báo trên máy';
      b.hidden = b.disabled = false;
      $('pushStatus').textContent = 'Bạn có thể cấp quyền trên máy ngay và bật nhắc lịch sau khi được duyệt.';
      return;
    }
    b.textContent = enabled() ? 'Tắt thông báo trên thiết bị' : 'Bật thông báo trên thiết bị';
    b.hidden = b.disabled = false;
    $('pushStatus').textContent = enabled()
      ? 'Đang nhận thông báo đẩy trên thiết bị này.'
      : 'Bật để nhận nhắc lịch cả khi đã đóng trang.';
  } catch (err) {
    if (b.isConnected && check === pushCheck) pushHelp(err.name === 'TimeoutError' ? 'delay' : 'unsupported');
  }
}
async function togglePush() {
  const b = $('pushToggle');
  if (!b || b.hidden || b.disabled || !pushManager) return;
  b.disabled = true;
  try {
    if (!s.user?.verified) {
      // Device permission alone never registers an unapproved account with the server.
      await allowNotifications();
      if (b.isConnected) await checkPush();
    } else if (enabled()) {
      const sub = subscription;
      const result = await mutate({ op: 'unsubscribe', endpoint: sub.endpoint }, 'Đã tắt thông báo trên thiết bị.');
      if (result?.releaseSubscription) await sub.unsubscribe();
    } else {
      const sub = subscription && window.Notification?.permission === 'granted'
        ? subscription : await subscribe(pushManager, s.publicKey);
      if (!b.isConnected) return;
      subscription = sub;
      rememberDevice(sub);
      await mutate({ op: 'subscribe', subscription: sub.toJSON() }, 'Đã bật thông báo trên thiết bị.');
    }
  } catch (err) {
    if (b.isConnected) pushHelp(window.Notification?.permission === 'denied' ? 'denied' :
      err.name === 'NotAllowedError' ? 'dismissed' : 'unsupported');
  } finally {
    b.disabled = false;
  }
}
async function signOut() {
  const sub = (await device(1500).catch(() => null))?.subscription;
  await mutate({ op: 'logout', endpoint: sub?.endpoint, pushKey: rememberDevice(sub) }, 'Đã đăng xuất.');
}
function draw() {
  document
    .querySelectorAll('#railNav [data-page=tasks],#mobileBar [data-page=tasks]')
    .forEach((b) => (b.hidden = !s.user?.verified));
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
  $('membersLink').hidden = !s.user?.verified;
  $('accountsLink').hidden = !s.user?.primary;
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
  $('newsBtn').hidden = !s.user && !(s.ready && installedApp() && s.page !== 'auth' && !s.setup);
  if (!Object.hasOwn(pages, s.page)) return;

  if (s.error) {
    main.innerHTML = `<section class="panel">${empty('circle-alert', esc(s.error), action('retry', 'Thử lại', 'refresh-cw', 'solid'))}</section>`;
    return;
  }
  if (!s.ready) {
    if (!main.querySelector('.welcome')) main.innerHTML = '<p class="void" role="status">Đang mở không gian chung…</p>';
    return;
  }
  if (s.page === 'tools') {
    main.innerHTML = media
      ? studioPage(studioButtons)
      : `<section class="panel locked">${empty('lock-keyhole', 'Khu vực làm việc Ban Truyền thông', `<p>Công cụ ảnh và video dành cho Ban Truyền thông và quản trị viên cao nhất.</p>${s.user ? '' : '<button data-page="auth" class="solid">Đăng nhập</button>'}`)}</section>`;
    return;
  }
  if (s.page === 'auth') {
    main.innerHTML = loginView(s);
    return;
  }
  if (blockedPage(s.page)) {
    route('home');
    return;
  }
  const active = document.activeElement;
  const focus = ['filterQuery', 'accountQueryList', 'rosterQuery'].includes(active?.id)
    ? [active.selectionStart, active.selectionEnd] : null;
  main.innerHTML = {
    home: overview,
    tasks: tasksPage,
    masses: massPage,
    readings: readingsPage,
    members: membersPage,
    accounts: accountsPage,
    community: communityPage,
  }[s.page](s);
  if (!s.user && Object.hasOwn(publicPages, s.page) && (s.page !== 'community' || s.wall === 'public'))
    main.insertAdjacentHTML('beforeend', publicLinks(s.page));
  if (s.page === 'readings') {
    bindDateFields(main);
    mountReader(s);
  }
  mountWall(main);
  watchFeed();
  if (onWall()) refreshFanpage();
  if (focus && $(active.id)) {
    $(active.id).focus({ preventScroll: true });
    $(active.id).setSelectionRange(...focus);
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
function validReadingDate(day) {
  return (
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day
  );
}
function readingHash() {
  return publicPages.readings.path + '#readings/' + s.readingDay + '/' + (s.readingMass || 'day') + '/' + s.readingSection;
}
function openReadings(day, massId = '', key = 'readers', daily = false) {
  if (!validReadingDate(day)) return;
  if (dialog.open) dialog.close();
  s.readingDay = day;
  s.readingSection = sectionKey(key);
  s.readingMass = massId;
  s.showDailySource = daily;
  if (s.page !== 'readings') route('readings');
  else if ($('readingDate')) {
    // WebKit may commit the date on pointer-down. Keep the day buttons mounted for the click.
    if ($('readingDate').value !== day) setDateField($('readingDate'), day);
    $('dailyReadings').innerHTML = dailyReadings(s);
    $('dailyServices').innerHTML = dailyServices(s);
    mountReader(s);
  }
  history.replaceState({}, '', readingHash());
}
function followLocation() {
  // Existing bookmarks and notifications still use fragments for a particular day, Mass or post.
  const [hashPage, id, massId, part] = location.hash.slice(1).split('/');
  const page = hashPage || pageAt(location.pathname) || 'home';
  if (page === 'readings') {
    s.readingDay = validReadingDate(id) ? id : today();
    s.readingMass = /^[a-z0-9-]{1,64}$/.test(massId || '') && massId !== 'day' ? massId : '';
    s.readingSection = sectionKey(part);
    s.showDailySource = false;
    // An older push notification may still refer to the original date of a rescheduled Mass.
    if (s.ready && s.readingMass) {
      const mass = current(s.readingMass);
      if (mass?.kind !== 'mass') {
        s.readingMass = '';
        history.replaceState({}, '', publicPages.masses.path);
        route('masses', false);
        return notify('Lễ này không còn trong lịch.');
      }
      if (mass.date !== s.readingDay) {
        s.readingDay = mass.date;
        history.replaceState({}, '', readingHash());
      }
    }
  }
  if (page === 'community' && id && s.ready) return jumpPost(id, false);
  if (page === 'tasks' && id && s.ready && s.user) {
    route('tasks', false);
    const task = s.tasks.find((t) => t.id === id && (canManageTasks(s.user) || isMyTask(t, s.user)));
    if (task) modal(task.title, taskDetail(task, s.user), task);
    return;
  }
  if (page === 'masses' && id && s.ready) return showMass(id);
  route(page || 'home', false);
}
function jumpPost(id, record = true) {
  const p = s.posts.find((item) => item.id === id);
  if (dialog.open) dialog.close();
  if (!p) {
    route('community', false);
    notify('Bài viết không khả dụng với tài khoản này.');
    return;
  }
  s.wall = p.type === 'public' ? 'public' : 'internal';
  s.focusPost = p.type === 'public' ? p.id : '';
  s.channel = p.type === 'swap' ? 'swap' : 'all';
  if (record) history.pushState({}, '', publicPages.community.path + '#community/' + id);
  route('community', false);
  requestAnimationFrame(() => {
    const el = $('post-' + id);
    el?.scrollIntoView({ block: 'center' });
    el?.animate([{ outline: '3px solid #227d76' }, { outline: '3px solid transparent' }], { duration: 2000 });
  });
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
  if (s.page === 'readings') stopReader();
  const registering = page === 'register';
  const previousAccess = s.access;
  if (registering) page = 'auth';
  if (page === 'auth') s.access = registering && !s.setup ? 'register' : 'login';
  if (page === 'tasks' && !s.user?.verified) page = 'home';
  if (s.ready) {
    if (Object.hasOwn(studios, page) && !s.user?.media) page = 'tools';
    if ((page === 'auth' && s.user) || blockedPage(page))
      page = 'home';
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
    history.pushState({}, '', publicPages[path]?.path || '/#' + path);
  }
  if (dialog.open) dialog.close();
  if (s.page !== page) s.q = '';
  if (page !== 'community') s.focusPost = '';
  if (page === 'home' && s.page !== 'home') s.day = defaultDay();
  if (page === 'masses' && s.page !== 'masses' && s.page !== 'readings') s.day = focusDate(s, s.day, true);
  s.page = page;
  $('hubTop').classList.toggle('home', page === 'home');
  $('sectionTitle').textContent = pages[page] || studios[page];
  const info = publicPages[page] || publicPages.home;
  document.title = publicPages[page]?.title || $('sectionTitle').textContent + ' · Giới trẻ Thượng Thụy';
  document.querySelector('link[rel="canonical"]')?.setAttribute('href', siteOrigin + info.path);
  document.querySelector('meta[name="description"]')?.setAttribute('content', info.description);
  for (const [key, value] of Object.entries({ title: info.title, description: info.description, url: siteOrigin + info.path }))
    document.querySelector('meta[property="og:' + key + '"]')?.setAttribute('content', value);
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
function clearPreviews() {
  dialog.querySelectorAll('#storyPhotos img[src^="blob:"]').forEach((img) => URL.revokeObjectURL(img.src));
}
function modal(title, html, r) {
  clearPreviews();
  editing = r;
  dialog.innerHTML = `<header><h2 id="sheetTitle">${esc(title)}</h2>${action('close', '', 'x', 'bare', 'aria-label="Đóng"')}</header>
 <div role="alert" id="formError" hidden></div>${html}`;
  dialog.setAttribute('aria-labelledby', 'sheetTitle');
  bindDateFields(dialog);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  if (!matchMedia('(pointer: coarse)').matches)
    dialog.querySelector('input:not([type=checkbox])')?.focus({ preventScroll: true });
}
function editTask(r, status) {
  modal(
    r ? 'Chỉnh sửa công việc' : 'Tạo công việc',
    formTask(r, s.page === 'tasks' ? s.filter : '', status, s.user, peopleForAssignment(s)),
    r,
  );
}
async function removeTask(task) {
  if (!canManageTasks(s.user) || task?.kind !== 'task') return;
  const assignment = task.owner ? ' đang giao cho ' + task.owner : '';
  const question = 'Xóa công việc “' + task.title + '”' + assignment + '?';
  if (!confirm(question + '\n\nCông việc sẽ bị xóa khỏi tất cả các ban và các lời nhắc sẽ dừng lại.')) return;
  const removed = await mutate({ op: 'delete', id: task.id, version: task.version }, 'Đã xóa công việc.');
  if (removed && location.hash === '#tasks/' + task.id) history.replaceState({}, '', '#tasks');
}
function editMass(r, copy = false) {
  let initial = r || s.massDefaults;
  if (copy) initial = { ...r, date: move(r.date, 7), id: undefined, solemn: false };
  const people = massCandidates(s);
  modal(
    copy ? 'Nhân bản lịch lễ' : r ? 'Chỉnh sửa lịch lễ' : 'Thêm lịch lễ',
    formMass(initial, s.page === 'readings' ? s.readingDay : s.day, people),
    copy ? undefined : r,
  );
  bindAssignments($('massForm'), people);
}
function searchResults(q) {
  const found = [...s.tasks, ...s.masses].filter((r) => filterItem(r, q)).slice(0, 50);
  const tools = (!!s.user?.media ? studioButtons : []).filter((b) => filterItem({ title: b.textContent }, q));
  $('searchList').innerHTML =
    (found.length || !tools.length ? resultRows(found, canManageTasks(s.user)) : '') +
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
  if (a === 'post-text') return togglePostText(b);
  const p = s.posts.find((post) => post.id === b.dataset.post) ||
    (a === 'show-photo' && s.fanpagePosts.find((post) => post.id === b.dataset.post));
  if (b.dataset.post && !p) return notify('Không tìm thấy bài viết.');
  if (a === 'view-task' || (a === 'edit-task' && !canManageTasks(s.user)))
    return modal(r.title, taskDetail(r, s.user), r);
  if (['new-task', 'edit-task', 'check', 'remove-task', 'pin-task'].includes(a) && !canManageTasks(s.user)) return;
  if (
    ['new-mass', 'edit-mass', 'duplicate', 'remove', 'new-user', 'edit-user'].includes(a) &&
    !canEditMass(s.user)
  )
    return;
  switch (a) {
    case 'personal-filter':
    case 'personal-expand': {
      const fromBottom = !!b.closest('.personal-more');
      const visibleCount = main.querySelectorAll('#personalList .personal-open').length;
      const lateOpen = main.querySelector('.personal-late')?.open;
      if (a === 'personal-filter') {
        s.personalFilter = mode;
        s.personalExpanded = false;
      } else s.personalExpanded = !s.personalExpanded;
      draw();
      const panel = main.querySelector('.personal-panel');
      const late = panel?.querySelector('.personal-late');
      if (late && lateOpen) late.open = true;
      if (fromBottom && s.personalExpanded) {
        panel?.querySelectorAll('#personalList .personal-open')[visibleCount]?.focus({ preventScroll: true });
        break;
      }
      panel?.querySelector(a === 'personal-filter' ? '[aria-pressed=true]' : '[data-action=personal-expand]')
        ?.focus({ preventScroll: true });
      if (fromBottom) panel?.scrollIntoView({ block: 'start' });
      break;
    }
    case 'older-posts':
      return loadOlder();
    case 'fanpage':
      if (s.user?.primary) {
        const owner = s.user.id;
        import('./fanpage.js').then(({ manageFanpage }) => {
          if (s.user?.primary && s.user.id === owner)
            manageFanpage(owner, dialog, modal, showError, () => refreshFanpage(true));
        }).catch(() => notify('Không mở được kết nối Fanpage. Hãy tải lại trang.'));
      }
      break;
    case 'access':
      if (mode !== s.access) route(mode === 'register' ? 'register' : 'auth');
      break;
    case 'wall':
      s.wall = mode;
      s.focusPost = '';
      s.channel = 'all';
      history.replaceState({}, '', publicPages.community.path);
      draw();
      break;
    case 'reaction':
      return mutate(
        { op: 'likePost', post: p.id, like: !p.liked },
        p.liked ? 'Đã bỏ thích.' : 'Đã thích bài viết.',
      );
    case 'edit-post':
      return modal('Chỉnh sửa bài viết', storyForm(s, p.type, p), p);
    case 'jump-post':
      return jumpPost(p.id);
    case 'show-photo':
      return openPhoto(p, Number(b.dataset.index), dialog, modal);
    case 'share-post': {
      const url = location.origin + publicPages.community.path + '#community/' + p.id;
      navigator.clipboard?.writeText(url).then(
        () => notify('Đã sao chép liên kết bài viết.'),
        () => prompt('Liên kết bài viết', url),
      ) ??
        (!navigator.clipboard && prompt('Liên kết bài viết', url));
      break;
    }
    case 'drop-photo': {
      const item = b.closest('[data-photo]');
      URL.revokeObjectURL(item.querySelector('img').src);
      item.remove();
      $('photoProgress').textContent = $('storyPhotos').childElementCount + ' / 8 ảnh đã chọn';
      break;
    }
    case 'channel':
      s.channel = mode;
      draw();
      break;
    case 'compose': {
      const type = b.dataset.type;
      if (type === 'public' || type === 'post')
        return modal(type === 'public' ? 'Đăng tin công khai' : 'Viết bài nội bộ', storyForm(s, type));
      modal(
        {
          post: 'Viết bài',
          complaint: 'Khiếu nại ẩn danh',
          proposal: 'Đề xuất ẩn danh',
          swap: 'Đăng ký đổi lịch',
        }[type],
        compose(s, type, b.dataset.mass, b.dataset.field),
      );
      break;
    }
    case 'thread':
      modal(isInbox(p.type) ? 'Ghi chú nội bộ' : 'Trao đổi', thread(p, s), p);
      $('threadMessages').scrollTop = $('threadMessages').scrollHeight;
      break;
    case 'offer':
      modal('Nhận thay hoặc đổi lịch', offer(s, p), p);
      break;
    case 'confirm-offer':
      if (p.helper && confirm(confirmSwap(p)))
        mutate({ op: 'volunteer', post: p.id, version: p.version }, 'Đổi lịch thành công.');
      break;
    case 'decline':
      if (confirm('Từ chối đổi lịch? Người đăng sẽ nhận thông báo và yêu cầu vẫn mở cho thành viên khác.'))
        mutate({ op: 'decline', post: p.id, version: p.version }, 'Bạn đã từ chối đổi lịch.');
      break;
    case 'closePost':
    case 'removePost': {
      const question = {
        closePost: p.slot ? 'Hủy yêu cầu đổi lịch và giữ nguyên phân công?' : 'Đóng trao đổi này?',
        removePost: 'Xóa bài và mọi phản hồi?',
      };
      if (confirm(question[a])) mutate({ op: a, post: p.id, version: p.version }, 'Đã cập nhật bảng tin.');
      break;
    }
    case 'check-membership':
      b.disabled = true;
      b.textContent = 'Đang kiểm tra…';
      return refresh().finally(() => {
        if (!b.isConnected) return;
        b.disabled = false;
        b.textContent = s.error ? 'Mất kết nối · Thử lại' : 'Đang chờ duyệt · Kiểm tra lại';
      });
    case 'retry-push':
      return checkPush();
    case 'copy-facebook':
    case 'copy-site': {
      const url = a === 'copy-facebook' ? b.closest('.fb-actions').querySelector('a').href : siteOrigin + '/';
      if (!navigator.clipboard) return manualCopy(url);
      return navigator.clipboard.writeText(url).then(() => {
        if (!b.isConnected) return;
        if (a === 'copy-facebook') notify('Đã sao chép liên kết. Bạn có thể dán vào Safari hoặc Chrome.');
        else b.textContent = 'Đã sao chép';
      }, () => manualCopy(url));
    }
    case 'push':
      togglePush();
      break;
    case 'sidebar':
      if (matchMedia('(max-width: 1010px)').matches) setSidebar(true);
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
    case 'reset-accounts':
      Object.assign(s, accountDefaults);
      draw();
      break;
    case 'roster-filter':
      if (!s.user?.primary) return;
      s.rosterUnlinked = mode === 'unlinked';
      if (s.page === 'accounts') {
        s.rosterQuery = '';
        route('members');
      } else draw();
      break;
    case 'admin-account': {
      const u = s.accounts.find((u) => u.id === b.dataset.user);
      if (u && s.user?.primary) modal('Quản lý tài khoản', accountSettings(s, u), u);
      break;
    }
    case 'review-delete-account': {
      const u = editing;
      if (!canDeleteAccount(s.user, u)) return;
      modal('Xóa tài khoản', deleteAccountForm(s, u), { ...u, revision: s.revision });
      break;
    }
    case 'review-owner': {
      const u = editing;
      if (!s.user?.founder || !u || u.founder || u.disabled || u.team !== 'board') return;
      const label = u.primary ? 'Thu hồi' : 'Cấp';
      const detail = u.primary
        ? 'Tài khoản sẽ trở về quyền theo hồ sơ hoặc quyền đã được duyệt trước đó.'
        : 'Tài khoản sẽ được quản lý toàn bộ website, phân quyền và đặt lại mật khẩu thành viên, quản lý kết nối Fanpage. Chỉ tài khoản gốc được cấp hoặc thu hồi quyền quản trị cao nhất.';
      modal(label + ' quyền quản trị cao nhất',
        `<form id="ownerForm"><div class="sheet">
          <div class="admin-id"><div><b>${esc(u.name)}</b><p>@${esc(u.username)}</p></div></div>
          <p class="notice">${detail}</p>
          <small>Thay đổi có hiệu lực ngay trên mọi thiết bị của tài khoản này.</small>
        </div><footer>${action('close', 'Hủy', '', 'white-btn')}
        <button class="solid" type="submit">Xác nhận ${u.primary ? 'thu hồi' : 'cấp quyền'}</button></footer></form>`, u);
      break;
    }
    case 'add-profile': {
      if (s.user?.team !== 'board') return;
      const group = b.dataset.group;
      modal(b.getAttribute('aria-label') || 'Thêm thành viên', addProfileForm(group, s.directory),
        group ? { group, people: s.directory } : null);
      break;
    }
    case 'remove-profile':
      if (s.user?.team === 'board' && editing?.id && confirm('Xóa hồ sơ ' + editing.name + ' khỏi danh sách?'))
        mutate({ op: 'removeProfile', person: editing.id, version: editing.version }, 'Đã xóa hồ sơ.');
      break;
    case 'create-account':
      if (s.user?.primary) modal('Tạo tài khoản', memberForm(null));
      break;
    case 'import-directory':
      if (s.user?.primary && !s.directory.length) modal('Nhập danh sách thành viên', directoryForm());
      break;
    case 'review-link': {
      if (!s.user?.primary || !s.rosterUnlinked) return;
      const person = s.directory.find((p) => p.id === b.dataset.profile);
      const account = person && accountMatcher(s)(person).find((m) => m.account.id === b.dataset.user)?.account;
      if (!account) return notify('Gợi ý đã thay đổi. Hãy kiểm tra lại danh sách.');
      const access = account.primary ? 'board' : person.access;
      modal('Gắn tài khoản', reviewLinkForm(person, account, access, inMediaTeam(person)), { person, account, access });
      break;
    }
    case 'profile': {
      if (s.user?.team !== 'board') return;
      const person = s.directory.find((p) => p.id === b.dataset.person);
      if (person) {
        modal('Hồ sơ thành viên', profileForm(person, s), person);
        updateAccessHint();
        if (s.page === 'members' && s.rosterUnlinked && s.user.primary && !person.accountId) {
          dialog.querySelector('.profile-link')?.scrollIntoView({ block: 'center' });
          if (!matchMedia('(pointer: coarse)').matches) $('accountQuery')?.focus({ preventScroll: true });
        }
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
      modal('Tạo tài khoản', memberForm(null, { name }), { person, name, access, profile: profileData(form) });
      break;
    }
    case 'edit-user': {
      const u = s.accounts.find((u) => u.id === b.dataset.user);
      if (u && !u.primary && u.id !== s.user.id) modal('Cài đặt tài khoản', memberForm(u), u);
      break;
    }
    case 'read-section': {
      const mass = b.dataset.mass ? current(b.dataset.mass) : selectedMass(s);
      if (b.dataset.mass && mass?.kind !== 'mass') return notify('Lễ này không còn trong lịch.');
      openReadings(mass?.date || day || s.readingDay, mass?.id, b.dataset.section);
      break;
    }
    case 'daily-source':
      openReadings(s.readingDay, selectedMass(s)?.id, s.readingSection, true);
      break;
    case 'tag-reading': {
      const mass = selectedMass(s);
      if (!mass || !canEditMass(s.user)) return;
      modal('Nhắc tên thành viên', readingTagForm(s, mass, s.readingSection), mass);
      const picker = $('readingTagForm').querySelector('.tag-picker');
      if (picker) picker.open = true;
      else $('readingTagForm').querySelector('[type="submit"]').disabled = true;
      break;
    }
    case 'edit-reading': {
      const mass = selectedMass(s);
      if (!mass || !canEditMass(s.user)) return;
      modal('Bài đọc và thánh ca', passageForm(mass, s.readingSection, s), mass);
      prepareEditor($('passageForm'), mass, showError);
      break;
    }
    case 'remove-reading':
      if (
        $('passageForm') &&
        confirm('Gỡ bản văn, bản nhạc, bản thu và các lượt nhắc tên của phần này? Tên bài hát trong lịch lễ vẫn được giữ.')
      )
        publishReading($('passageForm'), true);
      break;
    case 'reading-day':
      openReadings(day);
      break;
    case 'reading-today':
      openReadings(today());
      break;
    case 'reading-shift':
      openReadings(move(s.readingDay, Number(dir)));
      break;
    case 'reading-calendar':
      s.scope = 'all';
      s.calendar = 'month';
      s.day = s.readingDay;
      route('masses');
      break;
    case 'scope':
      s.scope = b.dataset.scope;
      s.day = focusDate(s, s.day);
      draw();
      break;
    case 'guide':
      modal(
        'Giới trẻ Thượng Thụy',
        `<div class="sheet guide"><h3>Điều phối</h3>
 <p>Mọi người có thể xem Tổng quan và Lịch lễ. Thành viên đã duyệt xem được danh sách thành viên, công việc và bảng tin nội bộ. Ban Điều hành quản lý hồ sơ, giao việc và cập nhật lịch lễ. Chỉ quản trị viên cao nhất phân quyền.</p>
 <p>Bảng tin công khai dành cho mọi người. Để vào phần Nội bộ, đăng ký rồi gửi tên đăng nhập cho quản trị viên để được gắn hồ sơ hoặc duyệt. Mở chuông để bật thông báo trên thiết bị.</p>
 <h3>Đổi lịch đọc và hát đáp ca</h3><p>Chọn phần đã gắn tài khoản trong Lịch lễ hoặc Bảng tin → Nội bộ → Đổi lịch. Người xác nhận đầu tiên sẽ nhận thay hoặc đổi hai buổi ngay. Cả hai bên đều được báo kết quả. Nếu người được nhờ từ chối thì người khác vẫn có thể nhận.</p>
 <p>Lịch hát 2027 được nhập từ Excel. Dấu * báo cần đối chiếu lễ riêng với lịch mới của giáo phận.</p>
 <h3>Bài đọc và thánh ca</h3><p>Nhấn tên bài đọc hoặc bài hát để xem ngay trên trang. Trong Bài đọc, chọn ngày, lễ rồi chọn mục muốn xem. Tài khoản Điều hành có thể thêm văn bản, bản nhạc và bản thu cho từng phần.</p>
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
        `<div class="sheet"><input id="query" type="search" placeholder="${s.user?.verified ? 'Tên việc, ban, ' : ''}Người phục vụ, bài hát…" aria-label="Tìm trong không gian chung">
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
    case 'pin-task': {
      const task = dialog.open && editing?.id === id ? editing : r;
      if (!task?.everyone || task.status === 'done') return;
      return mutate(
        { op: 'update', id, version: task.version, item: { ...task, pinned: !task.pinned } },
        task.pinned ? 'Đã bỏ ghim công việc.' : 'Đã ghim công việc cho toàn giới trẻ.',
      );
    }
    case 'remove-task':
      // Use the version the user saw, even if a background refresh changed the task.
      return removeTask(dialog.open && editing?.id === id ? editing : r);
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
      if (editing.kind === 'task') return removeTask(editing);
      if (confirm('Xóa “' + editing.title + '”?'))
        mutate({ op: 'delete', id: editing.id, version: editing.version }, 'Đã xóa.');
      break;
    case 'check':
      changeStatus(r, r.status === 'done' ? 'todo' : 'done');
      break;
    case 'filter-team':
      s.taskScope = 'all';
      s.filter = team;
      s.status = '';
      s.q = '';
      route('tasks');
      break;
    case 'task-scope':
    case 'reset-tasks':
      if (a === 'task-scope') s.taskScope = mode;
      s.taskKind = s.status = s.filter = s.q = '';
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
  if (canManageTasks(s.user) && r.status !== status)
    mutate(
      { op: 'update', id: r.id, version: r.version, item: { ...r, status } },
      status === 'done' ? 'Đã hoàn thành công việc.' : 'Đã cập nhật trạng thái.',
    );
}
function inMediaTeam(profile) {
  return (
    Object.hasOwn(profile.positions, 'media') ||
    profile.note.toLocaleLowerCase('vi') === 'thành viên ban truyền thông'
  );
}
function updateAccessHint() {
  if (!s.user?.primary) return;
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
      : 'Quản lý công việc, lịch lễ, đổi lịch và hộp thư.' +
        (inMediaTeam(profileData(form))
          ? ' Được đăng tin công khai và sử dụng khu vực làm việc Ban Truyền thông.'
          : '');
  $('accessHint').textContent = account?.primary
    ? 'Quản trị viên cao nhất luôn có mọi quyền, kể cả quản lý tài khoản và Truyền thông.'
    : (!selected ? 'Quyền có hiệu lực sau khi gắn tài khoản. ' : '') + explanation;
  const create = form.querySelector('[data-action=new-user]');
  if (create) create.hidden = !!selected;
}
function linkCommand(person, accountId, name, access, profile) {
  return {
    op: 'linkMember',
    person: person.id,
    previous: person.accountId,
    previousName: person.name,
    version: person.version,
    profile,
    previousAccess: person.access,
    accountId,
    name,
    access,
  };
}
async function publishReading(form, remove = false) {
  if (busy || !canEditMass(s.user) || !editing) return;
  busy = true;
  serial++;
  const mass = editing;
  const submit = form.querySelector('[type=submit]');
  const before = submit.textContent;
  submit.textContent = 'Đang lưu…';
  dialog.inert = true;
  try {
    const { added } = await savePassage(form, mass, s.user, remove);
    s.readingMass = mass.id;
    history.replaceState({}, '', readingHash());
    dialog.close();
    const message = form.id === 'readingTagForm' ? 'Đã lưu nhắc tên.' : 'Đã lưu nội dung cho lễ này.';
    notify(remove ? 'Đã gỡ nội dung.' : added ? 'Đã lưu và nhắc tên ' + added + ' thành viên.' : message);
  } catch (err) {
    showError(err.message || 'Không lưu được. Hãy kiểm tra kết nối.');
    return;
  } finally {
    dialog.inert = false;
    submit.textContent = before;
    busy = false;
  }
  await refresh();
}
async function submit(event) {
  event.preventDefault();
  const form = event.target;
  if (busy) return;
  if (form.id === 'passageForm' || form.id === 'readingTagForm') return publishReading(form);
  if (form.id === 'quickLinkForm' && s.user?.primary) {
    const { person, account, access } = editing;
    const { username, name, version, primary, verified, team, media } = account;
    return mutate({
      ...linkCommand(person, account.id, person.name, access),
      expectedAccount: { username, name, version, primary, verified, team, media },
    }, 'Đã gắn @' + username + ' với ' + person.name + '.');
  }
  if (form.id === 'chooseProfile') {
    const u = editing,
      person = s.directory.find((p) => p.id === form.elements.person.value);
    if (!person || person.accountId) return showError('Hồ sơ không còn khả dụng.');
    modal('Gắn tài khoản', profileForm(person, s), person);
    const match = Array.from($('profileForm').querySelectorAll('[name=accountId]')).find((i) => i.value === u.id);
    if (!match) return showError('Tài khoản không còn khả dụng.');
    match.checked = true;
    updateAccessHint();
    return;
  }
  if (form.id === 'deleteAccountForm' && canDeleteAccount(s.user, editing)) {
    const username = form.elements.username.value.trim().replace(/^@/, '').toLowerCase();
    if (username !== editing.username) return showError('Tên đăng nhập chưa khớp. Hãy kiểm tra lại tài khoản cần xóa.');
    const { id, version, revision } = editing;
    return mutate({ op: 'deleteUser', id, username, version, revision }, 'Đã xóa tài khoản @' + username + '.');
  }
  if (form.id === 'ownerForm' && s.user?.founder && editing) {
    const { id, version, username, primary } = editing;
    return mutate({ op: 'setOwner', id, version, username, enabled: !primary },
      (primary ? 'Đã thu hồi' : 'Đã cấp') + ' quyền quản trị cao nhất cho @' + username + '.');
  }
  if (form.id === 'grantForm') {
    const grant = form.elements.grant.value;
    if (
      !confirm(
        'Xác nhận quyền ' +
          form.elements.grant.selectedOptions[0].textContent +
          ' cho @' +
          editing.username +
          '?',
      )
    )
      return;
    return mutate(
      { op: 'grantAccount', id: editing.id, version: editing.version, previous: grantOf(editing), grant },
      'Đã cập nhật quyền tài khoản.',
    );
  }
  if (form.id === 'groupForm') {
    const { people, group } = editing;
    const fields = new FormData(form);
    const existing = people.find((p) => p.id === fields.get('person'));
    const team = fields.has('position');
    const profile = {
      name: existing?.name || fields.get('name')?.trim(),
      kind: team ? existing?.kind || 'member' : group,
      note: existing?.note || '',
      positions: { ...existing?.positions, ...(team ? { [group]: fields.get('position').trim() } : {}) },
    };
    if (!profile.name) return showError('Hãy nhập họ tên hoặc chọn hồ sơ có sẵn.');
    const cmd = existing
      ? { op: 'updateProfile', person: existing.id, version: existing.version, profile }
      : { op: 'addProfile', profile };
    return mutate(cmd, 'Đã thêm vào nhóm.');
  }
  if (form.id === 'addProfileForm')
    return mutate({ op: 'addProfile', profile: profileData(form) }, 'Đã thêm thành viên.');
  if (form.id === 'storyForm') {
    if ($('storyFiles').disabled) return showError('Vui lòng chờ ảnh tải lên.');
    return mutate(
      storyCommand(form, editing),
      editing?.id
        ? 'Đã cập nhật bài viết.'
        : form.dataset.type === 'public'
          ? 'Đã đăng tin công khai.'
          : 'Đã đăng bài nội bộ.',
    );
  }
  if (['postForm', 'replyForm', 'offerForm'].includes(form.id)) {
    const tags = new FormData(form).getAll('tags');
    const values = Object.fromEntries(new FormData(form));
    const [massId, field] = (values.duty || '').split('/');
    const duty = form.elements.duty;
    const dutyVersion = massId ? Number((duty.selectedOptions?.[0] || duty).dataset.version) : undefined;
    if (form.id === 'replyForm')
      return mutate({ op: 'reply', post: editing.id, text: values.text, tags }, 'Đã gửi phản hồi.');
    if (form.id === 'offerForm')
      return mutate(
        { op: 'volunteer', post: editing.id, version: editing.version, massId, field, dutyVersion },
        'Đổi lịch thành công.',
      );
    return mutate(
      { op: 'publish', type: form.dataset.type, text: values.text, massId, field, dutyVersion, tags },
      isInbox(form.dataset.type)
        ? 'Đã gửi ẩn danh đến Ban Điều hành.'
        : form.dataset.type === 'swap'
          ? 'Đã đăng yêu cầu đổi lịch.'
          : 'Đã đăng lên bảng tin.',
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
    if (!s.user?.primary)
      return mutate({ op: 'updateProfile', person: editing.id, version: editing.version, profile: profileData(form) },
        'Đã cập nhật hồ sơ thành viên.');
    const accountId = form.querySelector('[name=accountId]:checked')?.value;
    const name = form.elements.namedItem('name').value.trim();
    const access = form.querySelector('[name=access]:checked').value;
    if (!name) return showError('Vui lòng nhập họ và tên.');
    const relink = accountId !== editing.accountId;
    const profile = profileData(form);
    if (
      relink ||
      editing.access !== access ||
      (access === 'board' && inMediaTeam(profile) !== editing.mediaTeam)
    ) {
      const u = s.accounts.find((a) => a.id === accountId);
      const label =
        access === 'board' ? 'Ban Điều hành' + (inMediaTeam(profile) ? ' và Truyền thông' : '') : 'Thành viên';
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
    return mutate(linkCommand(editing, accountId, name, access, profile), 'Đã cập nhật hồ sơ thành viên.');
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
        op === 'register' ? 'Đã đăng ký. Vui lòng chờ quản trị viên duyệt hoặc gắn hồ sơ.' : 'Đã đăng nhập.',
      );
    }
    if (form.id === 'passwordForm') return mutate({ op: 'password', ...values }, 'Đã đổi mật khẩu.');
    if (editing?.person) {
      const { person, name, access, profile } = editing;
      if (
        access === 'board' &&
        !confirm('Tạo tài khoản @' + values.username + ' cho ' + name + ' với quyền Ban Điều hành?')
      )
        return;
      if (!(await mutate({ op: 'addUser', ...values, name }, 'Đã tạo tài khoản.'))) return;
      const u = s.accounts.find((a) => a.username === values.username.trim().toLowerCase());
      if (!u) return notify('Đã tạo tài khoản. Vui lòng kiểm tra lại liên kết.');
      return mutate(linkCommand(person, u.id, name, access, profile), 'Đã tạo và liên kết tài khoản.');
    }
    if (!editing) return mutate({ op: 'addUser', ...values }, 'Đã tạo tài khoản. Chọn tài khoản để phân quyền.');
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
  if (item.kind === 'task' && !item.everyone && !item.teams.length)
    return showError('Chọn ít nhất một ban phụ trách hoặc giao cho toàn giới trẻ.');
  const op = editing ? 'update' : 'create';
  mutate(
    { op, id: editing?.id, version: editing?.version, item },
    item.kind === 'mass' ? 'Đã lưu lịch lễ.' : 'Đã lưu công việc.',
  );
}
export function startParish({ enterWorkflow, showToast, workers }) {
  openStudio = enterWorkflow;
  notify = showToast;
  const brand = document.querySelector('#brandHomeTrigger .brand-name');
  if (brand) $('sectionTitle').after(brand.cloneNode(true));
  document
    .querySelectorAll('[data-symbol]')
    .forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.symbol)));
  $('dismissNav').onclick = () => setSidebar(false);
  $('btnInstallPwa').addEventListener('click', () => setSidebar(false));
  document.addEventListener('click', (event) => {
    const b = event.target.closest('.hub button');
    if (!b || busy) return;
    if (b.dataset.page) {
      if (b.dataset.page === 'readings') {
        setSidebar(false);
        if (s.page !== 'readings') openReadings(s.page === 'masses' ? s.day : today());
        return;
      }
      if (b.dataset.page === 'members') {
        s.rosterQuery = '';
        s.rosterUnlinked = false;
      }
      if (b.dataset.page === 'tasks') {
        s.taskScope = personalAgenda(s).length ? 'mine' : 'all';
        s.taskKind = '';
        s.filter = '';
        s.status = '';
        s.q = '';
      }
      if (b.dataset.page === 'masses') {
        if (s.page === 'readings') s.day = s.readingDay;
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
      clearPreviews();
      editing = null;
      dialog.replaceChildren();
    }
    if (stale) {
      stale = false;
      refresh();
    }
  };
  dialog.onchange = (e) => {
    if (e.target.form?.id === 'taskForm' && ['everyone', 'status'].includes(e.target.name)) {
      const fields = e.target.form.elements;
      $('pinOption').hidden = !fields.everyone.checked || fields.status.value === 'done';
      $('teamHint').textContent = fields.everyone.checked ? 'Không bắt buộc' : 'Chọn một hoặc nhiều ban';
      return;
    }
    if (e.target.name === 'duty' && e.target.form?.id === 'postForm') {
      const choice = e.target.selectedOptions[0];
      const preview = $('dutyPreview');
      preview.hidden = !choice.value;
      preview.textContent = choice.value ? choice.textContent : '';
      const form = e.target.form;
      for (const input of form.querySelectorAll('input[name="tags"]')) {
        input.disabled = input.value === choice.dataset.account;
        if (input.disabled) input.checked = false;
      }
      const search = form.querySelector('[data-tag-search]');
      if (search) tagInput(search);
      return;
    }
    if (e.target.name === 'duty' && e.target.form?.id === 'offerForm') {
      const choice = e.target.selectedOptions[0];
      const preview = $('exchangePreview');
      preview.hidden = !choice.value;
      preview.textContent = choice.value ? editing.slot.name + ' sẽ nhận ' + choice.textContent + '.' : '';
      e.target.form.querySelector('[type="submit"]').textContent = choice.value
        ? 'Xác nhận đổi hai buổi'
        : 'Xác nhận nhận thay';
      return;
    }
    if (e.target.id === 'storyFiles') {
      const form = e.target.form;
      $('formError').hidden = true;
      addImages(e.target).catch((err) => {
        if (dialog.open && form.isConnected) showError(err.message || 'Không thể đọc ảnh.');
      });
      return;
    }
    if (e.target.name === 'includeEvent') {
      $('eventFields').disabled = $('eventFields').hidden = !e.target.checked;
      return;
    }
    const fieldForm = e.target.form;
    if (fieldForm?.id === 'groupForm' && e.target.name === 'person') {
      $('newProfileName').hidden = fieldForm.elements.namedItem('name').disabled = !!e.target.value;
      return;
    }
    if (fieldForm && ['profileForm', 'addProfileForm'].includes(fieldForm.id)) {
      if (e.target.name === 'kind')
        fieldForm.querySelector('.profile-teams').hidden = e.target.value === 'adviser';
      if (e.target.name === 'department')
        fieldForm.elements['position_' + e.target.value].disabled = !e.target.checked;
      if (fieldForm.id === 'profileForm') updateAccessHint();
    }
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
  };
  dialog.oninput = (e) => {
    tagInput(e.target);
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
    if (e.target.id === 'query') searchResults(e.target.value.trim());
  };
  main.onchange = (e) => {
    if (['accountFilter', 'pushFilter', 'profileFilter'].includes(e.target.id)) {
      s[e.target.id] = e.target.value;
      $('allAccounts').innerHTML = accountRows(s);
      return;
    }
    if (e.target.id === 'readingMass') return openReadings(s.readingDay, e.target.value, s.readingSection);
    if (e.target.id === 'readingPart') return openReadings(s.readingDay, selectedMass(s)?.id, e.target.value);
    if (e.target.id === 'readingDate') {
      if (!validReadingDate(e.target.value)) setDateField(e.target, s.readingDay);
      else if (e.target.value !== s.readingDay) openReadings(e.target.value);
      return;
    }
    const taskFilter = { taskStatus: 'status', taskTeam: 'filter', taskKind: 'taskKind' };
    if (Object.hasOwn(taskFilter, e.target.id)) {
      s[taskFilter[e.target.id]] = e.target.value;
      draw();
    }
  };
  main.oninput = (e) => {
    if (e.target.closest('.reading-date .vn-date')) return openReadings($('readingDate').value);
    if (e.target.id === 'accountQueryList') {
      s.accountQuery = e.target.value;
      $('allAccounts').innerHTML = accountRows(s);
    }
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
    const item = e.target.closest('.ticket, .pin-open[draggable="true"]');
    if (!item || !canManageTasks(s.user)) return;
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
  workers?.addEventListener('message', (e) => {
    if (e.data?.type === 'show-reading' && e.data.id) {
      refresh().then(() => {
        const mass = current(e.data.id);
        if (mass?.kind === 'mass') openReadings(mass.date, mass.id, e.data.readingKey);
        else notify('Lễ này không còn trong lịch.');
      });
      return;
    }
    if (e.data?.type === 'show-post' && e.data.id) {
      refresh().then(() => jumpPost(e.data.id));
      return;
    }
    if (e.data?.type === 'show-task' && e.data.id) {
      // A background tab can receive the push before its task list has refreshed.
      refresh().then(() => {
        history.pushState({}, '', '/#tasks/' + encodeURIComponent(e.data.id));
        followLocation();
      });
    }
    if (e.data?.type === 'show-mass' && e.data.id) {
      history.pushState({}, '', publicPages.masses.path + '#masses/' + encodeURIComponent(e.data.id));
      if (s.ready) showMass(e.data.id);
    }
  });
  followLocation();
  refresh();
  let lastDay = todayAtLaunch;
  const poll = () => {
    if (document.hidden || busy) return;
    refreshFanpage();
    if (lastDay !== today()) {
      if (s.day === lastDay) s.day = today();
      lastDay = today();
      draw();
    } else if (['home', 'tasks'].includes(s.page) && Number(main.querySelector('[data-next-service]')?.dataset.nextService) <= Date.now()) {
      // A service can start without a change to the parish revision.
      draw();
    }
    refresh();
  };
  setInterval(poll, 20000);
  document.addEventListener('visibilitychange', poll);
  document.addEventListener('visibilitychange', watchInbox);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !busy && $('pushToggle') && !$('pushToggle').disabled) checkPush();
  });
  window.addEventListener('pagehide', () => inboxStream?.close());
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      watchInbox();
      poll();
    }
  });
  window.addEventListener('focus', poll);
}
