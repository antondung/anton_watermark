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
 </form></section>`;
}
const teamOrder = ['board', 'media', 'charity', 'liturgy'];
const titleFor = (p, team) => p.positions[team] || 'Ban ' + groups[team][0];
const notes = (p) => [p.note, ...Object.keys(p.positions).map((t) => titleFor(p, t))].filter(Boolean).join(' · ');
const roleLabel = (p) =>
  p.kind === 'music' ? 'Thành viên đàn' : p.kind === 'adviser' ? 'Sơ đồng hành' : 'Thành viên';

export function peopleForAssignment(s) {
  const linked = new Map(s.directory.filter((p) => p.accountId).map((p) => [p.accountId, p]));
  return [
    ...s.accounts.map((u) => ({ ...u, name: linked.get(u.id)?.name || u.name })),
    ...s.directory
      .filter((p) => !p.accountId)
      .map((p) => ({ id: p.id, name: p.name, description: notes(p) || roleLabel(p) })),
  ];
}
function personRow(p, s, team) {
  const account = s.accounts.find((u) => p.accountId === u.id);
  const sub = team ? p.positions[team] : notes(p);
  const initials = p.name
    .replace(/\s*\([^)]*\)/g, '')
    .split(' ')
    .slice(-2)
    .map((part) => part[0])
    .join('');
  return `<button type="button" class="roster-person" data-action="profile" data-person="${p.id}">
 <span class="person-icon">${esc(initials)}</span>
 <span class="person-text"><strong>${esc(p.name)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
 ${account ? `<span class="person-linked" title="${account.disabled ? 'Đã khóa' : '@' + esc(account.username)}">${icon(account.disabled ? 'lock-keyhole' : 'circle-check')}</span>` : ''}
 ${icon('chevron-right')}</button>`;
}
const regular = (p) => p.kind === 'member' && !teamOrder.some((t) => Object.hasOwn(p.positions, t));
export function rosterList(s) {
  const rows = s.directory.filter(
    (p) => regular(p) && findText([p.name, notes(p), roleLabel(p)].join(' '), s.rosterQuery),
  );
  return rows.map((p) => personRow(p, s)).join('') || '<p class="void">Không tìm thấy thành viên phù hợp.</p>';
}
export function membersPage(s) {
  if (!s.directory.length || s.rosterKind === 'accounts') return accountsPage(s);
  const roster = s.directory.filter((p) => p.kind !== 'adviser');
  const advisers = s.directory.filter((p) => p.kind === 'adviser');
  const areas = teamOrder
    .map((t) => {
      const list = roster.filter((p) => Object.hasOwn(p.positions, t));
      return `<section class="panel" data-department="${t}"><div class="panel-heading"><h2>${badge(t)}</h2></div>${list.map((p) => personRow(p, s, t)).join('')}</section>`;
    })
    .join('');
  const musicians = roster.filter((p) => p.kind === 'music');
  const head = (symbol, name, count) =>
    `<h3>${icon(symbol)}${name}<span class="group-total">${count}</span></h3>`;
  return `<div class="page-heading"><div><h2>Thành viên</h2><p>${roster.length} thành viên · ${roster.filter((p) => p.accountId).length} đã liên kết tài khoản</p></div>${action('roster-tab', 'Quản lý tài khoản', 'circle-user-round', 'solid', 'data-mode="accounts"')}</div>
 <section class="panel council directory"><h3>${icon('network')}Ban Điều hành</h3><div class="members-grid">${areas}</div></section>
 <section class="panel musicians-panel"><div class="roster-head">${head('music-2', 'Thành viên đàn', musicians.length)}</div>
 <div id="musicians">${musicians.map((p) => personRow(p, s)).join('') || '<p class="void">Chưa có thành viên đàn.</p>'}</div></section>
 <section class="panel roster"><div class="roster-head">${head('users-round', 'Thành viên', roster.filter(regular).length)}
 <label class="filter-input">${icon('search')}<input id="rosterQuery" type="search" placeholder="Tìm tên hoặc chức vụ" aria-label="Tìm tên hoặc chức vụ" value="${esc(s.rosterQuery)}"></label></div>
 <div id="rosterRows">${rosterList(s)}</div></section>
 ${advisers.length ? `<section class="panel advisers"><div class="panel-heading"><h2>${icon('hand-helping')}Sơ đồng hành</h2></div>${advisers.map((p) => personRow(p, s)).join('')}</section>` : ''}`;
}
export function profileForm(p, s) {
  const taken = new Set(s.directory.filter((r) => r.id !== p.id).map((r) => r.accountId));
  const options = s.accounts.filter((u) => !taken.has(u.id) && (!u.disabled || p.accountId === u.id));
  return `<form id="profileForm"><div class="sheet"><h3>${esc(p.name)}</h3>
 <div class="profile-roles"><span>${roleLabel(p)}</span>${Object.keys(p.positions)
   .map((t) => `<span class="${t}">${esc(titleFor(p, t))}</span>`)
   .join('')}${p.note ? `<span class="media">${esc(p.note)}</span>` : ''}</div>
 <label>Tài khoản nhận thông báo<select name="accountId"><option value="">Chưa liên kết</option>
 ${options.map((u) => `<option value="${u.id}" ${u.id === p.accountId ? 'selected' : ''}>${esc(u.name)} · @${esc(u.username)}${u.disabled ? ' · Đã khóa' : ''}</option>`).join('')}</select></label>
 <small>Chọn đúng tài khoản của thành viên để nhận lời nhắc. Khi thay đổi liên kết, các việc chưa hoàn thành và lịch phục vụ từ hôm nay sẽ chuyển theo. Quyền đăng nhập được giữ nguyên.</small>
 ${!p.accountId ? action('new-user', 'Tạo tài khoản cho thành viên này', 'plus', 'soft', `data-person="${p.id}"`) : ''}</div>
 ${formFooter('Lưu liên kết')}</form>`;
}
export const directoryForm = () => `<form id="directoryForm"><div class="sheet">
 <label>Chọn tệp member-directory.json<input type="file" name="source" accept=".json,application/json" required></label>
 <small>Chỉ Ban Điều hành xem được danh sách. Sau khi nhập, hãy mở hồ sơ từng người để liên kết với tài khoản nhận thông báo.</small></div>
 ${formFooter('Nhập danh sách')}</form>`;
function accountsPage(s) {
  const accounts = s.accounts;
  const group = (id) => {
    const users = accounts.filter((u) => u.team === id);
    return `<section class="panel"><div class="panel-heading"><h2>${badge(id)} ${users.length}</h2>${action('new-user', '', 'plus', 'bare', `data-team="${id}" aria-label="Thêm người vào ${groups[id][0]}"`)}</div>
 ${users.map((u) => `<button type="button" class="member-row" data-action="${s.user.id === u.id ? 'account' : 'edit-user'}" data-user="${u.id}"><span><strong>${esc(u.name)}${s.user.id === u.id ? ' (bạn)' : ''}</strong><small>${esc(u.username)}</small></span>${u.disabled ? '<b>Đã khóa</b>' : ''}${icon('chevron-right')}</button>`).join('') || '<p class="void">Chưa có tài khoản</p>'}</section>`;
  };
  return `<div class="page-heading"><div><h2>Quản lý tài khoản</h2><p>Quyền truy cập theo từng ban</p></div><div class="actions">${s.directory.length ? action('roster-tab', 'Danh sách thành viên', 'users-round', 'white-btn', 'data-mode="member"') : action('import-directory', 'Nhập danh sách', 'users-round', 'white-btn')}${action('new-user', 'Thêm tài khoản', 'plus', 'solid')}</div></div>
 <section class="panel council"><h3>${icon('network')}Ban Điều hành</h3><div class="members-grid">${['media', 'liturgy', 'board', 'charity'].map(group).join('')}</div></section>
 <div class="ordinary">${group('member')}</div>`;
}
export function accountView(u) {
  return `<div class="sheet profile"><div><b>${esc(u.name)}</b> · ${esc(u.username)}</div>${badge(u.team)}
 ${u.team === 'board' ? '<button type="button" data-page="members" class="white-btn">Quản lý thành viên</button>' : ''}
 ${action('password', 'Đổi mật khẩu', 'lock-keyhole', 'white-btn')}
 ${action('logout', 'Đăng xuất', '', 'danger-link')}</div>`;
}
export const passwordView = () =>
  `<form id="passwordForm" method="post"><div class="sheet">${password('Mật khẩu hiện tại', 'previous', true)}${fresh()}</div>${formFooter('Lưu mật khẩu')}</form>`;
export function memberForm(u, team, person) {
  return `<form id="memberForm" method="post"><div class="sheet">
 ${nameInput(u?.name || person?.name)}${person ? '<small>Sau khi tạo, tài khoản này sẽ được liên kết với hồ sơ đang chọn.</small>' : ''}${u ? `<p>Tên đăng nhập <strong>${esc(u.username)}</strong></p>` : username}
 <label>Ban phụ trách<select name="team" required><option value="">Chọn ban</option>${Object.entries(groups)
   .map(([id, [name]]) => `<option value="${id}" ${(u?.team || team) === id ? 'selected' : ''}>${name}</option>`)
   .join('')}</select></label>
 <small>Ban Điều hành quản lý tất cả các ban và tài khoản. Chỉ Ban Truyền thông có thể dùng công cụ ảnh và video.</small>
 ${fresh(!!u)}
 ${u ? `<label>Trạng thái<select name="status"><option value="active">Đang hoạt động</option><option value="disabled" ${u.disabled ? 'selected' : ''}>Khóa tài khoản</option></select></label>` : ''}
 </div>${formFooter(u ? 'Lưu thay đổi' : 'Tạo tài khoản')}</form>`;
}
