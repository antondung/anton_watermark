import { profileFields, profilesWithoutAccount } from './admin.js';
import { accountMatcher } from './account-matches.js';
import { action, icon, esc, badge, groups, findText } from './views.js';
const nameInput = (value = '') =>
  `<label>Họ và tên<input name="name" value="${esc(value)}" maxlength="100" autocomplete="name" required></label>`;
const username = `<label>Tên đăng nhập<input name="username" minlength="3" maxlength="48" autocomplete="username" autocapitalize="none" spellcheck="false" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,47}" title="3–48 ký tự gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới" required></label>`;
const password = (label, key = 'password', existing = false, optional = false) =>
  `<label>${label}<input type="password" name="${key}" maxlength="256" autocomplete="${existing ? 'current-password' : 'new-password'}" ${existing ? '' : 'minlength="10"'} ${optional ? '' : 'required'}></label>`;
const fresh = (optional = false) =>
  password(optional ? 'Đặt lại mật khẩu (nếu cần)' : 'Mật khẩu mới', 'password', false, optional) +
  `<small>Ít nhất 10 ký tự${optional ? '. Để trống để giữ mật khẩu hiện tại.' : ''}</small>` +
  password('Nhập lại mật khẩu mới', 'confirm', false, optional);
const formFooter = (label) =>
  `<footer>${action('close', 'Hủy', '', 'white-btn')}<button type="submit" class="solid">${label}</button></footer>`;
export function loginView(s) {
  if (s.uninitialized)
    return `<section class="panel vacant">Cần tạo tài khoản Điều hành đầu tiên trên máy chủ.</section>`;
  const create = s.setup || s.access === 'register';
  const heading = s.setup ? 'Khởi tạo tài khoản' : create ? 'Đăng ký' : 'Đăng nhập';
  return `<section class="sign-in panel">
 <div class="login-art setup-art">
 <span>${icon('church')}Giới trẻ Thượng Thụy</span>
 <h2>${heading}</h2><p>${s.setup ? 'Tài khoản đầu tiên thuộc Ban Điều hành.' : create ? 'Dùng họ tên trong danh sách giới trẻ để Ban Điều hành dễ liên kết tài khoản và gửi nhắc lịch cho bạn.' : 'Theo dõi lịch phục vụ, trao đổi với mọi người và nhận thông báo nhắc lịch.'}</p>
 <img src="./parish/account-photo.webp" width="1280" height="853" alt="Ảnh tập thể Giới trẻ Thượng Thụy trước nhà thờ"></div>
 <form id="loginForm" method="post">
 ${s.setup ? '' : `<div class="switch auth-switch">${['login', 'register'].map((id) => action('access', id === 'login' ? 'Đăng nhập' : 'Đăng ký', '', '', `data-mode="${id}" aria-pressed="${s.access === id}"`)).join('')}</div>`}
 ${create ? nameInput() : ''}${username}
 ${create ? '<small>3–48 ký tự, dùng chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.</small>' : ''}
 ${create ? fresh() : password('Mật khẩu', 'password', true)}
 <p id="loginError" role="alert" hidden></p>
 <button type="submit" class="solid">${s.setup ? 'Tạo tài khoản Điều hành' : create ? 'Đăng ký thành viên' : 'Đăng nhập'} ${icon('arrow-right')}</button>
 <small>Thiết bị này sẽ giữ đăng nhập. Nếu dùng máy chung, hãy đăng xuất sau khi sử dụng.</small>
 </form></section>`;
}
const teamOrder = ['board', 'media', 'charity', 'liturgy'];
const titleFor = (p, team) => p.positions[team] || 'Ban ' + groups[team][0];
const notes = (p) => [p.note, ...Object.keys(p.positions).map((t) => titleFor(p, t))].filter(Boolean).join(' · ');
const roleLabel = (p) =>
  p.kind === 'music' ? 'Thành viên đàn' : p.kind === 'adviser' ? 'Sơ đồng hành' : 'Thành viên';

export function massCandidates(s) {
  const accounts = new Map(s.tagPeople.map((u) => [u.id, u.username]));
  return s.candidates.map((p) => ({ ...p, username: accounts.get(p.id) }));
}
export function peopleForAssignment(s) {
  if (!s.user?.primary)
    return massCandidates(s).map((p) => ({
      ...p,
      team: 'member',
      description: p.id.startsWith('person-') ? 'Chưa liên kết' : '',
    }));
  const linked = new Map(s.directory.filter((p) => p.accountId).map((p) => [p.accountId, p]));
  return [
    ...s.accounts.filter((u) => u.verified).map((u) => ({ ...u, name: linked.get(u.id)?.name || u.name })),
    ...s.directory
      .filter((p) => !p.accountId)
      .map((p) => ({ id: p.id, name: p.name, description: notes(p) || roleLabel(p) })),
  ];
}
function personRow(p, s, team, showLink = false, hasMatches = false) {
  const edit = s.user.team === 'board';
  const account = s.user.primary && s.accounts.find((u) => p.accountId === u.id);
  const sub = showLink ? [roleLabel(p), notes(p)].filter(Boolean).join(' · ') : team ? p.positions[team] : notes(p);
  const initials = p.name
    .replace(/\s*\([^)]*\)/g, '')
    .split(' ')
    .slice(-2)
    .map((part) => part[0])
    .join('');
  return `${edit ? `<button type="button" class="roster-person" data-action="profile" data-person="${esc(p.id)}">` : '<div class="roster-person">'}
 <span class="person-icon">${esc(initials)}</span>
 <span class="person-text"><strong>${esc(p.name)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}${account ? `<small class="account-label">@${esc(account.username)} · ${account.disabled ? 'Đã khóa' : account.primary ? 'Quản trị cao nhất' : account.team === 'board' ? 'Ban Điều hành' : 'Thành viên'}</small>` : ''}</span>
 ${showLink ? `<span class="link-person">${hasMatches ? 'Tìm khác' : 'Gắn tài khoản'}</span>` : ''}
 ${account ? `<span class="person-linked" title="${account.disabled ? 'Đã khóa' : '@' + esc(account.username)}">${icon(account.disabled ? 'lock-keyhole' : 'circle-check')}</span>` : ''}
 ${edit ? icon('chevron-right') + '</button>' : '</div>'}`;
}
function unlinkedRow(p, s, matches) {
  const suggestions = matches.map(({ account, score }) =>
    `<button type="button" class="suggested-login" data-action="review-link" data-profile="${esc(p.id)}" data-user="${esc(account.id)}">
      <span class="person-text"><strong>${esc(account.name)}</strong><small>@${esc(account.username)}</small></span>
      <span class="match-label">${score === 100 ? 'Trùng tên' : 'Gần giống'}</span>
      <span class="match-link">Gắn</span>
    </button>`).join('');
  return `<div class="unlinked-person">${personRow(p, s, null, true, !!matches.length)}
    ${suggestions ? `<div class="login-suggestions"><b>Gợi ý tài khoản</b>${suggestions}</div>` : ''}
  </div>`;
}
const regular = (p) => p.kind === 'member' && !Object.keys(p.positions).length;
const head = (symbol, name, count) => `<h3>${icon(symbol)}${name}<span class="group-total">${count}</span></h3>`;
function accountButton(u, s) {
  return `<button type="button" class="member-row" data-action="${s.user.id === u.id ? 'account' : 'edit-user'}" data-user="${u.id}"><span><strong>${esc(u.name)}</strong><small>@${esc(u.username)}</small></span>${u.disabled ? '<b>Đã khóa</b>' : ''}${icon('chevron-right')}</button>`;
}
export function rosterList(s) {
  const edit = s.user.team === 'board';
  const query = s.rosterQuery.trim();
  if (s.user.primary && s.rosterUnlinked) {
    const suggest = accountMatcher(s);
    const people = profilesWithoutAccount(s).filter((p) =>
      findText([p.name, notes(p), roleLabel(p)].join(' '), query));
    const empty = query ? 'Không tìm thấy hồ sơ phù hợp.' : 'Tất cả hồ sơ đã được gắn tài khoản.';
    return `<section class="panel roster"><div class="roster-head">${head('users-round', 'Thành viên chưa gắn tài khoản', people.length)}</div>
      <div id="rosterRows">${people.map((p) => unlinkedRow(p, s, suggest(p))).join('') || `<p class="void">${empty}</p>`}</div></section>`;
  }
  const add = (group, label) => edit
    ? action('add-profile', 'Thêm', 'plus', 'soft add-to-group', `data-group="${group}" aria-label="Thêm vào ${label}"`)
    : '';
  const linked = new Map(s.directory.filter((p) => p.accountId).map((p) => [p.accountId, p]));
  const pending = s.user.primary ? s.accounts.filter((u) => !linked.has(u.id) && !u.primary) : [];
  if (query) {
    const people = s.directory.filter((p) => {
      const u = s.accounts.find((u) => u.id === p.accountId);
      return findText([p.name, notes(p), roleLabel(p), u ? '@' + u.username : ''].join(' '), query);
    });
    const unlinked = pending.filter((u) => findText(u.name + ' @' + u.username, query));
    return `<section class="panel roster"><div class="roster-head">${head('search', 'Kết quả tìm kiếm', people.length + unlinked.length)}</div>
      <div id="rosterRows">${people.map((p) => personRow(p, s)).join('') || (!unlinked.length ? '<p class="void">Không tìm thấy tên phù hợp.</p>' : '')}</div>
      ${unlinked.length ? '<h4 class="pending-title">Tài khoản chưa gắn</h4>' + unlinked.map((u) => accountButton(u, s)).join('') : ''}</section>`;
  }
  const roster = s.directory.filter((p) => p.kind !== 'adviser');
  const advisers = s.directory.filter((p) => p.kind === 'adviser');
  const areas = teamOrder
    .map((t) => {
      const list = roster.filter((p) => Object.hasOwn(p.positions, t));
      return `<section class="panel" data-department="${t}"><div class="panel-heading"><h2>${badge(t)}</h2>${add(t, 'ban ' + groups[t][0])}</div>${list.map((p) => personRow(p, s, t)).join('')}</section>`;
    })
    .join('');
  const musicians = roster.filter((p) => p.kind === 'music');
  const members = roster.filter(regular);
  return `${advisers.length || edit ? `<section class="panel advisers"><div class="panel-heading"><h2>${icon('hand-helping')}Sơ đồng hành</h2>${add('adviser', 'Sơ đồng hành')}</div>${advisers.map((p) => personRow(p, s)).join('')}</section>` : ''}
 <section class="panel council directory"><h3>${icon('network')}Ban Điều hành</h3><div class="members-grid">${areas}</div></section>
 <section class="panel musicians-panel"><div class="roster-head">${head('music-2', 'Thành viên đàn', musicians.length)}${add('music', 'Thành viên đàn')}</div>
 <div id="musicians">${musicians.map((p) => personRow(p, s)).join('') || '<p class="void">Chưa có thành viên đàn.</p>'}</div></section>
 <section class="panel roster"><div class="roster-head">${head('users-round', 'Thành viên', members.length)}</div>
 <div id="rosterRows">${members.map((p) => personRow(p, s)).join('')}</div></section>
 ${pending.length ? `<details class="panel pending-logins"><summary>Tài khoản chưa gắn (${pending.length})</summary>${pending.map((u) => accountButton(u, s)).join('')}</details>` : ''}`;
}
export function membersPage(s) {
  const count = s.directory.filter((p) => p.kind !== 'adviser').length;
  const edit = s.user.team === 'board';
  const owner = s.user.primary;
  const missing = profilesWithoutAccount(s).length;
  const summary = owner
    ? `${s.directory.length} hồ sơ · ${s.directory.length - missing} đã gắn tài khoản`
    : `${count} thành viên`;
  return `<div class="page-heading member-heading"><div><h2>Thành viên</h2><p>${summary}</p></div>
 ${s.directory.length ? `<label class="filter-input">${icon('search')}<input id="rosterQuery" type="search" placeholder="Tìm họ tên, chức vụ${owner && !s.rosterUnlinked ? ' hoặc @tài khoản' : ''}" aria-label="Tìm thành viên" value="${esc(s.rosterQuery)}"></label>` : owner ? action('import-directory', 'Nhập danh sách', 'users-round', 'white-btn') : ''}
 ${edit ? action('add-profile', 'Thêm thành viên', 'plus', 'solid') : ''}</div>
 ${owner && s.directory.length ? `<div class="switch roster-switch" role="group" aria-label="Lọc hồ sơ thành viên">
   ${action('roster-filter', 'Tất cả', '', '', `data-mode="all" aria-pressed="${!s.rosterUnlinked}"`)}
   ${action('roster-filter', 'Chưa gắn tài khoản (' + missing + ')', '', '', `data-mode="unlinked" aria-pressed="${!!s.rosterUnlinked}"`)}
 </div>` : ''}
 <div id="directoryGroups">${s.directory.length || edit ? rosterList(s) : '<section class="panel"><p class="void">Chưa có thành viên.</p></section>'}</div>`;
}
export function profileForm(p, s) {
  if (!s.user.primary) return `<form id="profileForm"><div class="sheet">${nameInput(p.name)}
    ${profileFields(p)}
    <small>Thay đổi ban hoặc chức vụ không làm thay đổi quyền tài khoản.</small>
    ${p.linked ? '' : action('remove-profile', 'Xóa hồ sơ', 'trash-2', 'danger-link')}
    </div>${formFooter('Lưu hồ sơ')}</form>`;
  const taken = new Set(s.directory.filter((r) => r.id !== p.id).map((r) => r.accountId));
  const linked = s.accounts.find((u) => u.id === p.accountId);
  const locked = !s.user.primary && (linked?.primary || p.accountId === s.user.id);
  const available = s.accounts.filter(
    (u) =>
      !taken.has(u.id) &&
      (u.id === p.accountId ||
        (!locked && !u.disabled && (!u.primary || s.user.primary) && (u.id !== s.user.id || u.primary))),
  );
  const suggestions = accountMatcher(s)(p).map((m) => m.account.id);
  const order = (u) => {
    if (u.id === p.accountId) return -1;
    const index = suggestions.indexOf(u.id);
    if (index !== -1) return index;
    return findText(u.name, p.name) || findText(p.name, u.name) ? 3 : 4;
  };
  available.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'vi'));
  const level = linked?.primary ? 'board' : p.access;
  return `<form id="profileForm"><div class="sheet">${nameInput(p.name)}
 <div class="profile-roles"><span>${roleLabel(p)}</span>${Object.keys(p.positions)
   .map((t) => `<span class="${t}">${esc(titleFor(p, t))}</span>`)
   .join('')}${p.note ? `<span class="media">${esc(p.note)}</span>` : ''}</div>
 ${profileFields(p)}
 <div class="profile-link">
 ${available.length && !locked ? `<label for="accountQuery">Gắn tài khoản</label><input id="accountQuery" type="search" placeholder="Tìm họ tên hoặc @tên đăng nhập" autocomplete="off">` : '<b>Tài khoản liên kết</b>'}
 <div class="account-choices" role="radiogroup" aria-label="Tài khoản liên kết">
 ${available.map((u) => `<label><input type="radio" name="accountId" value="${u.id}" ${u.id === p.accountId ? 'checked' : ''}><span>${esc(u.name)} <small>@${esc(u.username)}${u.disabled ? ' · Đã khóa' : ''}</small></span></label>`).join('')}
 <div id="noAccountMatch" hidden>Không tìm thấy tài khoản khả dụng.</div>
 ${locked ? '' : `<label class="detach"><input type="radio" name="accountId" value="" ${p.accountId ? '' : 'checked'}>${p.accountId ? 'Gỡ liên kết tài khoản' : 'Chưa gắn tài khoản'}</label>`}
 </div></div>
 <fieldset class="team-select profile-access" ${locked || linked?.primary ? 'disabled' : ''}><legend>Quyền truy cập</legend>${['member', 'board'].map((id) => `<label><input type="radio" name="access" value="${id}" ${level === id ? 'checked' : ''}>${icon(groups[id][1])}${id === 'board' ? 'Ban Điều hành' : 'Thành viên'}${icon('check')}</label>`).join('')}</fieldset>
 <small id="accessHint"></small>
 ${!linked ? action('new-user', 'Tạo tài khoản cho thành viên này', 'plus', 'soft', `data-person="${p.id}"`) : linked.id === s.user.id ? action('password', 'Đổi mật khẩu của tôi', 'lock-keyhole', 'white-btn') : !linked.primary ? action('edit-user', 'Đặt lại mật khẩu hoặc khóa tài khoản', 'lock-keyhole', 'white-btn', `data-user="${linked.id}"`) : ''}
 ${!linked ? action('remove-profile', 'Xóa hồ sơ', 'trash-2', 'danger-link') : ''}
 </div>${formFooter('Lưu hồ sơ')}</form>`;
}
export const directoryForm = () => `<form id="directoryForm"><div class="sheet">
 <label>Chọn tệp member-directory.json<input type="file" name="source" accept=".json,application/json" required></label>
 <small>Thành viên đã duyệt xem được danh sách. Sau khi nhập, hãy mở hồ sơ từng người để liên kết với tài khoản nhận thông báo.</small></div>
 ${formFooter('Nhập danh sách')}</form>`;
export function accountView(u) {
  return `<div class="sheet profile"><div><b>${esc(u.name)}</b> · ${esc(u.username)}</div>${u.primary ? '<strong class="access-chip owner">Quản trị cao nhất</strong>' : !u.verified ? '<p class="notice">Chờ quản trị viên duyệt hoặc gắn hồ sơ để vào bảng tin nội bộ.</p>' : badge(u.team) + (u.media ? badge('media') : '')}
 ${u.verified ? `<button type="button" data-page="members" class="white-btn">${u.team === 'board' ? 'Quản lý thành viên' : 'Danh sách thành viên'}</button>` : ''}
 ${u.primary ? '<button type="button" data-page="accounts" class="white-btn">Quản lý tài khoản</button>' : ''}
 ${action('news', 'Thông báo và nhắc lịch', 'bell', 'white-btn')}
 ${action('password', 'Đổi mật khẩu', 'lock-keyhole', 'white-btn')}
 ${action('logout', 'Đăng xuất', '', 'danger-link')}</div>`;
}
export const passwordView = () =>
  `<form id="passwordForm" method="post"><div class="sheet">${password('Mật khẩu hiện tại', 'previous', true)}${fresh()}</div>${formFooter('Lưu mật khẩu')}</form>`;
export function memberForm(u, person) {
  return `<form id="memberForm" method="post"><div class="sheet">
 ${!person && !u ? nameInput() : `<p><strong>${esc(person?.name || u?.name)}</strong>${u ? ' · @' + esc(u.username) : ''}</p>`}
 ${u ? '' : username + (person ? '<small>Tài khoản mới sẽ được gắn vào hồ sơ này sau khi tạo.</small>' : '<small>Sau khi tạo, chọn tài khoản để duyệt quyền hoặc gắn với hồ sơ.</small>')}
 ${fresh(!!u)}
 ${u ? `<label>Trạng thái<select name="status"><option value="active">Đang hoạt động</option><option value="disabled" ${u.disabled ? 'selected' : ''}>Khóa tài khoản</option></select></label>` : ''}
 </div>${formFooter(u ? 'Lưu thay đổi' : person ? 'Tạo và gắn tài khoản' : 'Tạo tài khoản')}</form>`;
}
