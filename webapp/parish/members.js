import { action, icon, esc, badge, groups } from './views.js';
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
 <h2>${heading}</h2><p>${s.setup ? 'Tài khoản đầu tiên thuộc Ban Điều hành.' : create ? 'Tạo tài khoản thành viên để cùng trao đổi và đăng ký đổi lịch phục vụ.' : 'Theo dõi lịch phục vụ, trao đổi với mọi người và nhận thông báo nhắc lịch.'}</p>
 <img src="./parish/account-photo.webp" width="1280" height="853" alt="Ảnh tập thể Giới trẻ Thượng Thụy trước nhà thờ"></div>
 <form id="loginForm" method="post">
 ${s.setup ? '' : `<div class="switch auth-switch">${['login', 'register'].map((id) => action('access', id === 'login' ? 'Đăng nhập' : 'Đăng ký', '', '', `data-mode="${id}" aria-pressed="${s.access === id}"`)).join('')}</div>`}
 ${create ? nameInput() : ''}${username}
 ${create ? fresh() : password('Mật khẩu', 'password', true)}
 <p id="loginError" role="alert" hidden></p>
 <button type="submit" class="solid">${s.setup ? 'Tạo tài khoản Điều hành' : create ? 'Đăng ký thành viên' : 'Đăng nhập'} ${icon('arrow-right')}</button>
 </form></section>`;
}
export function membersPage(s) {
  const accounts = s.accounts;
  const group = (id) => {
    const users = accounts.filter((u) => u.team === id);
    return `<section class="panel"><div class="panel-heading"><h2>${badge(id)} ${users.length}</h2>${action('new-user', '', 'plus', 'bare', `data-team="${id}" aria-label="Thêm người vào ${groups[id][0]}"`)}</div>
 ${users.map((u) => `<button type="button" class="member-row" data-action="${s.user.id === u.id ? 'account' : 'edit-user'}" data-user="${u.id}"><span><strong>${esc(u.name)}${s.user.id === u.id ? ' (bạn)' : ''}</strong><small>${esc(u.username)}</small></span>${u.disabled ? '<b>Đã khóa</b>' : ''}${icon('chevron-right')}</button>`).join('') || '<p class="void">Chưa có tài khoản</p>'}</section>`;
  };
  return `<div class="page-heading"><div><h2>Thành viên</h2><p>Quản lý tài khoản và phân quyền</p></div>${action('new-user', 'Thêm thành viên', 'plus', 'solid')}</div>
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
export function memberForm(u, team) {
  return `<form id="memberForm" method="post"><div class="sheet">
 ${nameInput(u?.name)}${u ? `<p>Tên đăng nhập <strong>${esc(u.username)}</strong></p>` : username}
 <label>Ban phụ trách<select name="team" required><option value="">Chọn ban</option>${Object.entries(groups)
   .map(([id, [name]]) => `<option value="${id}" ${(u?.team || team) === id ? 'selected' : ''}>${name}</option>`)
   .join('')}</select></label>
 <small>Ban Điều hành quản lý tất cả các ban và tài khoản. Chỉ Ban Truyền thông có thể dùng công cụ ảnh và video.</small>
 ${fresh(!!u)}
 ${u ? `<label>Trạng thái<select name="status"><option value="active">Đang hoạt động</option><option value="disabled" ${u.disabled ? 'selected' : ''}>Khóa tài khoản</option></select></label>` : ''}
 </div>${formFooter(u ? 'Lưu thay đổi' : 'Tạo tài khoản')}</form>`;
}
