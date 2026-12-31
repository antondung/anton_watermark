import { action, icon, esc, findText, teams } from './views.js';
export const profilesWithoutAccount = (s) => s.user?.primary ? s.directory.filter((p) => !p.accountId) : [];
export const grantOf = (u) => (u.primary ? 'owner' : !u.verified ? 'pending' : u.media ? 'media' : u.team);
const roleLabels = {
  owner: 'Quản trị cao nhất',
  pending: 'Chờ duyệt',
  member: 'Thành viên',
  board: 'Ban Điều hành',
  media: 'Điều hành · Truyền thông',
};
export function reviewLinkForm(person, account, access, media) {
  const current = roleLabels[grantOf(account)];
  const after = account.primary ? roleLabels.owner : access === 'board'
    ? (media ? roleLabels.media : roleLabels.board) : roleLabels.member;
  return `<form id="quickLinkForm"><div class="sheet">
    <div class="link-review">
      <div><small>Hồ sơ thành viên</small><strong>${esc(person.name)}</strong></div>
      <div><small>Tài khoản đăng nhập</small><strong>${esc(account.name)}</strong><b>@${esc(account.username)}</b></div>
    </div>
    <p>Sau khi gắn, tài khoản sẽ có quyền <strong>${after}</strong>${current === after ? '' : ` (hiện tại là ${current})`}.</p>
    <p class="notice">Kiểm tra đúng tên đăng nhập trước khi xác nhận. Tài khoản này sẽ nhận công việc và nhắc lịch của thành viên.</p>
  </div><footer>${action('close', 'Hủy', '', 'white-btn')}
    <button class="solid" type="submit">Xác nhận gắn</button></footer></form>`;
}
function pushStatus(u) {
  const count = u.pushDevices || 0;
  return `<span class="device-status${count ? ' enabled' : ''}">${icon('bell')}${count ? 'Đã bật thông báo · ' + count + ' thiết bị' : 'Chưa bật thông báo'}</span>`;
}
export function accountRows(s) {
  const profiles = new Map(s.directory.filter((r) => r.accountId).map((r) => [r.accountId, r]));
  const selected = s.accounts.filter(
    (u) =>
      findText(u.name + ' @' + u.username, s.accountQuery) &&
      (s.pushFilter === 'all' || (s.pushFilter === 'enabled' ? u.pushDevices > 0 : !u.pushDevices)) &&
      (s.profileFilter === 'all' || profiles.has(u.id) === (s.profileFilter === 'linked')) &&
      (s.accountFilter === 'all' ||
        (s.accountFilter === 'pending' && !u.verified && !u.disabled) ||
        (s.accountFilter === 'active' && u.verified && !u.disabled) ||
        (s.accountFilter === 'locked' && u.disabled)),
  );
  const filtered = s.accountQuery || [s.profileFilter, s.pushFilter, s.accountFilter].some((v) => v !== 'all');
  const summary = `<div class="account-summary">
    <span role="status">Hiển thị <b>${selected.length}/${s.accounts.length}</b> tài khoản</span>
    ${filtered ? action('reset-accounts', 'Bỏ lọc', 'x', 'text-link') : ''}
  </div>`;
  const rows = selected
      .sort((a, b) => Number(a.verified) - Number(b.verified) || a.name.localeCompare(b.name, 'vi'))
      .map((u) => {
        const profile = profiles.get(u.id);
        return `<button type="button" class="manage-row" data-action="admin-account" data-user="${u.id}">
  <span class="person-icon">${icon(u.primary ? 'settings-2' : 'user-round')}</span>
  <span class="person-text"><strong>${esc(u.name)}</strong><small>@${esc(u.username)} · ${profile ? 'Đã gắn hồ sơ' : 'Chưa gắn hồ sơ'}</small>${pushStatus(u)}</span>
  <span class="access-chip ${u.disabled ? 'locked' : grantOf(u)}">${u.disabled ? 'Đã khóa' : roleLabels[grantOf(u)]}</span>${icon('chevron-right')}</button>`;
      })
      .join('');
  return summary + (rows || '<p class="void">Không có tài khoản phù hợp.</p>');
}
function accountSelect(id, title, choices, current) {
  return `<label>${title}<select id="${id}">${Object.entries(choices)
    .map(([key, value]) => `<option value="${key}" ${current === key ? 'selected' : ''}>${value}</option>`)
    .join('')}</select></label>`;
}
export function accountsPage(s) {
  const total = s.accounts.length;
  const pending = s.accounts.filter((u) => !u.disabled && !u.verified).length;
  const locked = s.accounts.filter((u) => u.disabled).length;
  const enabled = s.accounts.filter((u) => u.pushDevices > 0).length;
  const profiles = new Set(s.directory.map((p) => p.accountId));
  const linked = s.accounts.filter((u) => profiles.has(u.id)).length;
  const missing = profilesWithoutAccount(s).length;
  return `<div class="page-heading"><div><h2>Quản lý tài khoản</h2><p>${total} tài khoản · ${pending} chờ duyệt · ${enabled} đã bật thông báo</p></div>${action('create-account', 'Tạo tài khoản', 'plus', 'solid')}</div>
 ${s.user?.primary && s.directory.length ? action('roster-filter',
   'Thành viên chưa gắn tài khoản (' + missing + ') ' + icon('chevron-right'),
   'users-round', 'soft missing-profiles', 'data-mode="unlinked"') : ''}
 <section class="panel admin-accounts"><div class="account-tools">
 <label class="filter-input">Tìm kiếm<span>${icon('search')}<input type="search" id="accountQueryList" value="${esc(s.accountQuery)}" placeholder="Tên hoặc @tài khoản"></span></label>
 ${accountSelect('accountFilter', 'Trạng thái', {
   all: 'Tất cả', active: 'Đã duyệt (' + (total - pending - locked) + ')',
   pending: 'Chờ duyệt (' + pending + ')', locked: 'Đã khóa (' + locked + ')',
 }, s.accountFilter)}
 ${accountSelect('pushFilter', 'Thông báo đẩy', {
   all: 'Tất cả', enabled: 'Đã bật (' + enabled + ')', off: 'Chưa bật (' + (total - enabled) + ')',
 }, s.pushFilter)}
 ${accountSelect('profileFilter', 'Hồ sơ thành viên', {
   all: 'Tất cả', linked: 'Đã gắn (' + linked + ')', unlinked: 'Chưa gắn (' + (total - linked) + ')',
 }, s.profileFilter)}
 </div>
 <div id="allAccounts">${accountRows(s)}</div></section>`;
}
export const canDeleteAccount = (me, target) =>
  !!me?.primary && !!target?.id && !target.primary && !target.founder && target.id !== me.id;
export function deleteAccountForm(s, u) {
  if (!canDeleteAccount(s.user, u)) return '';
  const profile = s.directory.find((p) => p.accountId === u.id);
  return `<form id="deleteAccountForm"><div class="sheet">
    <div class="admin-id"><span class="person-icon">${icon('user-round')}</span><div><b>${esc(u.name)}</b><p>@${esc(u.username)}</p></div></div>
    <p>Thao tác này sẽ xóa vĩnh viễn tài khoản, đăng xuất mọi thiết bị và ngừng gửi thông báo cho tài khoản này.</p>
    <p class="notice">${profile
      ? 'Hồ sơ ' + esc(profile.name) + ' và các phân công được giữ lại. Cần gắn tài khoản khác để tiếp tục nhận nhắc lịch.'
      : 'Tên trên công việc và lịch lễ vẫn được giữ lại. Hãy kiểm tra lại người nhận nhắc lịch.'}</p>
    <label>Nhập tên đăng nhập <strong>${esc(u.username)}</strong> để xác nhận
      <input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="49">
    </label></div>
    <footer>${action('close', 'Hủy', '', 'white-btn')}<button class="danger" type="submit">Xóa vĩnh viễn</button></footer>
  </form>`;
}
const footer = (label) =>
  `<footer>${action('close', 'Hủy', '', 'white-btn')}<button class="solid" type="submit">${label}</button></footer>`;
export function accountSettings(s, u) {
  const profile = s.directory.find((p) => p.accountId === u.id);
  const current = grantOf(u);
  const title = `<div class="admin-id"><span class="person-icon">${icon('user-round')}</span><div><b>${esc(u.name)}</b><p>@${esc(u.username)}</p></div></div>`;
  const free = s.directory
    .filter((p) => !p.accountId)
    .sort(
      (a, b) =>
        Number(!findText(a.name, u.name)) - Number(!findText(b.name, u.name)) ||
        a.name.localeCompare(b.name, 'vi'),
    );
  return `<div class="sheet">${title}
 ${pushStatus(u)}
 <small>Trạng thái dựa trên đăng ký thông báo đẩy còn lưu trên máy chủ. Nếu người dùng tắt thông báo trong cài đặt điện thoại, trạng thái có thể cập nhật chậm.</small>
 ${
   u.primary
     ? `<p class="notice">Quản trị cao nhất · ${u.founder ? 'Tài khoản gốc luôn giữ toàn quyền quản trị.' : 'Toàn quyền quản lý website, tài khoản thành viên và kết nối Fanpage.'}</p>` +
       (u.id === s.user.id ? action('password', 'Đổi mật khẩu của tôi', 'lock-keyhole', 'white-btn') : '')
     : u.disabled
       ? '<p class="notice">Tài khoản đang khóa. Mở khóa trước khi phân quyền.</p>'
       : profile
         ? `<div class="notice">Quyền hiện tại · ${roleLabels[current]}</div>${action('profile', 'Chỉnh hồ sơ và quyền truy cập', 'pencil', 'soft', `data-person="${profile.id}"`)}`
         : `<form id="grantForm" class="access-form"><label>Duyệt và phân quyền<select name="grant">${['pending', 'member', 'board', 'media'].map((g) => `<option value="${g}" ${g === current ? 'selected' : ''}>${roleLabels[g]}</option>`).join('')}</select></label>
 <small>Chọn Thành viên để duyệt vào bảng tin nội bộ. Điều hành quản lý công việc, lịch lễ và hộp thư. Truyền thông còn được đăng tin công khai và dùng công cụ ảnh, video.</small>
 <button type="submit" class="solid">Lưu quyền</button></form>
 ${free.length ? `<form id="chooseProfile" class="access-form"><label>Hoặc gắn với hồ sơ có sẵn<select name="person" required><option value="">Chọn thành viên</option>${free.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><small>Khi gắn tài khoản, quyền sẽ theo hồ sơ bạn xác nhận.</small><button type="submit" class="soft">Mở hồ sơ để gắn</button></form>` : ''}`
 }
 ${s.user.founder && !u.founder && !u.disabled && u.team === 'board'
    ? action('review-owner', (u.primary ? 'Thu hồi' : 'Cấp') + ' quyền quản trị cao nhất', 'settings-2', 'white-btn')
    : ''}
 ${u.primary ? '' : action('edit-user', 'Đặt lại mật khẩu hoặc ' + (u.disabled ? 'mở khóa' : 'khóa tài khoản'), 'lock-keyhole', 'white-btn', `data-user="${u.id}"`)}
 ${canDeleteAccount(s.user, u) ? action('review-delete-account', 'Xóa tài khoản', 'trash-2', 'danger-link') : ''}</div>`;
}
export function profileFields(p) {
  return `<label>Nhóm thành viên<select name="kind">${Object.entries({
    member: 'Thành viên',
    music: 'Thành viên đàn',
    adviser: 'Sơ đồng hành',
  })
    .map(([id, label]) => `<option value="${id}" ${p.kind === id ? 'selected' : ''}>${label}</option>`)
    .join('')}</select></label>
 <fieldset class="profile-teams" ${p.kind === 'adviser' ? 'hidden' : ''}><legend>Ban và chức vụ</legend>
 ${['board', 'media', 'liturgy', 'charity']
   .map((id) => {
     const checked = Object.hasOwn(p.positions, id);
     return `<div><label><input type="checkbox" name="department" value="${id}" ${checked ? 'checked' : ''}>${teams[id][0]}</label><input name="position_${id}" aria-label="Chức vụ ${teams[id][0]}" maxlength="160" placeholder="Chức vụ (nếu có)" value="${esc(p.positions[id])}" ${checked ? '' : 'disabled'}></div>`;
   })
   .join('')}</fieldset>
 <label>Ghi chú<input name="note" maxlength="160" value="${esc(p.note)}" placeholder="Thông tin hiển thị cạnh tên"></label>`;
}
export function profileData(form) {
  const data = new FormData(form);
  const kind = data.get('kind');
  return {
    kind,
    name: data.get('name').trim(),
    note: data.get('note').trim(),
    positions: Object.fromEntries(
      (kind === 'adviser' ? [] : data.getAll('department')).map((d) => [d, data.get('position_' + d) || '']),
    ),
  };
}
export function addProfileForm(group, people) {
  if (group) {
    const team = Object.hasOwn(teams, group);
    const choices = people.filter((p) => {
      if (p.kind === 'adviser') return false;
      if (team) return !Object.hasOwn(p.positions, group);
      return p.kind === 'member' && (group === 'music' || !Object.keys(p.positions).length);
    }).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    return `<form id="groupForm"><div class="sheet">
    <label>Hồ sơ thành viên<select name="person">
      <option value="">Tạo hồ sơ mới</option>
      ${choices.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.kind === 'music' ? ' · Đàn' : ''}${Object.keys(p.positions).map((t) => ' · ' + teams[t][0]).join('')}</option>`).join('')}
    </select></label>
    <label id="newProfileName">Họ và tên<input name="name" maxlength="100" required></label>
    ${team ? '<label>Chức vụ (nếu có)<input name="position" maxlength="160"></label>' : ''}
    <small>Nếu người này đã có hồ sơ, chọn tên trong danh sách để giữ nguyên tài khoản và phân công. Thêm vào nhóm không cấp quyền tài khoản.</small>
    </div>${footer('Thêm vào nhóm')}</form>`;
  }
  return `<form id="addProfileForm"><div class="sheet"><label>Họ và tên<input name="name" maxlength="100" required></label>${profileFields({ positions: {}, kind: 'member' })}</div>${footer('Thêm thành viên')}</form>`;
}
