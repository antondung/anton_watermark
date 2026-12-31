import { publicPages, albumCards } from './public.js';
import { displayDate } from './dates.js';

export const teams = {
  media: ['Truyền thông', 'megaphone'],
  liturgy: ['Phụng vụ', 'book-open'],
  charity: ['Bác ái', 'heart-handshake'],
  board: ['Điều hành', 'users-round'],
};
export const states = { todo: 'Cần làm', doing: 'Đang làm', done: 'Hoàn thành' };
export const parts = ['Nhập lễ', 'Đáp ca', 'Alleluia', 'Dâng lễ', 'Hiệp lễ', 'Kết lễ'];
export const roles = [
  ['service', 'Đàn', 'music-2'],
  ['readers', 'Bài đọc 1', 'book-open'],
  ['reader2', 'Bài đọc 2', 'book-open'],
  ['psalm', 'Hát đáp ca', 'mic-vocal'],
  ['prayer', 'Lời nguyện', 'clipboard-list'],
];
export const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export const icon = (name) =>
  `<svg class="glyph" aria-hidden="true"><use href="./parish/icons.svg#${name}"/></svg>`;
export const today = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const dateObj = (date) => new Date(date + 'T12:00:00Z');
export const move = (day, n) => new Date(+dateObj(day) + n * 86400000).toISOString().slice(0, 10);
export const shiftMonth = (date, n) => {
  const d = dateObj(date);
  d.setUTCMonth(d.getUTCMonth() + n, 1);
  return d.toISOString().slice(0, 10);
};
const monday = (date) => move(date, -((dateObj(date).getUTCDay() + 6) % 7));
const weekdays = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const monthName = (d) => 'Tháng ' + Number(d.slice(5, 7)) + ' năm ' + d.slice(0, 4);
export const longDate = (d) =>
  weekdays[dateObj(d).getUTCDay()] +
  ', ' +
  Number(d.slice(8)) +
  ' tháng ' +
  Number(d.slice(5, 7)) +
  ' năm ' +
  d.slice(0, 4);
export const shortDate = (d) => displayDate(d) || 'Chưa hẹn';
export const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
export const findText = (str, q) => plain(str).includes(plain(q.trim()));
export const filterItem = (r, q) =>
  findText(
    [
      r.title,
      r.note,
      r.owner,
      r.everyone ? 'Toàn giới trẻ' : '',
      r.place,
      r.service,

      r.readers,
      r.reader2,
      r.psalm,
      r.prayer,
      ...(r.songs || []),
      ...(r.teams || []).map((t) => teams[t][0]),
      shortDate(r.date),
    ].join(' '),
    q,
  );
export const action = (id, label, symbol = '', style = 'soft', attrs = '') =>
  `<button type="button" class="${style}" data-action="${id}" ${attrs}>${symbol ? icon(symbol) : ''}${label}</button>`;
const go = (page, text) =>
  `<button data-page="${page}" class="text-link">${text}${icon('chevron-right')}</button>`;
const navDates = (period) =>
  `<div class="nav-dates">${[-1, 1].map((n) => action(period, '', 'chevron-' + (n < 0 ? 'left' : 'right'), 'bare', `aria-label="${period === 'week' ? 'Tuần' : 'Tháng'} ${n < 0 ? 'trước' : 'sau'}" data-dir="${n}"`)).join('')}</div>`;
export const groups = { ...teams, member: ['Thành viên', 'user-round'] };
export const badge = (team) => `<span class="team ${team}"><i></i>${groups[team][0]}</span>`;
export const addTask = () => action('new-task', 'Tạo công việc', 'plus', 'solid');
export const addMass = (style = 'solid') => action('new-mass', 'Thêm lịch lễ', 'calendar-plus', style);
export const empty = (name, label, support = '') =>
  `<div class="vacant">${icon(name)}<b>${label}</b>${support}</div>`;
const relativeDay = (d, now = today()) => (d === now ? 'Hôm nay' : d === move(now, 1) ? 'Ngày mai' : '');
const deadline = (r) => {
  const now = today();
  const urgent = r.status !== 'done' && r.date && r.date <= now;
  const hint = urgent && r.date < now ? 'Quá hạn' : relativeDay(r.date, now);
  const title = r.date ? ` title="${longDate(r.date)}"` : '';
  return `<span class="deadline ${urgent ? 'urgent' : ''}"${title}>${hint ? '<b>' + hint + '</b>' : ''}${shortDate(r.date)}</span>`;
};
const taskCheck = (r) =>
  `<button data-action="check" data-id="${r.id}" class="check" role="checkbox" aria-checked="${r.status === 'done'}" aria-label="Hoàn thành ${esc(r.title)}"><span>${r.status === 'done' ? icon('check') : ''}</span></button>`;
export const teamTags = (r) => `<span class="tags">${r.everyone ? '<span class="team everyone">Toàn giới trẻ</span>' : ''}${r.teams.map(badge).join('')}</span>`;
const ownerName = (r) => esc(r.owner || (r.everyone ? 'Tất cả thành viên' : 'Chưa phân người'));
export const isMyTask = (r, user) => user?.verified && (r.everyone || r.assignees?.includes(user.id));
export const canManageTasks = (user) => user?.team === 'board';
const pinButton = (r) => {
  if (!r.everyone || r.status === 'done') return '';
  const verb = r.pinned ? 'Bỏ ghim' : 'Ghim';
  return action('pin-task', `<span>${verb}</span>`, 'pin', 'text-link',
    `data-id="${r.id}" title="${verb} công việc" aria-label="${verb} công việc ${esc(r.title)}"`);
};
function pinnedTasks(list, write, board = false) {
  if (!list.length) return '';
  return `<section class="task-pins" aria-label="Công việc đã ghim">
    ${list.map((r) => `<article>
      <button class="pin-open" data-action="view-task" data-id="${r.id}" type="button" draggable="${write && board}">
        <span class="pin-label">${icon('pin')}Đã ghim · Toàn giới trẻ</span>
        <strong>${esc(r.title)}</strong>
        <small>${states[r.status]} · ${r.date ? (r.date < today() ? 'Quá hạn ' : 'Hạn ') + shortDate(r.date) : 'Chưa hẹn'}${r.owner ? ' · ' + esc(r.owner) : ''}</small>
      </button>
      ${write ? pinButton(r) : icon('chevron-right')}
    </article>`).join('')}
  </section>`;
}
export function taskActions(r) {
  const attrs = (verb) =>
    `data-id="${r.id}" aria-label="${verb} công việc ${esc(r.title)}" title="${verb} công việc"`;
  return `<span class="task-actions">
    ${pinButton(r)}
    ${action('edit-task', '<span>Sửa</span>', 'pencil', 'text-link', attrs('Sửa'))}
    ${action('remove-task', '<span>Xóa</span>', 'trash-2', 'danger-link', attrs('Xóa'))}
  </span>`;
}
function taskRow(r, brief, write) {
  return `<div class="task-row ${r.status === 'done' ? 'finished' : ''}">
 ${write ? taskCheck(r) : '<span class="readonly-dot ' + r.status + '">' + icon(r.status === 'done' ? 'circle-check' : 'clipboard-list') + '</span>'}
 <button type="button" class="row-open" data-action="${write ? 'edit-task' : 'view-task'}" data-id="${r.id}">
 <span class="task-name"><strong>${esc(r.title)}</strong><small>${ownerName(r)}</small></span>
 ${teamTags(r)}
 ${brief ? '' : `<span class="state ${r.status}">${states[r.status]}</span>`}${deadline(r)}
 </button>${write ? taskActions(r) : ''}</div>`;
}
export function taskList(list, brief = false, write = false) {
  if (!list.length)
    return empty(
      'list-checks',
      brief ? 'Chưa có công việc cần làm' : 'Chưa có công việc phù hợp',
      write ? addTask() : '',
    );
  return `<div class="task-list ${brief ? 'brief' : ''} ${write ? 'manageable' : ''}"><div class="list-head"><span>Công việc</span><span>Ban phụ trách</span>${brief ? '' : '<span>Trạng thái</span>'}<span>Thời hạn<small class="vn-format">DD/MM/YYYY</small></span>${write ? '<span>Thao tác</span>' : ''}</div>${list.map((r) => taskRow(r, brief, write)).join('')}</div>`;
}
export const chooseDate = (d, body, active, cls = '') =>
  `<button class="date-cell ${cls}" data-action="day" data-day="${d}" aria-pressed="${d === active}" aria-label="${longDate(d)}" ${d === today() ? 'aria-current="date"' : ''}>${body}</button>`;
export const canEditMass = (u) => u?.team === 'board';
export const isMajor = (r) => r.solemn || dateObj(r.date).getUTCDay() === 0;
export const massesFor = (s) => (s.scope === 'major' ? s.masses.filter(isMajor) : s.masses);
export function focusDate(s, day, allowNext = false) {
  const rows = massesFor(s);
  const month = day.slice(0, 7);
  if (rows.some((r) => r.date === day)) return day;
  return (
    rows.find((r) => r.date.startsWith(month))?.date ||
    (allowNext ? (rows.find((r) => r.date >= day) || rows.at(-1))?.date : null) ||
    day
  );
}
export const songKeys = ['entrance', 'psalm', 'alleluia', 'offertory', 'communion', 'closing'];
export const hasPassage = (p) => !!(p?.sheet || p?.text || p?.audio);
export function songLabel(mass, index) {
  return mass.songs[index] || (hasPassage(mass.passages?.[songKeys[index]]) ? 'Đã đăng' : 'Đang cập nhật');
}
export function readingLink(day, key, label, massId) {
  return action(
    'read-section',
    esc(label),
    '',
    'reading-inline',
    `data-day="${day}" data-mass="${massId}" data-section="${key}"`,
  );
}
const roleList = (r) =>
  `<dl class="roles">${roles.map(([key, name, symbol]) => `<div data-nosnippet><dt>${icon(symbol)}${['readers', 'reader2', 'psalm'].includes(key) ? readingLink(r.date, key, name, r.id) : name}</dt><dd class="${r[key] ? '' : 'pending'}">${esc(r[key] || 'Chưa phân công')}</dd></div>`).join('')}</dl>`;
export function songList(r) {
  return `<ol class="hymns">${parts
    .map((name, i) => {
      const [title, ...notes] = songLabel(r, i).split('\n');
      return `<li><span>${name}</span><div><strong>${readingLink(r.date, songKeys[i], title, r.id)}</strong>${notes.length ? `<small>${esc(notes.join('\n'))}</small>` : ''}</div></li>`;
    })
    .join('')}</ol>`;
}
export function massInfo(r, expanded = false, edit = false) {
  return `<article class="mass-info">
 <div class="mass-heading"><strong>${esc(r.title)}</strong>${edit ? action('edit-mass', 'Phân công', 'pencil', 'text-link assign', `data-id="${r.id}"`) : ''}</div>
 <div class="meta-line"><span class="time">${icon('clock-3')}${r.time || 'Chưa có giờ lễ'}</span>${r.solemn ? '<b>Lễ trọng</b>' : isMajor(r) ? '<b>Chúa nhật</b>' : ''}${r.sourceRow ? `<small>${r.version === 1 ? 'Lịch hát 2027' : 'Đã chỉnh sửa'} · dòng ${r.sourceRow}</small>` : ''}</div>
 ${r.place ? `<p class="location">${icon('map-pin')}${esc(r.place)}</p>` : ''}
 ${r.provisional ? '<p class="notice">Lịch có dấu * trong Excel. Cần đối chiếu các lễ riêng khi có lịch Hà Nội mới.</p>' : ''}
 ${r.note ? `<div class="notice" data-nosnippet>${esc(r.note)}</div>` : ''}
 ${roleList(r)}
 ${expanded ? `<h3 class="subheading">${icon('music-2')}Thánh ca</h3>${songList(r)}` : action('view-mass', 'Thánh ca và phân công ' + icon('chevron-right'), 'list-music', 'view-mass', `data-id="${r.id}"`)}
 </article>`;
}
function week(state) {
  const start = monday(state.day);
  const byDay = (d) => state.masses.filter((m) => m.date === d);
  const selected = byDay(state.day);
  return `<div class="week-header"><b>${monthName(state.day)}</b>${navDates('week')}</div>
 <div class="week-grid">${dayNames
   .map((label, i) => {
     const d = move(start, i);
     return chooseDate(
       d,
       `<span>${label}</span><b>${+d.slice(8)}</b><i class="${byDay(d).length ? 'dot' : ''}"></i>`,
       state.day,
     );
   })
   .join('')}</div>
 ${selected.length ? massInfo(selected[0]) + (selected.length > 1 ? go('masses', `Còn ${selected.length - 1} lễ trong ngày`) : '') : empty('calendar-days', 'Chưa có lịch lễ ngày ' + shortDate(state.day), canEditMass(state.user) ? addMass('soft') : '')}`;
}
// Only small, published photos are needed here. The gallery and its music load on click.
export function albumFeature(cards = albumCards) {
  const title = esc(cards[0].title), accent = esc(cards[0].accent);
  return `<a class="album-feature" href="/portfolio/" target="_blank" rel="noopener"
  aria-label="Xem Album ${title} ${accent} (mở thẻ mới)">
  <span class="album-prints" aria-hidden="true">
    ${cards.map(({ url, source }) =>
      `<img src="${esc(url || '/portfolio/album/' + source + '-sm.webp')}" alt="" width="144" height="100" decoding="async">`
    ).join('')}
  </span>
  <span class="album-story">${title} <em>${accent}</em></span>
  <span class="album-open">Xem Album ${icon('arrow-up-right')}</span>
</a>`;
}

// Only an explicit assignment counts. A name, a team or a reading mention
// alone cannot tell us which person is responsible.
export function personalAgenda(state, now = Date.now()) {
  const { user, tasks, masses } = state;
  if (!user?.verified || !user.id) return [];
  const day = new Date(now + 7 * 3600000).toISOString().slice(0, 10);
  const items = [];
  for (const task of tasks) {
    if (task.status !== 'done' && isMyTask(task, user))
      items.push({ item: task, overdue: !!task.date && task.date < day });
  }
  for (const mass of masses) {
    if (mass.date < day || !mass.links) continue;
    const duties = roles.filter(([key]) => mass.links[key] === user.id);
    if (!duties.length) continue;
    const starts = Date.parse(mass.date + 'T' + (mass.time || '23:59') + ':00+07:00');
    if (starts <= now) continue;
    items.push({ item: mass, duties, starts });
  }
  // All-day tasks precede timed services. Undated tasks come last.
  return items.sort(({ item: a }, { item: b }) =>
    (a.date || 'z').localeCompare(b.date || 'z') ||
    (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title, 'vi'));
}

export function openSwapFor(posts, massId, field) {
  return posts?.find((p) =>
    p.slot && ['open', 'pending'].includes(p.status) &&
    [p.slot, p.exchange].some((slot) => slot?.massId === massId && slot.field === field));
}

function personalRow({ item: r, duties, overdue }, posts) {
  const id = esc(r.id);
  const time = duties && r.time ? `<b>${esc(r.time)}</b> · ` : '';
  const kind = duties ? 'service' : 'task';
  const links = duties?.map(([key, name, symbol]) => {
    const label = icon(symbol) + name;
    if (!['readers', 'reader2', 'psalm'].includes(key)) return `<span>${label}</span>`;
    const request = openSwapFor(posts, r.id, key);
    const reading = action('read-section', label + icon('chevron-right'), '', 'duty-link',
      `data-day="${r.date}" data-mass="${id}" data-section="${key}"`);
    const swap = request
      ? action('jump-post', 'Xem yêu cầu', 'clock-3', 'duty-swap requested',
          `data-post="${esc(request.id)}" aria-label="Xem yêu cầu đổi lịch ${name}"`)
      : action('compose', 'Đăng ký đổi lịch', 'calendar-clock', 'duty-swap',
          `data-type="swap" data-mass="${id}" data-field="${key}" aria-label="Đăng ký đổi lịch ${name}"`);
    return `<div class="duty-pair">${reading}${swap}</div>`;
  }).join('');
  const status = overdue ? 'Hạn ' + shortDate(r.date) : states[r.status];
  return `<div class="personal-row ${kind}">
    <button type="button" class="personal-open" data-action="view-${duties ? 'mass' : 'task'}" data-id="${id}">
      <span class="personal-symbol">${icon(duties ? 'church' : 'clipboard-list')}</span>
      <span class="personal-info"><strong>${time}${esc(r.title)}</strong>
      ${duties ? '' : `<small>${status} · ${r.everyone ? 'Toàn giới trẻ' : r.teams.map((team) => teams[team][0]).join(', ')}</small>`}</span>
      ${icon('chevron-right')}
    </button>
    ${duties ? `<div class="personal-duties">${links}</div>` : ''}
  </div>`;
}

const agendaLimit = 5;
function personalPanel(state, items, full = false) {
  const jobs = items.filter((row) => !row.duties).length;
  const services = items.length - jobs;
  const filter = !full && jobs && services ? state.personalFilter || 'all' : 'all';
  const matches = items.filter(({ item }) => filter === 'all' || item.kind === filter);
  const pinned = matches.filter(({ item }) => item.pinned).map(({ item }) => item);
  const late = matches.filter((row) => !row.item.pinned && row.overdue);
  const upcoming = matches.filter((row) => !row.item.pinned && !row.overdue);
  const expanded = !!state.personalExpanded;
  const shown = full || expanded ? upcoming : upcoming.slice(0, agendaLimit);
  const filters = [['all', 'Tất cả'], ['task', 'Công việc', jobs], ['mass', 'Lịch lễ', services]];
  const toggle = (label) => upcoming.length > agendaLimit
    ? action('personal-expand', expanded ? 'Thu gọn' : label,
        expanded ? 'chevron-up' : 'chevron-down', 'text-link', `aria-expanded="${expanded}" aria-controls="personalList"`)
    : '';
  const nextService = items.find((row) => row.duties);
  let previous = null;
  return `<section class="panel personal-panel${full ? ' full-plan' : ''}" aria-labelledby="personalTitle" data-nosnippet
      ${nextService ? `data-next-service="${nextService.starts}"` : ''}>
    <div class="panel-heading"><h2 id="personalTitle">${icon('square-check-big')}${full ? 'Phân công của tôi' : 'Công việc sắp tới'}</h2>
      ${full ? '' : toggle('Xem tất cả')}</div>
    ${!full && jobs && services ? `<div class="personal-filters" role="group" aria-label="Lọc phân công của tôi">
      ${filters.map(([value, name, count]) => action('personal-filter', name + (count ? `<span>${count}</span>` : ''),
        '', '', `data-mode="${value}" aria-pressed="${filter === value}"`)).join('')}
    </div>` : ''}
    ${pinnedTasks(pinned, full && canManageTasks(state.user))}
    ${late.length ? `<details class="personal-late" ${full ? 'open' : ''}><summary>${icon('circle-alert')}${late.length} công việc quá hạn${icon('chevron-down')}</summary>${late.map((row) => personalRow(row)).join('')}</details>` : ''}
    <div id="personalList">
    ${shown.map((row) => {
      const { date } = row.item;
      const label = !date ? 'Chưa có thời hạn'
        : (relativeDay(date) || weekdays[dateObj(date).getUTCDay()]) + ' · ' + shortDate(date);
      const heading = date === previous ? '' : `<h3>${label}</h3>`;
      previous = date;
      return heading + personalRow(row, state.posts);
    }).join('')}
    ${!items.length ? `<div class="personal-empty">${icon('calendar-check-2')}<span><strong>Bạn chưa có phân công sắp tới</strong>
      <small>Công việc và lịch phục vụ sẽ hiện ở đây khi bạn được phân công.</small></span></div>` : ''}
    </div>
    ${!full && upcoming.length > agendaLimit ? `<div class="personal-more">${toggle('Xem thêm ' + (upcoming.length - agendaLimit) + ' phân công')}</div>` : ''}
  </section>`;
}

export function overview(state) {
  const write = canEditMass(state.user);
  const plan = personalAgenda(state);
  const daily = plan.filter(({ item }) => item.date === today());
  const n = daily.filter(({ item }) => item.kind === 'task').length;
  const count = state.user?.verified ? daily.length - n : state.masses.filter((m) => m.date === today() && m.time).length;
  const selected = state.masses.find((m) => m.date === state.day);
  const side = state.user?.verified
    ? personalPanel(state, plan)
    : selected
      ? `<section class="panel guest-songs"><div class="panel-heading"><h2>${icon('list-music')}Thánh ca ngày ${shortDate(state.day)}</h2></div><div><strong>${esc(selected.title)}</strong>${songList(selected)}</div></section>`
      : '';
  const summary = state.user?.verified
    ? n || count
      ? `Hôm nay bạn có ${[n && `<b>${n} công việc</b> đến hạn`, count && `<b>${count} lễ</b> cần phục vụ`].filter(Boolean).join(' và ')}.`
      : 'Hôm nay bạn không có việc đến hạn hoặc lịch phục vụ.'
    : count
      ? `Hôm nay có <b>${count} lễ đã có giờ</b>.`
      : 'Cùng xem lịch lễ và thánh ca của giáo xứ.';
  return `<section class="welcome">
 <div class="today">${icon('calendar-days')}${longDate(today())}</div>
 <h1>${publicPages.home.heading}</h1>
 <p>${summary}</p>
 <div class="actions">${write ? addTask() + addMass('white-btn') : `<button data-page="masses" class="solid">${icon('calendar-days')}Xem lịch lễ</button><button class="white-btn" data-page="community">${icon('speech')}Bảng tin chung</button>`}</div>
 </section>
 ${albumFeature(state.albumHighlights)}
 <div class="overview-grid${state.user?.verified ? '' : ' guest-overview'}">
 ${side}
 <section class="panel week-panel"><div class="panel-heading"><h2>${icon('calendar-days')}Lịch lễ</h2>${go('masses', 'Xem lịch')}</div>
 ${week(state)}</section></div>
 `;
}
const viewChoice = (mode, items) =>
  `<div class="switch">${items.map(([value, name, symbol]) => action('view', name, symbol, '', `data-mode="${value}" aria-pressed="${mode === value}"`)).join('')}</div>`;
const search = (query, placeholder) =>
  `<label class="filter-input">${icon('search')}<input id="filterQuery" value="${esc(query)}" placeholder="${placeholder}" aria-label="${placeholder}" type="search"></label>`;
export function taskResults(s) {
  if (!s.user?.verified) return '';
  const reset = action('reset-tasks', 'Xóa bộ lọc', '', 'text-link');
  if (s.taskScope === 'mine') {
    const rows = personalAgenda(s).filter(({ item, duties }) =>
      (!s.taskKind || item.kind === s.taskKind) &&
      (filterItem(item, s.q) || duties?.some(([, role]) => findText(role, s.q))));
    if (!rows.length && (s.taskKind || s.q))
      return empty('search', 'Không có phân công phù hợp', reset);
    return personalPanel(s, rows, true);
  }
  const write = canManageTasks(s.user);
  const matches = s.tasks.filter(
    (r) =>
      (!s.filter || (s.filter === 'everyone' ? r.everyone : r.teams.includes(s.filter))) &&
      (!s.status || s.status === r.status) && filterItem(r, s.q),
  );
  if (!matches.length && (s.filter || s.status || s.q))
    return empty('search', 'Không có công việc phù hợp', reset);
  const pins = pinnedTasks(matches.filter((r) => r.pinned), write, s.mode === 'board');
  const list = matches.filter((r) => !r.pinned);
  if (s.mode === 'rows' && !list.length && pins) return pins;
  if (s.mode === 'rows') return pins + `<section class="panel task-data">${taskList(list, false, write)}</section>`;
  return pins + `<div class="columns">${Object.entries(states)
    .filter(([id]) => !s.status || id === s.status)
    .map(([id, label]) => {
      const items = list.filter((r) => r.status === id);
      return `<section data-lane="${id}"><h3><span class="state ${id}">${label}</span>${items.length}${write ? action('new-task', '', 'plus', 'bare', `data-status="${id}" aria-label="Thêm việc ${label}"`) : ''}</h3>
 ${items
   .map(
     (
       r,
     ) => `<article class="panel task-card"><button class="ticket" draggable="${write}" data-action="${write ? 'edit-task' : 'view-task'}" data-id="${r.id}">
 ${teamTags(r)}<strong>${esc(r.title)}</strong>${r.note ? `<small>${esc(r.note)}</small>` : ''}
 <span class="ticket-meta"><span>${ownerName(r)}</span>${deadline(r)}</span></button>
 ${write ? taskActions(r) : ''}</article>`,
   )
   .join('')}
 ${!items.length ? '<p class="void">Chưa có công việc</p>' : ''}</section>`;
    })
    .join('')}</div>`;
}
export function tasksPage(s) {
  if (!s.user?.verified) return '';
  const mine = s.taskScope === 'mine';
  const plan = personalAgenda(s);
  const services = plan.filter((r) => r.duties).length;
  const done = s.tasks.filter((x) => x.status === 'done').length;
  const subtitle = mine
    ? `${plan.length - services} việc chưa hoàn thành · ${services} lễ sắp tới`
    : `${s.tasks.length - done} việc đang mở · ${done} đã hoàn thành`;
  const options = (entries, selected) => Object.entries(entries)
    .map(([v, l]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${l}</option>`).join('');
  return `<section class="work-page" data-nosnippet>
    <div class="page-heading"><div><h2>Công việc</h2><p>${subtitle}</p></div>${canManageTasks(s.user) ? addTask() : ''}</div>
    <div class="tabs work-scopes" role="group" aria-label="Phạm vi công việc">
      ${action('task-scope', 'Của tôi', 'user-round', '', `data-mode="mine" aria-pressed="${mine}"`)}
      ${action('task-scope', 'Tất cả công việc', 'users-round', '', `data-mode="all" aria-pressed="${!mine}"`)}
    </div>
    <div class="work-filters ${mine ? 'mine' : ''}">
      ${search(s.q, mine ? 'Tìm công việc, lễ, vai trò…' : 'Tìm việc, người phụ trách…')}
      ${mine ? `<select id="taskKind" aria-label="Lọc loại phân công">${options({ '': 'Mọi phân công', task: 'Công việc', mass: 'Lịch phục vụ' }, s.taskKind)}</select>`
        : `<select id="taskTeam" aria-label="Lọc theo ban">${options({ '': 'Tất cả các ban', everyone: 'Toàn giới trẻ', ...Object.fromEntries(Object.entries(teams).map(([id, [name]]) => [id, name])) }, s.filter)}</select>
        <select id="taskStatus" aria-label="Lọc trạng thái">${options({ '': 'Mọi trạng thái', ...states }, s.status)}</select>
        ${viewChoice(s.mode, [['rows', 'Danh sách', 'rows-3'], ['board', 'Bảng', 'columns-3']])}`}
    </div>
    <div id="filtered">${taskResults(s)}</div>
  </section>`;
}
export function agenda(s) {
  const month = s.day.slice(0, 7);
  const items = massesFor(s).filter((r) => r.date.startsWith(month) && filterItem(r, s.q));
  if (!items.length)
    return empty('calendar-days', 'Chưa có lễ phù hợp trong tháng này', canEditMass(s.user) ? addMass() : '');
  return `<div class="agenda detailed">${items
    .map(
      (r) => `<section class="agenda-row panel">
 <div class="agenda-top"><div class="calendar-icon"><strong>${r.date.slice(8)}</strong>${dayNames[(dateObj(r.date).getUTCDay() + 6) % 7]}</div>
 ${action('view-mass', esc(r.title), '', 'agenda-title', `data-id="${r.id}"`)}
 ${action('view-mass', 'Chi tiết', 'chevron-right', 'text-link', `data-id="${r.id}" aria-label="Chi tiết ${esc(r.title)}"`)}</div>
 <div class="agenda-body"><div><div class="meta-line">${icon('clock-3')}${r.time || 'Chưa có giờ lễ'} ${esc(r.place)}${r.provisional ? ' · Cần đối chiếu' : ''}</div>${roleList(r)}</div>${songList(r)}</div></section>`,
    )
    .join('')}</div>`;
}
function calendar(s) {
  const first = shiftMonth(s.day, 0),
    from = monday(first);
  const end = shiftMonth(first, 1);
  const rows = massesFor(s);
  const selected = rows.filter((r) => r.date === s.day);
  const cells = [];
  for (let d = from; d < end || cells.length % 7 !== 0; d = move(d, 1)) {
    const items = rows.filter((r) => r.date === d);
    const events = items
      .slice(0, 2)
      .map(
        (r) =>
          `<span class="${isMajor(r) ? 'major-event' : ''}" title="${esc(r.title)}">${r.time} <em>${esc(r.title)}</em></span>`,
      )
      .join('');
    cells.push(
      chooseDate(
        d,
        `<b>${+d.slice(8)}</b>${events}${items.length > 2 ? `<small>+${items.length - 2}</small>` : ''}`,
        s.day,
        d < first || d >= end ? 'outside' : '',
      ),
    );
  }
  return `<div class="calendar-layout">
 <div class="month-grid panel">${dayNames.map((name) => `<strong>${name}</strong>`).join('')}${cells.join('')}</div>
 <section class="panel selected-day"><h3>${longDate(s.day)}</h3>${
   selected
     .map(
       (m) => `<section>${massInfo(m, true, canEditMass(s.user))}<div class="actions">
 ${action('view-mass', 'Chi tiết', 'list-music', 'text-link view-mass', `data-id="${m.id}"`)}
 ${s.user?.verified && ['readers', 'reader2', 'psalm'].some((k) => m.links?.[k] === s.user.id) && Date.parse(m.date + 'T' + (m.time || '23:59') + ':00+07:00') > Date.now() ? action('compose', 'Đổi lịch của tôi', 'calendar-clock', 'soft', `data-type="swap" data-mass="${m.id}"`) : ''}
 ${canEditMass(s.user) ? action('duplicate', 'Nhân bản', 'copy', 'text-link', `data-id="${m.id}"`) : ''}
 </div></section>`,
     )
     .join('') ||
   empty(
     'calendar-days',
     s.scope === 'major' ? 'Ngày này không có Chúa nhật hoặc lễ trọng' : 'Ngày này chưa có lịch',
   )
 }
 ${canEditMass(s.user) ? addMass('soft') : ''}</section></div>`;
}
export function massPage(s) {
  const count = (rows) => rows.filter((r) => r.date.startsWith(s.day.slice(0, 7))).length;
  return `<div class="page-heading"><div><h1>Lịch lễ và thánh ca</h1><p>Chọn ngày và mở Chi tiết để xem bài đọc, thánh ca hoặc đăng ký đổi lịch.</p></div>${canEditMass(s.user) ? addMass() : ''}</div>
 <div class="tabs scopes" aria-label="Phạm vi lịch">${[
   ['all', 'Tất cả lễ', count(s.masses)],
   ['major', 'Chúa nhật &amp; lễ trọng', count(s.masses.filter(isMajor))],
 ]
   .map(([key, name, n]) =>
     action(
       'scope',
       name + ` <small>${n}</small>`,
       '',
       '',
       `data-scope="${key}" aria-pressed="${s.scope === key}"`,
     ),
   )
   .join('')}${action('reading-day', 'Bài đọc', 'book-open', '', `data-day="${s.day}"`)}</div>
 <div class="tools-row calendar-controls">${navDates('month')}<b>${monthName(s.day)}</b>${action('today', 'Hôm nay', '', 'white-btn')}
 ${viewChoice(s.calendar, [
   ['month', 'Lịch tháng', 'calendar-days'],
   ['agenda', 'Danh sách', 'rows-3'],
 ])}</div>
 ${s.calendar === 'agenda' ? `<div class="tools-row">${search(s.q, 'Tên lễ, người phục vụ, bài hát…')}</div><div id="filtered">${agenda(s)}</div>` : calendar(s)}`;
}
export function studioPage(buttons) {
  return `<div class="page-heading"><div><h2>Khu vực làm việc Ban Truyền thông</h2><p>Công cụ ảnh và video cho hoạt động truyền thông</p></div></div><div class="media-tools">${buttons.map((b) => action('studio', `<strong>${esc(b.textContent)}</strong>${icon('chevron-right')}`, b.dataset.symbol, 'panel', `data-mode="${b.dataset.enterMode}"`)).join('')}</div>`;
}
